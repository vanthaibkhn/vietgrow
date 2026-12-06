export type Level = 'cao' | 'tb' | 'nhac'
export type WarnStatus = 'moi' | 'da_kiem_tra' | 'bo_qua'

export interface Thresholds {
  giaDiaPhuongPct: number
  klVangPct: number
  klDoPct: number
  cpVangPct: number
  cpDoPct: number
  tonPct: number
  haoHutPct: number
  cpKhacPct: number
  chungTuTren: number
  tuHanMuc: number
  ngayBangGia: number
  ngayKhoaKy: number
  ngayKhongFile: number
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  giaDiaPhuongPct: 5,
  klVangPct: 80,
  klDoPct: 100,
  cpVangPct: 80,
  cpDoPct: 100,
  tonPct: 30,
  haoHutPct: 30,
  cpKhacPct: 130,
  chungTuTren: 2_000_000,
  tuHanMuc: 50_000_000,
  ngayBangGia: 10,
  ngayKhoaKy: 5,
  ngayKhongFile: 7
}

export interface ProjectInfo {
  ma: string
  ten: string
  tinh: string
  ngayBatDau: string
  folder: string
}

export interface AppState {
  root: string
  projects: ProjectInfo[]
  current: ProjectInfo | null
  today: string
}

export interface Warning {
  key: string
  rule: number
  level: Level
  title: string
  detail: string
  ky: string
  status: WarnStatus
  note?: string
}

export interface MonthPoint {
  thang: string
  vatTu: number
  boiDuong: number
  khac: number
}

export interface GroupAmount {
  nhom: string
  soTien: number
}

export interface HangMucRow {
  ma: string
  ten: string
  duToan: number
  thucTe: number
  pct: number
}

export interface Dashboard {
  ky: string
  duToan: number
  luyKe: number
  dauKy: number
  phatSinh: number
  cuoiKy: number
  giaTriTon: number
  daDungVatTu: number
  chiVatTu: number
  tamUngChuaQT: number
  canhBao: { cao: number; tb: number; nhac: number }
  theoThang: MonthPoint[]
  theoNhom: GroupAmount[]
  theoHangMuc: HangMucRow[]
  topCanhBao: Warning[]
  months: string[]
}

export interface InventoryRow {
  ma: string
  ten: string
  dvt: string
  klDuToan: number
  muaLuyKe: number
  dungLuyKe: number
  ton: number
  tonUocTinh: boolean
  giaBQ: number
  giaTriTon: number
  klConLai: number
  canMuaThem: number
  muaKy: number
  dungKy: number | null
}

export interface AdvanceRow {
  maTu: string
  nguoi: string
  ngay: string
  soTien: number
  daChi: number
  hoanUng: number
  conLai: number
  han: string
  quaHan: boolean
  mucDich: string
}

export interface PersonAdvance {
  nguoi: string
  tamUng: number
  daChi: number
  hoanUng: number
  soDu: number
}

export interface ImportRowResult {
  sheet: string
  row: number
  status: 'ok' | 'warn' | 'error'
  messages: string[]
  values: Record<string, unknown>
}

export interface ImportPreview {
  token: string
  file: string
  fileName: string
  template: string
  templateName: string
  projectCode: string
  nguoiLap: string
  fatal: string[]
  rows: ImportRowResult[]
  counts: { ok: number; warn: number; error: number }
  total: number
  unmapped: { ten: string; dvt: string; quyCach: string; suggestions: { ma: string; ten: string }[] }[]
}

export interface ImportCommitResult {
  loId: number
  inserted: number
  skipped: number
  errorFile?: string
}

export interface ImportBatch {
  id: number
  thoiGian: string
  template: string
  file: string
  nguoiLap: string
  soDong: number
  tongTien: number
  trangThai: string
}

export interface PeriodInfo {
  thang: string
  trangThai: 'mo' | 'khoa'
  checklist: { label: string; ok: boolean }[]
  phatSinh: number
}

export interface Material {
  ma: string
  ten: string
  quyCach: string
  dvt: string
  nhom: string
}
