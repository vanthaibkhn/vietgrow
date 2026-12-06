/** Tiện ích chung: chuẩn hóa ngày, số, tên. Ngày lưu dạng ISO yyyy-mm-dd, kỳ dạng yyyy-mm. */

export const pad = (n: number) => String(n).padStart(2, '0')

export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const monthOf = (iso: string) => iso.slice(0, 7)

export function addMonths(ky: string, n: number): string {
  const [y, m] = ky.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function monthRange(from: string, to: string): string[] {
  const out: string[] = []
  let k = from
  let guard = 0
  while (k <= to && guard++ < 240) {
    out.push(k)
    k = addMonths(k, 1)
  }
  return out
}

export const kyLabel = (ky: string) => `${ky.slice(5, 7)}/${ky.slice(0, 4)}`

export const lastDayOfMonth = (ky: string) => {
  const [y, m] = ky.split('-').map(Number)
  return `${ky}-${pad(new Date(y, m, 0).getDate())}`
}

function excelSerialToDate(n: number): Date {
  const ms = Math.round((n - 25569) * 86400 * 1000)
  const d = new Date(ms)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

/** Nhận Date của ExcelJS (UTC), số serial Excel, hoặc chuỗi dd/mm/yyyy. Trả về yyyy-mm-dd hoặc null. */
export function parseDate(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'number') return isoDate(excelSerialToDate(v))
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
    const dt = new Date(y, mo - 1, d)
    if (dt.getMonth() !== mo - 1) return null
    return `${y}-${pad(mo)}-${pad(d)}`
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return s
  return null
}

/** Nhận mm/yyyy, yyyy-mm hoặc ngày. Trả về yyyy-mm. */
export function parseMonth(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date || typeof v === 'number') {
    const d = parseDate(v)
    return d ? d.slice(0, 7) : null
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})[/.-](\d{4})$/)
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${pad(Number(m[1]))}`
  m = s.match(/^(\d{4})-(\d{1,2})$/)
  if (m) return `${m[1]}-${pad(Number(m[2]))}`
  const d = parseDate(s)
  return d ? d.slice(0, 7) : null
}

/** Số kiểu Việt (1.234.567,5) hoặc kiểu Anh (1,234,567.5). */
export function parseNumber(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return isFinite(v) ? v : null
  let s = String(v).trim().replace(/\s|đ|vnđ|vnd/gi, '')
  if (!s) return null
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '')
  else s = s.replace(',', '.')
  const n = Number(s)
  return isFinite(n) ? n : null
}

/** Chuẩn hóa tên để so khớp: bỏ dấu, thường, gộp khoảng trắng. */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export const fmtMoney = (n: number) => Math.round(n).toLocaleString('vi-VN')

export function slug(s: string): string {
  return normalizeName(s).replace(/\s+/g, '-').slice(0, 40)
}

/** Giá trị ô ExcelJS → giá trị thô (lấy kết quả công thức, text của rich text, link). */
export function cellValue(v: unknown): unknown {
  if (v == null) return null
  if (typeof v === 'object' && !(v instanceof Date)) {
    const o = v as Record<string, unknown>
    if ('result' in o) return cellValue(o.result)
    if ('formula' in o || 'sharedFormula' in o) return null
    if ('richText' in o) return (o.richText as { text: string }[]).map((t) => t.text).join('')
    if ('text' in o) return o.text
    if ('error' in o) return null
  }
  if (typeof v === 'string') return v.trim()
  return v
}
