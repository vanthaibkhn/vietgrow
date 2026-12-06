# Quản lý chi phí thi công (bản demo)

Phần mềm desktop cho kế toán trưởng tự quản lý chi phí các dự án thi công của đơn vị. Phần mềm chạy offline trên một máy Windows, không cần internet, không gọi AI. Mọi dữ liệu đi vào qua bộ template Excel chuẩn T01–T08. Nhân sự có thể dùng AI ở bên ngoài phần mềm để đọc chứng từ và điền vào template.

## Bản demo có gì

- **Tổng quan**: thước ngân sách (đã dùng, vật tư còn tồn, còn lại so với dự toán), đầu kỳ, phát sinh, cuối kỳ, chi theo tháng, theo hạng mục, theo nhóm chi phí; xuất báo cáo Excel.
- **12 quy tắc cảnh báo**: giá mua cao hơn giá địa phương, vượt đơn giá hoặc khối lượng dự toán, mua khi còn tồn, hao hụt bất thường, chi phí khác tăng đột biến, tạm ứng quá hạn, thiếu chứng từ, nhắc kiểm tra giá thực tế, nhắc khóa kỳ… Mỗi cảnh báo ghi được kết quả kiểm tra.
- **Xuất template** T01–T08 cho từng dự án, có sẵn mã dự án, danh sách chọn và câu lệnh mẫu cho AI.
- **Import Excel** có kiểm tra theo ba lớp (file, dòng, nghiệp vụ), xem trước, ghép mã vật tư, xuất file dòng lỗi, hủy theo lô.
- **Sổ chi phí**: mua vật tư, chi phí khác, bồi dưỡng nhân công, tạm ứng, kho vật tư (tồn theo kiểm kê cuối tháng).
- **Dự toán**, **bảng giá địa phương**, **quyết toán và khóa kỳ tháng**, **danh mục và ngưỡng cảnh báo**.
- **Dự án mẫu DEMO01** với 3 tháng số liệu để xem thử ngay (bấm "Tạo dự án mẫu" ở mục Dự án & dữ liệu).

## Build ra file cài trên máy Windows

Cần cài một lần:

1. **Node.js 20 LTS**: tải bản Windows Installer (.msi) tại https://nodejs.org, cài mặc định.
2. **Git for Windows**: https://git-scm.com/download/win, cài mặc định.

Mở **PowerShell** rồi chạy:

```powershell
# 1. Lấy mã nguồn
git clone https://github.com/vanthaibkhn/vietgrow.git
cd vietgrow

# 2. Cài thư viện (lần đầu mất vài phút)
npm ci

# 3. (Tùy chọn) Chạy kiểm thử phần lõi
npm test

# 4. Đóng gói ra file cài
npm run dist:win
```

Kết quả nằm trong thư mục `release\`:

- `QuanLyChiPhiThiCong-Setup-0.1.0.exe`: bộ cài, tạo biểu tượng trên Desktop.
- `QuanLyChiPhiThiCong-Portable-0.1.0.exe`: bản chạy ngay, không cần cài.

Lần sau khi có code mới chỉ cần:

```powershell
git pull
npm ci
npm run dist:win
```

Muốn chạy thử khi đang sửa code (không cần đóng gói): `npm run dev`.

> Windows SmartScreen có thể cảnh báo vì file chưa ký số. Bấm **More info → Run anyway**. Muốn hết cảnh báo cần mua chứng thư ký mã (code signing).

## Build tự động trên GitHub

Repo có sẵn `.github/workflows/build-windows.yml`. Mỗi lần đẩy code lên nhánh `main`, GitHub tự build trên máy Windows của GitHub:

1. Vào tab **Actions** của repo, mở lần chạy mới nhất.
2. Tải file `QuanLyChiPhiThiCong-windows` ở mục **Artifacts** (file zip chứa 2 file .exe).

Đẩy một tag dạng `v0.1.0` (`git tag v0.1.0 && git push --tags`) thì file .exe được đưa lên mục **Releases**.

## Dữ liệu nằm ở đâu

Mặc định: `Documents\QuanLyChiPhi\` (đổi được ở mục Dự án & dữ liệu).

```text
QuanLyChiPhi\
 ├─ thu-vien-chung\thu-vien-chung.db   danh mục, bảng giá địa phương
 ├─ du-an\DEMO01_...\
 │   ├─ du-an.db                       dự toán, mua, chi, tạm ứng, kỳ, cảnh báo
 │   ├─ template\                      bộ template đã xuất
 │   ├─ da-import\yyyy-mm\             bản sao file đã import + file dòng lỗi
 │   ├─ bao-cao\                       báo cáo Excel đã xuất
 │   ├─ mau-da-dien\                   (dự án mẫu) các file đã điền dùng để tạo dữ liệu
 │   └─ mau-thu-import\                (dự án mẫu) một file T03 có lỗi để thử import
 └─ sao-luu\yyyy-mm-dd\                sao lưu tự động mỗi lần mở, giữ 14 bản
```

Sao lưu hoặc chuyển máy: chép cả thư mục `QuanLyChiPhi`.

## Bộ template

| Mã | Tên | Người lập |
| --- | --- | --- |
| T01 | Bảng giá vật tư địa phương (dùng chung) | Kế toán trưởng |
| T02 | Dự toán (hạng mục, vật tư, chi phí) | Kế toán trưởng |
| T03 | Phiếu mua vật tư | Nhân sự mua vật tư |
| T04 | Chi phí khác | Tài chính công trường |
| T05 | Bồi dưỡng nhân công | Tài chính công trường |
| T06 | Tạm ứng / hoàn ứng | Tài chính công trường |
| T07 | Kiểm kê tồn cuối tháng | Tài chính công trường |
| T08 | Khảo sát giá thực tế | Nhân sự mua vật tư |

Mỗi file có các sheet `_THONG_TIN` (mã template, phiên bản, mã dự án), sheet dữ liệu, `DANH_MUC` (danh sách chọn) và `HUONG_DAN` (giải thích cột và câu lệnh mẫu cho AI). Định nghĩa cột nằm ở `src/shared/templates.ts`; đổi cấu trúc thì tăng `TEMPLATE_VERSION`.

## Cấu trúc mã nguồn

```text
src/
 ├─ shared/            định nghĩa template, kiểu dữ liệu dùng chung
 ├─ main/              tiến trình chính Electron
 │   ├─ index.ts       cửa sổ, IPC
 │   └─ core/          phần lõi, chạy được không cần Electron
 │       ├─ db.ts            SQLite (sql.js, không cần biên dịch native)
 │       ├─ workspace.ts     thư mục dữ liệu, dự án
 │       ├─ excel-templates.ts sinh template Excel
 │       ├─ importer.ts      đọc, kiểm tra, ghi sổ, hủy lô
 │       ├─ calc.ts          tổng hợp, tồn kho, tạm ứng, cảnh báo, kỳ
 │       ├─ service.ts       các lệnh giao diện gọi
 │       └─ demo.ts          tạo dự án mẫu qua đúng luồng import
 ├─ preload/           cầu nối an toàn giữa giao diện và tiến trình chính
 └─ renderer/          giao diện React
scripts/smoke-test.ts  kiểm thử đầu-cuối phần lõi (npm test)
```

Công nghệ: Electron 33, React 18, TypeScript, sql.js (SQLite), ExcelJS, electron-vite, electron-builder.
