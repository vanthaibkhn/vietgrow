import { CheckCircle2, Circle, Lock } from 'lucide-react'
import type { PeriodInfo } from '@shared/types'
import { api, errText, kyLabel, money, useCall } from '../lib'
import { ErrorBox, Loading, PageHead, useToast } from '../ui'
import { useApp } from '../App'

export default function Periods() {
  const { data, error, reload } = useCall<PeriodInfo[]>('periods')
  const toast = useToast()
  const { bump } = useApp()
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />

  const close = async (ky: string) => {
    if (!confirm(`Khóa kỳ ${kyLabel(ky)}? Sau khi khóa không import hay hủy lô có ngày trong tháng này được nữa.`)) return
    try {
      await api.call('closePeriod', ky)
      toast({ kind: 'ok', text: `Đã khóa kỳ ${kyLabel(ky)}.` })
      reload()
      bump()
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    }
  }

  return (
    <>
      <PageHead
        title="Quyết toán tháng"
        lead="Rà danh sách việc của từng tháng. Khi đủ điều kiện, khóa kỳ để chốt số cuối kỳ làm số đầu kỳ tháng sau."
      />
      <section className="panel" style={{ padding: '4px 24px' }}>
        {data.map((p) => {
          const ready = p.checklist.every((c) => c.ok)
          return (
            <div className="period" key={p.thang}>
              <div>
                <div className="num" style={{ fontSize: 22, fontWeight: 600 }}>
                  {kyLabel(p.thang)}
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Phát sinh <span className="num">{money(p.phatSinh)}</span> đ
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '2px 24px' }}>
                {p.checklist.map((c) => (
                  <div key={c.label} className="check" style={{ color: c.ok ? 'var(--text)' : 'var(--muted)', fontSize: 13.5 }}>
                    {c.ok ? <CheckCircle2 size={16} color="var(--green)" /> : <Circle size={16} color="var(--faint)" />}
                    {c.label}
                  </div>
                ))}
              </div>
              <div>
                {p.trangThai === 'khoa' ? (
                  <span className="badge b-ok">
                    <Lock size={12} /> Đã khóa
                  </span>
                ) : (
                  <button className={`btn ${ready ? 'primary' : ''}`} disabled={!ready} onClick={() => close(p.thang)}>
                    <Lock size={14} /> Khóa kỳ
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </section>
    </>
  )
}
