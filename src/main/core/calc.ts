import type { Workspace } from './workspace'
import type { Store } from './db'
import type {
  AdvanceRow,
  Dashboard,
  InventoryRow,
  PeriodInfo,
  PersonAdvance,
  Warning,
  WarnStatus
} from '../../shared/types'
import { addMonths, isoDate, kyLabel, lastDayOfMonth, monthRange, sum } from './util'
import { localPrice, lockedMonths } from './importer'
import { materialMap } from './catalog'

interface Mua { id: number; so_phieu: string; ngay: string; nguoi_mua: string; ncc: string; tinh: string; ma_hm: string; ma_vt: string; ten_vt: string; dvt: string; so_luong: number; don_gia: number; thanh_tien: number; ma_tu: string | null; file_ct: string | null; lo_import: number }
interface Khac { id: number; ngay: string; loai: string; noi_dung: string; nguoi_chi: string; so_tien: number; ma_hm: string | null; ma_tu: string | null; file_ct: string | null }
interface BD { id: number; ngay: string; nguoi_nhan: string; ma_hm: string | null; so_tien: number; ly_do: string; ma_tu: string | null; file_ct: string | null }
interface TU { id: number; ma_tu: string; ngay: string; loai: string; nguoi_nhan: string; so_tien: number; muc_dich: string | null; han_qt: string | null }
interface KK { ky: string; ma_vt: string; so_luong: number }
interface KS { ngay: string; ma_vt: string; don_gia: number; tinh: string }
interface DTVT { ma_hm: string; ma_vt: string | null; ten_vt: string; dvt: string; kl: number; don_gia: number }
interface DTCP { ma_hm: string; loai: string; so_tien: number }
interface HM { ma: string; ten: string; ma_cha: string | null }
interface LO { id: number; thoi_gian: string; template: string; trang_thai: string }

export interface Data {
  mua: Mua[]; khac: Khac[]; bd: BD[]; tu: TU[]; kk: KK[]; ks: KS[]; dtvt: DTVT[]; dtcp: DTCP[]; hm: HM[]; lo: LO[]
}

export function loadData(p: Store): Data {
  return {
    mua: p.all<Mua>('SELECT * FROM mua_vat_tu ORDER BY ngay, id'),
    khac: p.all<Khac>('SELECT * FROM chi_phi_khac ORDER BY ngay, id'),
    bd: p.all<BD>('SELECT * FROM boi_duong ORDER BY ngay, id'),
    tu: p.all<TU>('SELECT * FROM tam_ung ORDER BY ngay, id'),
    kk: p.all<KK>('SELECT ky, ma_vt, so_luong FROM kiem_ke'),
    ks: p.all<KS>('SELECT ngay, ma_vt, don_gia, tinh FROM khao_sat_gia'),
    dtvt: p.all<DTVT>('SELECT * FROM du_toan_vat_tu'),
    dtcp: p.all<DTCP>('SELECT * FROM du_toan_chi_phi'),
    hm: p.all<HM>('SELECT * FROM hang_muc ORDER BY ma'),
    lo: p.all<LO>("SELECT id, thoi_gian, template, trang_thai FROM lo_import WHERE trang_thai='da_ghi'")
  }
}

export const today = () => isoDate(new Date())
export const currentKy = () => today().slice(0, 7)

interface Entry { ngay: string; nhom: string; soTien: number; maHm: string | null }

function entries(d: Data): Entry[] {
  return [
    ...d.mua.map((m) => ({ ngay: m.ngay, nhom: 'Vật tư', soTien: m.thanh_tien, maHm: m.ma_hm })),
    ...d.bd.map((b) => ({ ngay: b.ngay, nhom: 'Bồi dưỡng nhân công', soTien: b.so_tien, maHm: b.ma_hm })),
    ...d.khac.map((k) => ({ ngay: k.ngay, nhom: k.loai, soTien: k.so_tien, maHm: k.ma_hm }))
  ]
}

export function projectMonths(ws: Workspace, d: Data, upTo?: string): string[] {
  const start = (ws.projectInfo?.ngayBatDau || today()).slice(0, 7)
  const dataMonths = [...d.mua, ...d.khac, ...d.bd].map((x) => x.ngay.slice(0, 7))
  const end = upTo ?? [currentKy(), ...dataMonths].sort().at(-1)!
  const first = [start, ...dataMonths].sort()[0]
  return monthRange(first, end)
}

export function duToanTotal(d: Data) {
  return sum(d.dtvt.map((x) => x.kl * x.don_gia)) + sum(d.dtcp.map((x) => x.so_tien))
}

// ---------------- Tồn kho (kiểm kê định kỳ) ----------------

export function inventory(ws: Workspace, d: Data, ky: string): InventoryRow[] {
  const mats = materialMap(ws)
  const codes = new Set<string>([...d.mua.map((m) => m.ma_vt), ...d.dtvt.map((x) => x.ma_vt ?? ''), ...d.kk.map((k) => k.ma_vt)])
  codes.delete('')
  const months = projectMonths(ws, d, ky)
  const out: InventoryRow[] = []
  for (const ma of codes) {
    const m = mats.get(ma)
    const purchases = d.mua.filter((x) => x.ma_vt === ma && x.ngay.slice(0, 7) <= ky)
    const klDuToan = sum(d.dtvt.filter((x) => x.ma_vt === ma).map((x) => x.kl))
    let ton = 0
    let dungLuyKe = 0
    let tonUocTinh = false
    let muaKy = 0
    let dungKy: number | null = null
    for (const mo of months) {
      const muaM = sum(purchases.filter((x) => x.ngay.slice(0, 7) === mo).map((x) => x.so_luong))
      const kk = d.kk.find((k) => k.ky === mo && k.ma_vt === ma)
      let dung: number | null = null
      if (kk) {
        dung = ton + muaM - kk.so_luong
        ton = kk.so_luong
        dungLuyKe += dung
        tonUocTinh = false
      } else {
        ton = ton + muaM
        tonUocTinh = true
      }
      if (mo === ky) {
        muaKy = muaM
        dungKy = dung
      }
    }
    const muaLuyKe = sum(purchases.map((x) => x.so_luong))
    const giaTri = sum(purchases.map((x) => x.thanh_tien))
    const giaBQ = muaLuyKe ? giaTri / muaLuyKe : 0
    const klConLai = klDuToan - dungLuyKe
    out.push({
      ma,
      ten: m ? `${m.ten}${m.quyCach ? ' ' + m.quyCach : ''}` : purchases[0]?.ten_vt ?? ma,
      dvt: m?.dvt ?? purchases[0]?.dvt ?? '',
      klDuToan,
      muaLuyKe,
      dungLuyKe,
      ton,
      tonUocTinh,
      giaBQ,
      giaTriTon: ton * giaBQ,
      klConLai,
      canMuaThem: Math.max(0, klConLai - ton),
      muaKy,
      dungKy
    })
  }
  return out.sort((a, b) => a.ma.localeCompare(b.ma))
}

/** Lượng dùng theo tháng (chỉ những tháng có kiểm kê) cho từng vật tư. */
function usageByMonth(ws: Workspace, d: Data, upTo: string): Map<string, { ky: string; dung: number }[]> {
  const res = new Map<string, { ky: string; dung: number }[]>()
  const months = projectMonths(ws, d, upTo)
  const codes = new Set(d.mua.map((m) => m.ma_vt).filter(Boolean))
  for (const ma of codes) {
    let ton = 0
    const arr: { ky: string; dung: number }[] = []
    for (const mo of months) {
      const muaM = sum(d.mua.filter((x) => x.ma_vt === ma && x.ngay.slice(0, 7) === mo).map((x) => x.so_luong))
      const kk = d.kk.find((k) => k.ky === mo && k.ma_vt === ma)
      if (kk) {
        arr.push({ ky: mo, dung: ton + muaM - kk.so_luong })
        ton = kk.so_luong
      } else ton += muaM
    }
    res.set(ma, arr)
  }
  return res
}

// ---------------- Tạm ứng ----------------

export function advances(d: Data): { rows: AdvanceRow[]; people: PersonAdvance[] } {
  const t = today()
  const spent = (ma: string) =>
    sum([...d.mua.filter((x) => x.ma_tu === ma).map((x) => x.thanh_tien), ...d.khac.filter((x) => x.ma_tu === ma).map((x) => x.so_tien), ...d.bd.filter((x) => x.ma_tu === ma).map((x) => x.so_tien)])
  const rows: AdvanceRow[] = d.tu
    .filter((x) => x.loai === 'Tạm ứng')
    .map((x) => {
      const daChi = spent(x.ma_tu)
      const hoanUng = sum(d.tu.filter((h) => h.loai === 'Hoàn ứng' && h.ma_tu === x.ma_tu).map((h) => h.so_tien))
      const conLai = x.so_tien - daChi - hoanUng
      return {
        maTu: x.ma_tu,
        nguoi: x.nguoi_nhan,
        ngay: x.ngay,
        soTien: x.so_tien,
        daChi,
        hoanUng,
        conLai,
        han: x.han_qt ?? '',
        quaHan: !!x.han_qt && x.han_qt < t && conLai > 0,
        mucDich: x.muc_dich ?? ''
      }
    })
  const people = new Map<string, PersonAdvance>()
  for (const r of rows) {
    const p = people.get(r.nguoi) ?? { nguoi: r.nguoi, tamUng: 0, daChi: 0, hoanUng: 0, soDu: 0 }
    p.tamUng += r.soTien
    p.daChi += r.daChi
    p.hoanUng += r.hoanUng
    p.soDu += r.conLai
    people.set(r.nguoi, p)
  }
  return { rows: rows.sort((a, b) => b.ngay.localeCompare(a.ngay)), people: [...people.values()] }
}

// ---------------- Cảnh báo ----------------

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN')
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

export function warnings(ws: Workspace, d: Data): Warning[] {
  const th = ws.thresholds()
  const mats = materialMap(ws)
  const name = (ma: string) => {
    const m = mats.get(ma)
    return m ? `${m.ten}${m.quyCach ? ' ' + m.quyCach : ''}` : ma
  }
  const t = today()
  const ck = currentKy()
  const day = Number(t.slice(8, 10))
  const out: Omit<Warning, 'status'>[] = []
  const flagged = new Set<string>()

  const dtPrice = new Map<string, number>()
  for (const x of d.dtvt) if (x.ma_vt) dtPrice.set(x.ma_vt, x.don_gia)

  for (const m of d.mua) {
    const ky = m.ngay.slice(0, 7)
    // 1. Giá cao hơn giá địa phương
    const g = m.ma_vt ? localPrice(ws, ky, m.tinh, m.ma_vt) : null
    if (g && m.don_gia > g * (1 + th.giaDiaPhuongPct / 100)) {
      flagged.add(m.ma_vt)
      out.push({
        key: `W1:${m.id}`,
        rule: 1,
        level: 'cao',
        ky,
        title: `Cần kiểm tra giá thực tế: ${name(m.ma_vt)}`,
        detail: `${m.nguoi_mua} mua ${fmt(m.so_luong)} ${m.dvt} ngày ${dmy(m.ngay)} tại ${m.ncc} giá ${fmt(m.don_gia)}đ, cao hơn giá ${m.tinh} tháng ${kyLabel(ky)} (${fmt(g)}đ) ${(((m.don_gia - g) / g) * 100).toFixed(1)}%. Phiếu ${m.so_phieu}, hạng mục ${m.ma_hm}.`
      })
    }
    // 2. Vượt đơn giá dự toán
    const dg = m.ma_vt ? dtPrice.get(m.ma_vt) : undefined
    if (dg && m.don_gia > dg) {
      flagged.add(m.ma_vt)
      out.push({
        key: `W2:${m.id}`,
        rule: 2,
        level: 'cao',
        ky,
        title: `Vượt đơn giá dự toán: ${name(m.ma_vt)}`,
        detail: `Mua ${fmt(m.don_gia)}đ/${m.dvt}, dự toán ${fmt(dg)}đ (+${(((m.don_gia - dg) / dg) * 100).toFixed(1)}%). ${m.nguoi_mua}, ngày ${dmy(m.ngay)}, phiếu ${m.so_phieu}.`
      })
    }
  }

  // 3. Khối lượng mua so với dự toán
  const klDt = new Map<string, number>()
  for (const x of d.dtvt) if (x.ma_vt) klDt.set(x.ma_vt, (klDt.get(x.ma_vt) ?? 0) + x.kl)
  for (const [ma, kl] of klDt) {
    const mua = sum(d.mua.filter((x) => x.ma_vt === ma).map((x) => x.so_luong))
    const pct = kl ? (mua / kl) * 100 : 0
    if (pct >= th.klVangPct) {
      out.push({
        key: `W3:${ma}:${pct >= th.klDoPct ? 'do' : 'vang'}`,
        rule: 3,
        level: pct >= th.klDoPct ? 'cao' : 'tb',
        ky: ck,
        title: `${pct >= th.klDoPct ? 'Vượt' : 'Sắp hết'} khối lượng dự toán: ${name(ma)}`,
        detail: `Đã mua ${fmt(mua)}/${fmt(kl)} ${mats.get(ma)?.dvt ?? ''} (${pct.toFixed(0)}% khối lượng dự toán).`
      })
    }
  }

  // 4. Chi phí theo hạng mục và toàn dự án
  const ents = entries(d)
  const dtHm = new Map<string, number>()
  for (const x of d.dtvt) dtHm.set(x.ma_hm, (dtHm.get(x.ma_hm) ?? 0) + x.kl * x.don_gia)
  for (const x of d.dtcp) dtHm.set(x.ma_hm, (dtHm.get(x.ma_hm) ?? 0) + x.so_tien)
  const checkCost = (key: string, label: string, dt: number, thuc: number) => {
    if (!dt) return
    const pct = (thuc / dt) * 100
    if (pct >= th.cpVangPct)
      out.push({
        key: `W4:${key}:${pct >= th.cpDoPct ? 'do' : 'vang'}`,
        rule: 4,
        level: pct >= th.cpDoPct ? 'cao' : 'tb',
        ky: ck,
        title: `${pct >= th.cpDoPct ? 'Vượt' : 'Sắp hết'} chi phí dự toán: ${label}`,
        detail: `Đã chi ${fmt(thuc)}đ / dự toán ${fmt(dt)}đ (${pct.toFixed(0)}%).`
      })
  }
  for (const h of d.hm) checkCost(h.ma, `${h.ma} ${h.ten}`, dtHm.get(h.ma) ?? 0, sum(ents.filter((e) => e.maHm === h.ma).map((e) => e.soTien)))
  checkCost('DA', 'toàn dự án', duToanTotal(d), sum(ents.map((e) => e.soTien)))

  // 5 & 6. Tồn và hao hụt
  const usage = usageByMonth(ws, d, ck)
  for (const m of d.mua) {
    const u = usage.get(m.ma_vt)
    if (!u || !u.length) continue
    const avg = sum(u.map((x) => x.dung)) / u.length
    if (avg <= 0) continue
    // tồn trước khi mua: kiểm kê gần nhất trước tháng mua + mua sau đó, trước ngày này
    const prevKk = d.kk.filter((k) => k.ma_vt === m.ma_vt && k.ky < m.ngay.slice(0, 7)).sort((a, b) => b.ky.localeCompare(a.ky))[0]
    if (!prevKk) continue
    const after = sum(d.mua.filter((x) => x.ma_vt === m.ma_vt && x.ngay.slice(0, 7) > prevKk.ky && (x.ngay < m.ngay || (x.ngay === m.ngay && x.id < m.id))).map((x) => x.so_luong))
    // trừ lượng dùng ước tính từ cuối tháng kiểm kê đến ngày mua
    const days = Math.max(0, (Date.parse(m.ngay) - Date.parse(lastDayOfMonth(prevKk.ky))) / 864e5)
    const tonTruoc = Math.max(0, prevKk.so_luong + after - (avg * days) / 30)
    if (tonTruoc > (avg * th.tonPct) / 100)
      out.push({
        key: `W5:${m.id}`,
        rule: 5,
        level: 'tb',
        ky: m.ngay.slice(0, 7),
        title: `Mua thêm khi còn tồn: ${name(m.ma_vt)}`,
        detail: `Ngày ${dmy(m.ngay)} ${m.nguoi_mua} mua ${fmt(m.so_luong)} ${m.dvt} trong khi tồn ước tính còn ${fmt(tonTruoc)} ${m.dvt} (dùng bình quân ${fmt(avg)} ${m.dvt}/tháng).`
      })
  }
  for (const [ma, u] of usage) {
    // Chỉ xét lần kiểm kê gần nhất, khi đã có ít nhất 3 tháng để so sánh
    if (u.length < 3) continue
    for (const x of u.slice(-1)) {
      const others = u.filter((y) => y.ky !== x.ky)
      const avg = sum(others.map((y) => y.dung)) / others.length
      if (avg > 0 && x.dung > avg * (1 + th.haoHutPct / 100))
        out.push({
          key: `W6:${ma}:${x.ky}`,
          rule: 6,
          level: 'cao',
          ky: x.ky,
          title: `Lượng dùng tăng bất thường: ${name(ma)}`,
          detail: `Tháng ${kyLabel(x.ky)} dùng ${fmt(x.dung)}, cao hơn ${(((x.dung - avg) / avg) * 100).toFixed(0)}% so với bình quân các tháng khác (${fmt(avg)}). Kiểm tra hao hụt hoặc thất thoát.`
        })
    }
  }

  // 7. Chi phí khác tăng bất thường
  const types = [...new Set(d.khac.map((k) => k.loai))]
  const months = projectMonths(ws, d)
  for (const tp of types) {
    for (let i = 1; i < months.length; i++) {
      const mo = months[i]
      const cur = sum(d.khac.filter((k) => k.loai === tp && k.ngay.startsWith(mo)).map((k) => k.so_tien))
      const prev = months.slice(Math.max(0, i - 3), i).map((pm) => sum(d.khac.filter((k) => k.loai === tp && k.ngay.startsWith(pm)).map((k) => k.so_tien)))
      const avg = sum(prev) / prev.length
      if (avg > 0 && cur > (avg * th.cpKhacPct) / 100)
        out.push({
          key: `W7:${tp}:${mo}`,
          rule: 7,
          level: 'tb',
          ky: mo,
          title: `Chi phí ${tp.toLowerCase()} tăng bất thường`,
          detail: `Tháng ${kyLabel(mo)} chi ${fmt(cur)}đ, bằng ${((cur / avg) * 100).toFixed(0)}% bình quân ${prev.length} tháng trước (${fmt(avg)}đ).`
        })
    }
  }

  // 8. Tạm ứng
  const adv = advances(d)
  for (const r of adv.rows.filter((x) => x.quaHan))
    out.push({
      key: `W8:${r.maTu}`,
      rule: 8,
      level: 'cao',
      ky: r.han.slice(0, 7),
      title: `Tạm ứng quá hạn quyết toán: ${r.maTu}`,
      detail: `${r.nguoi} còn ${fmt(r.conLai)}đ chưa quyết toán, hạn ${dmy(r.han)}.`
    })
  for (const p of adv.people.filter((x) => x.soDu > th.tuHanMuc))
    out.push({
      key: `W8P:${p.nguoi}`,
      rule: 8,
      level: 'cao',
      ky: ck,
      title: `Số dư tạm ứng vượt hạn mức: ${p.nguoi}`,
      detail: `Số dư ${fmt(p.soDu)}đ, hạn mức ${fmt(th.tuHanMuc)}đ.`
    })

  // 9. Thiếu chứng từ
  const noDoc = [
    ...d.mua.filter((x) => x.thanh_tien > th.chungTuTren && !x.file_ct).map((x) => ({ k: `M${x.id}`, ngay: x.ngay, tien: x.thanh_tien, mo: `${x.ten_vt} (phiếu ${x.so_phieu})`, ai: x.nguoi_mua })),
    ...d.khac.filter((x) => x.so_tien > th.chungTuTren && !x.file_ct).map((x) => ({ k: `K${x.id}`, ngay: x.ngay, tien: x.so_tien, mo: x.noi_dung, ai: x.nguoi_chi })),
    ...d.bd.filter((x) => x.so_tien > th.chungTuTren && !x.file_ct).map((x) => ({ k: `B${x.id}`, ngay: x.ngay, tien: x.so_tien, mo: x.ly_do, ai: x.nguoi_nhan }))
  ]
  for (const x of noDoc)
    out.push({
      key: `W9:${x.k}`,
      rule: 9,
      level: 'tb',
      ky: x.ngay.slice(0, 7),
      title: `Thiếu chứng từ: ${fmt(x.tien)}đ`,
      detail: `${x.mo} – ${x.ai}, ngày ${dmy(x.ngay)}.`
    })

  // 10. Nhắc kiểm tra thực tế tháng này
  const spendThisMonth = new Map<string, number>()
  for (const m of d.mua.filter((x) => x.ngay.startsWith(ck))) spendThisMonth.set(m.ma_vt, (spendThisMonth.get(m.ma_vt) ?? 0) + m.thanh_tien)
  const top = [...spendThisMonth.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0])
  const toCheck = new Set([...flagged, ...top])
  for (const ma of toCheck) {
    if (d.ks.some((k) => k.ma_vt === ma && k.ngay.startsWith(ck))) continue
    out.push({
      key: `W10:${ma}:${ck}`,
      rule: 10,
      level: 'nhac',
      ky: ck,
      title: `Đi kiểm tra giá thực tế: ${name(ma)}`,
      detail: flagged.has(ma)
        ? 'Vật tư có giá mua vượt ngưỡng. Xuất template T08 để nhân sự đi hỏi giá.'
        : `Nằm trong 3 vật tư chi nhiều nhất tháng ${kyLabel(ck)}. Xuất template T08 để nhân sự đi hỏi giá.`
    })
  }

  // 11. Thiếu dữ liệu định kỳ
  const tinh = ws.projectInfo?.tinh ?? ''
  if (day > th.ngayBangGia && !ws.library.get('SELECT id FROM bang_gia WHERE ky=? AND tinh=?', [ck, tinh]))
    out.push({ key: `W11:gia:${ck}`, rule: 11, level: 'nhac', ky: ck, title: `Chưa có bảng giá ${tinh} tháng ${kyLabel(ck)}`, detail: 'Import template T01 cho tháng này để so sánh giá mua.' })
  const lastCost = d.lo.filter((l) => ['T03', 'T04', 'T05'].includes(l.template)).map((l) => l.thoi_gian.slice(0, 10)).sort().at(-1)
  const daysSince = lastCost ? Math.floor((Date.parse(t) - Date.parse(lastCost)) / 864e5) : Infinity
  if (daysSince > th.ngayKhongFile)
    out.push({ key: `W11:file:${t}`, rule: 11, level: 'nhac', ky: ck, title: 'Lâu chưa nhận file chi phí', detail: lastCost ? `Lần import T03/T04/T05 gần nhất: ${dmy(lastCost)}.` : 'Chưa import file chi phí nào.' })
  if (day >= 25 && !d.kk.some((k) => k.ky === ck))
    out.push({ key: `W11:kk:${ck}`, rule: 11, level: 'nhac', ky: ck, title: `Chưa có kiểm kê tháng ${kyLabel(ck)}`, detail: 'Xuất template T07 cho tài chính công trường.' })

  // 12. Chưa khóa kỳ trước
  const prev = addMonths(ck, -1)
  const locked = lockedMonths(ws.project)
  const hasPrevData = ents.some((e) => e.ngay.startsWith(prev))
  if (day > th.ngayKhoaKy && hasPrevData && !locked.has(prev))
    out.push({ key: `W12:${prev}`, rule: 12, level: 'nhac', ky: prev, title: `Chưa quyết toán tháng ${kyLabel(prev)}`, detail: 'Vào Quyết toán tháng để rà danh sách việc và khóa kỳ.' })

  // Ghép trạng thái xử lý
  const st = new Map(
    ws
      .requireProject()
      .all<{ khoa: string; trang_thai: WarnStatus; ghi_chu: string }>('SELECT khoa, trang_thai, ghi_chu FROM canh_bao_xu_ly')
      .map((r) => [r.khoa, r])
  )
  const order = { cao: 0, tb: 1, nhac: 2 }
  return out
    .map((w) => ({ ...w, status: st.get(w.key)?.trang_thai ?? 'moi', note: st.get(w.key)?.ghi_chu ?? '' }))
    .sort((a, b) => order[a.level] - order[b.level] || b.ky.localeCompare(a.ky) || a.rule - b.rule)
}

// ---------------- Tổng quan ----------------

export function dashboard(ws: Workspace, ky: string): Dashboard {
  const d = loadData(ws.requireProject())
  const ents = entries(d)
  const end = lastDayOfMonth(ky)
  const start = `${ky}-01`
  const luyKe = sum(ents.filter((e) => e.ngay <= end).map((e) => e.soTien))
  const dauKy = sum(ents.filter((e) => e.ngay < start).map((e) => e.soTien))
  const phatSinh = luyKe - dauKy
  const months = projectMonths(ws, d)
  const shown = months.filter((m) => m <= ky)
  const theoThang = shown.map((mo) => {
    const e = ents.filter((x) => x.ngay.startsWith(mo))
    return {
      thang: mo,
      vatTu: sum(e.filter((x) => x.nhom === 'Vật tư').map((x) => x.soTien)),
      boiDuong: sum(e.filter((x) => x.nhom === 'Bồi dưỡng nhân công').map((x) => x.soTien)),
      khac: sum(e.filter((x) => x.nhom !== 'Vật tư' && x.nhom !== 'Bồi dưỡng nhân công').map((x) => x.soTien))
    }
  })
  const groups = new Map<string, number>()
  for (const e of ents.filter((x) => x.ngay <= end)) groups.set(e.nhom, (groups.get(e.nhom) ?? 0) + e.soTien)
  const theoNhom = [...groups.entries()].map(([nhom, soTien]) => ({ nhom, soTien })).sort((a, b) => b.soTien - a.soTien)

  const dtHm = new Map<string, number>()
  for (const x of d.dtvt) dtHm.set(x.ma_hm, (dtHm.get(x.ma_hm) ?? 0) + x.kl * x.don_gia)
  for (const x of d.dtcp) dtHm.set(x.ma_hm, (dtHm.get(x.ma_hm) ?? 0) + x.so_tien)
  const theoHangMuc = d.hm.map((h) => {
    const duToan = dtHm.get(h.ma) ?? 0
    const thucTe = sum(ents.filter((e) => e.maHm === h.ma && e.ngay <= end).map((e) => e.soTien))
    return { ma: h.ma, ten: h.ten, duToan, thucTe, pct: duToan ? (thucTe / duToan) * 100 : 0 }
  })
  const noHm = sum(ents.filter((e) => !e.maHm && e.ngay <= end).map((e) => e.soTien))
  if (noHm) theoHangMuc.push({ ma: '—', ten: 'Chi phí chung, không gắn hạng mục', duToan: 0, thucTe: noHm, pct: 0 })

  const inv = inventory(ws, d, ky)
  const giaTriTon = sum(inv.map((i) => i.giaTriTon))
  const chiVatTu = sum(ents.filter((e) => e.nhom === 'Vật tư' && e.ngay <= end).map((e) => e.soTien))
  const adv = advances(d)
  const ws_ = warnings(ws, d).filter((w) => w.status === 'moi')
  return {
    ky,
    duToan: duToanTotal(d),
    luyKe,
    dauKy,
    phatSinh,
    cuoiKy: luyKe,
    giaTriTon,
    chiVatTu,
    daDungVatTu: chiVatTu - giaTriTon,
    tamUngChuaQT: sum(adv.people.map((p) => Math.max(0, p.soDu))),
    canhBao: {
      cao: ws_.filter((w) => w.level === 'cao').length,
      tb: ws_.filter((w) => w.level === 'tb').length,
      nhac: ws_.filter((w) => w.level === 'nhac').length
    },
    theoThang,
    theoNhom,
    theoHangMuc,
    topCanhBao: ws_.slice(0, 5),
    months
  }
}

// ---------------- Kỳ ----------------

export function periods(ws: Workspace): PeriodInfo[] {
  const p = ws.requireProject()
  const d = loadData(p)
  const ents = entries(d)
  const locked = lockedMonths(p)
  const ws_ = warnings(ws, d)
  const months = projectMonths(ws, d)
  return months
    .map((mo, i) => {
      const phatSinh = sum(ents.filter((e) => e.ngay.startsWith(mo)).map((e) => e.soTien))
      const hasCost = ents.some((e) => e.ngay.startsWith(mo))
      const hasKk = d.kk.some((k) => k.ky === mo) || !d.mua.some((m) => m.ngay.slice(0, 7) <= mo)
      const openHigh = ws_.filter((w) => w.ky === mo && w.level === 'cao' && w.status === 'moi').length
      const prevLocked = months.slice(0, i).every((m) => locked.has(m))
      return {
        thang: mo,
        trangThai: (locked.has(mo) ? 'khoa' : 'mo') as 'mo' | 'khoa',
        phatSinh,
        checklist: [
          { label: 'Đã import chi phí trong tháng (T03/T04/T05)', ok: hasCost },
          { label: 'Có kiểm kê tồn cuối tháng (T07)', ok: hasKk },
          { label: openHigh ? `Còn ${openHigh} cảnh báo mức Cao chưa xử lý` : 'Không còn cảnh báo mức Cao chưa xử lý', ok: openHigh === 0 },
          { label: 'Các tháng trước đã khóa', ok: prevLocked },
          { label: 'Tháng đã kết thúc', ok: mo < currentKy() }
        ]
      }
    })
    .reverse()
}

export function closePeriod(ws: Workspace, ky: string) {
  const info = periods(ws).find((x) => x.thang === ky)
  if (!info) throw new Error('Không có kỳ này.')
  if (info.trangThai === 'khoa') throw new Error('Kỳ đã khóa.')
  const fail = info.checklist.filter((c) => !c.ok)
  if (fail.length) throw new Error('Chưa khóa được: ' + fail.map((f) => f.label.toLowerCase()).join('; ') + '.')
  const dash = dashboard(ws, ky)
  const p = ws.requireProject()
  p.tx(() =>
    p.run('INSERT OR REPLACE INTO ky VALUES (?,?,?,?)', [
      ky,
      'khoa',
      JSON.stringify({ dauKy: dash.dauKy, phatSinh: dash.phatSinh, cuoiKy: dash.cuoiKy, giaTriTon: dash.giaTriTon }),
      new Date().toISOString()
    ])
  )
}
