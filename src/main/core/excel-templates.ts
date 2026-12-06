import ExcelJS from 'exceljs'
import { AI_PROMPT, TEMPLATE_VERSION, type ListName, type TemplateDef } from '../../shared/templates'

export { AI_PROMPT }

export interface ListItem {
  value: string
  label?: string
  extra?: string
}

export interface TemplateContext {
  projectCode: string
  projectName: string
  ky?: string
  lists: Partial<Record<ListName, ListItem[]>>
  prefill?: Record<string, Record<string, unknown>[]>
  nguoiLap?: string
  ngayLap?: string
}

const STATIC_LISTS: Partial<Record<ListName, ListItem[]>> = {
  loai_tu: [{ value: 'Tạm ứng' }, { value: 'Hoàn ứng' }],
  loai_du_toan: [{ value: 'Nhân công' }, { value: 'Máy' }, { value: 'Chung' }, { value: 'Khác' }]
}

const LIST_TITLES: Record<ListName, string> = {
  vat_tu: 'Mã vật tư',
  hang_muc: 'Mã hạng mục',
  nhan_su: 'Nhân sự',
  loai_chi_phi: 'Loại chi phí',
  tinh: 'Tỉnh/TP',
  ncc: 'Nhà cung cấp',
  ma_tu: 'Mã tạm ứng',
  loai_tu: 'Loại tạm ứng',
  loai_du_toan: 'Loại dự toán'
}

const colLetter = (n: number): string => {
  let s = ''
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF13233F' } }
const REQ_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E5A6B' } }
const DATA_ROWS = 300

const isoToExcelDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const kyToText = (ky: string) => `${ky.slice(5, 7)}/${ky.slice(0, 4)}`

export function buildTemplate(def: TemplateDef, ctx: TemplateContext): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Quản lý chi phí thi công'
  wb.created = new Date()

  // _THONG_TIN
  const info = wb.addWorksheet('_THONG_TIN', { properties: { tabColor: { argb: 'FF5CE1E6' } } })
  const infoRows: [string, string][] = [
    ['Mã template', def.code],
    ['Phiên bản', TEMPLATE_VERSION],
    ['Mã dự án', def.scope === 'library' ? 'THU-VIEN' : ctx.projectCode],
    ['Tên dự án', def.scope === 'library' ? 'Thư viện chung' : ctx.projectName],
    ['Kỳ (mm/yyyy)', ctx.ky ? kyToText(ctx.ky) : ''],
    ['Người lập', ctx.nguoiLap ?? ''],
    ['Ngày lập', ctx.ngayLap ?? '']
  ]
  infoRows.forEach(([k, v], i) => {
    const r = info.getRow(i + 1)
    r.getCell(1).value = k
    r.getCell(1).font = { bold: true }
    r.getCell(2).value = v
    r.getCell(2).numFmt = '@'
    if (i >= 4) r.getCell(2).protection = { locked: false }
  })
  info.getRow(9).getCell(1).value = `${def.code} – ${def.name}. ${def.description}`
  info.getRow(10).getCell(1).value = 'Không sửa các ô B1–B4. Điền Người lập, Ngày lập. Dữ liệu ghi ở sheet kế tiếp.'
  info.getColumn(1).width = 18
  info.getColumn(2).width = 34

  // Tính trước vị trí các danh sách trong DANH_MUC để tham chiếu
  const ranges: Partial<Record<ListName, string>> = {}
  const usedLists: ListName[] = []
  def.sheets.forEach((s) => s.columns.forEach((c) => c.list && !usedLists.includes(c.list) && usedLists.push(c.list)))
  const listItems = (ln: ListName) => ctx.lists[ln] ?? STATIC_LISTS[ln] ?? []
  const listCols: { ln: ListName; col: number; labeled: boolean }[] = []
  {
    let dc = 1
    for (const ln of usedLists) {
      const items = listItems(ln)
      const labeled = items.some((i) => i.label)
      listCols.push({ ln, col: dc, labeled })
      if (items.length) ranges[ln] = `DANH_MUC!$${colLetter(dc)}$2:$${colLetter(dc)}$${items.length + 1}`
      dc += labeled ? 3 : 2
    }
  }

  // Sheet dữ liệu
  for (const sd of def.sheets) {
    const ws = wb.addWorksheet(sd.name, { properties: { tabColor: { argb: 'FF2FD3A0' } } })
    sd.columns.forEach((c, i) => {
      const cell = ws.getRow(1).getCell(i + 1)
      cell.value = c.required ? `${c.header} *` : c.header
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      cell.fill = c.required ? REQ_FILL : HEADER_FILL
      cell.alignment = { vertical: 'middle', wrapText: true }
      if (c.hint) cell.note = c.hint
      const column = ws.getColumn(i + 1)
      column.width = c.width ?? 16
      if (c.type === 'number') column.numFmt = '#,##0.##'
      if (c.type === 'date') column.numFmt = 'dd/mm/yyyy'
      if (c.type === 'month' || c.type === 'text') column.numFmt = '@'
    })
    ws.getRow(1).height = 32
    ws.views = [{ state: 'frozen', ySplit: 1 }]

    const pre = ctx.prefill?.[sd.name] ?? []
    pre.forEach((rowVals, ri) => {
      const r = ws.getRow(ri + 2)
      sd.columns.forEach((c, ci) => {
        const v = rowVals[c.key]
        if (v == null || v === '' || c.formula) return
        const cell = r.getCell(ci + 1)
        if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) cell.value = isoToExcelDate(v)
        else if (c.type === 'month' && typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)) cell.value = kyToText(v)
        else cell.value = v as ExcelJS.CellValue
      })
    })

    sd.columns.forEach((c, ci) => {
      const L = colLetter(ci + 1)
      if (c.formula) {
        for (let r = 2; r <= DATA_ROWS + 1; r++) {
          const cell = ws.getRow(r).getCell(ci + 1)
          cell.value = { formula: c.formula(r) } as ExcelJS.CellFormulaValue
          cell.font = { color: { argb: 'FF6B7A99' } }
        }
      }
      const ref = c.list ? ranges[c.list] : undefined
      if (ref) {
        const strict = c.list === 'loai_tu' || c.list === 'loai_du_toan'
        ;(ws as unknown as { dataValidations: { add: (r: string, v: ExcelJS.DataValidation) => void } }).dataValidations.add(
          `${L}2:${L}${DATA_ROWS + 1}`,
          {
            type: 'list',
            allowBlank: true,
            formulae: [ref],
            showErrorMessage: true,
            errorStyle: strict ? 'stop' : 'warning',
            errorTitle: 'Giá trị ngoài danh mục',
            error: strict
              ? 'Chọn một giá trị trong danh sách.'
              : 'Giá trị này chưa có trong DANH_MUC. Phần mềm sẽ hỏi lại khi import.'
          }
        )
      }
      if (c.type === 'date') {
        ;(ws as unknown as { dataValidations: { add: (r: string, v: ExcelJS.DataValidation) => void } }).dataValidations.add(
          `${L}2:${L}${DATA_ROWS + 1}`,
          {
            type: 'date',
            operator: 'greaterThan',
            allowBlank: true,
            formulae: [new Date(Date.UTC(2000, 0, 1))],
            showErrorMessage: true,
            errorStyle: 'stop',
            error: 'Nhập ngày dạng dd/mm/yyyy.'
          }
        )
      }
    })
  }

  // DANH_MUC
  const dm = wb.addWorksheet('DANH_MUC', { properties: { tabColor: { argb: 'FF6B7A99' } } })
  for (const { ln, col: dc, labeled } of listCols) {
    const items = listItems(ln)
    const head = dm.getRow(1).getCell(dc)
    head.value = LIST_TITLES[ln]
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    head.fill = HEADER_FILL
    dm.getColumn(dc).width = 18
    if (labeled) {
      const h2 = dm.getRow(1).getCell(dc + 1)
      h2.value = 'Tên'
      h2.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      h2.fill = HEADER_FILL
      dm.getColumn(dc + 1).width = 30
    }
    items.forEach((it, i) => {
      dm.getRow(i + 2).getCell(dc).value = it.value
      if (it.label) dm.getRow(i + 2).getCell(dc + 1).value = it.label + (it.extra ? ` (${it.extra})` : '')
    })
  }
  dm.views = [{ state: 'frozen', ySplit: 1 }]

  // HUONG_DAN
  const hd = wb.addWorksheet('HUONG_DAN', { properties: { tabColor: { argb: 'FFFFB547' } } })
  hd.getColumn(1).width = 16
  hd.getColumn(2).width = 22
  hd.getColumn(3).width = 12
  hd.getColumn(4).width = 12
  hd.getColumn(5).width = 60
  let r = 1
  hd.getRow(r).getCell(1).value = `${def.code} – ${def.name}`
  hd.getRow(r).getCell(1).font = { bold: true, size: 14 }
  r += 1
  hd.getRow(r).getCell(1).value = `Người lập: ${def.owner}. ${def.description}`
  r += 2
  ;['Sheet', 'Cột', 'Bắt buộc', 'Kiểu', 'Hướng dẫn'].forEach((h, i) => {
    const c = hd.getRow(r).getCell(i + 1)
    c.value = h
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = HEADER_FILL
  })
  r++
  const typeLabel = { text: 'Chữ', number: 'Số', date: 'Ngày', month: 'Tháng' }
  for (const sd of def.sheets) {
    for (const c of sd.columns) {
      const row = hd.getRow(r++)
      row.getCell(1).value = sd.name
      row.getCell(2).value = c.header
      row.getCell(3).value = c.required ? 'Có' : ''
      row.getCell(4).value = typeLabel[c.type]
      row.getCell(5).value = c.formula ? 'Công thức tự tính, không gõ đè.' : c.hint
    }
  }
  r += 1
  hd.getRow(r).getCell(1).value = 'Câu lệnh mẫu cho AI'
  hd.getRow(r).getCell(1).font = { bold: true }
  r++
  AI_PROMPT.split('\n').forEach((line) => {
    hd.getRow(r++).getCell(1).value = line
  })
  r += 1
  hd.getRow(r).getCell(1).value = 'Tên file gửi về: <Mã dự án>_<Mã template>_<yyyymmdd>_<Người lập>.xlsx'

  wb.views = [{ x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, activeTab: 1, visibility: 'visible' }]
  return wb
}

export async function writeTemplate(def: TemplateDef, ctx: TemplateContext, file: string) {
  const wb = buildTemplate(def, ctx)
  const dm = wb.getWorksheet('DANH_MUC')
  if (dm) await dm.protect('', { selectLockedCells: true, selectUnlockedCells: true })
  await wb.xlsx.writeFile(file)
}
