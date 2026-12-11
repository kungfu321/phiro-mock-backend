# Phiro Mock API

> **Frontend:** the React app for this test lives in [`frontend/`](frontend/). Setup, tests, start and stop steps are in [frontend/README.md](frontend/README.md).

Backend giả lập (Mock Backend) dùng để kiểm thử frontend Phiro: 10.000 assets (phân trang bằng cursor, bộ lọc, tìm kiếm), trình xem 360° (36 frame cho mỗi asset) và các job chạy lâu được mô phỏng.

## Cách chạy (Docker)

Bạn cần cài đặt Docker Desktop.

1. Tải ZIP thư viện hình ảnh từ Google Drive: https://drive.google.com/drive/u/0/folders/1-ndtBh9LZIKL2LDPncBwklS6FVm91qzO
2. Giải nén vào thư mục gốc của dự án, sao cho tồn tại file `./assets/manifest.json`  
   (`./assets` chứa khoảng 3.000 file PNG, `manifest.json` và thư mục `frames/`).
3. Khởi chạy API:

   ```bash
   docker compose up --build -d
   ```

4. Mở http://localhost:8000/docs để xem tài liệu API đầy đủ.  
   Health check: http://localhost:8000/health trả về `{"status": "ok", "assets_loaded": 10000}`.

Port 8000 đã được sử dụng? Khởi chạy với port khác: `API_PORT=8001 docker compose up -d`

(PowerShell: `$env:API_PORT=8001; docker compose up -d`).

Dừng API: `docker compose down`.

## Các Endpoint

| Endpoint                                             | Chức năng                                                                     |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `GET /api/assets?cursor=&limit=&project=&status=&q=` | Trả về một trang assets, sắp xếp mới nhất trước, kèm `next_cursor` và `total` |
| `GET /api/products/{asset_id}/frames`                | Trả về 36 frame của chế độ xem 360° của một asset                             |
| `POST /api/jobs`                                     | Khởi tạo một job chạy lâu được mô phỏng (khoảng 60 giây)                      |
| `GET /api/jobs/{job_id}`                             | Lấy trạng thái và tiến độ của một job                                         |
| `POST /api/jobs/{job_id}/cancel`                     | Hủy một job đang chờ hoặc đang chạy                                           |
| `GET /api/jobs/{job_id}/events`                      | Trạng thái job dưới dạng Server-Sent Events                                   |
| `GET /img/...`                                       | Trả về hình ảnh (URL được cung cấp trong response của API)                    |

`/docs` chứa thông tin đầy đủ về tất cả các trường, tham số và lỗi.

## Những điều frontend cần xử lý

- **Phân trang bằng `next_cursor`.** Mỗi trang trả về `next_cursor`, giống như một dấu trang (bookmark) cho trang tiếp theo. Gửi lại giá trị này qua `?cursor=` để lấy trang tiếp theo; không sửa và không tự tạo cursor. Giữ nguyên các bộ lọc: khi bộ lọc hoặc từ khóa tìm kiếm thay đổi, hãy bắt đầu lại mà không gửi cursor. `next_cursor: null` nghĩa là không còn trang nào nữa.
- **Response chậm.** Thêm `?delay=<ms>` vào bất kỳ request `/api` nào để mô phỏng độ trễ.
- **Giới hạn tốc độ request (Rate limit):** 120 request mỗi phút trên mỗi IP đối với `/api/*`. Khi vượt giới hạn, API trả về lỗi 429 cùng header `Retry-After` (số giây). Request hình ảnh không bị giới hạn.
- **Định dạng lỗi** luôn có dạng `{"error": {"code": "...", "message": "..."}}`.
- **Hình ảnh** được trình duyệt cache trong một năm; mỗi asset và frame đều có URL riêng.

## Xử lý sự cố (Troubleshooting)

- **Container dừng ngay lập tức, và `docker compose logs` hiển thị "Image library not found" hoặc "manifest.json not found":** ZIP chưa được giải nén đúng vào `./assets`.  
  Kiểm tra xem `./assets/manifest.json` có tồn tại hay không (không phải `./assets/assets/...` nhé).
- **Container ở trạng thái `unhealthy` hoặc không thể kết nối:** Kiểm tra bằng `docker compose ps` và `docker compose logs`.
