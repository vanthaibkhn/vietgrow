import { useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { kyLabel, money, qty, useCall } from '../lib'
import { Bar, Empty, ErrorBox, Loading, PageHead, Panel } from '../ui'

interface HM {
  ma: string
  ten: string
  tong: number
  vatTu: { maVt: string; ten: string; dvt: string; kl: number; donGia: number; thanhTien: number; klMua: number; tienMua: number }[]
  chiPhi: { loai: string; soTien: number }[]
}

export function Estimate() {
  const { data, error } = useCall<HM[]>('estimate')
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />
  const total = data.reduce((s, h) => s + h.tong, 0)
  if (!data.length)
    return (
      <>
        <PageHead title="Dự toán" />
        <Panel>
          <Empty title="Dự án chưa có dự toán">Xuất template T02, điền hạng mục, vật tư và chi phí, rồi import.</Empty>
        </Panel>
      </>
    )
  return (
    <>
      <PageHead title="Dự toán" lead="Từ template T02. Import lại T02 sẽ thay thế toàn bộ dự toán cũ.">
        <span className="muted">
          Tổng dự toán <b className="num" style={{ color: 'var(--text)' }}>{money(total)}</b> đ
        </span>
      </PageHead>
      <section className="panel" style={{ padding: '4px 20px' }}>
        <div
          className="faint"
          style={{ display: 'grid', gridTemplateColumns: '70px 1fr 160px 160px 120px', gap: 12, padding: '10px 4px', fontSize: 12.5, borderBottom: '1px solid var(--line)' }}
        >
          <span>Mã</span>
          <span>Hạng mục</span>
          <span style={{ textAlign: 'right' }}>Dự toán</span>
          <span style={{ textAlign: 'right' }}>Đã mua vật tư</span>
          <span>Mua / vật tư dự toán</span>
        </div>
        {data.map((h) => {
          const mua = h.vatTu.reduce((s, v) => s + v.tienMua, 0)
          const vt = h.vatTu.reduce((s, v) => s + v.thanhTien, 0)
          return (
            <details key={h.ma} className="hm">
              <summary>
                <span className="num faint">{h.ma}</span>
                <span className="row" style={{ gap: 6 }}>
                  <ChevronRight size={14} />
                  {h.ten}
                </span>
                <span className="num" style={{ textAlign: 'right' }}>
                  {money(h.tong)}
                </span>
                <span className="num" style={{ textAlign: 'right' }}>
                  {money(mua)}
                </span>
                <span>{vt ? <Bar value={(mua / vt) * 100} /> : null}</span>
              </summary>
              <div style={{ padding: '0 0 16px 82px' }}>
                {h.vatTu.length > 0 && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Vật tư</th>
                          <th className="r">KL dự toán</th>
                          <th className="r">Đơn giá DT</th>
                          <th className="r">Thành tiền</th>
                          <th className="r">KL đã mua</th>
                          <th className="r">Tiền đã mua</th>
                        </tr>
                      </thead>
                      <tbody>
                        {h.vatTu.map((v, i) => (
                          <tr key={i}>
                            <td>
                              <span className="faint num">{v.maVt}</span> {v.ten}
                            </td>
                            <td className="r num">
                              {qty(v.kl)} {v.dvt}
                            </td>
                            <td className="r num">{money(v.donGia)}</td>
                            <td className="r num">{money(v.thanhTien)}</td>
                            <td className="r num" style={{ color: v.klMua > v.kl ? 'var(--red)' : undefined }}>
                              {qty(v.klMua)}
                            </td>
                            <td className="r num">{money(v.tienMua)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {h.chiPhi.length > 0 && (
                  <div className="row wrap" style={{ marginTop: 10, gap: 18 }}>
                    {h.chiPhi.map((c, i) => (
                      <span key={i} className="muted">
                        {c.loai}: <b className="num" style={{ color: 'var(--text)' }}>{money(c.soTien)}</b>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </details>
          )
        })}
      </section>
    </>
  )
}

interface PriceRow {
  ky: string
  tinh: string
  ma_vt: string
  ten_vt: string
  dvt: string
  don_gia: number
  nguon: string
  giaMuaBQ: number | null
  giaKhaoSat: number | null
}

export function Prices() {
  const { data, error } = useCall<PriceRow[]>('prices')
  const kys = useMemo(() => [...new Set((data ?? []).map((r) => r.ky))].sort().reverse(), [data])
  const tinhs = useMemo(() => [...new Set((data ?? []).map((r) => r.tinh))].sort(), [data])
  const [ky, setKy] = useState('')
  const [tinh, setTinh] = useState('')
  if (error) return <ErrorBox text={error} />
  if (!data) return <Loading />
  const k = ky || kys[0]
  const t = tinh || tinhs[0]
  const rows = data.filter((r) => r.ky === k && r.tinh === t)
  return (
    <>
      <PageHead title="Bảng giá địa phương" lead="Từ template T01, dùng chung cho mọi dự án. So sánh giá công bố với giá mua bình quân và giá khảo sát thực tế của dự án đang mở.">
        <select className="input" value={k} onChange={(e) => setKy(e.target.value)} aria-label="Kỳ">
          {kys.map((x) => (
            <option key={x} value={x}>
              Tháng {kyLabel(x)}
            </option>
          ))}
        </select>
        <select className="input" value={t} onChange={(e) => setTinh(e.target.value)} aria-label="Tỉnh">
          {tinhs.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </PageHead>
      {rows.length === 0 ? (
        <Panel>
          <Empty title="Chưa có bảng giá">Xuất template T01, điền giá công bố của tháng, rồi import.</Empty>
        </Panel>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Vật tư</th>
                <th>ĐVT</th>
                <th className="r">Giá công bố</th>
                <th className="r">Giá mua bình quân</th>
                <th className="r">Chênh lệch</th>
                <th className="r">Giá khảo sát</th>
                <th>Nguồn</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const diff = r.giaMuaBQ ? ((r.giaMuaBQ - r.don_gia) / r.don_gia) * 100 : null
                return (
                  <tr key={r.ma_vt}>
                    <td>
                      <span className="faint num">{r.ma_vt}</span> {r.ten_vt}
                    </td>
                    <td className="muted">{r.dvt}</td>
                    <td className="r num">{money(r.don_gia)}</td>
                    <td className="r num">{r.giaMuaBQ ? money(r.giaMuaBQ) : <span className="faint">chưa mua</span>}</td>
                    <td className="r num">
                      {diff == null ? (
                        ''
                      ) : (
                        <span className={`badge ${diff > 5 ? 'b-cao' : diff > 0 ? 'b-tb' : 'b-ok'}`}>
                          {diff > 0 ? '+' : ''}
                          {diff.toFixed(1)}%
                        </span>
                      )}
                    </td>
                    <td className="r num">{r.giaKhaoSat ? money(r.giaKhaoSat) : ''}</td>
                    <td className="muted" style={{ fontSize: 12.5 }}>
                      {r.nguon}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
