import fs from 'fs'
import path from 'path'
import { Store, LIBRARY_SCHEMA, PROJECT_SCHEMA } from './db'
import type { ProjectInfo, Thresholds } from '../../shared/types'
import { DEFAULT_THRESHOLDS } from '../../shared/types'
import { slug } from './util'

/**
 * Thư mục dữ liệu:
 *   <root>/thu-vien-chung/thu-vien-chung.db
 *   <root>/du-an/<MA>_<ten>/du-an.db (+ template/, da-import/, chung-tu/, bao-cao/)
 *   <root>/sao-luu/
 */
export class Workspace {
  library!: Store
  project: Store | null = null
  projectInfo: ProjectInfo | null = null

  constructor(public root: string) {}

  get libraryDir() {
    return path.join(this.root, 'thu-vien-chung')
  }
  get projectsDir() {
    return path.join(this.root, 'du-an')
  }

  async init() {
    fs.mkdirSync(this.projectsDir, { recursive: true })
    fs.mkdirSync(path.join(this.root, 'sao-luu'), { recursive: true })
    this.library = await Store.open(path.join(this.libraryDir, 'thu-vien-chung.db'), LIBRARY_SCHEMA)
  }

  listProjects(): ProjectInfo[] {
    if (!fs.existsSync(this.projectsDir)) return []
    const out: ProjectInfo[] = []
    for (const name of fs.readdirSync(this.projectsDir)) {
      const meta = path.join(this.projectsDir, name, 'du-an.json')
      if (fs.existsSync(meta)) {
        try {
          const m = JSON.parse(fs.readFileSync(meta, 'utf8'))
          out.push({ ...m, folder: path.join(this.projectsDir, name) })
        } catch {
          /* bỏ qua thư mục hỏng */
        }
      }
    }
    return out.sort((a, b) => a.ma.localeCompare(b.ma))
  }

  async createProject(p: Omit<ProjectInfo, 'folder'>): Promise<ProjectInfo> {
    const ma = p.ma.trim().toUpperCase()
    if (!/^[A-Z0-9_-]{2,20}$/.test(ma)) throw new Error('Mã dự án chỉ gồm chữ không dấu, số, "-" hoặc "_", dài 2–20 ký tự.')
    if (this.listProjects().some((x) => x.ma === ma)) throw new Error(`Đã có dự án mã ${ma}.`)
    const folder = path.join(this.projectsDir, `${ma}_${slug(p.ten)}`)
    for (const sub of ['template', 'da-import', 'chung-tu', 'bao-cao']) fs.mkdirSync(path.join(folder, sub), { recursive: true })
    const info = { ma, ten: p.ten.trim(), tinh: p.tinh.trim(), ngayBatDau: p.ngayBatDau }
    fs.writeFileSync(path.join(folder, 'du-an.json'), JSON.stringify(info, null, 2))
    const s = await Store.open(path.join(folder, 'du-an.db'), PROJECT_SCHEMA)
    s.tx(() => s.run('INSERT OR REPLACE INTO thong_tin VALUES (?,?)', ['nguong', JSON.stringify(DEFAULT_THRESHOLDS)]))
    s.close()
    this.library.run('INSERT OR IGNORE INTO tinh_tp VALUES (?)', [info.tinh])
    this.library.save()
    return { ...info, folder }
  }

  async openProject(ma: string): Promise<ProjectInfo> {
    const info = this.listProjects().find((p) => p.ma === ma)
    if (!info) throw new Error(`Không tìm thấy dự án ${ma}.`)
    this.project?.close()
    this.project = await Store.open(path.join(info.folder, 'du-an.db'), PROJECT_SCHEMA)
    this.projectInfo = info
    return info
  }

  requireProject(): Store {
    if (!this.project) throw new Error('Chưa mở dự án nào. Chọn hoặc tạo dự án ở màn hình Dự án.')
    return this.project
  }

  thresholds(): Thresholds {
    const p = this.requireProject()
    const r = p.get<{ gia_tri: string }>("SELECT gia_tri FROM thong_tin WHERE khoa='nguong'")
    return { ...DEFAULT_THRESHOLDS, ...(r ? JSON.parse(r.gia_tri) : {}) }
  }

  setThresholds(t: Thresholds) {
    const p = this.requireProject()
    p.tx(() => p.run('INSERT OR REPLACE INTO thong_tin VALUES (?,?)', ['nguong', JSON.stringify(t)]))
  }

  /** Sao lưu các file .db vào sao-luu/<ngày>/, giữ 14 bản gần nhất. */
  backup(): string {
    const stamp = new Date().toISOString().slice(0, 10)
    const dir = path.join(this.root, 'sao-luu', stamp)
    fs.mkdirSync(dir, { recursive: true })
    fs.copyFileSync(this.library.file, path.join(dir, 'thu-vien-chung.db'))
    for (const p of this.listProjects()) {
      const f = path.join(p.folder, 'du-an.db')
      if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, `${p.ma}.db`))
    }
    const all = fs.readdirSync(path.join(this.root, 'sao-luu')).sort()
    for (const old of all.slice(0, Math.max(0, all.length - 14))) {
      fs.rmSync(path.join(this.root, 'sao-luu', old), { recursive: true, force: true })
    }
    return dir
  }
}
