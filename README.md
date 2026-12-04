# VSTEP Studio

Website ôn thi VSTEP 3–5 với 40 bộ đề bốn kỹ năng. Chọn **Luyện tập** để làm theo tốc độ của bạn hoặc **Thi thử** để bật đồng hồ. **Thi thử trọn bộ** đưa bạn qua Nghe, Đọc, Viết và Nói theo thứ tự rồi hiển thị kết quả chung và bậc quy đổi tham khảo. Trong thi thử Nghe, các đoạn trong mỗi phần tự phát theo thứ tự trong một lượt. Lời dẫn tiếng Anh báo phần thi hoặc nhóm câu, đồng thời trình phát hiển thị đoạn đang nghe. Chọn **Đề luân phiên** để ưu tiên đề chưa làm.

React và Vite chạy giao diện. Vercel Function `/api/study` cấp đề và chấm bài, còn `/api/account` xử lý tài khoản. Đăng ký bằng tên người dùng và mật khẩu. Vercel Blob riêng tư lưu 40 kết quả gần nhất và tiến độ theo tài khoản. Lịch sử của khách, bản nháp và tệp cá nhân lưu trong trình duyệt. Kho tài liệu hỗ trợ tải tệp từ máy, liên kết tệp và mục lục của bản PDF mẫu.

Mục **Lịch sử luyện tập** hiển thị biểu đồ điểm tổng và từng kỹ năng, mức thay đổi so với lần thi trọn bộ liền trước và số điểm tổng còn thiếu để đạt mục tiêu. Biểu đồ giữ điểm của 100 lần thi trọn bộ gần nhất. Các lần thi trước khi có biểu đồ xuất hiện nếu lịch sử chi tiết vẫn còn đủ bốn kỹ năng.

Mục **Lộ trình ôn** chia số phút bạn có mỗi ngày cho một kỹ năng chính và một kỹ năng phụ. Lịch dùng mục tiêu B1, B2 hoặc C1, số ngày còn lại và điểm của tối đa 3 lần thi trọn bộ gần nhất, với trọng số cao hơn cho bài mới. Cả hai bài đều mở từ ngân hàng đề. Thời gian ôn được lưu theo tài khoản hoặc trên trình duyệt của khách.

Phần **Ước tính đạt mục tiêu** dùng xu hướng điểm thi trọn bộ và quỹ ôn trước hạn. Với đủ dữ liệu, phần này ước tính điểm nếu giữ nhịp và gợi ý tăng số phút ôn khi cần. Kịch bản giả sử thời lượng đã ôn gần với số phút hiện tại. Khi điểm chững lại, phần này đề xuất thử thêm một buổi luyện ngắn mỗi ngày rồi đo lại bằng đề trọn bộ.

## Quản trị

- **Học viên** luyện tập và xem lịch sử của mình. **Biên tập viên** soạn đề, nhập JSON, tải âm thanh và lưu bản nháp. **Quản trị viên** có thêm quyền xuất bản, lưu trữ, khôi phục đề và quản lý tài khoản.
- **Chủ sở hữu** có thể cấp hoặc thu hồi quyền quản trị viên. Khi khóa một tài khoản, phiên đăng nhập cũ hết hiệu lực và kết quả đã lưu vẫn dùng được sau khi mở khóa và đăng nhập lại.
- Đề xuất bản xuất hiện trong ngân hàng ngay. Ngân hàng hiển thị tối đa 50 bộ, gồm 40 bộ gốc. Đề tùy chỉnh đã xuất bản giữ nguyên nội dung để đối chiếu lịch sử. Có thể lưu trữ đề để ẩn khỏi ngân hàng và mở chỗ cho đề mới.
- Tệp nghe MP3, WAV, M4A hoặc OGG tải lên tối đa 3,5 MB mỗi đoạn, hoặc dùng liên kết HTTPS. Đáp án và nội dung bản nháp nằm trong kho Vercel Blob riêng tư.

### Nhập đề từ tài liệu

Trong **Quản trị → Bộ đề → Nhập từ tài liệu**, có thể chọn nhiều tệp PDF, DOCX, TXT, Markdown, JPG, PNG hoặc WebP, hoặc dán văn bản. PDF có thể chọn tối đa 24 trang mỗi lượt, chẳng hạn trang 3–19 của bộ PDF mẫu để lấy một đề. Trang scan và ảnh được nhận diện chữ Anh và Việt trong trình duyệt. Có thể đọc tệp đáp án riêng, chọn đúng mục nếu có nhiều đề, rồi sửa văn bản trích xuất trước khi chuyển thành bản nháp.

Sau khi xem các câu, phần và đáp án đã nhận diện, chọn **Áp dụng vào bản nháp mới**. Phần chưa đối chiếu được để trống. Để công bố, vẫn cần đủ câu hỏi, đáp án và tệp nghe. Bản chép, lời giải và bài mẫu có thể bổ sung khi tài liệu có sẵn.

Nhận diện trên máy là mặc định. Để bật **AI nâng cao** sau khi tài khoản Vercel AI Gateway sẵn sàng, đặt `VSTEP_IMPORT_AI_ENABLED=1` khi dùng OIDC, hoặc cấu hình `AI_GATEWAY_API_KEY` trên máy chủ. Có thể chọn mô hình bằng `VSTEP_IMPORT_AI_MODEL`. Chỉ văn bản đã trích xuất được gửi đến AI Gateway khi người dùng bật tùy chọn. Mỗi tài khoản có tối đa 4 lượt mỗi ngày, tổng cộng tối đa 10 lượt mỗi ngày trên dự án. Đặt `VSTEP_IMPORT_AI_ENABLED=0` để tắt chế độ này.

## Chạy trên máy

```sh
npm ci
npm run dev
```

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Để làm việc cùng nhau, tạo nhánh từ `main`, chạy các kiểm tra trên và mở Pull Request. Khi dự án đã kết nối GitHub, Vercel tạo bản xem trước cho những lần đẩy đủ quyền và triển khai production từ nhánh `main`.

Chạy `npx vercel --prod` trong thư mục này để cập nhật dự án Vercel đã liên kết. Vercel phục vụ tệp trong `dist` và định tuyến hàm theo thư mục `api`.

Tài khoản trên Vercel cần một Private Blob store liên kết với môi trường triển khai và `VSTEP_SESSION_SECRET` với ít nhất 32 byte ngẫu nhiên. Blob cung cấp `BLOB_READ_WRITE_TOKEN`; các biến này chỉ dùng phía máy chủ. Nhật ký chấm Nói lưu điểm và bản chép, còn bản ghi âm được giữ trên thiết bị.

### Email tài khoản

Người dùng có thể đăng ký bằng tên người dùng rồi xác minh địa chỉ trong **Tài khoản** để bật đăng nhập bằng email và khôi phục mật khẩu. Liên kết xác minh có hiệu lực 30 phút và liên kết đặt lại mật khẩu có hiệu lực 20 phút. Đổi hoặc đặt lại mật khẩu sẽ thu hồi các phiên cũ.

Thêm một trong hai cấu hình gửi thư vào môi trường **Production** trên Vercel và triển khai lại:

| Dịch vụ | Biến cần thiết |
| --- | --- |
| Gmail | `VSTEP_SMTP_USER` là địa chỉ gửi và `VSTEP_SMTP_APP_PASSWORD` là [Mật khẩu ứng dụng Google](https://support.google.com/accounts/answer/185833). |
| Resend | `RESEND_API_KEY` và `VSTEP_EMAIL_FROM` với địa chỉ thuộc miền đã xác minh. |

Đặt thông tin xác thực gửi thư ở chế độ **Sensitive**. Liên kết email dùng `https://vstep-studio.vercel.app` mặc định. Đặt `VSTEP_PUBLIC_URL` nếu chuyển sang một địa chỉ HTTPS khác.

## Nội dung và nguồn

- Mỗi đề có 35 câu Nghe, 40 câu Đọc, hai bài Viết và ba phần Nói. Ngân hàng câu hỏi tự biên soạn dựa trên bản mẫu PDF trong thư mục cha và [định dạng VSTEP của Đại học Ngoại thương](https://vstep.ftu.edu.vn/ky-thi-vstep/cau-truc-de-thi-vstep/cau-truc-de-thi-bac-3-5-cua-bai-thi-danh-gia-nang-luc-ngoai-ngu-tieng-anh-tu-bac-3-den-bac-5-theo-khung-nlnn-6-bac-dung-cho-viet-nam/).
- Điểm thi thử trọn bộ được làm tròn từng kỹ năng đến 0,5. Trung bình của bốn điểm tiếp tục được làm tròn đến 0,5 rồi đối chiếu [bảng quy đổi VSTEP](https://vstep.ftu.edu.vn/ky-thi-vstep/bang-quy-doi-diem/bang-diem-quy-doi-diem-bac-3-5-cua-bai-thi-danh-gia-nang-luc-ngoai-ngu-tieng-anh/).
- Chọn mục tiêu B1, B2 hoặc C1 trong ngân hàng đề hoặc ở kết quả thi trọn bộ. Mục tiêu được lưu theo tài khoản hoặc trình duyệt nếu luyện với tư cách khách. Kết quả so điểm tổng với mốc mục tiêu và gợi ý ôn từ câu sai, phần bỏ trống hoặc nhận xét của kỹ năng có điểm thấp nhất.
- Bài ngữ pháp về danh từ đếm được tham khảo [bài học ForumFlash](https://www.forumflashstudy.com/roadmap/ngu-phap/a1/a1-countability) và dùng ví dụ tự soạn.
- Viết và Nói chấm theo tiêu chí luyện tập, trả ví dụ sửa lỗi, bài mẫu và gợi ý. Nút **Phân tích bằng AI** dùng [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) để đối chiếu ngữ nghĩa từng yêu cầu với bài làm.
- Phần Nói dùng [Whisper](https://huggingface.co/Xenova/whisper-tiny.en) để chép lời ở trình duyệt. Khi có bản ghi đã phân tích, điểm kết hợp nội dung bản chép và ước tính nhịp nói qua tốc độ, khoảng ngắt. Việc chấm dùng bản chép và thống kê âm thanh. Lần đầu sử dụng AI, trình duyệt tải mô hình qua mạng.
- Nút **Chấm phát âm và ngữ điệu** dùng [Pronunciada](https://github.com/moglearn/pronunciada) để đối chiếu âm với bản chép đã kiểm tra. Ngữ điệu phản ánh biến thiên cao độ trong bản ghi. Kết quả có mốc thời gian các từ cần luyện, phát lại âm đã ghi trong phiên và mẫu đọc bằng giọng tiếng Anh có sẵn trong hệ điều hành. Với bản ghi dài, dùng bản chép Whisper của chính bản ghi đó để xác định các đoạn chấm.
- Các tệp MP3 của đề có sẵn nằm trong Vercel Blob riêng tư, dưới `vstep/v1/builtin-audio/v2/`. Website giữ đường dẫn `/audio/<mã-đoạn>.mp3` và thêm `?v=2` vào URL được cấp cho trình phát để làm mới bộ nhớ đệm. Khi chạy dự án trên máy, Vite lấy các đoạn nghe có sẵn từ website đang triển khai.
- Các tệp MP3 được tổng hợp bằng Piper và giảm nhịp nói xuống 70% bằng FFmpeg để giữ cao độ giọng. Mô hình [LibriTTS-R](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/libritts_r/medium/MODEL_CARD) dùng dữ liệu [OpenSLR 141, CC BY 4.0](https://www.openslr.org/141/). Tạo MP3 trong `public/audio` bằng `python scripts/render-audio.py <đường-dẫn-mô-hình-onnx>` sau khi cài `piper-tts`, FFmpeg và tải tệp `.onnx.json` đi cùng mô hình. Người vận hành có thể sao chép và xác minh cả bộ bằng `npx vercel env run -e production -- node --import tsx scripts/migrate-listening-audio.ts`. Công cụ kiểm tra SHA-256 và giữ nguyên tệp Blob đã có nếu nội dung khác nhau.
- Thêm `--announcements` vào cả hai lệnh trên để tạo và xác minh riêng 14 MP3 lời dẫn. Tệp được tạo trong `public/audio/announcements` và lưu trong thư mục `announcements/` của kho audio riêng tư.
