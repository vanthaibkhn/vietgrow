import { useState } from 'react'
import { Database, FolderOpen, Plus, Sparkles } from 'lucide-react'
import type { AppState, Material, Thresholds } from '@shared/types'
import { api, dmy, errText, useCall } from '../lib'
import { ErrorBox, Loading, PageHead, Panel, useToast } from '../ui'
import { useApp } from '../App'

interface CatalogData {
  materials: Material[]
  staff: { ten: string; vai_tro: string }[]
  costTypes: string[]
  provinces: string[]
  suppliers: string[]
  thresholds: Thresholds | null
}

const TH_FIELDS: { k: keyof Thresholds; label: string; unit: string }[] = [
  { k: 'giaDiaPhuongPct', label: 'Giá mua cao hơn giá địa phương quá', unit: '%' },
  { k: 'klVangPct', label: 'Khối lượng mua chạm mức vàng', unit: '% dự toán' },
  { k: 'klDoPct', label: 'Khối lượng mua chạm mức đỏ', unit: '% dự toán' },
  { k: 'cpVangPct', label: 'Chi phí chạm mức vàng', unit: '% dự toán' },
  { k: 'cpDoPct', label: 'Chi phí chạm mức đỏ', unit: '% dự toán' },
  { k: 'tonPct', label: 'Mua khi tồn còn trên', unit: '% lượng dùng/tháng' },
  { k: 'haoHutPct', label: 'Lượng dùng tăng bất thường trên', unit: '%' },
  { k: 'cpKhacPct', label: 'Chi phí khác tháng này vượt', unit: '% bình quân 3 tháng' },
  { k: 'chungTuTren', label: 'Bắt buộc có chứng từ khi chi trên', unit: 'đ' },
  { k: 'tuHanMuc', label: 'Hạn mức số dư tạm ứng mỗi người', unit: 'đ' },
  { k: 'ngayBangGia', label: 'Nhắc import bảng giá sau ngày', unit: 'hằng tháng' },
  { k: 'ngayKhoaKy', label: 'Nhắc khóa kỳ trước sau ngày', unit: 'hằng tháng' },
  { k: 'ngayKhongFile', label: 'Nhắc khi không có file chi phí mới quá', unit: 'ngày' }
]

export function Catalog() {
  const { data, error, reload } = useCall<CatalogData>('catalog')
  const [th, setTh] = useState<Thresholds | null>(null)
  const toast = useToast()
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />
  const t = th ?? data.thresholds
  const save = async () => {
    try {
      await api.call('setThresholds', t)
      toast({ kind: 'ok', text: 'Đã lưu ngưỡng cảnh báo.' })
      reload()
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    }
  }
  return (
    <>
      <PageHead title="Danh mục & ngưỡng" lead="Danh mục dùng chung cho mọi dự án và được đưa vào sheet DANH_MUC của template. Tên mới gặp khi import được tự thêm vào." />
      <div className="grid g-main">
        <Panel title={`Vật tư (${data.materials.length})`}>
          <div className="table-wrap" style={{ maxHeight: 460 }}>
            <table>
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Tên</th>
                  <th>Quy cách</th>
                  <th>ĐVT</th>
                  <th>Nhóm</th>
                </tr>
              </thead>
              <tbody>
                {data.materials.map((m) => (
                  <tr key={m.ma}>
                    <td className="num">{m.ma}</td>
                    <td>{m.ten}</td>
                    <td className="muted">{m.quyCach}</td>
                    <td className="muted">{m.dvt}</td>
                    <td className="muted">{m.nhom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <div className="stack">
          <Panel title="Nhân sự">
            {data.staff.map((s) => (
              <div key={s.ten} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
                <span>{s.ten}</span>
                <span className="muted">{s.vai_tro}</span>
              </div>
            ))}
          </Panel>
          <Panel title="Loại chi phí khác">
            <div className="row wrap" style={{ gap: 6 }}>
              {data.costTypes.map((c) => (
                <span key={c} className="badge b-off">
                  {c}
                </span>
              ))}
            </div>
          </Panel>
          <Panel title="Tỉnh/TP và nhà cung cấp">
            <div className="muted" style={{ fontSize: 13 }}>
              {data.provinces.join(', ')}
            </div>
            <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>
              {data.suppliers.join(', ')}
            </div>
          </Panel>
        </div>
      </div>
      {t && (
        <Panel title="Ngưỡng cảnh báo của dự án đang mở" aside={<button className="btn primary sm" onClick={save}>Lưu ngưỡng</button>} style={{ marginTop: 16 }}>
          <div className="grid g3">
            {TH_FIELDS.map((f) => (
              <div className="field" key={f.k}>
                <label htmlFor={f.k}>{f.label}</label>
                <div className="row">
                  <input
                    id={f.k}
                    className="input num"
                    style={{ width: 140 }}
                    type="number"
                    value={t[f.k]}
                    onChange={(e) => setTh({ ...t, [f.k]: Number(e.target.value) })}
                  />
                  <span className="faint" style={{ fontSize: 12.5 }}>
                    {f.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </>
  )
}

export function Projects() {
  const { state, setState, go, bump } = useApp()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ ma: '', ten: '', tinh: '', ngayBatDau: state.today })

  const act = async (fn: () => Promise<AppState | unknown>, ok: string, after?: () => void) => {
    setBusy(true)
    try {
      const r = await fn()
      if (r && typeof r === 'object' && 'projects' in (r as object)) setState(r as AppState)
      toast({ kind: 'ok', text: ok })
      bump()
      after?.()
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead title="Dự án & dữ liệu" lead="Mỗi dự án là một thư mục riêng chứa CSDL, file đã import, chứng từ và báo cáo. Sao lưu hoặc chuyển máy chỉ cần chép thư mục dữ liệu." />
      <div className="grid g-main">
        <div className="stack">
          <Panel title="Dự án trên máy này">
            {state.projects.length === 0 && (
              <div className="empty" style={{ padding: 24 }}>
                <h2>Chưa có dự án nào</h2>
                <p className="muted">Tạo dự án mẫu để xem thử phần mềm với 3 tháng số liệu, hoặc tạo dự án thật ở khung bên cạnh.</p>
                <button className="btn primary" disabled={busy} onClick={() => act(() => api.call('createDemo'), 'Đã tạo dự án mẫu DEMO01.', () => go('tong-quan'))}>
                  <Sparkles size={16} /> Tạo dự án mẫu
                </button>
              </div>
            )}
            {state.projects.map((p) => (
              <div key={p.ma} className="row" style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
                <span className="kbd">{p.ma}</span>
                <div style={{ flex: 1 }}>
                  <div>{p.ten}</div>
                  <div className="faint" style={{ fontSize: 12.5 }}>
                    {p.tinh}, bắt đầu {dmy(p.ngayBatDau)}
                  </div>
                </div>
                <button className="btn ghost sm" onClick={() => api.openPath(p.folder)}>
                  <FolderOpen size={14} /> Mở thư mục
                </button>
                {state.current?.ma === p.ma ? (
                  <span className="badge b-ok">Đang mở</span>
                ) : (
                  <button className="btn sm" onClick={() => act(() => api.call('openProject', p.ma), `Đã mở dự án ${p.ma}.`, () => go('tong-quan'))}>
                    Mở dự án
                  </button>
                )}
              </div>
            ))}
            {state.projects.length > 0 && !state.projects.some((p) => p.ma === 'DEMO01') && (
              <button className="btn ghost sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => act(() => api.call('createDemo'), 'Đã tạo dự án mẫu DEMO01.')}>
                <Sparkles size={14} /> Thêm dự án mẫu
              </button>
            )}
          </Panel>
          <Panel title="Thư mục dữ liệu">
            <div className="row">
              <Database size={16} color="var(--cyan)" />
              <span style={{ flex: 1, wordBreak: 'break-all' }}>{state.root}</span>
            </div>
            <div className="row wrap" style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={() => api.openPath(state.root)}>
                <FolderOpen size={14} /> Mở thư mục
              </button>
              <button className="btn sm" onClick={() => act(() => api.call('backup'), 'Đã sao lưu vào thư mục sao-luu.')}>
                Sao lưu ngay
              </button>
              <button
                className="btn ghost sm"
                onClick={async () => {
                  const r = (await api.chooseRoot()) as AppState | null
                  if (r) {
                    setState(r)
                    bump()
                  }
                }}
              >
                Đổi thư mục dữ liệu
              </button>
            </div>
            <p className="faint" style={{ fontSize: 12.5, marginBottom: 0 }}>
              Phần mềm tự sao lưu mỗi lần mở, giữ 14 bản gần nhất.
            </p>
          </Panel>
        </div>
        <Panel title="Tạo dự án mới">
          <div className="stack" style={{ gap: 12 }}>
            <div className="field">
              <label htmlFor="ma">Mã dự án</label>
              <input id="ma" className="input" placeholder="Ví dụ DA02" value={f.ma} onChange={(e) => setF({ ...f, ma: e.target.value.toUpperCase() })} />
            </div>
            <div className="field">
              <label htmlFor="ten">Tên công trình</label>
              <input id="ten" className="input" value={f.ten} onChange={(e) => setF({ ...f, ten: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="tinh">Tỉnh/TP thi công</label>
              <input id="tinh" className="input" placeholder="Dùng để so giá địa phương" value={f.tinh} onChange={(e) => setF({ ...f, tinh: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="ngay">Ngày bắt đầu</label>
              <input id="ngay" className="input" type="date" value={f.ngayBatDau} onChange={(e) => setF({ ...f, ngayBatDau: e.target.value })} />
            </div>
            <button
              className="btn primary"
              disabled={busy || !f.ma || !f.ten || !f.tinh}
              onClick={() => act(() => api.call('createProject', f), `Đã tạo dự án ${f.ma}. Bước tiếp theo: xuất template T02 để nhập dự toán.`, () => go('template'))}
            >
              <Plus size={16} /> Tạo dự án
            </button>
            <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>
              Sau khi tạo: xuất T02 để nhập dự toán, T06 cho tạm ứng, rồi phát T03–T05, T07 cho nhân sự.
            </p>
          </div>
        </Panel>
      </div>
    </>
  )
}
