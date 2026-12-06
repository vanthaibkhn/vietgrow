import fs from 'fs'
import path from 'path'
import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from 'sql.js'

let SQL: SqlJsStatic | null = null

export async function initSql(): Promise<SqlJsStatic> {
  if (!SQL) {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const wasmBinary = fs.readFileSync(wasmPath)
    SQL = await initSqlJs({ wasmBinary: wasmBinary as unknown as ArrayBuffer })
  }
  return SQL
}

type Params = SqlValue[] | Record<string, SqlValue>

/** Một file SQLite trên đĩa, nạp vào bộ nhớ bằng sql.js và ghi lại sau mỗi thay đổi. */
export class Store {
  constructor(
    public db: Database,
    public file: string
  ) {}

  static async open(file: string, schema: string): Promise<Store> {
    const sql = await initSql()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const db = fs.existsSync(file) ? new sql.Database(fs.readFileSync(file)) : new sql.Database()
    db.exec(schema)
    const s = new Store(db, file)
    s.save()
    return s
  }

  all<T = Record<string, unknown>>(sql: string, params: Params = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params as never)
      const out: T[] = []
      while (stmt.step()) out.push(stmt.getAsObject() as T)
      return out
    } finally {
      stmt.free()
    }
  }

  get<T = Record<string, unknown>>(sql: string, params: Params = []): T | undefined {
    return this.all<T>(sql, params)[0]
  }

  run(sql: string, params: Params = []): void {
    this.db.run(sql, params as never)
  }

  lastId(): number {
    return Number(this.get<{ id: number }>('SELECT last_insert_rowid() AS id')?.id ?? 0)
  }

  /** Chạy một nhóm lệnh trong transaction, ghi file một lần ở cuối. */
  tx<T>(fn: () => T): T {
    this.db.exec('BEGIN')
    try {
      const r = fn()
      this.db.exec('COMMIT')
      this.save()
      return r
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  save(): void {
    const data = this.db.export()
    const tmp = this.file + '.tmp'
    fs.writeFileSync(tmp, Buffer.from(data))
    fs.renameSync(tmp, this.file)
  }

  close(): void {
    this.db.close()
  }
}

export const LIBRARY_SCHEMA = `
CREATE TABLE IF NOT EXISTS vat_tu (ma TEXT PRIMARY KEY, ten TEXT NOT NULL, quy_cach TEXT DEFAULT '', dvt TEXT NOT NULL, nhom TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS vat_tu_ten_khac (ten_chuan TEXT PRIMARY KEY, ma_vt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS nhan_su (ten TEXT PRIMARY KEY, vai_tro TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS loai_chi_phi (ten TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS nha_cung_cap (ten TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS tinh_tp (ten TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS bang_gia (id INTEGER PRIMARY KEY AUTOINCREMENT, ky TEXT NOT NULL, tinh TEXT NOT NULL, ma_vt TEXT NOT NULL,
  ten_vt TEXT, dvt TEXT, don_gia REAL NOT NULL, nguon TEXT, ghi_chu TEXT, lo_import INTEGER);
CREATE INDEX IF NOT EXISTS ix_bang_gia ON bang_gia(ky, tinh, ma_vt);
CREATE TABLE IF NOT EXISTS lo_import (id INTEGER PRIMARY KEY AUTOINCREMENT, thoi_gian TEXT, template TEXT, file TEXT, file_hash TEXT,
  nguoi_lap TEXT, so_dong INTEGER, tong_tien REAL, trang_thai TEXT DEFAULT 'da_ghi');
`

export const PROJECT_SCHEMA = `
CREATE TABLE IF NOT EXISTS thong_tin (khoa TEXT PRIMARY KEY, gia_tri TEXT);
CREATE TABLE IF NOT EXISTS hang_muc (ma TEXT PRIMARY KEY, ten TEXT NOT NULL, ma_cha TEXT DEFAULT '', lo_import INTEGER);
CREATE TABLE IF NOT EXISTS du_toan_vat_tu (id INTEGER PRIMARY KEY AUTOINCREMENT, ma_hm TEXT, ma_vt TEXT, ten_vt TEXT, quy_cach TEXT,
  dvt TEXT, kl REAL, don_gia REAL, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS du_toan_chi_phi (id INTEGER PRIMARY KEY AUTOINCREMENT, ma_hm TEXT, loai TEXT, so_tien REAL, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS mua_vat_tu (id INTEGER PRIMARY KEY AUTOINCREMENT, so_phieu TEXT, ngay TEXT, nguoi_mua TEXT, ncc TEXT, tinh TEXT,
  ma_hm TEXT, ma_vt TEXT, ten_vt TEXT, dvt TEXT, so_luong REAL, don_gia REAL, thanh_tien REAL, so_hd TEXT, ma_tu TEXT,
  file_ct TEXT, ghi_chu TEXT, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS chi_phi_khac (id INTEGER PRIMARY KEY AUTOINCREMENT, ngay TEXT, loai TEXT, noi_dung TEXT, nguoi_chi TEXT,
  so_tien REAL, ma_hm TEXT, ma_tu TEXT, so_ct TEXT, file_ct TEXT, ghi_chu TEXT, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS boi_duong (id INTEGER PRIMARY KEY AUTOINCREMENT, ngay TEXT, nguoi_nhan TEXT, ma_hm TEXT, so_cong REAL,
  muc_cong REAL, so_tien REAL, ly_do TEXT, ma_tu TEXT, file_ct TEXT, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS tam_ung (id INTEGER PRIMARY KEY AUTOINCREMENT, ma_tu TEXT, ngay TEXT, loai TEXT, nguoi_nhan TEXT,
  so_tien REAL, muc_dich TEXT, han_qt TEXT, file_ct TEXT, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS kiem_ke (id INTEGER PRIMARY KEY AUTOINCREMENT, ky TEXT, ngay TEXT, nguoi_kiem TEXT, ma_vt TEXT,
  so_luong REAL, ghi_chu TEXT, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS khao_sat_gia (id INTEGER PRIMARY KEY AUTOINCREMENT, ngay TEXT, tinh TEXT, nguoi TEXT, ma_vt TEXT,
  noi_hoi TEXT, don_gia REAL, file_ct TEXT, ghi_chu TEXT, lo_import INTEGER);
CREATE TABLE IF NOT EXISTS ky (thang TEXT PRIMARY KEY, trang_thai TEXT, chot TEXT, thoi_gian TEXT);
CREATE TABLE IF NOT EXISTS canh_bao_xu_ly (khoa TEXT PRIMARY KEY, trang_thai TEXT, ghi_chu TEXT, thoi_gian TEXT);
CREATE TABLE IF NOT EXISTS lo_import (id INTEGER PRIMARY KEY AUTOINCREMENT, thoi_gian TEXT, template TEXT, file TEXT, file_hash TEXT,
  nguoi_lap TEXT, so_dong INTEGER, tong_tien REAL, trang_thai TEXT DEFAULT 'da_ghi');
CREATE TABLE IF NOT EXISTS lich_su_sua (id INTEGER PRIMARY KEY AUTOINCREMENT, bang TEXT, dong INTEGER, truong TEXT, cu TEXT, moi TEXT, thoi_gian TEXT);
`
