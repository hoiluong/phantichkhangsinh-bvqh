# Trợ Lý Dược Lâm Sàng — CDSS v3.1 (Online-First & Phiếu Hội chẩn SBAR A4)

- **Đơn vị triển khai:** Bệnh viện Phong - Da liễu Trung ương Quy Hòa — Phòng Quản lý chất lượng
- **Người thiết kế & phụ trách:** DS. Lương Văn Hội
- **Tên miền trực tuyến (Netlify):** `https://phantichkhangsinhbvqh.netlify.app`
- **Phiên bản:** `3.1.0` (Cập nhật: `2026-12-14`)

---

## 1. Tính năng nổi bật bản v3

1. **6 phân hệ Dược lâm sàng chuyên sâu:**
   - **Tab 1:** Hồ sơ sinh lý, tính CrCl (Cockcroft-Gault), eGFR (CKD-EPI 2021), lọc máu chu kỳ (IHD), lọc máu liên tục (CRRT), tăng thanh thải thận (ARC), đường huyết/HbA1c/Kali và Sick-Day Rules.
   - **Tab 2:** 3 nhánh phác đồ (Kháng sinh & CRRT/ARC · Tim mạch/ACS/Chống đông · Đái tháo đường ADA/BYT).
   - **Tab 3:** Rà soát đơn 41 hoạt chất — cảnh báo tương tác, trùng lặp dược lý, ACS/PPI, Sick-Day Rules ĐTĐ, chỉnh liều CRRT/ARC; có nút **Lập Phiếu SBAR A4 cho toàn đơn** và từng cảnh báo.
   - **Tab 4:** Nhật ký Can thiệp Dược lâm sàng chuẩn **PCNE v9.1**, xuất Excel/CSV (UTF-8), nút **🖨 SBAR** mở lại ca đã lưu để in A4.
   - **Tab 5:** Hướng dẫn Pha truyền IV & Bơm tiêm điện ICU + Cấu hình Kháng sinh đồ cơ sở Bệnh viện Phong - Da liễu TW Quy Hòa.
   - **Tab 6 (MỚI):** **Phiếu Hội chẩn / Tư vấn Dược lâm sàng chuẩn SBAR khổ A4 (In / Lưu PDF)** đầy đủ Quốc hiệu, tiêu ngữ, thông tin Bộ Y tế / BV Phong - Da liễu TW Quy Hòa / Phòng Quản lý chất lượng, bảng sinh lý, bảng thuốc hiệu chỉnh liều, S-B-A-R, phân loại PCNE v9.1 và khung ký xác nhận Dược sĩ – Bác sĩ.

2. **Chế độ Online-First qua Netlify (Cập nhật tức thì không kẹt cache):**
   - `netlify.toml` & `_headers` thiết lập `Cache-Control: no-store, no-cache, must-revalidate` riêng cho `version.json`, `index.html`, `sw.js` và thư mục `data/*`.
   - `sw.js` chạy cơ chế **Network-First**: luôn tải bản mới nhất khi có mạng và chỉ dự phòng khi mất Wi-Fi tạm thời trong khoa lâm sàng.
   - Nút **↻ Cập nhật** trên thanh tiêu đề cho phép đồng bộ nóng dữ liệu JSON từ máy chủ bất cứ lúc nào.

3. **An toàn dữ liệu bệnh nhân:**
   - Toàn bộ dữ liệu ca bệnh, đơn thuốc và Nhật ký PCNE chỉ lưu cục bộ trên trình duyệt máy người dùng (`localStorage`), **không gửi dữ liệu bệnh nhân lên máy chủ**.

---

## 2. Hướng dẫn đẩy lên Netlify (`phantichkhangsinhbvqh.netlify.app`)

### Cách 1: Kéo thả nhanh (Netlify Drop — 1 phút)
1. Giải nén tệp `duoc-lam-sang-mvp-v3.zip` ra thư mục `duoc-lam-sang-mvp-v3/`.
2. Đăng nhập [app.netlify.com](https://app.netlify.com), chọn **Add new site → Deploy manually** và kéo thả toàn bộ thư mục `duoc-lam-sang-mvp-v3/` vào.
3. Vào **Site configuration → Site details → Change site name** → nhập `phantichkhangsinhbvqh` → Lưu. Trang web sẽ chạy tại `https://phantichkhangsinhbvqh.netlify.app` có sẵn HTTPS.

### Cách 2: Kết nối GitHub (Khuyên dùng để cập nhật nhanh về sau)
1. Đưa toàn bộ thư mục `duoc-lam-sang-mvp-v3/` lên một kho lưu trữ GitHub (Public hoặc Private).
2. Trên Netlify, chọn **Import an existing project → GitHub** → chọn repo đó (để trống Build command, Publish directory là `.` vì đã có sẵn `netlify.toml`).
3. **Mỗi khi cần cập nhật thuốc / tương tác / kháng sinh đồ / tên khoa:**
   - Chỉnh sửa file trong thư mục `data/` (`drugs.json`, `interactions.json`, `antibiogram.json`, `config.json`).
   - Tăng số phiên bản trong `version.json` (ví dụ `3.1.0` → `3.0.1`) và `data/config.json`.
   - Commit/Push (hoặc kéo thả lại thư mục lên tab **Deploys** của Netlify). Tất cả thiết bị mở `phantichkhangsinhbvqh.netlify.app` sẽ tự hiện thông báo **"Đã có bản cập nhật mới — Tải bản mới ngay"**.

---

## 3. Hướng dẫn In / Xuất PDF Phiếu Hội chẩn SBAR khổ A4
1. Nạp thông tin bệnh nhân (Tab 1) và rà soát đơn (Tab 3), hoặc mở ca từ Nhật ký PCNE (Tab 4).
2. Bấm **🖨 Lập Phiếu SBAR A4** (hoặc chuyển sang **Tab 6** → bấm **⚡ Tự động tổng hợp từ Tab 1 & Tab 3**).
3. Rà soát/chỉnh sửa các mục S – B – A – R, tên Bác sĩ điều trị, Khoa lâm sàng.
4. Bấm **🖨 In / Xuất PDF khổ A4**:
   - Chọn khổ giấy **A4**, hướng **Dọc (Portrait)**, tỷ lệ **100%**, tắt *Headers and footers* của trình duyệt.
   - Chọn máy in trực tiếp hoặc chọn **Lưu dưới dạng PDF (Save as PDF)** để lưu hồ sơ điện tử.

---

## 4. Điểm mới bản v3.1 — Tích hợp CLSI M100 Ed.36 (2026) & 11 Bảng Kháng sinh đồ BVQH
- **2 Panel máy tự động BD Phoenix (v2.90.0.0 / V7.51A):** Gram âm `NMIC/ID-504` (18 kháng sinh) và Gram dương `PMIC/ID-95` (21 kháng sinh + `iMLSb`).
- **Đủ 9 bảng đặt đĩa giấy thủ công (2025) tại BVQH:** Họ Vi khuẩn đường ruột (*Enterobacterales*), *Pseudomonas aeruginosa*, *Acinetobacter* spp, *Staphylococcus* spp (Cefoxitin MRSA + D-test), *Enterococcus* spp, *Streptococcus pneumoniae* (Ceftriaxone E-test Màng não / Ngoài màng não), *Streptococcus* tan máu Beta, *Streptococcus* Viridans, và *Salmonella / Shigella* spp.
- **Tự động áp dụng CLSI M100 Phiên bản 36 (2026):** Hạ điểm gãy TZP/CIP/LVX trên *P. aeruginosa*, cảnh báo bỏ Gentamicin, hạn chế Amikacin chỉ báo cáo mẫu nước tiểu, bỏ phân loại S của Colistin (chỉ I ≤2 / R ≥4), phân loại tự động Non-MDR / MDR / XDR (Magiorakos) và xuất thẳng sang Phiếu SBAR A4.
