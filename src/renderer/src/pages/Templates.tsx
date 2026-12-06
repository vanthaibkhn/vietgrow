import { useState } from 'react'
import { Copy, FileDown } from 'lucide-react'
import { AI_PROMPT, TEMPLATES } from '@shared/templates'
import { api, errText } from '../lib'
import { PageHead, Panel, useToast } from '../ui'
import { useApp } from '../App'

export default function Templates() {
  const { state } = useApp()
  const hasProject = !!state.current
  const [sel, setSel] = useState<string[]>(hasProject ? ['T03', 'T04', 'T05', 'T06', 'T07', 'T08'] : ['T01'])
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const toggle = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))
  const run = async () => {
    setBusy(true)
    try {
      const dir = await api.call<string>('exportTemplates', sel)
      toast({ kind: 'ok', text: `Đã xuất ${sel.length} template vào thư mục dự án.` })
      api.openPath(dir)
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead
        title="Xuất template"
        lead={
          hasProject
            ? `Template xuất cho dự án ${state.current!.ma} có sẵn mã dự án và danh sách chọn (vật tư, hạng mục, nhân sự, loại chi phí, mã tạm ứng). T07 điền sẵn vật tư đang có; T08 điền sẵn vật tư cần kiểm tra giá.`
            : 'Chưa mở dự án: chỉ xuất được T01 (bảng giá dùng chung).'
        }
      >
        <button className="btn primary" onClick={run} disabled={!sel.length || busy}>
          <FileDown size={16} /> Xuất {sel.length} template
        </button>
      </PageHead>

      <div className="grid g-main">
        <div className="stack" style={{ gap: 10 }}>
          {TEMPLATES.map((t) => {
            const disabled = t.scope === 'project' && !hasProject
            const on = sel.includes(t.code)
            return (
              <label key={t.code} className={`tpl ${on ? 'on' : ''}`} style={disabled ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}>
                <div className="tpl-code">{t.code}</div>
                <div>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <h2>{t.name}</h2>
                    <span className="badge b-off">{t.scope === 'library' ? 'Thư viện chung' : 'Theo dự án'}</span>
                  </div>
                  <div className="muted" style={{ marginTop: 2 }}>
                    {t.description} Người lập: {t.owner.toLowerCase()}.
                  </div>
                  <div className="cols">
                    {t.sheets.flatMap((s) =>
                      s.columns.map((c) => (
                        <span key={s.name + c.key} className={`col-chip ${c.required ? 'req' : ''}`} title={c.hint}>
                          {t.sheets.length > 1 ? `${s.name}: ` : ''}
                          {c.header}
                          {c.required ? ' *' : ''}
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <input type="checkbox" checked={on} disabled={disabled} onChange={() => toggle(t.code)} aria-label={`Chọn ${t.code}`} />
              </label>
            )
          })}
        </div>
        <div className="stack">
          <Panel
            title="Câu lệnh mẫu cho AI"
            aside={
              <button
                className="btn sm"
                onClick={() => navigator.clipboard.writeText(AI_PROMPT).then(() => toast({ kind: 'ok', text: 'Đã chép câu lệnh.' }))}
              >
                <Copy size={14} /> Chép
              </button>
            }
          >
            <p className="muted" style={{ marginTop: 0 }}>
              Đặt câu lệnh này vào Project của nhân sự trong Claude, kèm các template trống. Câu lệnh cũng có trong sheet HUONG_DAN của mỗi file.
            </p>
            <pre className="prompt">{AI_PROMPT}</pre>
          </Panel>
          <Panel title="Quy ước khi gửi file về">
            <ul className="msg-list" style={{ fontSize: 13.5, display: 'grid', gap: 6 }}>
              <li>
                Tên file: <span className="kbd">MãDựÁn_MãTemplate_yyyymmdd_NgườiLập.xlsx</span>
              </li>
              <li>Không đổi tên sheet, không thêm, xóa hay đảo cột, không gộp ô, không ghi dòng tổng.</li>
              <li>Cột có dấu * là bắt buộc. Ô chưa chắc chắn thì ghi "KIỂM TRA" vào Ghi chú.</li>
              <li>Gửi kèm ảnh/PDF chứng từ, tên đúng như cột File chứng từ.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  )
}
