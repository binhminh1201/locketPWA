# Cài Home Screen Widget trên Android (KWGT) & iOS (Scriptable)

## 1. Cài PWA lên màn hình chính (như app native)
- **iOS (Safari):** mở URL web → bấm nút **Share** → chọn **Add to Home Screen (Thêm vào MH chính)**.
- **Android (Chrome):** mở URL web → bấm menu 3 chấm → chọn **Install app / Add to Home Screen**.

> **Lưu ý Camera trên điện thoại:** trình duyệt chỉ cho phép mở Camera trực tiếp qua **HTTPS** (hoặc `localhost`). Khi chạy thử từ máy tính qua điện thoại, dùng `cloudflared tunnel --url http://localhost:3001` hoặc `ngrok http 3001` để có link HTTPS ngay trong 5 giây.

---

## 2. Widget Android bằng KWGT (cách nhanh nhất)
1. Cài **KWGT Kustom Widget Maker** trên CH Play và thêm 1 widget 2x2 hoặc 4x2 ra màn hình chính.
2. Tạo 1 **Shape** vuông bo góc (`Corners = 48`), tab **FX → Texture → Bitmap**.
3. Bấm chọn **Bitmap → Formula (biểu tượng máy tính)** và dán link ảnh trực tiếp từ tab **Widget** trong app:
   ```
   https://YOUR_DOMAIN/api/widget/latest.jpg?token=YOUR_WIDGET_TOKEN
   ```
4. (Tùy chọn) Gắn hành động **Touch → Open Link** trỏ về `https://YOUR_DOMAIN` để bấm vào Widget là mở thẳng PWA.

---

## 3. Widget iOS bằng Scriptable (Miễn phí, không cần Apple Developer)
1. Cài **Scriptable** trên App Store.
2. Mở tab **Widget** trong PWA → bấm **Copy JS** (đã tự điền sẵn `token` và `URL` của bạn).
3. Dán vào Scriptable, lưu tên `Locket Gold`.
4. Ra màn hình chính iPhone → nhấn giữ → thêm Widget **Scriptable** (cỡ Small hoặc Medium) → nhấn giữ Widget → **Edit Widget** → chọn Script `Locket Gold`.
