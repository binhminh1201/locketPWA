# Deploy Locket Gold PWA Miễn Phí 100% (Render + Supabase + Cloudinary)

Không cần thẻ tín dụng · Chạy 24/7 · Không mất ảnh khi server restart · Tự động có HTTPS cho Camera & PWA.

---

## Bước 1 — Tạo Database miễn phí trên Supabase (2 phút)
1. Vào https://supabase.com → đăng nhập bằng **GitHub** → **New Project** (chọn Region: **Singapore**).
2. Vào **SQL Editor** → **New query** → dán toàn bộ nội dung file `supabase/schema.sql` → bấm **Run**.
3. Vào **Project Settings → API** copy 2 giá trị:
   - `SUPABASE_URL` (Project URL, dạng `https://xxxx.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` (khóa `service_role` secret)

---

## Bước 2 — Tạo kho lưu ảnh miễn phí trên Cloudinary (1 phút)
1. Vào https://cloudinary.com → đăng ký miễn phí (không cần thẻ).
2. Vào **Dashboard** (hoặc **Settings → API Keys**) copy 3 giá trị:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`

---

## Bước 3 — Push lên GitHub & Deploy trên Render Free (2 phút)
1. Đẩy thư mục dự án lên 1 repo GitHub (Public hoặc Private đều được):
   ```powershell
   git init
   git add .
   git commit -m "Locket Gold PWA"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/<REPO>.git
   git push -u origin main
   ```
2. Vào https://render.com → đăng nhập bằng **GitHub**.
3. Bấm **New +** → **Blueprint** → chọn repo vừa push.
4. Render sẽ đọc sẵn `render.yaml` và hỏi nhập 5 biến môi trường đã copy ở Bước 1 & 2 → dán vào → bấm **Apply**.
5. Chờ ~2 phút build xong → Render cấp link HTTPS dạng `https://locket-gold-pwa.onrender.com`.
6. Kiểm tra nhanh: mở `https://<TEN_APP>.onrender.com/api/health` — thấy `"db":"supabase","media":"cloudinary"` là hoàn tất!

---

## Bước 4 — Giữ Render Free thức 24/7 (tùy chọn, 1 phút)
Render Free tự ngủ sau 15 phút không có truy cập. Để app mở lúc nào cũng nhanh tức thì:
1. Vào https://cron-job.org (miễn phí).
2. Tạo 1 Cronjob ping `GET https://<TEN_APP>.onrender.com/api/health` mỗi **10 phút**.
