// Định nghĩa bộ template Excel chuẩn T01–T08.
// Đây là "hợp đồng dữ liệu" giữa nhân sự, AI và phần mềm: đổi cấu trúc thì tăng TEMPLATE_VERSION.

export const TEMPLATE_VERSION = '1.0'

export const AI_PROMPT = `Bạn là trợ lý nhập liệu chi phí công trình. Nhiệm vụ: đọc chứng từ tôi gửi (ảnh hóa đơn, phiếu chi, báo giá, PDF) và điền vào đúng template Excel tôi chỉ định (T01–T08), trả về file .xlsx.

Quy tắc bắt buộc:
1. Giữ nguyên cấu trúc template: tên sheet, thứ tự cột, dòng tiêu đề, sheet _THONG_TIN. Chỉ ghi vào sheet dữ liệu từ dòng 2.
2. Mỗi dòng hàng trên chứng từ là một dòng dữ liệu. Không ghi dòng tổng cộng.
3. Ngày dd/mm/yyyy. Kỳ mm/yyyy. Số tiền là số, đơn vị đồng, không kèm chữ.
4. Mã vật tư, mã hạng mục, người, loại chi phí: chỉ dùng giá trị có trong sheet DANH_MUC. Không chắc thì để trống mã và ghi đủ tên, quy cách, ĐVT như trên chứng từ.
5. Không đoán số. Ô đọc không rõ thì để trống và ghi "KIỂM TRA" vào cột Ghi chú.
6. Ghi tên file ảnh vào cột File chứng từ.
7. Sau khi điền, so tổng thành tiền các dòng với tổng trên chứng từ và báo lệch nếu có.
8. Cuối câu trả lời, liệt kê các ô cần tôi kiểm tra lại.`


export type ColType = 'text' | 'number' | 'date' | 'month'
export type ListName =
  | 'vat_tu'
  | 'hang_muc'
  | 'nhan_su'
  | 'loai_chi_phi'
  | 'tinh'
  | 'ncc'
  | 'ma_tu'
  | 'loai_tu'
  | 'loai_du_toan'

export interface ColumnDef {
  key: string
  header: string
  type: ColType
  required?: boolean
  list?: ListName
  width?: number
  /** Công thức Excel cho dòng r, ví dụ (r) => `J${r}*K${r}` */
  formula?: (r: number) => string
  hint: string
}

export interface SheetDef {
  name: string
  columns: ColumnDef[]
}

export interface TemplateDef {
  code: string
  name: string
  scope: 'library' | 'project'
  owner: string
  sheets: SheetDef[]
  description: string
}

const col = (
  key: string,
  header: string,
  type: ColType,
  hint: string,
  opts: Partial<ColumnDef> = {}
): ColumnDef => ({ key, header, type, hint, width: 16, ...opts })

const req = { required: true }

export const TEMPLATES: TemplateDef[] = [
  {
    code: 'T01',
    name: 'Bảng giá vật tư địa phương',
    scope: 'library',
    owner: 'Kế toán trưởng',
    description: 'Giá công bố hoặc báo giá vật tư theo tỉnh/thành và theo tháng. Dùng chung cho mọi dự án.',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('ky', 'Kỳ (mm/yyyy)', 'month', 'Tháng áp dụng giá, ví dụ 11/2026', { ...req, width: 13 }),
          col('tinh', 'Tỉnh/TP', 'text', 'Chọn trong danh sách', { ...req, list: 'tinh', width: 14 }),
          col('ma_vt', 'Mã VT', 'text', 'Chọn mã có sẵn; chưa có thì để trống', { list: 'vat_tu', width: 12 }),
          col('ten_vt', 'Tên vật tư', 'text', 'Ghi như trên văn bản công bố giá', { ...req, width: 28 }),
          col('quy_cach', 'Quy cách', 'text', 'Ví dụ CB300, PCB40', { width: 14 }),
          col('dvt', 'ĐVT', 'text', 'kg, tấn, m3, viên...', { ...req, width: 8 }),
          col('don_gia', 'Đơn giá (đ)', 'number', 'Số, đơn vị đồng', { ...req, width: 14 }),
          col('nguon', 'Nguồn', 'text', 'Số văn bản công bố giá hoặc tên NCC', { ...req, width: 26 }),
          col('ghi_chu', 'Ghi chú', 'text', 'Ghi "KIỂM TRA" nếu chưa chắc', { width: 24 })
        ]
      }
    ]
  },
  {
    code: 'T02',
    name: 'Dự toán',
    scope: 'project',
    owner: 'Kế toán trưởng',
    description: 'Cây hạng mục, khối lượng và đơn giá vật tư dự toán, chi phí nhân công/máy/chung.',
    sheets: [
      {
        name: 'HANG_MUC',
        columns: [
          col('ma_hm', 'Mã HM', 'text', 'Mã hạng mục, ví dụ HM01', { ...req, width: 10 }),
          col('ten_hm', 'Tên hạng mục', 'text', 'Tên hạng mục', { ...req, width: 34 }),
          col('ma_cha', 'Mã HM cha', 'text', 'Để trống nếu là hạng mục cấp 1', { width: 12 })
        ]
      },
      {
        name: 'VAT_TU',
        columns: [
          col('ma_hm', 'Mã HM', 'text', 'Phải có trong sheet HANG_MUC', { ...req, width: 10 }),
          col('ma_vt', 'Mã VT', 'text', 'Chọn mã có sẵn; chưa có thì để trống', { list: 'vat_tu', width: 12 }),
          col('ten_vt', 'Tên vật tư', 'text', 'Tên trong dự toán', { ...req, width: 28 }),
          col('quy_cach', 'Quy cách', 'text', '', { width: 12 }),
          col('dvt', 'ĐVT', 'text', '', { ...req, width: 8 }),
          col('kl', 'KL dự toán', 'number', 'Khối lượng', { ...req, width: 12 }),
          col('don_gia', 'Đơn giá DT (đ)', 'number', 'Đơn giá dự toán', { ...req, width: 14 }),
          col('thanh_tien', 'Thành tiền', 'number', 'Công thức, không gõ đè', {
            width: 16,
            formula: (r) => `F${r}*G${r}`
          })
        ]
      },
      {
        name: 'CHI_PHI',
        columns: [
          col('ma_hm', 'Mã HM', 'text', 'Phải có trong sheet HANG_MUC', { ...req, width: 10 }),
          col('loai', 'Loại', 'text', 'Nhân công / Máy / Chung / Khác', { ...req, list: 'loai_du_toan', width: 14 }),
          col('so_tien', 'Số tiền (đ)', 'number', '', { ...req, width: 16 })
        ]
      }
    ]
  },
  {
    code: 'T03',
    name: 'Phiếu mua vật tư',
    scope: 'project',
    owner: 'Nhân sự mua vật tư',
    description: 'Mỗi dòng hàng trên hóa đơn/phiếu mua là một dòng.',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('so_phieu', 'Số phiếu', 'text', 'Số phiếu mua nội bộ, ví dụ PM-001', { ...req, width: 11 }),
          col('ngay', 'Ngày', 'date', 'dd/mm/yyyy', { ...req, width: 12 }),
          col('nguoi_mua', 'Người mua', 'text', 'Chọn trong danh sách', { ...req, list: 'nhan_su', width: 20 }),
          col('ncc', 'Nhà cung cấp', 'text', 'Tên trên hóa đơn', { ...req, list: 'ncc', width: 24 }),
          col('tinh', 'Tỉnh/TP mua', 'text', 'Nơi mua', { ...req, list: 'tinh', width: 12 }),
          col('ma_hm', 'Mã HM', 'text', 'Hạng mục sử dụng', { ...req, list: 'hang_muc', width: 9 }),
          col('ma_vt', 'Mã VT', 'text', 'Chọn mã; chưa có thì để trống', { list: 'vat_tu', width: 10 }),
          col('ten_vt', 'Tên vật tư', 'text', 'Ghi như trên hóa đơn', { ...req, width: 24 }),
          col('dvt', 'ĐVT', 'text', '', { ...req, width: 7 }),
          col('so_luong', 'Số lượng', 'number', '', { ...req, width: 10 }),
          col('don_gia', 'Đơn giá (đ)', 'number', '', { ...req, width: 12 }),
          col('thanh_tien', 'Thành tiền', 'number', 'Công thức, không gõ đè', {
            width: 14,
            formula: (r) => `J${r}*K${r}`
          }),
          col('so_hd', 'Số hóa đơn', 'text', '', { width: 12 }),
          col('ma_tu', 'Chi từ tạm ứng', 'text', 'Mã TU nếu chi từ tiền tạm ứng', { list: 'ma_tu', width: 12 }),
          col('file_ct', 'File chứng từ', 'text', 'Tên file ảnh/PDF gửi kèm', { width: 16 }),
          col('ghi_chu', 'Ghi chú', 'text', 'Ghi "KIỂM TRA" nếu đọc không rõ', { width: 20 })
        ]
      }
    ]
  },
  {
    code: 'T04',
    name: 'Chi phí khác',
    scope: 'project',
    owner: 'Tài chính công trường',
    description: 'Tiếp khách, di chuyển, xăng dầu, điện, nước, phát sinh...',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('ngay', 'Ngày', 'date', 'dd/mm/yyyy', { ...req, width: 12 }),
          col('loai', 'Loại chi phí', 'text', 'Chọn trong danh sách', { ...req, list: 'loai_chi_phi', width: 16 }),
          col('noi_dung', 'Nội dung', 'text', '', { ...req, width: 30 }),
          col('nguoi_chi', 'Người chi', 'text', '', { ...req, list: 'nhan_su', width: 20 }),
          col('so_tien', 'Số tiền (đ)', 'number', '', { ...req, width: 14 }),
          col('ma_hm', 'Mã HM', 'text', 'Để trống nếu chi phí chung', { list: 'hang_muc', width: 9 }),
          col('ma_tu', 'Chi từ tạm ứng', 'text', '', { list: 'ma_tu', width: 12 }),
          col('so_ct', 'Số chứng từ', 'text', '', { width: 12 }),
          col('file_ct', 'File chứng từ', 'text', '', { width: 16 }),
          col('ghi_chu', 'Ghi chú', 'text', '', { width: 20 })
        ]
      }
    ]
  },
  {
    code: 'T05',
    name: 'Bồi dưỡng nhân công',
    scope: 'project',
    owner: 'Tài chính công trường',
    description: 'Khoản bồi dưỡng ngoài tiền nhân công trong dự toán.',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('ngay', 'Ngày', 'date', 'dd/mm/yyyy', { ...req, width: 12 }),
          col('nguoi_nhan', 'Tổ/người nhận', 'text', '', { ...req, width: 22 }),
          col('ma_hm', 'Mã HM', 'text', '', { list: 'hang_muc', width: 9 }),
          col('so_cong', 'Số công', 'number', 'Bỏ trống nếu khoán', { width: 9 }),
          col('muc_cong', 'Mức/công (đ)', 'number', '', { width: 12 }),
          col('so_tien', 'Số tiền (đ)', 'number', 'Trống thì = Số công × Mức/công', { width: 14 }),
          col('ly_do', 'Lý do', 'text', '', { ...req, width: 26 }),
          col('ma_tu', 'Chi từ tạm ứng', 'text', '', { list: 'ma_tu', width: 12 }),
          col('file_ct', 'File chứng từ', 'text', '', { width: 16 })
        ]
      }
    ]
  },
  {
    code: 'T06',
    name: 'Tạm ứng / hoàn ứng',
    scope: 'project',
    owner: 'Tài chính công trường',
    description: 'Cấp tạm ứng và hoàn trả tạm ứng.',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('ma_tu', 'Mã TU', 'text', 'Ví dụ TU-001; hoàn ứng ghi đúng mã TU gốc', { ...req, width: 11 }),
          col('ngay', 'Ngày', 'date', 'dd/mm/yyyy', { ...req, width: 12 }),
          col('loai', 'Loại', 'text', 'Tạm ứng / Hoàn ứng', { ...req, list: 'loai_tu', width: 12 }),
          col('nguoi_nhan', 'Người nhận', 'text', '', { ...req, list: 'nhan_su', width: 20 }),
          col('so_tien', 'Số tiền (đ)', 'number', '', { ...req, width: 14 }),
          col('muc_dich', 'Mục đích', 'text', '', { width: 28 }),
          col('han_qt', 'Hạn quyết toán', 'date', 'dd/mm/yyyy', { width: 14 }),
          col('file_ct', 'File chứng từ', 'text', '', { width: 16 })
        ]
      }
    ]
  },
  {
    code: 'T07',
    name: 'Kiểm kê tồn cuối tháng',
    scope: 'project',
    owner: 'Tài chính công trường',
    description: 'Phần mềm điền sẵn vật tư đang có, chỉ cần ghi số lượng thực tế.',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('ky', 'Kỳ (mm/yyyy)', 'month', '', { ...req, width: 12 }),
          col('ngay', 'Ngày kiểm', 'date', 'dd/mm/yyyy', { ...req, width: 12 }),
          col('nguoi_kiem', 'Người kiểm', 'text', '', { ...req, list: 'nhan_su', width: 20 }),
          col('ma_vt', 'Mã VT', 'text', '', { ...req, list: 'vat_tu', width: 10 }),
          col('ten_vt', 'Tên vật tư', 'text', 'Tham khảo', { width: 24 }),
          col('dvt', 'ĐVT', 'text', '', { width: 7 }),
          col('so_luong', 'SL thực tế', 'number', 'Đếm/đo thực tế tại công trường', { ...req, width: 12 }),
          col('ghi_chu', 'Ghi chú', 'text', '', { width: 22 })
        ]
      }
    ]
  },
  {
    code: 'T08',
    name: 'Khảo sát giá thực tế',
    scope: 'project',
    owner: 'Nhân sự mua vật tư',
    description: 'Phần mềm điền sẵn vật tư đang có cảnh báo giá cần kiểm tra.',
    sheets: [
      {
        name: 'DU_LIEU',
        columns: [
          col('ngay', 'Ngày', 'date', 'dd/mm/yyyy', { ...req, width: 12 }),
          col('tinh', 'Tỉnh/TP', 'text', '', { ...req, list: 'tinh', width: 12 }),
          col('nguoi', 'Người khảo sát', 'text', '', { ...req, list: 'nhan_su', width: 20 }),
          col('ma_vt', 'Mã VT', 'text', '', { ...req, list: 'vat_tu', width: 10 }),
          col('ten_vt', 'Tên vật tư', 'text', 'Tham khảo', { width: 24 }),
          col('noi_hoi', 'Nơi hỏi giá', 'text', 'Cửa hàng/NCC', { ...req, width: 24 }),
          col('don_gia', 'Đơn giá (đ)', 'number', '', { ...req, width: 12 }),
          col('file_ct', 'Ảnh/ghi âm', 'text', '', { width: 14 }),
          col('ghi_chu', 'Ghi chú', 'text', '', { width: 20 })
        ]
      }
    ]
  }
]

export const templateByCode = (code: string) => TEMPLATES.find((t) => t.code === code)
