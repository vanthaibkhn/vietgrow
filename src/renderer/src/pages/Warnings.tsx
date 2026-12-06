import { useState } from 'react'
import { Check, RotateCcw, X } from 'lucide-react'
import type { Warning } from '@shared/types'
import { api, errText, kyLabel, STATUS_LABEL, useCall } from '../lib'
import { Empty, ErrorBox, LevelBadge, Loading, PageHead, useToast } from '../ui'

const RULES: Record<number, string> = {
  1: 'Giá mua cao hơn giá địa phương',
  2: 'Vượt đơn giá dự toán',
  3: 'Khối lượng so với dự toán',
  4: 'Chi phí so với dự toán',
  5: 'Mua khi còn tồn',
  6: 'Hao hụt bất thường',
  7: 'Chi phí khác tăng bất thường',
  8: 'Tạm ứng',
  9: 'Thiếu chứng từ',
  10: 'Kiểm tra giá thực tế',
  11: 'Thiếu dữ liệu định kỳ',
  12: 'Chưa quyết toán'
}
const STRIPE = { cao: 'var(--red)', tb: 'var(--amber)', nhac: 'var(--cyan)' }

export default function Warnings() {
  const { data, error, reload } = useCall<Warning[]>('warnings')
  const [level, setLevel] = useState<'all' | 'cao' | 'tb' | 'nhac'>('all')
  const [open, setOpen] = useState(true)
  const [editing, setEditing] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const toast = useToast()
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />

  const list = data.filter((w) => (level === 'all' || w.level === level) && (open ? w.status === 'moi' : w.status !== 'moi'))
  const count = (l: string) => data.filter((w) => w.status === 'moi' && (l === 'all' || w.level === l)).length

  const save = async (w: Warning, status: Warning['status'], n: string) => {
    try {
      await api.call('setWarningStatus', w.key, status, n)
      setEditing(null)
      setNote('')
      reload()
      toast({ kind: 'ok', text: status === 'moi' ? 'Đã mở lại cảnh báo.' : `Đã ghi nhận: ${STATUS_LABEL[status].toLowerCase()}.` })
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    }
  }

  return (
    <>
      <PageHead title="Cảnh báo" lead="Phần mềm tính lại cảnh báo sau mỗi lần import. Ghi kết quả kiểm tra để lưu lịch sử xử lý.">
        <div className="tabs" role="tablist">
          <button className={`tab ${open ? 'on' : ''}`} onClick={() => setOpen(true)}>
            Chưa xử lý
          </button>
          <button className={`tab ${!open ? 'on' : ''}`} onClick={() => setOpen(false)}>
            Đã xử lý
          </button>
        </div>
      </PageHead>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {(['all', 'cao', 'tb', 'nhac'] as const).map((l) => (
          <button key={l} className={`btn sm ${level === l ? '' : 'ghost'}`} onClick={() => setLevel(l)}>
            {{ all: 'Tất cả mức', cao: 'Cao', tb: 'Trung bình', nhac: 'Nhắc việc' }[l]}
            {open && <span className="faint num">{count(l)}</span>}
          </button>
        ))}
      </div>
      <section className="panel" style={{ padding: '4px 20px 4px 0' }}>
        {list.length === 0 && (
          <Empty title={open ? 'Không còn cảnh báo cần xử lý' : 'Chưa có cảnh báo nào được xử lý'}>
            {open ? 'Mọi khoản chi đang nằm trong ngưỡng đã đặt.' : 'Cảnh báo được đánh dấu sẽ hiện ở đây kèm ghi chú.'}
          </Empty>
        )}
        {list.map((w) => (
          <div key={w.key} className={`alert ${w.status !== 'moi' ? 'done' : ''}`}>
            <div className="alert-stripe" style={{ background: STRIPE[w.level] }} />
            <div>
              <div className="row wrap" style={{ gap: 8 }}>
                <span className="alert-title">{w.title}</span>
                <LevelBadge level={w.level} />
                <span className="faint" style={{ fontSize: 12.5 }}>
                  Kỳ {kyLabel(w.ky)}, quy tắc {w.rule}: {RULES[w.rule]}
                </span>
              </div>
              <div className="alert-detail">{w.detail}</div>
              {w.status !== 'moi' && (
                <div style={{ marginTop: 6, fontSize: 13 }}>
                  <span className={`badge ${w.status === 'da_kiem_tra' ? 'b-ok' : 'b-off'}`}>{STATUS_LABEL[w.status]}</span>{' '}
                  <span className="muted">{w.note}</span>
                </div>
              )}
              {editing === w.key && (
                <div className="row" style={{ marginTop: 10 }}>
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    autoFocus
                    placeholder="Kết quả kiểm tra, ví dụ: đã đối chiếu giá 3 cửa hàng, giá hợp lý"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <button className="btn primary sm" onClick={() => save(w, 'da_kiem_tra', note)}>
                    Lưu kết quả
                  </button>
                  <button className="btn ghost sm" onClick={() => setEditing(null)}>
                    Hủy
                  </button>
                </div>
              )}
            </div>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              {w.status === 'moi' ? (
                <>
                  <button className="btn sm" onClick={() => (setEditing(w.key), setNote(''))}>
                    <Check size={14} /> Đã kiểm tra
                  </button>
                  <button className="btn ghost sm" onClick={() => save(w, 'bo_qua', 'Bỏ qua')} title="Bỏ qua cảnh báo này">
                    <X size={14} /> Bỏ qua
                  </button>
                </>
              ) : (
                <button className="btn ghost sm" onClick={() => save(w, 'moi', '')}>
                  <RotateCcw size={14} /> Mở lại
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
    </>
  )
}
