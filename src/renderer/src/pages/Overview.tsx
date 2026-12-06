import { FileSpreadsheet } from 'lucide-react'
import type { Dashboard, Thresholds } from '@shared/types'
import { api, dmy, errText, kyLabel, money, moneyShort, pct, useCall } from '../lib'
import { Bar, ErrorBox, LevelBadge, Loading, Money, MonthChart, PageHead, Panel, useToast } from '../ui'
import { useApp } from '../App'

export default function Overview() {
  const { state, ky, go } = useApp()
  const toast = useToast()
  const { data: d, error } = useCall<Dashboard>('dashboard', [ky], [ky])
  const cat = useCall<{ thresholds: Thresholds | null }>('catalog')
  if (error) return <ErrorBox text={error} />
  if (!d) return <Loading />
  const p = state.current!
  const th = cat.data?.thresholds
  const dt = d.duToan || 1
  const usedPct = Math.max(0, ((d.luyKe - d.giaTriTon) / dt) * 100)
  const stockPct = Math.max(0, (d.giaTriTon / dt) * 100)
  const spentPct = (d.luyKe / dt) * 100
  const remain = d.duToan - d.luyKe
  const big = moneyShort(d.luyKe)

  const exportReport = async () => {
    try {
      const f = await api.call<string>('exportReport', ky)
      toast({ kind: 'ok', text: 'Đã xuất báo cáo Excel.' })
      api.showItem(f)
    } catch (e) {
      toast({ kind: 'err', text: errText(e) })
    }
  }

  return (
    <>
      <PageHead
        title={p.ten}
        lead={`Mã ${p.ma}, thi công tại ${p.tinh}, bắt đầu ${dmy(p.ngayBatDau)}. Số liệu tính đến hết kỳ ${kyLabel(ky)}.`}
      >
        <button className="btn" onClick={exportReport}>
          <FileSpreadsheet size={16} /> Xuất báo cáo Excel
        </button>
      </PageHead>

      <section className="panel ruler-panel" aria-label="Thước ngân sách">
        <div className="ruler-top">
          <div>
            <div className="muted">Đã chi lũy kế</div>
            <div className="ruler-big">
              {big.v}
              <small>{big.u}</small>
            </div>
            <div className="muted" style={{ marginTop: 6 }}>
              bằng <b style={{ color: spentPct >= 100 ? 'var(--red)' : 'var(--text)' }}>{pct(spentPct)}</b> dự toán{' '}
              <Money v={d.duToan} short />, trong đó vật tư còn tồn trị giá <Money v={d.giaTriTon} short />
            </div>
          </div>
          <div className="legend">
            <span>
              <i style={{ background: 'var(--cyan)' }} />
              Đã dùng <Money v={d.luyKe - d.giaTriTon} short />
            </span>
            <span>
              <i style={{ background: 'repeating-linear-gradient(135deg, rgba(92,225,230,.6) 0 3px, rgba(92,225,230,.15) 3px 6px)' }} />
              Vật tư còn tồn <Money v={d.giaTriTon} short />
            </span>
            <span>
              <i style={{ background: 'rgba(7,13,26,.9)', border: '1px solid var(--line-strong)' }} />
              Còn lại <Money v={remain} short />
            </span>
          </div>
        </div>
        <div className="ruler">
          <div className="ruler-track">
            <div className="ruler-used" style={{ width: `${Math.min(100, usedPct)}%` }} />
            <div className="ruler-stock" style={{ left: `${Math.min(100, usedPct)}%`, width: `${Math.min(100 - Math.min(100, usedPct), stockPct)}%` }} />
          </div>
          <div className="ruler-ticks" />
          {th && (
            <div className="ruler-mark" style={{ left: `${th.cpVangPct}%` }}>
              <span>Ngưỡng cảnh báo {th.cpVangPct}%</span>
            </div>
          )}
          <div className="ruler-scale" aria-hidden>
            {[0, 25, 50, 75, 100].map((x) => (
              <span key={x} style={{ left: `${x}%`, transform: x === 0 ? 'none' : x === 100 ? 'translateX(-100%)' : 'translateX(-50%)' }}>
                {x}%
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="stats" style={{ marginTop: 16 }}>
        <Stat label="Đầu kỳ" value={d.dauKy} note={`Lũy kế đến hết tháng trước`} />
        <Stat label={`Phát sinh kỳ ${kyLabel(ky)}`} value={d.phatSinh} note={`${d.theoThang.length} tháng có số liệu`} />
        <Stat label="Cuối kỳ (lũy kế)" value={d.cuoiKy} note="Đầu kỳ + phát sinh" />
        <Stat label="Còn lại so với dự toán" value={remain} note={remain < 0 ? 'Đã vượt dự toán' : 'Dự toán − lũy kế'} warn={remain < 0} />
        <Stat label="Tạm ứng chưa quyết toán" value={d.tamUngChuaQT} note="Tổng số dư các người nhận" />
      </div>

      <div className="grid g-main" style={{ marginTop: 16 }}>
        <Panel title="Chi phí theo tháng" aside={<span className="faint">Di chuột lên cột để xem chi tiết</span>}>
          <MonthChart data={d.theoThang} selected={ky} />
        </Panel>
        <Panel
          title="Cảnh báo cần xử lý"
          aside={
            <button className="link" onClick={() => go('canh-bao')}>
              Xem tất cả
            </button>
          }
        >
          <div className="row" style={{ gap: 8, marginBottom: 10 }}>
            <span className="badge b-cao">{d.canhBao.cao} mức Cao</span>
            <span className="badge b-tb">{d.canhBao.tb} Trung bình</span>
            <span className="badge b-nhac">{d.canhBao.nhac} Nhắc việc</span>
          </div>
          {d.topCanhBao.length === 0 && <div className="muted">Không còn cảnh báo mới.</div>}
          {d.topCanhBao.map((w) => (
            <div key={w.key} style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <b style={{ fontWeight: 600 }}>{w.title}</b>
                <LevelBadge level={w.level} />
              </div>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                {w.detail}
              </div>
            </div>
          ))}
        </Panel>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Panel title="Theo hạng mục">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hạng mục</th>
                  <th className="r">Dự toán</th>
                  <th className="r">Thực tế</th>
                  <th style={{ width: 140 }}>Tiến độ chi</th>
                </tr>
              </thead>
              <tbody>
                {d.theoHangMuc.map((h) => (
                  <tr key={h.ma}>
                    <td>
                      <span className="faint num">{h.ma}</span> {h.ten}
                    </td>
                    <td className="r num">{h.duToan ? money(h.duToan) : '—'}</td>
                    <td className="r num">{money(h.thucTe)}</td>
                    <td>
                      {h.duToan ? (
                        <div className="row">
                          <Bar value={h.pct} warnAt={th?.cpVangPct} overAt={th?.cpDoPct} />
                          <span className="num faint" style={{ fontSize: 12 }}>
                            {pct(h.pct)}
                          </span>
                        </div>
                      ) : (
                        <span className="faint">không có dự toán</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Theo nhóm chi phí" aside={<span className="faint">Lũy kế đến hết kỳ</span>}>
          <div className="stack" style={{ gap: 12 }}>
            {d.theoNhom.map((g) => (
              <div key={g.nhom}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span>{g.nhom}</span>
                  <span className="num">{money(g.soTien)}</span>
                </div>
                <div className="bar" style={{ marginTop: 6 }}>
                  <span style={{ width: `${(g.soTien / (d.theoNhom[0]?.soTien || 1)) * 100}%`, background: g.nhom === 'Vật tư' ? 'var(--cyan)' : g.nhom.startsWith('Bồi') ? 'var(--violet)' : 'var(--amber)' }} />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  )
}

function Stat({ label, value, note, warn }: { label: string; value: number; note: string; warn?: boolean }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={warn ? { color: 'var(--red)' } : undefined}>
        <Money v={value} short />
      </div>
      <div className="stat-note">{note}</div>
    </div>
  )
}
