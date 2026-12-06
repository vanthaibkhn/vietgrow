import { createContext, useContext, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'
import type { MonthPoint } from '@shared/types'
import { kyLabel, moneyShort } from './lib'

// ---------- Thông báo ----------
type Toast = { kind: 'ok' | 'err'; text: string } | null
const ToastCtx = createContext<(t: Toast) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<Toast>(null)
  const show = (x: Toast) => {
    setT(x)
    if (x) setTimeout(() => setT((cur) => (cur === x ? null : cur)), x.kind === 'err' ? 9000 : 4500)
  }
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <div className={`toast ${t.kind}`} role="status">
          {t.kind === 'ok' ? <CheckCircle2 size={18} color="var(--green)" /> : <AlertTriangle size={18} color="var(--red)" />}
          <div style={{ flex: 1 }}>{t.text}</div>
          <button className="btn ghost sm" onClick={() => setT(null)} aria-label="Đóng">
            <X size={14} />
          </button>
        </div>
      )}
    </ToastCtx.Provider>
  )
}

// ---------- Khối ----------
export function PageHead({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  )
}

export function Panel({ title, aside, children, style }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; style?: React.CSSProperties }) {
  return (
    <section className="panel" style={style}>
      {(title || aside) && (
        <div className="panel-head">
          {typeof title === 'string' ? <h2>{title}</h2> : title}
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <div>{children}</div>
    </div>
  )
}

export function Loading() {
  return <div className="empty faint">Đang tải…</div>
}

export function ErrorBox({ text }: { text: string }) {
  return (
    <div className="panel" style={{ borderColor: 'var(--red)' }}>
      <div className="row">
        <AlertTriangle size={18} color="var(--red)" />
        {text}
      </div>
    </div>
  )
}

export function Bar({ value, warnAt = 80, overAt = 100 }: { value: number; warnAt?: number; overAt?: number }) {
  const cls = value >= overAt ? 'bar over' : value >= warnAt ? 'bar warn' : 'bar'
  return (
    <div className={cls} title={`${Math.round(value)}%`}>
      <span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  )
}

export function Money({ v, short }: { v: number; short?: boolean }) {
  if (short) {
    const s = moneyShort(v)
    return (
      <span className="num">
        {s.v}
        <span className="muted" style={{ fontSize: '0.72em', marginLeft: 4 }}>
          {s.u}
        </span>
      </span>
    )
  }
  return <span className="num">{Math.round(v).toLocaleString('vi-VN')}</span>
}

// ---------- Biểu đồ cột chồng theo tháng ----------
const SERIES = [
  { key: 'vatTu', label: 'Vật tư', color: 'var(--cyan)' },
  { key: 'boiDuong', label: 'Bồi dưỡng nhân công', color: 'var(--violet)' },
  { key: 'khac', label: 'Chi phí khác', color: 'var(--amber)' }
] as const

export function MonthChart({ data, selected }: { data: MonthPoint[]; selected: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 640
  const H = 240
  const pad = { l: 56, r: 12, t: 16, b: 32 }
  const max = Math.max(1, ...data.map((d) => d.vatTu + d.boiDuong + d.khac))
  const niceMax = niceCeil(max)
  const iw = W - pad.l - pad.r
  const ih = H - pad.t - pad.b
  const bw = Math.min(56, (iw / Math.max(1, data.length)) * 0.55)
  const x = (i: number) => pad.l + (iw / data.length) * (i + 0.5)
  const y = (v: number) => pad.t + ih - (v / niceMax) * ih
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax)
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Chi phí theo tháng">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="chart-tip">
              {moneyShort(t).v} {moneyShort(t).u}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          let acc = 0
          const on = d.thang === selected
          return (
            <g key={d.thang} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x(i) - (iw / data.length) / 2} y={pad.t} width={iw / data.length} height={ih} fill="transparent" />
              {SERIES.map((s) => {
                const v = d[s.key]
                const y0 = y(acc + v)
                const h = y(acc) - y0
                acc += v
                return v > 0 ? (
                  <rect key={s.key} x={x(i) - bw / 2} y={y0} width={bw} height={Math.max(0, h - 1)} rx={2} fill={s.color} opacity={on || hover === i ? 1 : 0.55} />
                ) : null
              })}
              <text x={x(i)} y={H - 10} textAnchor="middle" className="chart-tip" style={{ fill: on ? 'var(--text)' : undefined }}>
                {kyLabel(d.thang)}
              </text>
            </g>
          )
        })}
        {hover != null && data[hover] && (
          <g pointerEvents="none">
            {(() => {
              const d = data[hover]
              const tot = d.vatTu + d.boiDuong + d.khac
              const bx = Math.min(W - 190, x(hover) + bw / 2 + 8)
              return (
                <>
                  <rect x={bx} y={pad.t} width={180} height={88} rx={8} fill="var(--panel-solid)" stroke="var(--line-strong)" />
                  <text x={bx + 12} y={pad.t + 20} fill="var(--text)" fontSize={12.5} fontWeight={600}>
                    Tháng {kyLabel(d.thang)}: {moneyShort(tot).v} {moneyShort(tot).u}
                  </text>
                  {SERIES.map((s, k) => (
                    <text key={s.key} x={bx + 12} y={pad.t + 40 + k * 16} fontSize={12} fill="var(--muted)">
                      <tspan fill={s.color}>■ </tspan>
                      {s.label}: {moneyShort(d[s.key]).v} {moneyShort(d[s.key]).u}
                    </text>
                  ))}
                </>
              )
            })()}
          </g>
        )}
      </svg>
      <div className="legend" style={{ marginTop: 6 }}>
        {SERIES.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  )
}

function niceCeil(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const m = v / p
  const n = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10
  return n * p
}

// ---------- Thẻ mức cảnh báo ----------
export function LevelBadge({ level }: { level: 'cao' | 'tb' | 'nhac' }) {
  const label = { cao: 'Cao', tb: 'Trung bình', nhac: 'Nhắc việc' }[level]
  return (
    <span className={`badge b-${level}`}>
      <span className="dot" />
      {label}
    </span>
  )
}
