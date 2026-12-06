import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import ExcelJS from 'exceljs'
import { TEMPLATE_VERSION, templateByCode, type ColumnDef, type TemplateDef } from '../../shared/templates'
import type { ImportCommitResult, ImportPreview, ImportRowResult } from '../../shared/types'
import type { Workspace } from './workspace'
import type { Store } from './db'
import { cellValue, normalizeName, parseDate, parseMonth, parseNumber, isoDate } from './util'
import { materialMap, nextMaterialCode, resolveMaterialByName, suggestMaterials } from './catalog'

interface Pending {
  preview: ImportPreview
  def: TemplateDef
  hash: string
}

const pending = new Map<string, Pending>()

const AMOUNT_KEY: Record<string, string | null> = {
  T01: null,
  T02: null,
  T03: 'thanh_tien',
  T04: 'so_tien',
  T05: 'so_tien',
  T06: 'so_tien',
  T07: null,
  T08: null
}

const headerText = (v: unknown) => String(cellValue(v) ?? '').replace(/\s*\*\s*$/, '').trim()

export function lockedMonths(store: Store | null): Set<string> {
  if (!store) return new Set()
  return new Set(store.all<{ thang: string }>("SELECT thang FROM ky WHERE trang_thai='khoa'").map((r) => r.thang))
}

export function localPrice(ws: Workspace, ky: string, tinh: string, maVt: string): number | null {
  const r = ws.library.get<{ don_gia: number }>(
    'SELECT don_gia FROM bang_gia WHERE ky=? AND tinh=? AND ma_vt=? ORDER BY id DESC LIMIT 1',
    [ky, tinh, maVt]
  )
  return r ? r.don_gia : null
}

export async function previewImport(ws: Workspace, file: string): Promise<ImportPreview> {
  const fileName = path.basename(file)
  const base: ImportPreview = {
    token: crypto.randomUUID(),
    file,
    fileName,
    template: '',
    templateName: '',
    projectCode: '',
    nguoiLap: '',
    fatal: [],
    rows: [],
    counts: { ok: 0, warn: 0, error: 0 },
    total: 0,
    unmapped: []
  }
  const buf = fs.readFileSync(file)
  const hash = crypto.createHash('sha1').update(buf).digest('hex')
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
  } catch {
    base.fatal.push('Không đọc được file. Kiểm tra file có đúng định dạng .xlsx không.')
    return base
  }
  const info = wb.getWorksheet('_THONG_TIN')
  if (!info) {
    base.fatal.push('Thiếu sheet _THONG_TIN. File không phải template chuẩn do phần mềm xuất.')
    return base
  }
  const iv = (r: number) => String(cellValue(info.getRow(r).getCell(2).value) ?? '').trim()
  const code = iv(1)
  const def = templateByCode(code)
  base.template = code
  base.projectCode = iv(3)
  base.nguoiLap = iv(6)
  if (!def) {
    base.fatal.push(`Mã template "${code}" không hợp lệ.`)
    return base
  }
  base.templateName = def.name
  if (iv(2) !== TEMPLATE_VERSION)
    base.fatal.push(`File dùng template phiên bản ${iv(2) || '?'}, phần mềm cần phiên bản ${TEMPLATE_VERSION}. Lấy template mới.`)
  if (def.scope === 'project') {
    if (!ws.projectInfo) base.fatal.push('Chưa mở dự án nào.')
    else if (base.projectCode !== ws.projectInfo.ma)
      base.fatal.push(`File thuộc dự án ${base.projectCode}, dự án đang mở là ${ws.projectInfo.ma}.`)
  }
  const target = def.scope === 'library' ? ws.library : ws.project
  if (target?.get('SELECT id FROM lo_import WHERE file_hash=? AND trang_thai=?', [hash, 'da_ghi']))
    base.fatal.push('File này đã được import trước đó.')
  for (const sd of def.sheets) {
    const sh = wb.getWorksheet(sd.name)
    if (!sh) {
      base.fatal.push(`Thiếu sheet ${sd.name}.`)
      continue
    }
    sd.columns.forEach((c, i) => {
      const h = headerText(sh.getRow(1).getCell(i + 1).value)
      if (h !== c.header) base.fatal.push(`Sheet ${sd.name}, cột ${i + 1}: cần "${c.header}", file ghi "${h || '(trống)'}".`)
    })
  }
  if (base.fatal.length) return base

  const ctx = new ValidationContext(ws, def, wb)
  for (const sd of def.sheets) {
    const sh = wb.getWorksheet(sd.name)!
    for (let r = 2; r <= sh.rowCount; r++) {
      const row = sh.getRow(r)
      const raw: Record<string, unknown> = {}
      let hasData = false
      sd.columns.forEach((c, i) => {
        const v = cellValue(row.getCell(i + 1).value)
        raw[c.key] = v
        if (!c.formula && v != null && v !== '') hasData = true
      })
      if (!hasData) continue
      base.rows.push(ctx.validate(sd.name, r, sd.columns, raw))
    }
  }
  ctx.finish(base)
  for (const row of base.rows) base.counts[row.status]++
  base.total = base.rows.reduce((s, r) => s + (Number(r.values.__amount) || 0), 0)
  if (!base.rows.length) base.fatal.push('File không có dòng dữ liệu nào.')
  pending.set(base.token, { preview: base, def, hash })
  return base
}

class ValidationContext {
  mats: ReturnType<typeof materialMap>
  staff: Set<string>
  costTypes: Set<string>
  provinces: Set<string>
  hangMuc: Set<string>
  tuExisting: Map<string, string>
  tuInFile = new Map<string, string>()
  locked: Set<string>
  unmapped = new Map<string, { ten: string; dvt: string; quyCach: string }>()
  today = isoDate(new Date())
  thresholds

  constructor(
    public ws: Workspace,
    public def: TemplateDef,
    wb: ExcelJS.Workbook
  ) {
    const lib = ws.library
    this.mats = materialMap(ws)
    this.staff = new Set(lib.all<{ ten: string }>('SELECT ten FROM nhan_su').map((r) => r.ten))
    this.costTypes = new Set(lib.all<{ ten: string }>('SELECT ten FROM loai_chi_phi').map((r) => r.ten))
    this.provinces = new Set(lib.all<{ ten: string }>('SELECT ten FROM tinh_tp').map((r) => r.ten))
    const p = ws.project
    this.hangMuc = new Set(p ? p.all<{ ma: string }>('SELECT ma FROM hang_muc').map((r) => r.ma) : [])
    this.tuExisting = new Map(
      p
        ? p
            .all<{ ma_tu: string; nguoi_nhan: string }>("SELECT ma_tu, nguoi_nhan FROM tam_ung WHERE loai='Tạm ứng'")
            .map((r) => [r.ma_tu, r.nguoi_nhan])
        : []
    )
    this.locked = lockedMonths(p)
    this.thresholds = p ? ws.thresholds() : null
    if (def.code === 'T02') {
      // Hạng mục khai báo trong chính file cũng hợp lệ
      const sh = wb.getWorksheet('HANG_MUC')
      sh?.eachRow((row, r) => {
        if (r > 1) {
          const v = String(cellValue(row.getCell(1).value) ?? '').trim()
          if (v) this.hangMuc.add(v)
        }
      })
    }
  }

  validate(sheet: string, rowNo: number, cols: ColumnDef[], raw: Record<string, unknown>): ImportRowResult {
    const errors: string[] = []
    const warns: string[] = []
    const v: Record<string, unknown> = {}
    for (const c of cols) {
      const x = raw[c.key]
      const empty = x == null || x === ''
      if (c.formula) {
        v[c.key] = parseNumber(x)
        continue
      }
      if (empty) {
        if (c.required) errors.push(`Thiếu "${c.header}".`)
        v[c.key] = c.type === 'number' ? null : ''
        continue
      }
      if (c.type === 'number') {
        const n = parseNumber(x)
        if (n == null) errors.push(`"${c.header}" không phải số: ${String(x)}.`)
        else if (n < 0) errors.push(`"${c.header}" không được âm.`)
        v[c.key] = n
      } else if (c.type === 'date') {
        const d = parseDate(x)
        if (!d) errors.push(`"${c.header}" sai định dạng ngày (cần dd/mm/yyyy): ${String(x)}.`)
        v[c.key] = d
      } else if (c.type === 'month') {
        const m = parseMonth(x)
        if (!m) errors.push(`"${c.header}" sai định dạng kỳ (cần mm/yyyy): ${String(x)}.`)
        v[c.key] = m
      } else v[c.key] = String(x).trim()
    }

    const code = this.def.code
    // Danh mục
    if (v.nguoi_mua || v.nguoi_chi || v.nguoi_kiem || v.nguoi || (v.nguoi_nhan && code === 'T06')) {
      const who = String(v.nguoi_mua || v.nguoi_chi || v.nguoi_kiem || v.nguoi || v.nguoi_nhan)
      if (!this.staff.has(who)) warns.push(`Nhân sự "${who}" chưa có trong danh mục, sẽ được thêm.`)
    }
    if (v.tinh && !this.provinces.has(String(v.tinh))) warns.push(`Tỉnh/TP "${v.tinh}" chưa có trong danh mục, sẽ được thêm.`)
    if (code === 'T04' && v.loai && !this.costTypes.has(String(v.loai)))
      warns.push(`Loại chi phí "${v.loai}" chưa có trong danh mục, sẽ được thêm.`)
    if (v.ma_hm && sheet !== 'HANG_MUC' && !this.hangMuc.has(String(v.ma_hm)))
      errors.push(`Mã hạng mục "${v.ma_hm}" không có trong dự toán.`)

    // Vật tư
    if ('ma_vt' in v && sheet !== 'HANG_MUC' && sheet !== 'CHI_PHI') {
      const ma = String(v.ma_vt ?? '')
      if (ma) {
        if (!this.mats.has(ma)) errors.push(`Mã vật tư "${ma}" không có trong danh mục.`)
      } else if (v.ten_vt) {
        const found = resolveMaterialByName(this.ws, String(v.ten_vt), String(v.quy_cach ?? ''))
        if (found) {
          v.ma_vt = found
          warns.push(`Tự ghép "${v.ten_vt}" với mã ${found}.`)
        } else {
          const key = normalizeName(String(v.ten_vt))
          this.unmapped.set(key, { ten: String(v.ten_vt), dvt: String(v.dvt ?? ''), quyCach: String(v.quy_cach ?? '') })
          v.__unmapped = key
          warns.push(`"${v.ten_vt}" chưa có mã vật tư, cần ghép mã trước khi ghi sổ.`)
        }
      }
    }

    // Kỳ đã khóa
    const date = (v.ngay as string) || ''
    const month = (v.ky as string) || (date ? date.slice(0, 7) : '')
    if (this.def.scope === 'project' && month && this.locked.has(month))
      errors.push(`Kỳ ${month.slice(5)}/${month.slice(0, 4)} đã khóa, không ghi thêm được.`)
    if (date && date > this.today) warns.push('Ngày nằm sau hôm nay.')

    // Theo template
    if (code === 'T03') {
      const sl = Number(v.so_luong) || 0
      const dg = Number(v.don_gia) || 0
      const tt = sl * dg
      if (v.thanh_tien != null && Math.abs(Number(v.thanh_tien) - tt) > 1)
        warns.push(`Thành tiền ${fmt(Number(v.thanh_tien))} lệch với SL × đơn giá = ${fmt(tt)}; phần mềm dùng ${fmt(tt)}.`)
      v.thanh_tien = tt
      v.__amount = tt
      const p = this.ws.project!
      if (v.so_phieu && p.get('SELECT id FROM mua_vat_tu WHERE so_phieu=? AND ten_vt=? AND so_luong=?', [v.so_phieu, v.ten_vt, sl] as never))
        errors.push(`Phiếu ${v.so_phieu} – ${v.ten_vt} đã có trong sổ.`)
      if (v.ma_vt && month && v.tinh && this.thresholds) {
        const g = localPrice(this.ws, month, String(v.tinh), String(v.ma_vt))
        if (g && dg > g * (1 + this.thresholds.giaDiaPhuongPct / 100))
          warns.push(`Đơn giá cao hơn giá địa phương (${fmt(g)}) ${(((dg - g) / g) * 100).toFixed(1)}%.`)
      }
    }
    if (code === 'T04' || code === 'T06') v.__amount = Number(v.so_tien) || 0
    if (code === 'T05') {
      if (v.so_tien == null) {
        if (v.so_cong != null && v.muc_cong != null) v.so_tien = Number(v.so_cong) * Number(v.muc_cong)
        else errors.push('Thiếu "Số tiền" (hoặc Số công và Mức/công).')
      }
      v.__amount = Number(v.so_tien) || 0
    }
    if (['T03', 'T04', 'T05'].includes(code)) {
      if (v.ma_tu && !this.tuExisting.has(String(v.ma_tu))) errors.push(`Mã tạm ứng "${v.ma_tu}" chưa có trong sổ tạm ứng.`)
      if (this.thresholds && Number(v.__amount) > this.thresholds.chungTuTren && !v.file_ct)
        warns.push('Khoản chi lớn nhưng chưa có file chứng từ.')
    }
    if (code === 'T06') {
      const ma = String(v.ma_tu ?? '')
      if (v.loai === 'Tạm ứng') {
        if (this.tuExisting.has(ma) || this.tuInFile.has(ma)) errors.push(`Mã tạm ứng ${ma} đã tồn tại.`)
        else this.tuInFile.set(ma, String(v.nguoi_nhan))
      } else if (v.loai === 'Hoàn ứng') {
        if (!this.tuExisting.has(ma) && !this.tuInFile.has(ma)) errors.push(`Hoàn ứng cho mã ${ma} nhưng chưa có tạm ứng gốc.`)
      } else if (v.loai) errors.push('Loại phải là "Tạm ứng" hoặc "Hoàn ứng".')
    }
    if (code === 'T02' && sheet === 'VAT_TU') {
      v.__amount = (Number(v.kl) || 0) * (Number(v.don_gia) || 0)
    }
    if (code === 'T02' && sheet === 'CHI_PHI') v.__amount = Number(v.so_tien) || 0
    if (code === 'T01' && v.ma_vt && v.ky && v.tinh) {
      if (localPrice(this.ws, String(v.ky), String(v.tinh), String(v.ma_vt)) != null)
        warns.push('Đã có giá kỳ này, giá mới sẽ thay thế.')
    }
    if (code === 'T07' && v.ma_vt && !this.mats.has(String(v.ma_vt))) errors.push('Mã vật tư không có trong danh mục.')
    if (String(v.ghi_chu ?? '').toUpperCase().includes('KIỂM TRA')) warns.push('Dòng có ghi chú "KIỂM TRA".')

    return {
      sheet,
      row: rowNo,
      status: errors.length ? 'error' : warns.length ? 'warn' : 'ok',
      messages: [...errors, ...warns],
      values: v
    }
  }

  finish(p: ImportPreview) {
    p.unmapped = [...this.unmapped.values()].map((u) => ({ ...u, suggestions: suggestMaterials(this.ws, u.ten) }))
    if (this.def.code === 'T02' && p.rows.length && this.ws.project?.get('SELECT id FROM du_toan_vat_tu LIMIT 1')) {
      const first = p.rows[0]
      first.messages.push('Dự án đã có dự toán: import file này sẽ thay thế toàn bộ dự toán cũ.')
      if (first.status === 'ok') first.status = 'warn'
    }
  }
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN')

/** mapping: tên chuẩn hóa → mã vật tư có sẵn, hoặc "__new__" để tạo mã mới. */
export async function commitImport(
  ws: Workspace,
  token: string,
  mapping: Record<string, string> = {}
): Promise<ImportCommitResult> {
  const pend = pending.get(token)
  if (!pend) throw new Error('Phiên xem trước đã hết hạn. Chọn lại file để import.')
  const { preview, def, hash } = pend
  if (preview.fatal.length) throw new Error(preview.fatal[0])
  const lib = ws.library
  const store = def.scope === 'library' ? lib : ws.requireProject()

  // Ghép mã vật tư
  const resolved = new Map<string, string>()
  const newMaterials: { ma: string; ten: string; quyCach: string; dvt: string }[] = []
  for (const u of preview.unmapped) {
    const key = normalizeName(u.ten)
    const choice = mapping[key]
    if (!choice) throw new Error(`Chưa ghép mã cho vật tư "${u.ten}".`)
    if (choice === '__new__') {
      const ma = nextMaterialCode(ws)
      lib.run('INSERT INTO vat_tu (ma, ten, quy_cach, dvt, nhom) VALUES (?,?,?,?,?)', [ma, u.ten, u.quyCach, u.dvt, 'Khác'])
      newMaterials.push({ ma, ...u })
      resolved.set(key, ma)
    } else resolved.set(key, choice)
    lib.run('INSERT OR REPLACE INTO vat_tu_ten_khac VALUES (?,?)', [key, resolved.get(key)!])
  }

  const good = preview.rows.filter((r) => r.status !== 'error')
  for (const r of good) {
    const k = r.values.__unmapped as string | undefined
    if (k) r.values.ma_vt = resolved.get(k)
  }

  // Danh mục mới
  for (const r of good) {
    const v = r.values
    for (const who of [v.nguoi_mua, v.nguoi_chi, v.nguoi_kiem, v.nguoi, def.code === 'T06' ? v.nguoi_nhan : null])
      if (who) lib.run('INSERT OR IGNORE INTO nhan_su (ten, vai_tro) VALUES (?,?)', [String(who), ''])
    if (v.tinh) lib.run('INSERT OR IGNORE INTO tinh_tp VALUES (?)', [String(v.tinh)])
    if (v.ncc) lib.run('INSERT OR IGNORE INTO nha_cung_cap VALUES (?)', [String(v.ncc)])
    if (def.code === 'T04' && v.loai) lib.run('INSERT OR IGNORE INTO loai_chi_phi VALUES (?)', [String(v.loai)])
  }
  lib.save()

  const tong = good.reduce((s, r) => s + (Number(r.values.__amount) || 0), 0)
  const now = new Date().toISOString()
  const loId = store.tx(() => {
    store.run(
      'INSERT INTO lo_import (thoi_gian, template, file, file_hash, nguoi_lap, so_dong, tong_tien, trang_thai) VALUES (?,?,?,?,?,?,?,?)',
      [now, def.code, preview.fileName, hash, preview.nguoiLap, good.length, tong, 'da_ghi']
    )
    const lo = store.lastId()
    if (def.code === 'T02') {
      store.run('DELETE FROM hang_muc')
      store.run('DELETE FROM du_toan_vat_tu')
      store.run('DELETE FROM du_toan_chi_phi')
    }
    for (const r of good) insertRow(store, def.code, r, lo)
    return lo
  })
  if (def.scope === 'library') lib.save()

  // Lưu bản sao file đã import
  const month = new Date().toISOString().slice(0, 7)
  const destDir =
    def.scope === 'library'
      ? path.join(ws.libraryDir, 'da-import', month)
      : path.join(ws.projectInfo!.folder, 'da-import', month)
  fs.mkdirSync(destDir, { recursive: true })
  try {
    fs.copyFileSync(preview.file, path.join(destDir, `${loId}_${preview.fileName}`))
  } catch {
    /* file nguồn có thể đã bị xóa; không chặn ghi sổ */
  }

  let errorFile: string | undefined
  const bad = preview.rows.filter((r) => r.status === 'error')
  if (bad.length) errorFile = await writeErrorFile(def, bad, destDir, preview.fileName)
  pending.delete(token)
  return { loId, inserted: good.length, skipped: bad.length, errorFile }
}

function insertRow(s: Store, code: string, r: ImportRowResult, lo: number) {
  const v = r.values as Record<string, never>
  const n = (x: unknown) => (x == null || x === '' ? null : x) as never
  switch (code) {
    case 'T01':
      s.run('DELETE FROM bang_gia WHERE ky=? AND tinh=? AND ma_vt=?', [v.ky, v.tinh, v.ma_vt])
      s.run('INSERT INTO bang_gia (ky, tinh, ma_vt, ten_vt, dvt, don_gia, nguon, ghi_chu, lo_import) VALUES (?,?,?,?,?,?,?,?,?)', [
        v.ky, v.tinh, v.ma_vt, v.ten_vt, v.dvt, v.don_gia, v.nguon, n(v.ghi_chu), lo as never
      ])
      break
    case 'T02':
      if (r.sheet === 'HANG_MUC')
        s.run('INSERT OR REPLACE INTO hang_muc (ma, ten, ma_cha, lo_import) VALUES (?,?,?,?)', [v.ma_hm, v.ten_hm, n(v.ma_cha), lo as never])
      else if (r.sheet === 'VAT_TU')
        s.run('INSERT INTO du_toan_vat_tu (ma_hm, ma_vt, ten_vt, quy_cach, dvt, kl, don_gia, lo_import) VALUES (?,?,?,?,?,?,?,?)', [
          v.ma_hm, n(v.ma_vt), v.ten_vt, n(v.quy_cach), v.dvt, v.kl, v.don_gia, lo as never
        ])
      else s.run('INSERT INTO du_toan_chi_phi (ma_hm, loai, so_tien, lo_import) VALUES (?,?,?,?)', [v.ma_hm, v.loai, v.so_tien, lo as never])
      break
    case 'T03':
      s.run(
        `INSERT INTO mua_vat_tu (so_phieu, ngay, nguoi_mua, ncc, tinh, ma_hm, ma_vt, ten_vt, dvt, so_luong, don_gia, thanh_tien,
         so_hd, ma_tu, file_ct, ghi_chu, lo_import) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [v.so_phieu, v.ngay, v.nguoi_mua, v.ncc, v.tinh, v.ma_hm, n(v.ma_vt), v.ten_vt, v.dvt, v.so_luong, v.don_gia, v.thanh_tien,
          n(v.so_hd), n(v.ma_tu), n(v.file_ct), n(v.ghi_chu), lo as never]
      )
      break
    case 'T04':
      s.run(
        `INSERT INTO chi_phi_khac (ngay, loai, noi_dung, nguoi_chi, so_tien, ma_hm, ma_tu, so_ct, file_ct, ghi_chu, lo_import)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [v.ngay, v.loai, v.noi_dung, v.nguoi_chi, v.so_tien, n(v.ma_hm), n(v.ma_tu), n(v.so_ct), n(v.file_ct), n(v.ghi_chu), lo as never]
      )
      break
    case 'T05':
      s.run(
        `INSERT INTO boi_duong (ngay, nguoi_nhan, ma_hm, so_cong, muc_cong, so_tien, ly_do, ma_tu, file_ct, lo_import)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [v.ngay, v.nguoi_nhan, n(v.ma_hm), n(v.so_cong), n(v.muc_cong), v.so_tien, v.ly_do, n(v.ma_tu), n(v.file_ct), lo as never]
      )
      break
    case 'T06':
      s.run(
        `INSERT INTO tam_ung (ma_tu, ngay, loai, nguoi_nhan, so_tien, muc_dich, han_qt, file_ct, lo_import) VALUES (?,?,?,?,?,?,?,?,?)`,
        [v.ma_tu, v.ngay, v.loai, v.nguoi_nhan, v.so_tien, n(v.muc_dich), n(v.han_qt), n(v.file_ct), lo as never]
      )
      break
    case 'T07':
      s.run('DELETE FROM kiem_ke WHERE ky=? AND ma_vt=?', [v.ky, v.ma_vt])
      s.run('INSERT INTO kiem_ke (ky, ngay, nguoi_kiem, ma_vt, so_luong, ghi_chu, lo_import) VALUES (?,?,?,?,?,?,?)', [
        v.ky, v.ngay, v.nguoi_kiem, v.ma_vt, v.so_luong, n(v.ghi_chu), lo as never
      ])
      break
    case 'T08':
      s.run(
        'INSERT INTO khao_sat_gia (ngay, tinh, nguoi, ma_vt, noi_hoi, don_gia, file_ct, ghi_chu, lo_import) VALUES (?,?,?,?,?,?,?,?,?)',
        [v.ngay, v.tinh, v.nguoi, v.ma_vt, v.noi_hoi, v.don_gia, n(v.file_ct), n(v.ghi_chu), lo as never]
      )
      break
  }
}

async function writeErrorFile(def: TemplateDef, bad: ImportRowResult[], dir: string, srcName: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('DONG_LOI')
  ws.addRow(['Sheet', 'Dòng trong file gốc', 'Lỗi'])
  ws.getRow(1).font = { bold: true }
  for (const r of bad) ws.addRow([r.sheet, r.row, r.messages.join(' ')])
  ws.getColumn(1).width = 12
  ws.getColumn(2).width = 18
  ws.getColumn(3).width = 90
  const out = path.join(dir, `LOI_${def.code}_${srcName.replace(/\.xlsx$/i, '')}.xlsx`)
  await wb.xlsx.writeFile(out)
  return out
}

const PROJECT_TABLES = ['hang_muc', 'du_toan_vat_tu', 'du_toan_chi_phi', 'mua_vat_tu', 'chi_phi_khac', 'boi_duong', 'tam_ung', 'kiem_ke', 'khao_sat_gia']

export function undoImport(ws: Workspace, scope: 'library' | 'project', id: number) {
  const store = scope === 'library' ? ws.library : ws.requireProject()
  const lo = store.get<{ template: string; trang_thai: string }>('SELECT template, trang_thai FROM lo_import WHERE id=?', [id])
  if (!lo || lo.trang_thai !== 'da_ghi') throw new Error('Lô import không tồn tại hoặc đã hủy.')
  if (scope === 'project') {
    const locked = lockedMonths(store)
    for (const t of ['mua_vat_tu', 'chi_phi_khac', 'boi_duong', 'tam_ung', 'khao_sat_gia']) {
      const rows = store.all<{ ngay: string }>(`SELECT ngay FROM ${t} WHERE lo_import=?`, [id])
      if (rows.some((r) => r.ngay && locked.has(r.ngay.slice(0, 7)))) throw new Error('Lô có dữ liệu thuộc kỳ đã khóa, không hủy được.')
    }
    if (store.all<{ ky: string }>('SELECT ky FROM kiem_ke WHERE lo_import=?', [id]).some((r) => locked.has(r.ky)))
      throw new Error('Lô có dữ liệu thuộc kỳ đã khóa, không hủy được.')
  }
  store.tx(() => {
    const tables = scope === 'library' ? ['bang_gia'] : PROJECT_TABLES
    for (const t of tables) store.run(`DELETE FROM ${t} WHERE lo_import=?`, [id])
    store.run("UPDATE lo_import SET trang_thai='da_huy' WHERE id=?", [id])
  })
}
