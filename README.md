# TicketHub – Frontend

Giao diện web bán vé TicketHub, dùng làm ví dụ cho chuyên đề tốt nghiệp về load balancing trên AWS (ALB, Auto Scaling, SQS, RDS Multi-AZ). App được giữ tối giản: mỗi tính năng phục vụ việc chứng minh ít nhất một dịch vụ AWS.

## Tech stack

- React 19 + Vite + TypeScript
- Tailwind CSS v4
- Recharts (biểu đồ), lucide-react (icon)
- Giao diện ban đầu được gen bằng Figma Make

## Tính năng

**Tài khoản** (auth-service)
- Đăng nhập / Đăng ký trong modal. JWT lưu ở `localStorage`, tự gắn `Authorization: Bearer` cho API đơn hàng; token hết hạn hoặc bị từ chối (401) thì tự đăng xuất.
- Tài khoản demo: `demo@tickethub.local` / `demo123`.

**Trang Sự kiện**
- Lưới thẻ sự kiện: tên, ngày giờ, địa điểm, giá (VND), thanh tiến độ "Còn X / Y vé", nút "Mua vé" (khoá khi hết vé).
- Số vé còn lại tự cập nhật mỗi 3 giây.
- Checkout modal: cần đăng nhập; người mua lấy từ tài khoản, chỉ chọn số lượng 1–4.
- Sau khi gửi đơn, polling mỗi 1 giây khi đơn ở trạng thái chờ (`PENDING`, `PAYING`, `REFUNDING`):
  `PENDING` → `CONFIRMED` (nút Thanh toán / Hủy đơn) → `PAYING` → `PAID` (nút Trả vé) → `REFUNDING` → `REFUNDED`.

**Trang Vé của tôi**
- Danh sách đơn của tài khoản, trạng thái, instance đã giữ vé / thanh toán / hoàn tiền, và các nút thao tác.

**Trang Demo Load Balancing** (đang tạm ẩn: đổi `SHOW_DEMO_PAGE` thành `true` trong `src/App.tsx` để hiện lại)
- A. Phân bổ request: gửi N (1–200) request song song tới `GET /api/whoami` (order service) hoặc `GET /api/auth/whoami` (auth-service); thống kê, biểu đồ theo instance/AZ, bảng 20 request gần nhất.
- B. Mô phỏng người mua khác: đăng nhập song song M (1–50) tài khoản `buyerNN@tickethub.local`, rồi bắn N (1–500) `POST /api/orders` chia đều cho các tài khoản đó. Sau khi queue `orders` xử lý xong, hiện số đơn giữ được vé, số đơn `FAILED` vì hết vé và số tài khoản giành được vé, để thấy không bán vượt số vé.
- C. Thanh toán hàng loạt: thanh toán mọi đơn giữ được ở mục B, xem các instance payment-service chia nhau xử lý queue `payments`.

Footer hiển thị instance và AZ đang phục vụ.

## API

Toàn bộ lời gọi API nằm trong `src/api.ts`.

| Method | Path | Service | Mô tả |
|---|---|---|---|
| POST | `/api/auth/register` | auth | Đăng ký, trả luôn token |
| POST | `/api/auth/login` | auth | `{accessToken, expiresIn, user}` |
| GET | `/api/auth/whoami` | auth | Instance auth đang phục vụ |
| GET | `/api/events` | order | Danh sách sự kiện |
| GET | `/api/events/{id}` | order | Một sự kiện (số vé còn lại) |
| POST | `/api/orders` | order | Cần JWT. `{eventId, quantity}` → `202 {orderId, instanceId, az}` |
| GET | `/api/orders` | order | Cần JWT. Đơn của tôi |
| GET | `/api/orders/{id}` | order | Cần JWT. Trạng thái đơn |
| POST | `/api/orders/{id}/pay` | order | Cần JWT. `CONFIRMED` → `PAYING` (202) |
| POST | `/api/orders/{id}/cancel` | order | Cần JWT. `CONFIRMED` → `CANCELLED` (200), `PAID` → `REFUNDING` (202) |
| GET | `/api/whoami` | order | Instance và AZ đang phục vụ |

### Mock mode

Chạy với `VITE_USE_MOCK=true` (file `.env.local` khi dev, build arg khi build Docker) để chạy FE không cần BE: dữ liệu giả gồm 6 sự kiện, tài khoản demo, delay 100–400 ms, 2 instance ngẫu nhiên. Đơn `PENDING` khoảng 2 giây rồi `CONFIRMED`/`FAILED`; thanh toán và hoàn tiền mỗi lần khoảng 2-3 giây. Sự kiện "Flash Sale – Concert Demo" có 5 vé và một bot mua 1 vé mỗi 3 giây.

Mặc định (không đặt biến) FE gọi BE thật.

## Chạy local (dev)

Yêu cầu: Node.js 22. Dự án dùng **pnpm** (phiên bản ghim trong `packageManager` của `package.json`); không dùng `npm install`.

```bash
corepack enable   # chạy một lần, tự cài đúng phiên bản pnpm
pnpm install
pnpm dev
```

Mở http://localhost:5173. Vite proxy `/api/auth` về auth-service tại `http://localhost:8081` và `/api` còn lại về order service tại `http://localhost:8080` (cấu hình trong `vite.config.ts`).

Build production:

```bash
pnpm build      # output: dist/
pnpm preview
```

## Chạy bằng Docker

Image build bằng Node rồi phục vụ file tĩnh qua Nginx — cùng image sẽ push lên ECR.

```bash
docker compose up -d --build
```

Mở http://localhost:3000. Nginx chuyển `/api/auth/*` sang `AUTH_URL` và `/api/*` còn lại sang `BACKEND_URL` (trong compose mặc định là `http://auth:8081` và `http://backend:8080`, tức các container của compose `tickethub-service`). Đổi khi cần:

```bash
BACKEND_URL=http://192.168.1.10:8080 AUTH_URL=http://192.168.1.10:8081 docker compose up -d
```

## Triển khai AWS

- Image FE được push lên ECR và chạy trên EC2 trong Auto Scaling Group.
- ALB định tuyến `/api/auth/*` → auth-service, `/api/*` → order service, `/*` → FE, nên FE không cần đổi cấu hình giữa local và AWS.
- Chi tiết các bước dựng hạ tầng: xem runbook `docs/deploy.md` trong repo chính.

## Cấu trúc thư mục

```
tickethub-fe/
├── public/                     # favicon
├── src/
│   ├── api.ts                  # toàn bộ API + cờ USE_MOCK + mock store
│   ├── App.tsx                 # 3 trang, navbar, footer, modal đăng nhập / đặt vé
│   ├── index.css               # Tailwind + style chung
│   └── main.tsx                # entrypoint React
├── nginx/default.conf.template # cấu hình Nginx cho image Docker
├── Dockerfile
├── docker-compose.yml
├── index.html
├── vite.config.ts
└── package.json
```

## Việc còn lại

### Kiểm tra sau khi dọn khỏi Figma Make

- [x] `pnpm build` chạy không lỗi.
- [ ] `docker compose up -d --build`, mở `http://localhost:3000` thấy giao diện.

### Nối với backend thật (`tickethub-service`)

- [x] Đặt `USE_MOCK = false` trong `src/api.ts`, chạy BE ở cổng 8080 rồi `pnpm dev`.
- [x] Đổi kiểu `id` của `EventItem` từ `string` sang `number` (BE trả `id: 1`), cập nhật `eventId` trong `createOrder` và các mock event cho khớp.
- [x] Sửa badge Flash sale: hiện so cứng `event.id === "flash-sale"`, sẽ mất khi dùng id số của BE. Có thể dựa vào tên sự kiện hoặc số vé (`total`/`remaining`) thay vì id.
- [ ] Footer: đọc header `X-Instance-Id` / `X-Az` từ response gần nhất trong hàm `request()`, thay vì chỉ gọi `whoami` một lần lúc tải trang.
- [x] Thêm `timestamp` vào kiểu `Instance` (BE trả `{instanceId, az, timestamp}`).
- [x] Kiểm tra luồng đặt vé end-to-end: `PENDING` → `CONFIRMED` / `FAILED`, hiển thị đúng instance xử lý đơn.

### Mock mode và trang Demo

- [x] Mock: xử lý mọi đơn `PENDING` đã đến hạn mỗi khi mock nhận request bất kỳ, không chỉ khi có người polling đơn đó. Hiện các đơn bắn đồng loạt ở trang Demo không trừ vé, nên kịch bản "hết vé trong lúc điền form" không chạy.
- [ ] Mục "Mô phỏng người mua khác": cập nhật số vé còn lại mỗi 1 giây (hiện là 2 giây).

### Khác

- [ ] Thay `public/favicon.svg` mặc định của Figma Make bằng icon TicketHub.
- [ ] Push repo lên GitHub (đã `git init`).
