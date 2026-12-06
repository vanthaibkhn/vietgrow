import { useMemo, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import type { AdvanceRow, InventoryRow, PersonAdvance } from '@shared/types'
import { dmy, kyLabel, money, qty, useCall } from '../lib'
import { Bar, Empty, ErrorBox, Loading, Money, PageHead, Panel } from '../ui'
import { useApp } from '../App'

type Row = Record<string, unknown>
interface Col {
  h: string
  r?: boolean
  wrap?: boolean
  render: (x: Row) => ReactNode
  text?: (x: Row) => string
}

function Ledger({ kind, title, lead, cols, amountKey }: { kind: string; title: string; lead: string; cols: Col[]; amountKey: string }) {
  const { data, error } = useCall<Row[]>('ledger', [kind])
  const [q, setQ] = useState('')
  const [month, setMonth] = useState('all')
  const months = useMemo(() => [...new Set((data ?? []).map((r) => String(r.ngay ?? '').slice(0, 7)))].filter(Boolean).sort().reverse(), [data])
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />
  const nq = q.trim().toLowerCase()
  const rows = data.filter(
    (r) => (month === 'all' || String(r.ngay).startsWith(month)) && (!nq || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(nq)))
  )
  const total = rows.reduce((s, r) => s + (Number(r[amountKey]) || 0), 0)
  return (
    <>
      <PageHead title={title} lead={lead} />
      <div className="row wrap" style={{ marginBottom: 14, justifyContent: 'space-between' }}>
        <div className="row">
          <div className="row" style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, color: 'var(--faint)' }} />
            <input className="input" style={{ paddingLeft: 32, width: 300 }} placeholder="Tìm theo tên, người, nhà cung cấp…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Lọc tháng">
            <option value="all">Tất cả tháng</option>
            {months.map((m) => (
              <option key={m} value={m}>
                Tháng {kyLabel(m)}
              </option>
            ))}
          </select>
        </div>
        <div className="muted">
          {rows.length} dòng, tổng <b className="num" style={{ color: 'var(--text)' }}>{money(total)}</b> đ
        </div>
      </div>
      {rows.length === 0 ? (
        <Panel>
          <Empty title="Chưa có dòng nào">Import file Excel tương ứng ở mục Import Excel.</Empty>
        </Panel>
      ) : (
        <div className="table-wrap" style={{ maxHeight: 'calc(100vh - 260px)' }}>
          <table className="ledger">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.h} className={c.r ? 'r' : ''}>
                    {c.h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.id)}>
                  {cols.map((c) => (
                    <td key={c.h} className={c.r ? 'r num' : c.wrap ? 'wrap-cell' : ''}>
                      {c.render(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

const Doc = ({ r }: { r: Row }) => (r.file_ct ? <span className="muted">{String(r.file_ct)}</span> : <span className="badge b-tb">Thiếu</span>)
const s = (v: unknown) => (v == null ? '' : String(v))

export function Purchases() {
  return (
    <Ledger
      kind="mua"
      title="Mua vật tư"
      lead="Từ template T03. Đơn giá được so với giá địa phương cùng tháng và đơn giá dự toán."
      amountKey="thanh_tien"
      cols={[
        { h: 'Ngày', render: (r) => <span className="num">{dmy(s(r.ngay))}</span> },
        { h: 'Phiếu', render: (r) => <span className="num">{s(r.so_phieu)}</span> },
        {
          h: 'Vật tư',
          render: (r) => (
            <>
              <span className="faint num">{s(r.ma_vt)}</span> {s(r.ten_vt)}
            </>
          )
        },
        { h: 'HM', render: (r) => <span title={s(r.ten_hm)}>{s(r.ma_hm)}</span> },
        { h: 'Số lượng', r: true, render: (r) => `${qty(Number(r.so_luong))} ${s(r.dvt)}` },
        {
          h: 'Đơn giá',
          r: true,
          render: (r) => {
            const dg = Number(r.don_gia)
            const gl = r.gia_dia_phuong as number | null
            const gd = r.gia_du_toan as number | null
            const overL = gl && dg > gl * 1.05
            const overD = gd && dg > gd
            return (
              <div>
                <span style={{ color: overL || overD ? 'var(--red)' : undefined }}>{money(dg)}</span>
                <div className="faint" style={{ fontSize: 11.5 }}>
                  {gl ? `ĐP ${money(gl)}` : 'chưa có giá ĐP'}
                  {gd ? `, DT ${money(gd)}` : ''}
                </div>
              </div>
            )
          }
        },
        { h: 'Thành tiền', r: true, render: (r) => money(Number(r.thanh_tien)) },
        { h: 'Người mua', render: (r) => s(r.nguoi_mua) },
        { h: 'Nhà cung cấp', render: (r) => s(r.ncc) },
        { h: 'Tạm ứng', render: (r) => s(r.ma_tu) },
        { h: 'Chứng từ', render: (r) => <Doc r={r} /> }
      ]}
    />
  )
}

export function OtherCosts() {
  return (
    <Ledger
      kind="khac"
      title="Chi phí khác"
      lead="Từ template T04: tiếp khách, di chuyển, xăng dầu, điện, nước, phát sinh."
      amountKey="so_tien"
      cols={[
        { h: 'Ngày', render: (r) => <span className="num">{dmy(s(r.ngay))}</span> },
        { h: 'Loại', render: (r) => <span className="badge b-off">{s(r.loai)}</span> },
        { h: 'Nội dung', wrap: true, render: (r) => s(r.noi_dung) },
        { h: 'Người chi', render: (r) => s(r.nguoi_chi) },
        { h: 'HM', render: (r) => s(r.ma_hm) || <span className="faint">chung</span> },
        { h: 'Số tiền', r: true, render: (r) => money(Number(r.so_tien)) },
        { h: 'Tạm ứng', render: (r) => s(r.ma_tu) },
        { h: 'Chứng từ', render: (r) => <Doc r={r} /> }
      ]}
    />
  )
}

export function Bonuses() {
  return (
    <Ledger
      kind="boiduong"
      title="Bồi dưỡng nhân công"
      lead="Từ template T05: các khoản ngoài tiền nhân công trong dự toán."
      amountKey="so_tien"
      cols={[
        { h: 'Ngày', render: (r) => <span className="num">{dmy(s(r.ngay))}</span> },
        { h: 'Tổ/người nhận', render: (r) => s(r.nguoi_nhan) },
        { h: 'HM', render: (r) => s(r.ma_hm) },
        { h: 'Số công', r: true, render: (r) => qty(r.so_cong as number) },
        { h: 'Mức/công', r: true, render: (r) => money(r.muc_cong as number) },
        { h: 'Số tiền', r: true, render: (r) => money(Number(r.so_tien)) },
        { h: 'Lý do', wrap: true, render: (r) => s(r.ly_do) },
        { h: 'Chứng từ', render: (r) => <Doc r={r} /> }
      ]}
    />
  )
}

export function Advances() {
  const { data, error } = useCall<{ rows: AdvanceRow[]; people: PersonAdvance[] }>('advances')
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />
  return (
    <>
      <PageHead title="Tạm ứng" lead="Số dư = tạm ứng − các khoản chi ghi “Chi từ tạm ứng” − hoàn ứng. Dữ liệu từ T06 và cột tạm ứng của T03/T04/T05." />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        {data.people.map((p) => (
          <Panel key={p.nguoi} title={p.nguoi}>
            <div className="stat-value" style={{ color: p.soDu > 0 ? 'var(--amber)' : 'var(--green)' }}>
              <Money v={p.soDu} short />
            </div>
            <div className="stat-note">số dư chưa quyết toán</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>
              Tạm ứng {money(p.tamUng)}, đã chi {money(p.daChi)}, hoàn {money(p.hoanUng)}
            </div>
          </Panel>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mã TU</th>
              <th>Người nhận</th>
              <th>Ngày</th>
              <th>Mục đích</th>
              <th className="r">Tạm ứng</th>
              <th className="r">Đã chi</th>
              <th className="r">Hoàn ứng</th>
              <th className="r">Còn lại</th>
              <th>Hạn quyết toán</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.maTu}>
                <td className="num">{r.maTu}</td>
                <td>{r.nguoi}</td>
                <td className="num">{dmy(r.ngay)}</td>
                <td className="muted">{r.mucDich}</td>
                <td className="r num">{money(r.soTien)}</td>
                <td className="r num">{money(r.daChi)}</td>
                <td className="r num">{money(r.hoanUng)}</td>
                <td className="r num" style={{ color: r.conLai > 0 ? 'var(--amber)' : undefined }}>
                  {money(r.conLai)}
                </td>
                <td>{r.quaHan ? <span className="badge b-cao">Quá hạn {dmy(r.han)}</span> : <span className="num">{dmy(r.han)}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Inventory() {
  const { ky } = useApp()
  const { data, error } = useCall<InventoryRow[]>('inventory', [ky], [ky])
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />
  const totalValue = data.reduce((s, r) => s + r.giaTriTon, 0)
  return (
    <>
      <PageHead
        title="Kho vật tư"
        lead={`Tồn tính theo kiểm kê cuối tháng (T07): dùng trong tháng = tồn đầu + mua − tồn thực tế. Tháng chưa kiểm kê thì tồn là ước tính. Kỳ ${kyLabel(ky)}.`}
      >
        <span className="muted">
          Giá trị tồn <b className="num" style={{ color: 'var(--text)' }}>{money(totalValue)}</b> đ
        </span>
      </PageHead>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Vật tư</th>
              <th>ĐVT</th>
              <th className="r">KL dự toán</th>
              <th className="r">Mua lũy kế</th>
              <th className="r">Dùng lũy kế</th>
              <th style={{ width: 150 }}>Đã dùng / dự toán</th>
              <th className="r">Mua trong kỳ</th>
              <th className="r">Tồn</th>
              <th className="r">Giá trị tồn</th>
              <th className="r">Còn phải mua</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => {
              const p = r.klDuToan ? (r.dungLuyKe / r.klDuToan) * 100 : 0
              return (
                <tr key={r.ma}>
                  <td>
                    <span className="faint num">{r.ma}</span> {r.ten}
                  </td>
                  <td className="muted">{r.dvt}</td>
                  <td className="r num">{qty(r.klDuToan)}</td>
                  <td className="r num">{qty(r.muaLuyKe)}</td>
                  <td className="r num">{qty(r.dungLuyKe)}</td>
                  <td>
                    {r.klDuToan ? (
                      <div className="row">
                        <Bar value={p} />
                        <span className="faint num" style={{ fontSize: 12 }}>
                          {Math.round(p)}%
                        </span>
                      </div>
                    ) : (
                      <span className="faint">ngoài dự toán</span>
                    )}
                  </td>
                  <td className="r num">{qty(r.muaKy)}</td>
                  <td className="r num">
                    {qty(r.ton)}
                    {r.tonUocTinh && (
                      <div className="faint" style={{ fontSize: 11 }}>
                        ước tính
                      </div>
                    )}
                  </td>
                  <td className="r num">{money(r.giaTriTon)}</td>
                  <td className="r num">{qty(r.canMuaThem)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
