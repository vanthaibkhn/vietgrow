// Kiểm tra đầu-cuối phần lõi (không cần Electron): tạo demo, xuất template, import, tính toán, xuất báo cáo.
import fs from 'fs'
import os from 'os'
import path from 'path'
import { Service } from '../src/main/core/service'

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN')

async function main() {
  const root = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'qlcp-'))
  console.log('Thư mục dữ liệu:', root)
  const svc = new Service(root)
  await svc.init()
  await svc.createDemo()
  const st = svc.state()
  console.log('Dự án:', st.projects.map((p) => p.ma).join(', '))

  const dash = svc.dashboard()
  console.log('Dự toán', fmt(dash.duToan), '| Lũy kế', fmt(dash.luyKe), '| Đầu kỳ', fmt(dash.dauKy), '| Phát sinh', fmt(dash.phatSinh))
  console.log('Tồn', fmt(dash.giaTriTon), '| Tạm ứng chưa QT', fmt(dash.tamUngChuaQT), '| Cảnh báo', JSON.stringify(dash.canhBao))
  console.log('Theo tháng', dash.theoThang.map((m) => `${m.thang}:${fmt(m.vatTu + m.boiDuong + m.khac)}`).join(' '))

  const ws = svc.warnings()
  const byRule = new Map<number, number>()
  ws.forEach((w) => byRule.set(w.rule, (byRule.get(w.rule) ?? 0) + 1))
  console.log('Cảnh báo theo quy tắc', JSON.stringify([...byRule.entries()].sort((a, b) => a[0] - b[0])))
  ws.slice(0, 4).forEach((w) => console.log(' -', w.level, w.title, '|', w.detail))

  const inv = svc.inventory()
  inv.slice(0, 4).forEach((i) => console.log(' kho', i.ma, i.ten, 'tồn', i.ton, 'dùng', fmt(i.dungLuyKe), 'giá trị', fmt(i.giaTriTon)))
  const adv = svc.advances()
  adv.people.forEach((p) => console.log(' TU', p.nguoi, 'số dư', fmt(p.soDu)))

  const dir = await svc.exportTemplates(['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08'])
  console.log('Template:', fs.readdirSync(dir).join(', '))

  // Thử import file mẫu có lỗi
  const tryFile = path.join(st.current!.folder, 'mau-thu-import', 'DEMO01_T03_thu-import.xlsx')
  const pv = await svc.previewImport(tryFile)
  console.log('Xem trước:', pv.template, pv.counts, 'fatal', pv.fatal, 'chưa có mã', pv.unmapped.map((u) => u.ten))
  pv.rows.forEach((r) => console.log(`  dòng ${r.row} [${r.status}]`, r.messages.join(' ')))
  const res = await svc.commitImport(pv.token, { 'ong nhua pvc d60': '__new__' })
  console.log('Ghi sổ:', res)
  const again = await svc.previewImport(tryFile)
  console.log('Import lại cùng file:', again.fatal)

  console.log('Kỳ:', svc.periods().map((p) => `${p.thang}:${p.trangThai}`).join(' '))
  const rep = await svc.exportReport()
  console.log('Báo cáo:', rep)
  svc.undoImport('project', res.loId)
  console.log('Hủy lô', res.loId, 'xong. Lũy kế sau hủy', fmt(svc.dashboard().luyKe))
  const est = svc.estimate()
  console.log('Dự toán HM:', est.map((h) => `${h.ma}:${fmt(h.tong)}`).join(' '))
  console.log('Bảng giá:', svc.prices().length, 'dòng')
  console.log('OK')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
