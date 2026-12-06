import fs from 'fs'
import path from 'path'
import ExcelJS from 'exceljs'
import { Workspace } from './workspace'
import { TEMPLATES, templateByCode } from '../../shared/templates'
import type { AppState, ImportBatch, Thresholds, WarnStatus } from '../../shared/types'
import { writeTemplate } from './excel-templates'
import { getLists, materials, DEFAULT_COST_TYPES } from './catalog'
import { previewImport, commitImport, undoImport, localPrice } from './importer'
import { advances, closePeriod, currentKy, dashboard, inventory, loadData, periods, today, warnings } from './calc'
import { kyLabel, sum } from './util'
import { createDemo } from './demo'

/** Lớp dịch vụ: mỗi phương thức public là một lệnh giao diện gọi được qua IPC. */
export class Service {
  ws: Workspace

  constructor(root: string) {
    this.ws = new Workspace(root)
  }

  async init() {
    await this.ws.init()
    const lib = this.ws.library
    if (!lib.get('SELECT ten FROM loai_chi_phi LIMIT 1')) {
      lib.tx(() => DEFAULT_COST_TYPES.forEach((t) => lib.run('INSERT OR IGNORE INTO loai_chi_phi VALUES (?)', [t])))
    }
    const projects = this.ws.listProjects()
    if (projects.length) await this.ws.openProject(projects[0].ma)
  }

  state(): AppState {
    return { root: this.ws.root, projects: this.ws.listProjects(), current: this.ws.projectInfo, today: today() }
  }

  async openProject(ma: string) {
    await this.ws.openProject(ma)
    return this.state()
  }

  async createProject(p: { ma: string; ten: string; tinh: string; ngayBatDau: string }) {
    const info = await this.ws.createProject(p)
    await this.ws.openProject(info.ma)
    return this.state()
  }

  async createDemo() {
    const ma = await createDemo(this)
    await this.ws.openProject(ma)
    return this.state()
  }

  dashboard(ky?: string) {
    return dashboard(this.ws, ky || currentKy())
  }

  warnings() {
    return warnings(this.ws, loadData(this.ws.requireProject()))
  }

  setWarningStatus(key: string, status: WarnStatus, note: string) {
    const p = this.ws.requireProject()
    p.tx(() => p.run('INSERT OR REPLACE INTO canh_bao_xu_ly VALUES (?,?,?,?)', [key, status, note, new Date().toISOString()]))
    return true
  }

  // ---------- Template ----------
  templates() {
    return TEMPLATES.map((t) => ({
      code: t.code,
      name: t.name,
      scope: t.scope,
      owner: t.owner,
      description: t.description,
      columns: t.sheets.flatMap((s) => s.columns.map((c) => ({ sheet: s.name, header: c.header, required: !!c.required, hint: c.hint })))
    }))
  }

  async exportTemplates(codes: string[]): Promise<string> {
    const stamp = today().replace(/-/g, '')
    const info = this.ws.projectInfo
    const dir = info ? path.join(info.folder, 'template', stamp) : path.join(this.ws.libraryDir, 'template', stamp)
    fs.mkdirSync(dir, { recursive: true })
    const lists = getLists(this.ws)
    const d = this.ws.project ? loadData(this.ws.project) : null
    for (const code of codes) {
      const def = templateByCode(code)
      if (!def) continue
      if (def.scope === 'project' && !info) throw new Error('Mở một dự án trước khi xuất template dự án.')
      const prefill: Record<string, Record<string, unknown>[]> = {}
      if (code === 'T07' && d) {
        const inv = inventory(this.ws, d, currentKy())
        prefill.DU_LIEU = inv.filter((r) => r.muaLuyKe > 0).map((r) => ({ ky: currentKy(), ma_vt: r.ma, ten_vt: r.ten, dvt: r.dvt }))
      }
      if (code === 'T08' && d) {
        const w = warnings(this.ws, d).filter((x) => [1, 2, 10].includes(x.rule) && x.status === 'moi')
        const mats = new Map(materials(this.ws).map((m) => [m.ma, m]))
        const codesToCheck = new Set<string>()
        for (const x of w) {
          if (x.rule === 10) codesToCheck.add(x.key.split(':')[1])
          else {
            const id = Number(x.key.split(':')[1])
            const m = d.mua.find((y) => y.id === id)
            if (m) codesToCheck.add(m.ma_vt)
          }
        }
        prefill.DU_LIEU = [...codesToCheck].map((ma) => ({ tinh: info?.tinh, ma_vt: ma, ten_vt: mats.get(ma)?.ten ?? '' }))
      }
      const file = path.join(dir, `${def.scope === 'library' ? 'THU-VIEN' : info!.ma}_${code}_${stamp}.xlsx`)
      await writeTemplate(def, { projectCode: info?.ma ?? '', projectName: info?.ten ?? '', lists, prefill, ky: currentKy() }, file)
    }
    return dir
  }

  // ---------- Import ----------
  previewImport(file: string) {
    return previewImport(this.ws, file)
  }
  async commitImport(token: string, mapping: Record<string, string>) {
    const r = await commitImport(this.ws, token, mapping)
    return r
  }
  importLog(): ImportBatch[] {
    const map = (scope: string) => (r: Record<string, unknown>): ImportBatch => ({
      id: Number(r.id),
      thoiGian: String(r.thoi_gian),
      template: String(r.template),
      file: String(r.file),
      nguoiLap: String(r.nguoi_lap ?? ''),
      soDong: Number(r.so_dong),
      tongTien: Number(r.tong_tien),
      trangThai: `${scope}:${r.trang_thai}`
    })
    const lib = this.ws.library.all('SELECT * FROM lo_import ORDER BY id DESC').map(map('library'))
    const prj = this.ws.project ? this.ws.project.all('SELECT * FROM lo_import ORDER BY id DESC').map(map('project')) : []
    return [...prj, ...lib].sort((a, b) => b.thoiGian.localeCompare(a.thoiGian))
  }
  undoImport(scope: 'library' | 'project', id: number) {
    undoImport(this.ws, scope, id)
    return true
  }

  // ---------- Sổ ----------
  ledger(kind: 'mua' | 'khac' | 'boiduong' | 'kiemke' | 'khaosat') {
    const p = this.ws.requireProject()
    const hm = new Map(p.all<{ ma: string; ten: string }>('SELECT ma, ten FROM hang_muc').map((r) => [r.ma, r.ten]))
    if (kind === 'mua') {
      const dt = new Map(p.all<{ ma_vt: string; don_gia: number }>('SELECT ma_vt, don_gia FROM du_toan_vat_tu').map((r) => [r.ma_vt, r.don_gia]))
      return p.all<Record<string, unknown>>('SELECT * FROM mua_vat_tu ORDER BY ngay DESC, id DESC').map((r) => ({
        ...r,
        ten_hm: hm.get(String(r.ma_hm)) ?? '',
        gia_dia_phuong: r.ma_vt ? localPrice(this.ws, String(r.ngay).slice(0, 7), String(r.tinh), String(r.ma_vt)) : null,
        gia_du_toan: dt.get(String(r.ma_vt)) ?? null
      }))
    }
    const table = { khac: 'chi_phi_khac', boiduong: 'boi_duong', kiemke: 'kiem_ke', khaosat: 'khao_sat_gia' }[kind]
    const order = kind === 'kiemke' ? 'ky DESC, ma_vt' : 'ngay DESC, id DESC'
    return p.all<Record<string, unknown>>(`SELECT * FROM ${table} ORDER BY ${order}`).map((r) => ({ ...r, ten_hm: hm.get(String(r.ma_hm)) ?? '' }))
  }

  inventory(ky?: string) {
    return inventory(this.ws, loadData(this.ws.requireProject()), ky || currentKy())
  }

  advances() {
    return advances(loadData(this.ws.requireProject()))
  }

  estimate() {
    const p = this.ws.requireProject()
    const d = loadData(p)
    return d.hm.map((h) => {
      const vt = d.dtvt.filter((x) => x.ma_hm === h.ma)
      const cp = d.dtcp.filter((x) => x.ma_hm === h.ma)
      return {
        ma: h.ma,
        ten: h.ten,
        vatTu: vt.map((x) => {
          const mua = d.mua.filter((m) => m.ma_vt === x.ma_vt && m.ma_hm === h.ma)
          return {
            maVt: x.ma_vt ?? '',
            ten: x.ten_vt,
            dvt: x.dvt,
            kl: x.kl,
            donGia: x.don_gia,
            thanhTien: x.kl * x.don_gia,
            klMua: sum(mua.map((m) => m.so_luong)),
            tienMua: sum(mua.map((m) => m.thanh_tien))
          }
        }),
        chiPhi: cp.map((x) => ({ loai: x.loai, soTien: x.so_tien })),
        tong: sum(vt.map((x) => x.kl * x.don_gia)) + sum(cp.map((x) => x.so_tien))
      }
    })
  }

  prices() {
    const lib = this.ws.library
    const rows = lib.all<{ ky: string; tinh: string; ma_vt: string; ten_vt: string; dvt: string; don_gia: number; nguon: string }>(
      'SELECT ky, tinh, ma_vt, ten_vt, dvt, don_gia, nguon FROM bang_gia ORDER BY ky DESC, tinh, ma_vt'
    )
    const d = this.ws.project ? loadData(this.ws.project) : null
    return rows.map((r) => {
      const mua = d ? d.mua.filter((m) => m.ma_vt === r.ma_vt && m.tinh === r.tinh && m.ngay.startsWith(r.ky)) : []
      const ks = d ? d.ks.filter((k) => k.ma_vt === r.ma_vt && k.tinh === r.tinh && k.ngay.startsWith(r.ky)) : []
      const qty = sum(mua.map((m) => m.so_luong))
      return {
        ...r,
        giaMuaBQ: qty ? sum(mua.map((m) => m.thanh_tien)) / qty : null,
        giaKhaoSat: ks.length ? sum(ks.map((k) => k.don_gia)) / ks.length : null
      }
    })
  }

  periods() {
    return periods(this.ws)
  }
  closePeriod(ky: string) {
    closePeriod(this.ws, ky)
    return true
  }

  catalog() {
    const lib = this.ws.library
    return {
      materials: materials(this.ws),
      staff: lib.all<{ ten: string; vai_tro: string }>('SELECT ten, vai_tro FROM nhan_su ORDER BY ten'),
      costTypes: lib.all<{ ten: string }>('SELECT ten FROM loai_chi_phi ORDER BY ten').map((r) => r.ten),
      provinces: lib.all<{ ten: string }>('SELECT ten FROM tinh_tp ORDER BY ten').map((r) => r.ten),
      suppliers: lib.all<{ ten: string }>('SELECT ten FROM nha_cung_cap ORDER BY ten').map((r) => r.ten),
      thresholds: this.ws.project ? this.ws.thresholds() : null
    }
  }

  setThresholds(t: Thresholds) {
    this.ws.setThresholds(t)
    return true
  }

  backup() {
    return this.ws.backup()
  }

  async exportReport(ky?: string): Promise<string> {
    const k = ky || currentKy()
    const info = this.ws.projectInfo
    if (!info) throw new Error('Chưa mở dự án.')
    const dash = this.dashboard(k)
    const inv = this.inventory(k)
    const adv = this.advances()
    const warns = this.warnings()
    const wb = new ExcelJS.Workbook()
    const money = '#,##0'
    const head = (ws: ExcelJS.Worksheet, cols: { h: string; w: number }[]) => {
      ws.columns = cols.map((c) => ({ header: c.h, width: c.w }))
      ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
      ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF13233F' } }
      ws.views = [{ state: 'frozen', ySplit: 1 }]
    }
    const s1 = wb.addWorksheet('Tong hop')
    s1.getColumn(1).width = 34
    s1.getColumn(2).width = 20
    s1.addRow([`Báo cáo chi phí dự án ${info.ma} – ${info.ten}`]).font = { bold: true, size: 14 }
    s1.addRow([`Kỳ ${kyLabel(k)}, xuất ngày ${today()}`])
    s1.addRow([])
    for (const [l, v] of [
      ['Dự toán', dash.duToan],
      ['Đầu kỳ', dash.dauKy],
      ['Phát sinh trong kỳ', dash.phatSinh],
      ['Lũy kế đến cuối kỳ', dash.cuoiKy],
      ['Còn lại so với dự toán', dash.duToan - dash.cuoiKy],
      ['Chi vật tư lũy kế', dash.chiVatTu],
      ['Giá trị vật tư tồn', dash.giaTriTon],
      ['Giá trị vật tư đã dùng', dash.daDungVatTu],
      ['Tạm ứng chưa quyết toán', dash.tamUngChuaQT]
    ] as [string, number][]) {
      const r = s1.addRow([l, v])
      r.getCell(2).numFmt = money
    }
    const s2 = wb.addWorksheet('Theo hang muc')
    head(s2, [{ h: 'Mã HM', w: 10 }, { h: 'Hạng mục', w: 36 }, { h: 'Dự toán', w: 18 }, { h: 'Thực tế', w: 18 }, { h: '% thực hiện', w: 12 }])
    dash.theoHangMuc.forEach((h) => s2.addRow([h.ma, h.ten, h.duToan, h.thucTe, h.pct / 100]))
    s2.getColumn(3).numFmt = money
    s2.getColumn(4).numFmt = money
    s2.getColumn(5).numFmt = '0%'
    const s3 = wb.addWorksheet('Theo thang')
    head(s3, [{ h: 'Tháng', w: 10 }, { h: 'Vật tư', w: 18 }, { h: 'Bồi dưỡng', w: 18 }, { h: 'Chi phí khác', w: 18 }, { h: 'Tổng', w: 18 }])
    dash.theoThang.forEach((m) => s3.addRow([kyLabel(m.thang), m.vatTu, m.boiDuong, m.khac, m.vatTu + m.boiDuong + m.khac]))
    ;[2, 3, 4, 5].forEach((c) => (s3.getColumn(c).numFmt = money))
    const s4 = wb.addWorksheet('Ton kho')
    head(s4, [
      { h: 'Mã VT', w: 10 }, { h: 'Vật tư', w: 30 }, { h: 'ĐVT', w: 8 }, { h: 'KL dự toán', w: 12 }, { h: 'Mua lũy kế', w: 12 },
      { h: 'Dùng lũy kế', w: 12 }, { h: 'Tồn', w: 10 }, { h: 'Giá BQ', w: 12 }, { h: 'Giá trị tồn', w: 16 }, { h: 'Còn phải mua', w: 12 }
    ])
    inv.forEach((i) => s4.addRow([i.ma, i.ten, i.dvt, i.klDuToan, i.muaLuyKe, i.dungLuyKe, i.ton, i.giaBQ, i.giaTriTon, i.canMuaThem]))
    ;[4, 5, 6, 7, 8, 9, 10].forEach((c) => (s4.getColumn(c).numFmt = '#,##0.##'))
    const s5 = wb.addWorksheet('Tam ung')
    head(s5, [{ h: 'Mã TU', w: 10 }, { h: 'Người nhận', w: 22 }, { h: 'Ngày', w: 12 }, { h: 'Số tiền', w: 16 }, { h: 'Đã chi', w: 16 }, { h: 'Hoàn ứng', w: 16 }, { h: 'Còn lại', w: 16 }, { h: 'Hạn', w: 12 }])
    adv.rows.forEach((r) => s5.addRow([r.maTu, r.nguoi, r.ngay, r.soTien, r.daChi, r.hoanUng, r.conLai, r.han]))
    ;[4, 5, 6, 7].forEach((c) => (s5.getColumn(c).numFmt = money))
    const s6 = wb.addWorksheet('Canh bao')
    head(s6, [{ h: 'Mức', w: 10 }, { h: 'Kỳ', w: 10 }, { h: 'Cảnh báo', w: 44 }, { h: 'Chi tiết', w: 90 }, { h: 'Trạng thái', w: 14 }, { h: 'Ghi chú', w: 30 }])
    const lv = { cao: 'Cao', tb: 'Trung bình', nhac: 'Nhắc việc' }
    const stt = { moi: 'Mới', da_kiem_tra: 'Đã kiểm tra', bo_qua: 'Bỏ qua' }
    warns.forEach((w) => s6.addRow([lv[w.level], kyLabel(w.ky), w.title, w.detail, stt[w.status], w.note ?? '']))
    const dir = path.join(info.folder, 'bao-cao')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `BaoCao_${info.ma}_${k}_${today().replace(/-/g, '')}.xlsx`)
    await wb.xlsx.writeFile(file)
    return file
  }
}
