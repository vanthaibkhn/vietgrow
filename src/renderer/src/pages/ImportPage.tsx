import { useState } from 'react'
import { FileUp, FolderOpen, Undo2 } from 'lucide-react'
import type { ImportBatch, ImportCommitResult, ImportPreview, Material } from '@shared/types'
import { templateByCode } from '@shared/templates'
import { api, dmy, errText, money, useCall } from '../lib'
import { Empty, PageHead, Panel, useToast } from '../ui'
import { useApp } from '../App'

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export default function ImportPage() {
  const [tab, setTab] = useState<'file' | 'log'>('file')
  return (
    <>
      <PageHead
        title="Import Excel"
        lead="Chỉ nhận file làm từ template chuẩn T01–T08. Phần mềm kiểm tra từng dòng, cho xem trước rồi mới ghi sổ."
      >
        <div className="tabs">
          <button className={`tab ${tab === 'file' ? 'on' : ''}`} onClick={() => setTab('file')}>
            Import file
          </button>
          <button className={`tab ${tab === 'log' ? 'on' : ''}`} onClick={() => setTab('log')}>
            Nhật ký import
          </button>
        </div>
      </PageHead>
      {tab === 'file' ? <ImportFlow /> : <ImportLog />}
    </>
  )
}

function ImportFlow() {
  const [queue, setQueue] = useState<string[]>([])
  const [pv, setPv] = useState<ImportPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [results, setResults] = useState<(ImportCommitResult & { file: string })[]>([])
  const cat = useCall<{ materials: Material[] }>('catalog')
  const toast = useToast()
  const { bump } = useApp()

  const load = async (files: string[]) => {
    const [first, ...rest] = files
    setQueue(rest)
    if (!first) return setPv(null)
    setBusy(true)
    try {
      const p = await api.call<ImportPreview>('previewImport', first)
      setPv(p)
      const m: Record<string, string> = {}
      p.unmapped.forEach((u) => (m[norm(u.ten)] = u.suggestions[0]?.ma ?? '__new__'))
      setMapping(m)
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }

  const choose = async () => {
    const files = await api.openXlsx()
    if (files.length) load(files)
  }

  const commit = async () => {
    if (!pv) return
    setBusy(true)
    try {
      const r = await api.call<ImportCommitResult>('commitImport', pv.token, mapping)
      setResults((x) => [{ ...r, file: pv.fileName }, ...x])
      toast({ kind: 'ok', text: `Đã ghi sổ ${r.inserted} dòng từ ${pv.fileName}${r.skipped ? `, bỏ ${r.skipped} dòng lỗi` : ''}.` })
      bump()
      load(queue)
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }

  const def = pv ? templateByCode(pv.template) : undefined
  const canCommit = pv && !pv.fatal.length && pv.counts.ok + pv.counts.warn > 0

  return (
    <div className="stack">
      {!pv && (
        <div
          className={`drop ${over ? 'over' : ''}`}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            const files = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter((p) => p.toLowerCase().endsWith('.xlsx'))
            if (files.length) load(files)
            else toast({ kind: 'err', text: 'Chỉ nhận file .xlsx.' })
          }}
        >
          <div className="drop-icon">
            <FileUp size={26} />
          </div>
          <h2>Kéo thả file Excel vào đây</h2>
          <p className="muted" style={{ margin: '6px 0 16px' }}>
            Có thể chọn nhiều file một lúc. Phần mềm tự nhận loại template từ sheet _THONG_TIN.
          </p>
          <button className="btn primary" onClick={choose} disabled={busy}>
            Chọn file
          </button>
        </div>
      )}

      {pv && (
        <Panel
          title={
            <div>
              <h2>
                {pv.template} {pv.templateName && `– ${pv.templateName}`}
              </h2>
              <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                {pv.fileName}
                {pv.nguoiLap && `, người lập ${pv.nguoiLap}`}
                {queue.length > 0 && `. Còn ${queue.length} file chờ.`}
              </div>
            </div>
          }
          aside={
            <div className="row">
              <button className="btn ghost" onClick={() => load(queue)} disabled={busy}>
                Bỏ file này
              </button>
              <button className="btn primary" onClick={commit} disabled={!canCommit || busy}>
                Ghi sổ {pv.counts.ok + pv.counts.warn} dòng
              </button>
            </div>
          }
        >
          {pv.fatal.length > 0 ? (
            <div className="panel" style={{ borderColor: 'var(--red)', background: 'var(--red-dim)' }}>
              <h3 style={{ color: 'var(--red)', marginBottom: 6 }}>Không import được file này</h3>
              <ul className="msg-list" style={{ color: 'var(--text)' }}>
                {pv.fatal.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <div className="row wrap" style={{ gap: 8, marginBottom: 14 }}>
                <span className="badge b-ok">{pv.counts.ok} hợp lệ</span>
                <span className="badge b-tb">{pv.counts.warn} cần xem</span>
                <span className="badge b-cao">{pv.counts.error} lỗi, sẽ bị bỏ ra</span>
                {pv.total > 0 && (
                  <span className="muted">
                    Tổng tiền <b className="num">{money(pv.total)}</b> đ
                  </span>
                )}
              </div>

              {pv.unmapped.length > 0 && (
                <div className="panel" style={{ marginBottom: 14, borderColor: 'var(--amber)', background: 'rgba(255,181,71,0.05)' }}>
                  <h3 style={{ marginBottom: 4 }}>Ghép mã vật tư</h3>
                  <p className="muted" style={{ margin: '0 0 12px', fontSize: 13 }}>
                    Các tên dưới đây chưa có mã. Chọn mã có sẵn hoặc tạo mã mới; phần mềm nhớ cách ghép cho lần sau.
                  </p>
                  {pv.unmapped.map((u) => (
                    <div key={u.ten} className="row" style={{ padding: '6px 0' }}>
                      <span style={{ width: 280 }}>
                        {u.ten} <span className="faint">({u.dvt})</span>
                      </span>
                      <select
                        className="input"
                        style={{ flex: 1 }}
                        value={mapping[norm(u.ten)] ?? '__new__'}
                        onChange={(e) => setMapping({ ...mapping, [norm(u.ten)]: e.target.value })}
                      >
                        <option value="__new__">Tạo mã mới cho vật tư này</option>
                        {u.suggestions.length > 0 && (
                          <optgroup label="Gợi ý">
                            {u.suggestions.map((s) => (
                              <option key={s.ma} value={s.ma}>
                                {s.ma} – {s.ten}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="Tất cả vật tư">
                          {(cat.data?.materials ?? []).map((m) => (
                            <option key={m.ma} value={m.ma}>
                              {m.ma} – {m.ten} {m.quyCach} ({m.dvt})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                  ))}
                </div>
              )}

              <div className="table-wrap" style={{ maxHeight: 520 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      {def && def.sheets.length > 1 && <th>Sheet</th>}
                      <th>Nội dung</th>
                      <th>Kết quả kiểm tra</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pv.rows.map((r) => {
                      const cols = def?.sheets.find((s) => s.name === r.sheet)?.columns ?? []
                      const shown = cols
                        .filter((c) => !['file_ct', 'so_hd', 'nguon', 'quy_cach'].includes(c.key))
                        .map((c) => {
                          const v = r.values[c.key]
                          if (v == null || v === '') return null
                          const txt = c.type === 'number' ? money(Number(v)) : c.type === 'date' ? dmy(String(v)) : String(v)
                          return `${c.header}: ${txt}`
                        })
                        .filter(Boolean)
                        .slice(0, 7)
                      return (
                        <tr key={`${r.sheet}-${r.row}`} className={`st-${r.status}`}>
                          <td className="num">{r.row}</td>
                          {def && def.sheets.length > 1 && <td className="faint">{r.sheet}</td>}
                          <td style={{ fontSize: 13 }}>{shown.join('; ')}</td>
                          <td style={{ fontSize: 13, minWidth: 280 }}>
                            {r.messages.length ? (
                              <ul className="msg-list" style={{ color: r.status === 'error' ? 'var(--red)' : 'var(--amber)' }}>
                                {r.messages.map((m) => (
                                  <li key={m}>{m}</li>
                                ))}
                              </ul>
                            ) : (
                              <span style={{ color: 'var(--green)' }}>Hợp lệ</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Panel>
      )}

      {results.length > 0 && (
        <Panel title="Đã ghi sổ trong phiên này">
          {results.map((r) => (
            <div key={r.loId} className="row" style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <span style={{ flex: 1 }}>
                Lô {r.loId}: {r.file}, ghi {r.inserted} dòng{r.skipped ? `, bỏ ${r.skipped} dòng lỗi` : ''}
              </span>
              {r.errorFile && (
                <button className="btn sm" onClick={() => api.showItem(r.errorFile!)}>
                  <FolderOpen size={14} /> Mở file dòng lỗi để gửi lại
                </button>
              )}
            </div>
          ))}
        </Panel>
      )}
    </div>
  )
}

function ImportLog() {
  const { data, reload } = useCall<ImportBatch[]>('importLog')
  const toast = useToast()
  const { bump } = useApp()
  if (!data) return null
  if (!data.length) return <Empty title="Chưa có lô import nào">Import file đầu tiên ở tab Import file.</Empty>
  const undo = async (b: ImportBatch) => {
    const scope = b.trangThai.startsWith('library') ? 'library' : 'project'
    try {
      await api.call('undoImport', scope, b.id)
      toast({ kind: 'ok', text: `Đã hủy lô ${b.id}.` })
      reload()
      bump()
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    }
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Lô</th>
            <th>Thời gian</th>
            <th>Template</th>
            <th>File</th>
            <th>Người lập</th>
            <th className="r">Số dòng</th>
            <th className="r">Tổng tiền</th>
            <th>Trạng thái</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.map((b) => {
            const active = b.trangThai.endsWith('da_ghi')
            return (
              <tr key={`${b.trangThai}-${b.id}`}>
                <td className="num">{b.id}</td>
                <td className="num">
                  {dmy(b.thoiGian.slice(0, 10))} {b.thoiGian.slice(11, 16)}
                </td>
                <td>
                  <span className="kbd">{b.template}</span> <span className="muted">{templateByCode(b.template)?.name}</span>
                </td>
                <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.file}</td>
                <td>{b.nguoiLap}</td>
                <td className="r num">{b.soDong}</td>
                <td className="r num">{b.tongTien ? money(b.tongTien) : '—'}</td>
                <td>{active ? <span className="badge b-ok">Đã ghi sổ</span> : <span className="badge b-off">Đã hủy</span>}</td>
                <td>
                  {active && (
                    <button className="btn ghost sm danger" onClick={() => undo(b)}>
                      <Undo2 size={14} /> Hủy lô
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
