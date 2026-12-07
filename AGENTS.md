# Yên Tâm Học

Ứng dụng PWA nhắc sinh viên kiểm tra Teams hoặc Slack, quản lý nhiệm vụ và theo dõi EXP. Dự án do một người phát triển. Dùng React, Vite và TypeScript cho giao diện mobile-first, Supabase online cho PostgreSQL và xác thực, Vercel để triển khai web và hàm gửi Web Push.

## Giữ đúng bản mẫu và quy tắc nghiệp vụ đã chốt

- Dùng bản mẫu **Yên Tâm Học** trong `mvp.html` ở gốc repo để đối chiếu bảng màu (`#eef6fc`, `#4a90d9`, `#3dae7a`, `#1d3557`), độ bo góc, nhịp chữ và trải nghiệm mobile-first (`max-width: 420px`, hỗ trợ `safe-area-inset`).
- Dùng kế hoạch 20 task của Team A làm chuẩn nghiệp vụ chính thức:
  - **EXP:** Xác nhận lượt nhắc cộng **+10 EXP**; hoàn thành nhiệm vụ cộng **+20 EXP**; mở lại nhiệm vụ thu hồi **-20 EXP**.
  - **Cấp độ theo tuần:** Tuần tính từ thứ Hai đến Chủ nhật theo múi giờ `Asia/Ho_Chi_Minh`. Bắt đầu từ **Cấp 1**, mỗi **100 EXP** tích lũy trong tuần tăng 1 cấp.
  - **Huy hiệu cố định (không bảng xếp hạng):** `check_streak_7` (có lượt nhắc và xác nhận đủ trong ngày suốt 7 ngày liên tiếp) và `early_tasks_5` (hoàn thành 5 nhiệm vụ trước hạn).
  - **Màn hình xác nhận lượt nhắc:** Hiển thị kênh, giờ nhắc, trạng thái xác nhận, nút mở nhanh kênh và nút `"Đã kiểm tra"` (+10 EXP, có `"Thử lại"` khi lỗi mạng), không dùng hộp hội thoại mô phỏng của `mvp.html`.
  - **Thời khóa biểu:** Tạm hoãn ở giai đoạn hiện tại; ẩn lựa chọn đặt lịch theo thời khóa biểu trên giao diện cho đến khi mở lại tính năng này. Trường môn học trong nhiệm vụ tạm thời là văn bản tùy chọn.
  - **Điều hướng trên điện thoại:** Có thanh điều hướng dưới cùng cho các phân khu chính, nút Quay lại rõ ràng ở màn hình con/biểu mẫu và đồng bộ với lịch sử trình duyệt (`History API`) để bấm nút Back trên điện thoại không làm thoát PWA.

## Chia mã theo module

| Vị trí | Nội dung |
| --- | --- |
| `src/App.tsx` | Khung ứng dụng, điều hướng theo lịch sử URL và chuyển tab chính. |
| `src/components/` | Các thành phần thực sự dùng chung giữa từ 2 module trở lên (`AppShell`, `LanguageSwitcher`, `Button`, `Card`, `InlineAlert`, `Toast`, `ConfirmDialog`, `ProgressBar`, `StateView`). |
| `src/features/auth/` | Màn hình đăng nhập, đăng ký và thông báo lỗi xác thực. |
| `src/features/reminders/` | Màn hình lịch nhắc, biểu mẫu thêm/sửa/xóa, bật/tắt nhận Web Push trên thiết bị và màn hình xác nhận lượt nhắc. |
| `src/features/tasks/` | Màn hình danh sách nhiệm vụ, bộ lọc, biểu mẫu tối giản và cập nhật hoàn thành/mở lại. |
| `src/features/progress/` | Màn hình và truy vấn EXP tuần, cấp độ, lịch sử 4 tuần gần nhất và tiến độ huy hiệu. |
| `src/lib/i18n/` | Context ngôn ngữ Việt - Nhật (`vi` / `ja`), từ điển song ngữ kiểm tra kiểu tĩnh và hàm định dạng ngày giờ theo `Asia/Ho_Chi_Minh`. |
| `src/lib/supabase.ts` | Khởi tạo Supabase client dùng chung cho trình duyệt. |
| `api/send-reminders.ts` | Hàm phía máy chủ trên Vercel để sinh lượt nhắc kế tiếp và gửi các lượt nhắc đến hạn qua Web Push. |
| `public/manifest.webmanifest`, `public/sw.js` | Thông tin cài đặt PWA, icon, xử lý sự kiện `push` và điều hướng khi người dùng chạm thông báo. |

- Bắt đầu mỗi module bằng màn hình và file nghiệp vụ tương ứng (ví dụ `RemindersPage.tsx`, `ReminderForm.tsx`, `ConfirmReminderView.tsx` và `reminders.ts`). Màn hình quản lý form và trạng thái hiển thị; file nghiệp vụ thực hiện truy vấn và gọi RPC.
- Đặt component đặc thù cạnh màn hình đang dùng. Chỉ chuyển component sang `src/components/` khi hai module thực sự dùng chung cùng mục đích và hành vi.
- Chỉ thêm thư mục, hook hoặc lớp trung gian khi có mã cụ thể cần tách. Giới hạn thay đổi trong phạm vi tính năng đang làm.

## Đa ngôn ngữ (i18n Việt - Nhật)

- Hỗ trợ chuyển đổi tức thì giữa tiếng Việt (`vi`) và tiếng Nhật (`ja`), lưu lựa chọn vào `localStorage` và đồng bộ thuộc tính `document.documentElement.lang`.
- Quản lý chuỗi giao diện tập trung trong `src/lib/i18n/` với kiểu TypeScript đồng nhất giữa `vi` và `ja` để phát hiện thiếu bản dịch ngay lúc biên dịch.
- Quy ước thứ trong tuần thống nhất theo chuẩn ISO `1..7` (`1 = Thứ Hai` .. `7 = Chủ Nhật`) ở cả cơ sở dữ liệu và giao diện.
- Khi thiết bị đã bật Web Push, đồng bộ mã ngôn ngữ (`vi` / `ja`) lên bản ghi `push_subscriptions` của thiết bị đó để thông báo gửi nền hiển thị đúng ngôn ngữ người dùng chọn.

## Tên và comment

- Đặt tên biến, hàm và kiểu bằng tiếng Anh, thể hiện đúng nghiệp vụ. Component dùng `PascalCase`, hàm và biến dùng `camelCase`.
- Viết comment do dự án tự viết bằng **tiếng Việt có dấu**, lưu file bằng UTF-8. Giải thích lý do, ràng buộc nghiệp vụ hoặc trường hợp biên khó suy ra từ mã.
- Ưu tiên đổi tên cho rõ trước khi thêm comment diễn giải một dòng lệnh. Cập nhật hoặc xóa comment khi hành vi thay đổi.

## Supabase online

- Quản lý database qua Supabase Dashboard và duy trì một file `schema.sql` chạy lại an toàn (idempotent) ở gốc repo. Cập nhật file cùng mọi thay đổi về bảng, ràng buộc, hàm SQL và chính sách truy cập.
- Bật Row Level Security cho tất cả bảng chứa dữ liệu người dùng. Kiểm tra quyền sở hữu theo `auth.uid()`. Các thao tác nhạy cảm từ trình duyệt (xóa mềm, đăng ký/hủy thiết bị nhận push, xác nhận nhắc, hoàn thành nhiệm vụ) đi qua hàm RPC `security definer`.
- Trình duyệt chỉ dùng `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` và `VITE_VAPID_PUBLIC_KEY`. Lưu `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` và `CRON_SECRET` trong biến môi trường phía máy chủ trên Vercel.
- Ghi nhận hành động và thay đổi EXP trong cùng một giao dịch có khóa theo người dùng (`pg_advisory_xact_lock`). Yêu cầu gửi lại hoặc hai lần bấm đồng thời chỉ có hiệu lực một lần cho cùng lần chuyển trạng thái.

## Web Push PWA

- Xin quyền khi người dùng chủ động bấm bật thông báo. Lưu đăng ký theo từng thiết bị (`endpoint`). Khi người dùng tắt thông báo, chỉ vô hiệu hóa bản ghi của thiết bị hiện tại.
- Dùng Supabase Cron (hoặc cron có xác thực `CRON_SECRET`) gọi `api/send-reminders` trên Vercel. Tính lịch theo giờ Việt Nam (`Asia/Ho_Chi_Minh`), lưu thời điểm đến hạn bằng `timestamptz`. Việc gửi phải hoạt động khi trang đã đóng.
- Theo dõi kết quả gửi trong `push_deliveries` theo từng lượt nhắc và từng thiết bị. Khi thử lại, bỏ qua các thiết bị đã ở trạng thái `sent`. Service worker mở đúng URL lượt nhắc (`/?confirm=<occurrenceId>`) khi người dùng chạm thông báo; thao tác xác nhận do người dùng thực hiện trong ứng dụng.

## Kiểm tra trước khi bàn giao

- Chạy các lệnh kiểm tra kiểu (`npm run typecheck`), lint (nếu đã khai báo) và build (`npm run build`) trong `package.json`. Với thay đổi giao diện, đối chiếu màn hình bị ảnh hưởng ở kích thước điện thoại (`<= 420px`).
- Khi sửa push, kiểm tra trên điện thoại thật với bản HTTPS: bật thông báo, đặt lịch gần giờ thử, đóng trang, khóa màn hình, nhận thông báo và chạm để mở đúng lượt. Với iPhone, thử từ PWA đã thêm vào Màn hình chính.
- Khi sửa cơ chế tính điểm, thử xác nhận hai lần và hoàn thành rồi mở lại nhiệm vụ. Ghi rõ bước nào đã kiểm tra và bước nào còn chờ thiết bị hoặc môi trường triển khai.
