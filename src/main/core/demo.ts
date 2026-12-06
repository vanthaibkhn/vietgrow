import fs from 'fs'
import path from 'path'
import type { Service } from './service'
import { templateByCode } from '../../shared/templates'
import { writeTemplate } from './excel-templates'
import { getLists } from './catalog'
import { addMonths, lastDayOfMonth, normalizeName, pad } from './util'
import { currentKy, today } from './calc'

/**
 * Tạo dự án mẫu DEMO01 với 3 tháng dữ liệu + tháng hiện tại.
 * Dữ liệu được ghi vào template Excel rồi import qua đúng luồng thật, nên cũng là bài kiểm tra đầu-cuối.
 */
const MATS: [string, string, string, string, string, number, number][] = [
  // mã, tên, quy cách, đvt, nhóm, giá địa phương Hà Nam tháng đầu, đơn giá dự toán
  ['VT001', 'Thép D10', 'CB300', 'kg', 'Sắt thép', 16_800, 17_200],
  ['VT002', 'Thép D16', 'CB400', 'kg', 'Sắt thép', 16_500, 16_900],
  ['VT003', 'Thép D20', 'CB400', 'kg', 'Sắt thép', 16_400, 16_800],
  ['VT004', 'Xi măng', 'PCB40', 'tấn', 'Xi măng', 1_650_000, 1_720_000],
  ['VT005', 'Cát vàng', 'bê tông', 'm3', 'Cát', 420_000, 440_000],
  ['VT006', 'Cát đen', 'san lấp', 'm3', 'Cát', 180_000, 190_000],
  ['VT007', 'Đá 1x2', '', 'm3', 'Đá', 390_000, 410_000],
  ['VT008', 'Đá 4x6', '', 'm3', 'Đá', 330_000, 350_000],
  ['VT009', 'Gạch đặc', '220x105x60', 'viên', 'Gạch', 1_350, 1_400],
  ['VT010', 'Dây thép buộc', '1mm', 'kg', 'Sắt thép', 24_000, 25_000]
]

const STAFF: [string, string][] = [
  ['Nguyễn Văn Hùng', 'Mua vật tư'],
  ['Trần Thị Lan', 'Tài chính công trường'],
  ['Phạm Minh Đức', 'Kế toán trưởng']
]

const SUPPLIERS = ['Công ty TNHH Thép An Bình', 'Cửa hàng VLXD Minh Phát', 'Đại lý xi măng Thành Công', 'HTX Cát đá Kim Bảng', 'Xưởng gạch Hồng Phúc']
const supplierOf = (ma: string) =>
  ['VT001', 'VT002', 'VT003', 'VT010'].includes(ma) ? SUPPLIERS[0] : ma === 'VT004' ? SUPPLIERS[2] : ma === 'VT009' ? SUPPLIERS[4] : ['VT005', 'VT006', 'VT007', 'VT008'].includes(ma) ? SUPPLIERS[3] : SUPPLIERS[1]

const priceAt = (base: number, i: number) => Math.round((base * (1 + 0.01 * i)) / 100) * 100 || base

export async function createDemo(svc: Service): Promise<string> {
  const ws = svc.ws
  const MA = 'DEMO01'
  if (ws.listProjects().some((p) => p.ma === MA)) return MA

  const ck = currentKy()
  const months = [addMonths(ck, -3), addMonths(ck, -2), addMonths(ck, -1), ck]
  const todayDay = Number(today().slice(8, 10))
  const day = (i: number, d: number) => `${months[i]}-${pad(i === 3 ? Math.min(d, Math.max(1, todayDay)) : Math.min(d, 28))}`

  // Thư viện chung
  const lib = ws.library
  lib.tx(() => {
    for (const [ma, ten, qc, dvt, nhom] of MATS) lib.run('INSERT OR IGNORE INTO vat_tu VALUES (?,?,?,?,?)', [ma, ten, qc, dvt, nhom])
    for (const [ten, vt] of STAFF) lib.run('INSERT OR IGNORE INTO nhan_su VALUES (?,?)', [ten, vt])
    for (const s of SUPPLIERS) lib.run('INSERT OR IGNORE INTO nha_cung_cap VALUES (?)', [s])
    for (const t of ['Hà Nam', 'Hà Nội', 'Ninh Bình']) lib.run('INSERT OR IGNORE INTO tinh_tp VALUES (?)', [t])
  })

  await ws.createProject({ ma: MA, ten: 'Nhà điều hành Trường THCS An Hòa', tinh: 'Hà Nam', ngayBatDau: `${months[0]}-01` })
  await ws.openProject(MA)
  const info = ws.projectInfo!
  const sampleDir = path.join(info.folder, 'mau-da-dien')
  fs.mkdirSync(sampleDir, { recursive: true })

  let seq = 0
  const run = async (code: string, rows: Record<string, Record<string, unknown>[]>, nguoi: string) => {
    const def = templateByCode(code)!
    const file = path.join(sampleDir, `${def.scope === 'library' ? 'THU-VIEN' : MA}_${code}_${String(++seq).padStart(2, '0')}.xlsx`)
    await writeTemplate(def, { projectCode: MA, projectName: info.ten, lists: getLists(ws), prefill: rows, nguoiLap: nguoi }, file)
    const pv = await svc.previewImport(file)
    if (pv.fatal.length) throw new Error(`Demo ${code}: ${pv.fatal.join(' ')}`)
    const errs = pv.rows.filter((r) => r.status === 'error')
    if (errs.length) throw new Error(`Demo ${code}: ${errs.map((e) => `${e.sheet}!${e.row} ${e.messages.join(' ')}`).join(' | ')}`)
    await svc.commitImport(pv.token, Object.fromEntries(pv.unmapped.map((u) => [normalizeName(u.ten), '__new__'])))
    return file
  }

  // T01 – giá Hà Nam và Hà Nội cho 3 tháng trước (tháng này chưa có để demo nhắc việc)
  const t01: Record<string, unknown>[] = []
  for (let i = 0; i < 3; i++)
    for (const [ma, ten, qc, dvt, , base] of MATS) {
      t01.push({ ky: months[i], tinh: 'Hà Nam', ma_vt: ma, ten_vt: ten, quy_cach: qc, dvt, don_gia: priceAt(base, i), nguon: `Công bố giá VLXD số ${i + 3}/${months[i].slice(0, 4)}/CBGVL-SXD` })
      t01.push({ ky: months[i], tinh: 'Hà Nội', ma_vt: ma, ten_vt: ten, quy_cach: qc, dvt, don_gia: priceAt(base * 1.04, i), nguon: `Công bố giá VLXD số ${i + 5}/${months[i].slice(0, 4)}/CBGVL-SXD` })
    }
  await run('T01', { DU_LIEU: t01 }, 'Phạm Minh Đức')

  // T02 – dự toán
  const dt = (ma: string) => MATS.find((m) => m[0] === ma)!
  const vt = (ma_hm: string, ma: string, kl: number) => {
    const m = dt(ma)
    return { ma_hm, ma_vt: ma, ten_vt: m[1], quy_cach: m[2], dvt: m[3], kl, don_gia: m[6] }
  }
  await run(
    'T02',
    {
      HANG_MUC: [
        { ma_hm: 'HM01', ten_hm: 'Phần móng' },
        { ma_hm: 'HM02', ten_hm: 'Phần thân' },
        { ma_hm: 'HM03', ten_hm: 'Hoàn thiện' },
        { ma_hm: 'HM04', ten_hm: 'Chi phí chung công trường' }
      ],
      VAT_TU: [
        vt('HM01', 'VT002', 8000), vt('HM01', 'VT001', 2500), vt('HM01', 'VT004', 60), vt('HM01', 'VT005', 120),
        vt('HM01', 'VT007', 180), vt('HM01', 'VT008', 60), vt('HM01', 'VT010', 150),
        vt('HM02', 'VT003', 9000), vt('HM02', 'VT002', 7000), vt('HM02', 'VT001', 4000), vt('HM02', 'VT004', 80),
        vt('HM02', 'VT005', 150), vt('HM02', 'VT007', 220), vt('HM02', 'VT009', 120000), vt('HM02', 'VT006', 60),
        vt('HM03', 'VT004', 30), vt('HM03', 'VT006', 90), vt('HM03', 'VT009', 30000)
      ],
      CHI_PHI: [
        { ma_hm: 'HM01', loai: 'Nhân công', so_tien: 380_000_000 },
        { ma_hm: 'HM01', loai: 'Máy', so_tien: 120_000_000 },
        { ma_hm: 'HM02', loai: 'Nhân công', so_tien: 620_000_000 },
        { ma_hm: 'HM02', loai: 'Máy', so_tien: 160_000_000 },
        { ma_hm: 'HM03', loai: 'Nhân công', so_tien: 300_000_000 },
        { ma_hm: 'HM04', loai: 'Chung', so_tien: 150_000_000 }
      ]
    },
    'Phạm Minh Đức'
  )

  // T06 – tạm ứng
  await run(
    'T06',
    {
      DU_LIEU: [
        { ma_tu: 'TU-001', ngay: day(0, 2), loai: 'Tạm ứng', nguoi_nhan: 'Nguyễn Văn Hùng', so_tien: 150_000_000, muc_dich: 'Mua vật tư phần móng', han_qt: lastDayOfMonth(months[0]), file_ct: 'PC_TU001.pdf' },
        { ma_tu: 'TU-002', ngay: day(1, 1), loai: 'Tạm ứng', nguoi_nhan: 'Trần Thị Lan', so_tien: 30_000_000, muc_dich: 'Chi phí công trường tháng', han_qt: lastDayOfMonth(months[1]), file_ct: 'PC_TU002.pdf' },
        { ma_tu: 'TU-003', ngay: day(2, 3), loai: 'Tạm ứng', nguoi_nhan: 'Nguyễn Văn Hùng', so_tien: 200_000_000, muc_dich: 'Mua thép phần thân', han_qt: lastDayOfMonth(months[2]), file_ct: 'PC_TU003.pdf' }
      ]
    },
    'Trần Thị Lan'
  )

  // Kế hoạch mua và dùng theo tháng: [mã, SL mua, hệ số giá so với giá địa phương, tỉ lệ dùng]
  const plan: [string, number, number, number][][] = [
    [['VT002', 3000, 1.0, 0.8], ['VT001', 1200, 1.01, 0.8], ['VT004', 25, 1.0, 0.9], ['VT005', 50, 1.02, 0.85], ['VT007', 70, 1.0, 0.86], ['VT008', 30, 1.0, 0.9], ['VT010', 60, 1.0, 0.7]],
    [['VT002', 3500, 1.02, 0.9], ['VT001', 1500, 1.0, 0.85], ['VT004', 30, 1.01, 0.9], ['VT005', 55, 1.0, 0.9], ['VT007', 90, 1.03, 0.95], ['VT008', 25, 1.0, 0.9], ['VT003', 3000, 1.0, 0.8], ['VT010', 50, 1.0, 0.8]],
    [['VT003', 4000, 1.09, 0.75], ['VT002', 2500, 1.0, 0.85], ['VT004', 35, 1.0, 0.9], ['VT005', 60, 1.0, 0.9], ['VT007', 120, 1.0, 1.25], ['VT009', 50000, 1.0, 0.8], ['VT006', 40, 1.0, 0.8]],
    [['VT001', 800, 1.07, 0], ['VT004', 10, 1.0, 0], ['VT005', 25, 1.0, 0]]
  ]
  const ton = new Map<string, number>()
  const tuOf = (i: number) => (i === 0 ? 'TU-001' : i === 2 ? 'TU-003' : '')
  for (let i = 0; i < 4; i++) {
    const ky = months[i]
    const rows: Record<string, unknown>[] = []
    plan[i].forEach(([ma, sl, k], j) => {
      const m = dt(ma)
      const base = priceAt(m[5], Math.min(i, 2))
      const price = Math.round((base * k) / 10) * 10
      const hm = i < 2 ? 'HM01' : 'HM02'
      const noCode = i === 1 && ma === 'VT010' // một dòng chỉ có tên để demo tự ghép mã
      rows.push({
        so_phieu: `PM-${String(i + 1).padStart(2, '0')}${String(j + 1).padStart(2, '0')}`,
        ngay: day(i, i === 3 ? 2 + j : 3 + j * 3),
        nguoi_mua: 'Nguyễn Văn Hùng',
        ncc: supplierOf(ma),
        tinh: 'Hà Nam',
        ma_hm: hm,
        ma_vt: noCode ? '' : ma,
        ten_vt: noCode ? 'Dây thép buộc 1mm' : `${m[1]} ${m[2]}`.trim(),
        dvt: m[3],
        so_luong: sl,
        don_gia: price,
        so_hd: `00${1200 + i * 40 + j}`,
        ma_tu: tuOf(i) && j < 3 ? tuOf(i) : '',
        file_ct: i === 2 && j === 5 ? '' : `HD_${ky.replace('-', '')}_${j + 1}.jpg`,
        ghi_chu: ''
      })
    })
    await run('T03', { DU_LIEU: rows }, 'Nguyễn Văn Hùng')

    const xang = [4_200_000, 4_500_000, 8_900_000, 1_100_000][i]
    const khach = [3_000_000, 2_500_000, 6_800_000, 0][i]
    const t04: Record<string, unknown>[] = [
      { ngay: day(i, 10), loai: 'Xăng dầu', noi_dung: 'Xăng xe chở vật tư, máy phát', nguoi_chi: 'Trần Thị Lan', so_tien: xang, ma_tu: i === 1 ? 'TU-002' : '', file_ct: `XD_${i + 1}.jpg` },
      { ngay: day(i, 20), loai: 'Điện', noi_dung: 'Tiền điện thi công', nguoi_chi: 'Trần Thị Lan', so_tien: [1_800_000, 2_100_000, 2_300_000, 0][i], ma_hm: 'HM04', file_ct: `DIEN_${i + 1}.pdf` },
      { ngay: day(i, 14), loai: 'Di chuyển', noi_dung: 'Xe đưa đón cán bộ kỹ thuật', nguoi_chi: 'Trần Thị Lan', so_tien: [1_200_000, 1_500_000, 1_400_000, 600_000][i], ma_hm: 'HM04', file_ct: '' }
    ]
    if (khach) t04.push({ ngay: day(i, 18), loai: 'Tiếp khách', noi_dung: 'Tiếp đoàn giám sát chủ đầu tư', nguoi_chi: 'Trần Thị Lan', so_tien: khach, ma_tu: i === 1 ? 'TU-002' : '', file_ct: i === 2 ? '' : `TK_${i + 1}.jpg` })
    if (i === 1) t04.push({ ngay: day(1, 9), loai: 'Phát sinh', noi_dung: 'Bơm nước hố móng sau mưa lớn', nguoi_chi: 'Trần Thị Lan', so_tien: 7_500_000, ma_hm: 'HM01', ma_tu: 'TU-002', file_ct: '' })
    const t04f = t04.filter((r) => Number(r.so_tien) > 0)
    await run('T04', { DU_LIEU: t04f }, 'Trần Thị Lan')

    if (i < 3) {
      await run(
        'T05',
        {
          DU_LIEU: [
            { ngay: day(i, 25), nguoi_nhan: 'Tổ cốt thép – anh Tuấn', ma_hm: i < 2 ? 'HM01' : 'HM02', so_cong: 22 + i * 4, muc_cong: 50_000, ly_do: 'Làm thêm giờ đổ bê tông', file_ct: `BD_CT_${i + 1}.jpg` },
            { ngay: day(i, 26), nguoi_nhan: 'Tổ bê tông – anh Sơn', ma_hm: i < 2 ? 'HM01' : 'HM02', so_cong: 30, muc_cong: 60_000, ly_do: 'Đổ bê tông ca đêm', file_ct: `BD_BT_${i + 1}.jpg` }
          ]
        },
        'Trần Thị Lan'
      )

      // T07 – kiểm kê cuối tháng
      const kk: Record<string, unknown>[] = []
      const bought = new Map(plan[i].map(([ma, sl, , use]) => [ma, { sl, use }]))
      const codes = new Set([...ton.keys(), ...bought.keys()])
      for (const ma of codes) {
        const b = bought.get(ma)
        const before = ton.get(ma) ?? 0
        const avail = before + (b?.sl ?? 0)
        const used = b ? b.sl * b.use : before * 0.6
        const after = Math.max(0, Math.round(avail - used))
        ton.set(ma, after)
        const m = dt(ma)
        kk.push({ ky, ngay: lastDayOfMonth(ky), nguoi_kiem: 'Trần Thị Lan', ma_vt: ma, ten_vt: `${m[1]} ${m[2]}`.trim(), dvt: m[3], so_luong: after })
      }
      await run('T07', { DU_LIEU: kk }, 'Trần Thị Lan')
    }
  }

  // Hoàn ứng TU-001
  await run('T06', { DU_LIEU: [{ ma_tu: 'TU-001', ngay: day(1, 5), loai: 'Hoàn ứng', nguoi_nhan: 'Nguyễn Văn Hùng', so_tien: 12_000_000, muc_dich: 'Hoàn tiền tạm ứng thừa', file_ct: 'PT_HU001.pdf' }] }, 'Trần Thị Lan')

  // T08 – khảo sát giá thép D20 tháng trước
  await run(
    'T08',
    { DU_LIEU: [{ ngay: day(2, 24), tinh: 'Hà Nam', nguoi: 'Nguyễn Văn Hùng', ma_vt: 'VT003', ten_vt: 'Thép D20 CB400', noi_hoi: 'Cửa hàng VLXD Minh Phát', don_gia: 16_900, file_ct: 'KS_D20.jpg', ghi_chu: 'Giá đã gồm vận chuyển' }] },
    'Nguyễn Văn Hùng'
  )

  // Khóa 2 tháng đầu, ghi nhận một cảnh báo đã kiểm tra
  const p = ws.requireProject()
  p.tx(() => {
    for (const k of months.slice(0, 2)) p.run('INSERT OR REPLACE INTO ky VALUES (?,?,?,?)', [k, 'khoa', '{}', new Date().toISOString()])
  })
  const w = svc.warnings().find((x) => x.rule === 6)
  if (w) svc.setWarningStatus(w.key, 'da_kiem_tra', 'Đã kiểm tra: đổ thêm lớp lót móng theo biên bản hiện trường, không thất thoát.')

  // File mẫu chưa import để thử chức năng import
  fs.mkdirSync(path.join(info.folder, 'mau-thu-import'), { recursive: true })
  const tryDef = templateByCode('T03')!
  await writeTemplate(
    tryDef,
    {
      projectCode: MA,
      projectName: info.ten,
      lists: getLists(ws),
      nguoiLap: 'Nguyễn Văn Hùng',
      prefill: {
        DU_LIEU: [
          { so_phieu: 'PM-0410', ngay: day(3, 5), nguoi_mua: 'Nguyễn Văn Hùng', ncc: SUPPLIERS[0], tinh: 'Hà Nam', ma_hm: 'HM02', ma_vt: 'VT003', ten_vt: 'Thép D20 CB400', dvt: 'kg', so_luong: 2000, don_gia: 17_100, so_hd: '001390', file_ct: 'HD_moi_1.jpg' },
          { so_phieu: 'PM-0410', ngay: day(3, 5), nguoi_mua: 'Nguyễn Văn Hùng', ncc: SUPPLIERS[1], tinh: 'Hà Nam', ma_hm: 'HM02', ma_vt: '', ten_vt: 'Ống nhựa PVC D60', dvt: 'm', so_luong: 120, don_gia: 38_000, file_ct: 'HD_moi_2.jpg' },
          { so_phieu: 'PM-0411', ngay: '40/13/2026', nguoi_mua: 'Nguyễn Văn Hùng', ncc: SUPPLIERS[3], tinh: 'Hà Nam', ma_hm: 'HM09', ma_vt: 'VT005', ten_vt: 'Cát vàng', dvt: 'm3', so_luong: 15, don_gia: 450_000, ghi_chu: 'KIỂM TRA số lượng' }
        ]
      }
    },
    path.join(info.folder, 'mau-thu-import', `${MA}_T03_thu-import.xlsx`)
  )
  return MA
}

