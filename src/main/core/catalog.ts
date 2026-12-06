import type { Workspace } from './workspace'
import type { ListItem } from './excel-templates'
import type { ListName } from '../../shared/templates'
import type { Material } from '../../shared/types'
import { normalizeName } from './util'

export function materials(ws: Workspace): Material[] {
  return ws.library
    .all<{ ma: string; ten: string; quy_cach: string; dvt: string; nhom: string }>('SELECT * FROM vat_tu ORDER BY nhom, ma')
    .map((r) => ({ ma: r.ma, ten: r.ten, quyCach: r.quy_cach ?? '', dvt: r.dvt, nhom: r.nhom ?? '' }))
}

export function materialMap(ws: Workspace): Map<string, Material> {
  return new Map(materials(ws).map((m) => [m.ma, m]))
}

/** Tìm mã vật tư theo tên: khớp tên chuẩn hóa với tên gọi khác đã lưu, hoặc với tên/tên+quy cách trong danh mục. */
export function resolveMaterialByName(ws: Workspace, ten: string, quyCach = ''): string | null {
  const keys = [normalizeName(`${ten} ${quyCach}`), normalizeName(ten)]
  for (const k of keys) {
    const a = ws.library.get<{ ma_vt: string }>('SELECT ma_vt FROM vat_tu_ten_khac WHERE ten_chuan=?', [k])
    if (a) return a.ma_vt
  }
  for (const m of materials(ws)) {
    const cands = [normalizeName(m.ten), normalizeName(`${m.ten} ${m.quyCach}`)]
    if (keys.some((k) => cands.includes(k))) return m.ma
  }
  return null
}

/** Gợi ý mã gần đúng theo số từ trùng nhau. */
export function suggestMaterials(ws: Workspace, ten: string): { ma: string; ten: string }[] {
  const words = new Set(normalizeName(ten).split(' ').filter((w) => w.length > 1))
  return materials(ws)
    .map((m) => {
      const mw = normalizeName(`${m.ten} ${m.quyCach}`).split(' ')
      const score = mw.filter((w) => words.has(w)).length
      return { m, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => ({ ma: x.m.ma, ten: `${x.m.ten}${x.m.quyCach ? ' ' + x.m.quyCach : ''} (${x.m.dvt})` }))
}

export function nextMaterialCode(ws: Workspace): string {
  const rows = ws.library.all<{ ma: string }>("SELECT ma FROM vat_tu WHERE ma LIKE 'VT%'")
  const max = rows.reduce((mx, r) => Math.max(mx, Number(r.ma.replace(/\D/g, '')) || 0), 0)
  return `VT${String(max + 1).padStart(3, '0')}`
}

export function getLists(ws: Workspace): Partial<Record<ListName, ListItem[]>> {
  const lib = ws.library
  const lists: Partial<Record<ListName, ListItem[]>> = {
    vat_tu: materials(ws).map((m) => ({ value: m.ma, label: `${m.ten}${m.quyCach ? ' ' + m.quyCach : ''}`, extra: m.dvt })),
    nhan_su: lib.all<{ ten: string }>('SELECT ten FROM nhan_su ORDER BY ten').map((r) => ({ value: r.ten })),
    loai_chi_phi: lib.all<{ ten: string }>('SELECT ten FROM loai_chi_phi ORDER BY ten').map((r) => ({ value: r.ten })),
    tinh: lib.all<{ ten: string }>('SELECT ten FROM tinh_tp ORDER BY ten').map((r) => ({ value: r.ten })),
    ncc: lib.all<{ ten: string }>('SELECT ten FROM nha_cung_cap ORDER BY ten').map((r) => ({ value: r.ten }))
  }
  if (ws.project) {
    lists.hang_muc = ws.project
      .all<{ ma: string; ten: string }>('SELECT ma, ten FROM hang_muc ORDER BY ma')
      .map((r) => ({ value: r.ma, label: r.ten }))
    lists.ma_tu = ws.project
      .all<{ ma_tu: string; nguoi_nhan: string }>("SELECT ma_tu, nguoi_nhan FROM tam_ung WHERE loai='Tạm ứng' ORDER BY ma_tu")
      .map((r) => ({ value: r.ma_tu, label: r.nguoi_nhan }))
  }
  return lists
}

export const DEFAULT_COST_TYPES = ['Tiếp khách', 'Di chuyển', 'Xăng dầu', 'Điện', 'Nước', 'Phát sinh', 'Khác']
