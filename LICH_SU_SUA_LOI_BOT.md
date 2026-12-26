# Lịch sử sửa lỗi: bot lên đơn thiếu size (messenger-bot-app)

> Tài liệu để giao cho AI/dev khác đọc nhanh, khỏi phải đọc lại toàn bộ cuộc trò chuyện.
> Ngày ghi: 27/10/2026 (cập nhật thêm mục 10, 11 và 12 cùng ngày; mục 13 thêm ngày 28/10/2026; mục 14 ngày 31/10/2026; mục 15 ngày 01/11/2026; mục 16 ngày 02/11/2026; mục 17 ngày 02/11/2026; mục 18 ngày 02/11/2026; mục 19 ngày 02/11/2026; mục 20 ngày 03/11/2026; mục 21 ngày 03/11/2026; mục 22 ngày 04/11/2026; mục 23 ngày 04/11/2026; mục 24 ngày 06/11/2026; mục 28 ngày 07/11/2026; mục 29, 30, 31 ngày 07/11/2026; mục 35, 36 ngày 23/11/2026). Bản zip tương ứng: bản zip dự án đầy đủ (file này nằm trong `docs/`).

## 1. Bối cảnh dự án

- Bot bán hàng Messenger, Next.js chạy trên Vercel, repo GitHub `messenger-bot-app`.
- AI trả lời: Gemini (log ghi `gemini-3.6-flash`, `gemini-3.5-flash-lite`).
- Sản phẩm có "thuộc tính" (màu, size, chiều dài váy...). Mỗi thuộc tính có kiểu `kind`:
  - `pair` (chọn theo chiều cao + cân nặng), `height`, `weight`, `choose` (khách tự chọn, vd màu).
- File liên quan:
  - `lib/attributes.js`: nhận diện giá trị khách chọn, tính trạng thái từng thuộc tính (`attributeStatus`), ghép `variant` (`composeVariant`), ghép chi tiết tin tóm tắt (`summaryDetail`).
  - `app/api/webhook/route.js`: xử lý webhook, gọi AI, ghép khối báo đơn, lưu đơn.
  - `lib/priceLadder.js`: `buildSummaryText` (ghép tin báo đơn gửi khách).
  - `lib/orderFacts.js`: `deriveOrderFacts` (tính dữ kiện đơn lưu trong hệ thống).
- Trạng thái một thuộc tính (`state`):
  `missing` (chưa có) / `measured` (khách đưa đủ số đo, shop chưa nói giá trị) / `proposed` (shop đã tư vấn, khách chưa chốt) / `confirm` (khách nói số ngoài danh sách, chờ xác nhận) / `chosen` (đã chốt).

## 2. Lỗi gặp phải

Khách nhắn: `Chị lấy Màu kem zai l dài váy 75 cm` ("zai l" = "size L" gõ tắt).

- Bot trả lời đúng: "Dạ em lấy chị chân váy màu kem, size L dài 75cm".
- Nhưng khối báo đơn do hệ thống tự ghép lại ra: `Màu kem, dài 75cm, SL:1`, **thiếu size L**.
- Bot còn hỏi thêm cân nặng để chọn size, dù khách đã nói size.
- Log lúc lỗi: `Thuộc tính: Size=missing | Chiều dài váy=chosen(75cm) | màu=chosen(Kem)`.
- Dòng log liên quan: `Thiếu khối đơn sau khi khách đưa SĐT/địa chỉ → hệ thống ghép khối đơn`.

## 3. Nguyên nhân gốc (lỗi chính)

Có **hai bộ phận đọc tin khách riêng, kết quả lệch nhau**:

1. **AI (Gemini)** đọc nguyên văn nên hiểu "zai l" là size L, viết tin trả lời đúng.
2. **Hệ thống ghép khối đơn** không hỏi AI mà dùng regex trong `lib/attributes.js` (`matchValues`). Với giá trị dạng chữ (S/M/L/XL), regex chỉ nhận khi:
   - khách gõ kèm tiền tố `size|sz|siz|saiz`, hoặc
   - tin ngắn (từ 6 từ trở xuống) thì nhận chữ trơn.
   Tin "zai l" dài 9 từ và "zai" không nằm trong danh sách → `Size=missing`.

## 4. Các thay đổi đã làm (theo thứ tự)

### Thay đổi 1: mở rộng cách nhận chữ "size" (sửa gốc regex)
- File: `lib/attributes.js`.
- Thêm hằng `SIZE_WORDS` (size, sz, siz, sise, szie, saiz, sai, sais, zai, zaiz, zize, xai, xaiz, sizee, co, kich co), thay chuỗi cứng `size|sz|siz|saiz` ở hai regex trong `matchValues`.
- Test: `tests/sizeTypo.test.mjs`.
- Hạn chế: chỉ bắt các kiểu gõ đã liệt kê; kiểu lạ khác vẫn có thể sót (đã có Thay đổi 2 bù).

### Thay đổi 2: đối chiếu tin AI với trạng thái thuộc tính (lưới an toàn)
- File: `lib/attributes.js`, hàm mới `reconcileWithReply(status, { replyTexts, customerTexts })`.
- Điều kiện ghi nhận một mục đang `missing` thành `chosen`:
  1. Tin AI (và 3 tin shop gần nhất) nói **đúng một** giá trị của mục đó, ở câu khẳng định (không phải câu hỏi).
  2. **Khách có nhắn** giá trị đó (đọc kiểu nhắn trơn, `matchValues(..., {bare:true})`) trong 4 tin gần nhất.
  3. Khách không phủ định ("không lấy size L").
- Không đụng mục đã `chosen`/`confirm`/`proposed`. Giá trị AI tự nói mà khách không nhắn thì **không** ghi vào đơn.
- File `app/api/webhook/route.js`:
  - thêm `reconcileWithReply` vào dòng import từ `@/lib/attributes`;
  - đổi `const sumDetail` thành `let sumDetail`;
  - chèn khối đối chiếu ngay sau dòng `const openingRequested = !!parsed?.use_opening_product;`, tức sau khi có tin AI và trước bước lưu lựa chọn/`composeVariant`. Khi bổ sung được sẽ tính lại `sumDetail` và ghi log `Đối chiếu tin AI: bổ sung lựa chọn khách mà bộ nhận diện bỏ sót: ...`.
- Test: `tests/reconcile.test.mjs`.

### Thay đổi 3: shop tư vấn mà khách không phản đối thì coi là khách đồng ý
- Yêu cầu của chủ shop: nếu bot gợi ý size/chiều dài (theo chiều cao, cân nặng khách đưa) mà khách không phản đối thì ghi nhận là thông số của khách và báo đơn.
- File: `lib/attributes.js`:
  - hàm mới `isAdviceAttr(a)`: chỉ áp dụng cho thuộc tính shop tư vấn theo số đo (size, chiều dài, kind khác `choose`), **không áp dụng cho màu** (khách tự chọn);
  - nhánh mới cuối chuỗi `else if` trong vòng lặp tin khách của `attributeStatus`: nếu thuộc tính đang `proposed`, tin khách mới không phải câu hỏi, không có từ phủ định (`NEGATE`) và không nhắc tới thuộc tính đó (`aboutAttr`) → `chosen` (`by: "accepted"`).
- Cách chốt cũ vẫn còn: khách đồng ý ("ok"), gửi SĐT/địa chỉ, hoặc nhắn giá trị khác.
- Không chốt (vẫn là `proposed`) khi: khách phản đối, khách hỏi lại về size/chiều dài ("size M có chật không?"), khách nhắn câu hỏi hoặc có chữ phủ định, hoặc tin cuối cùng của hội thoại là tin tư vấn của shop (khách chưa trả lời).
- Test: `tests/silentAccept.test.mjs`.

### Thay đổi 4: sửa lỗi có sẵn khi khách đổi ý lúc bot vừa xin SĐT (phát hiện qua bộ test kịch bản)
- Hiện tượng: bot vừa xin SĐT/địa chỉ, khách nhắn "Chị đổi lấy size L nha" thì bot vẫn giữ size cũ (M). Câu "lấy L" hay "đổi L" thì đổi đúng. Lỗi này có từ trước, không do Thay đổi 1–3.
- Nguyên nhân: khi tin của khách là tin liên hệ (hoặc bot vừa xin SĐT), hệ thống chỉ đọc phần khách "nói rõ là chọn" qua `EXPLICIT_CHOICE_RE` / `explicitChoiceText` (để tên đường như "Lê Hồng Phong" không bị đọc thành màu). Regex lấy từ khóa kèm 2 từ liền sau rồi bỏ qua phần đã lấy, nên "đổi lấy size L" bị cắt thành "đổi lấy size", mất chữ "L".
- Cách sửa (`lib/attributes.js`): dùng lookahead để các đoạn chồng nhau: "đổi lấy size L" → "đổi lấy size" | "lấy size L" | "size L". Cũng sửa luôn ca "màu hồng dài 92" (trước đây "dài 92" bị nuốt).
- Test: nhóm "Hồi quy" cuối `tests/scenarios.test.mjs`, gồm kiểm tra tên đường/tên người không bị đọc thành màu.

## 5. Kịch bản kiểm chứng (đã chạy trên code thật)

Khách "Chị cao 1m60 nặng 55kg" → bot tư vấn "size M dài 85cm, chị chọn màu nào ạ?" → khách "Màu kem":

| Bước | Size | Chiều dài |
|---|---|---|
| Sau khi bot tư vấn | proposed(M) | proposed(85cm) |
| Khách nhắn "Màu kem" (trước khi sửa Thay đổi 3) | proposed(M) | proposed(85cm) |
| Khách nhắn "Màu kem" (sau khi sửa) | chosen(M) | chosen(85cm) |

`variant` lưu: `Màu Kem, Size M, Chiều dài 85cm`.

Chạy test: `npm test` (dùng `tests/loader.mjs`). Kết quả: 78 test, 78 qua, 0 lỗi (37 test cũ của dự án + 41 test mới: 2 sizeTypo, 6 reconcile, 6 silentAccept, 27 scenarios gồm kịch bản nhiều lượt chat, địa chỉ/SĐT, đổi ý, sản phẩm không size, fuzz 3000 tổ hợp ngẫu nhiên, hiệu năng).

## 6. Đã xem xét nhưng KHÔNG làm

- Bỏ size/chiều dài khỏi tin báo đơn gửi khách (chỉ giữ tên sản phẩm + màu, đơn lưu vẫn đủ): chủ shop đã cân nhắc rồi quyết định **không bỏ**. Định dạng tin báo giữ nguyên.
- Tự chốt **màu** khi shop chỉ khen màu hợp: không làm, màu là khách tự chọn.

## 7. Giới hạn đã biết và việc cần theo dõi

1. Cách chốt ngầm (Thay đổi 3) nghĩa là nếu khách muốn size khác mà không nói ra, đơn vẫn ra theo size bot tư vấn. Nên theo dõi vài ngày.
2. Gợi ý (`proposed`) chỉ được tạo khi tin shop có từ tư vấn kiểu `lấy|chọn|hợp|vừa|đẹp|mặc|dùng|nên|phù hợp|lên đơn|chốt` (biến `RECOMMEND`) và nêu đúng một giá trị. Tin kiểu "size M ạ." trơn có thể không được tính là gợi ý; chưa có test cho ca này.
3. Cổng "đủ thông tin để xin SĐT/địa chỉ" đòi `chosen`. Sau Thay đổi 3, khi khách chọn màu thì size/chiều dài đã `chosen` nên bot xin SĐT luôn. Điều này đã thấy qua mô phỏng `attributeStatus`, **chưa kiểm tra bằng luồng webhook thật**.
4. Chưa chạy thử trên bot đang chạy thật (chỉ chạy test và mô phỏng). Sau khi deploy, xem log có dòng `Đối chiếu tin AI` hay không: nếu xuất hiện nhiều, nghĩa là regex đang sót nhiều kiểu gõ, cần bổ sung `SIZE_WORDS`.
5. Đơn lưu (`deriveOrderFacts`) tính lại từ nội dung chat và từ `variant` đã lưu. Nhờ đối chiếu chạy **trước** bước lưu `variant`, size bổ sung được đi vào đơn lưu. Phần này suy ra từ đọc code, chưa có test riêng.

## 8. Cách áp dụng

1. Giải nén bản zip dự án đầy đủ (file này nằm trong `docs/`).
2. Chép đè `lib/attributes.js` và `app/api/webhook/route.js` vào repo.
3. Thêm 3 file test vào `tests/`: `sizeTypo.test.mjs`, `reconcile.test.mjs`, `silentAccept.test.mjs`.
4. Push lên GitHub để Vercel deploy, rồi chạy `npm test` để kiểm tra.

## 9. Nếu AI khác tiếp tục sửa

- Đọc trước: mục 3 (nguyên nhân), hàm `matchValues`, `attributeStatus`, `reconcileWithReply` trong `lib/attributes.js`.
- Khi thấy lỗi thiếu giá trị mới: lấy tin khách gốc + dòng log `Thuộc tính: ...` để biết bộ nhận diện bỏ sót ở đâu.
- Đừng sửa theo hướng cho AI tự điền giá trị vào đơn mà khách chưa nhắn; nguyên tắc của dự án là đơn chỉ ghi những gì khách đã chọn, hoặc shop gợi ý rồi khách không phản đối.

## 10. Các lỗi sửa thêm ngày 27/10/2026 (sau lỗi thiếu size)

### 10.1. Bot hỏi gộp màu với xin số điện thoại sau khi khách đưa chiều cao/cân nặng

- **Hiện tượng:** khách nhắn `Chiều cao 55 cân nặng 54`. Bot tư vấn dài 85cm và hỏi màu đúng, nhưng cuối tin lại dính thêm câu `Em xin thêm số điện thoại nữa nha chị.` (khách chưa hề gửi địa chỉ).
- **Dòng log nhận biết:** `Khách mới đưa địa chỉ mà AI quên xin SĐT → hệ thống thêm câu xin: ...`
- **Nguyên nhân:** hàm `looksLikeAddress` (`lib/replyDedupe.js`) có luật "tin từ 6 từ trở lên, không có từ về sản phẩm (màu/size/cm/kg...) thì coi là địa chỉ". Tin số đo viết không kèm chữ `kg`/`cm` có đúng 6 từ nên bị đọc nhầm là địa chỉ. Chốt chặn `missingContactAsk` (`lib/contactAsk.js`, gọi trong `app/api/webhook/route.js`) tưởng khách vừa đưa địa chỉ mà chưa có SĐT nên tự thêm câu xin SĐT.
- **Cách sửa:** thêm `BODY_MEASURE_RE` trong `lib/replyDedupe.js`. Tin có từ về số đo (`chiều cao`, `cân nặng`, `nặng`, `cân`, `kg`, `ký`, `kí`, hoặc `cao` + số) kèm chữ số thì KHÔNG coi là địa chỉ. Nếu tin có từ khóa địa chỉ thật (đường, phường, quận, số nhà...) thì vẫn là địa chỉ (từ khóa được kiểm tra trước).
- **File đổi:** `lib/replyDedupe.js`, `tests/contactAsk.test.mjs` (thêm 2 test: tin số đo không phải địa chỉ; địa chỉ thật như `12 Cao Thắng Hà Nội Việt Nam` vẫn nhận ra).

### 10.2. Khách hỏi "53 tuổi mặc màu nào chị" mà bot gửi ảnh tổng hợp các màu

- **Hiện tượng:** khách xin tư vấn màu hợp với tuổi, không xin xem ảnh. Bot trả lời chữ đúng ("đen, kem hoặc đỏ đô") rồi vẫn gửi ảnh tổng hợp 8 màu.
- **Dòng log nhận biết:** `Gửi ảnh tổng hợp mẫu mã cho khách: 53 tuổi mặc màu nào chị`
- **Nguyên nhân:** `isCatalogQuestion` (`lib/products.js`) nhận "xin xem các màu" bằng cụm `màu nào`, nên câu "mặc màu nào" bị coi là xin bảng màu. Hàm này còn được dùng làm điều kiện trong chốt chặn "khách không xin xem ảnh thì không gửi" (`unaskedImages`, `blockImages` trong `app/api/webhook/route.js`), nên cùng lúc chốt chặn đó cũng bị tắt.
- **Cách sửa:**
  1. `lib/products.js`: câu có `mặc`, `hợp`, `phù hợp`, `tuổi`, `nên mặc/lấy/chọn` thì cụm `màu/kiểu/loại nào` không còn tính là xin xem ảnh. Các câu hỏi chung vẫn gửi ảnh như cũ: `có mấy màu`, `có những màu nào`, `xin bảng màu`, `shop có màu nào`, `cho xem các mẫu`.
  2. `lib/botPrompt.js` (luật ẢNH TỔNG HỢP): thêm ngoại lệ, khách xin tư vấn màu hợp với bản thân thì chỉ tư vấn bằng chữ (nêu 2-3 màu trong danh sách), không đặt `send_catalog`, không đặt `send_images`.
- **File đổi:** `lib/products.js`, `lib/botPrompt.js`, `tests/contactAsk.test.mjs` (thêm 2 test cho 2 chiều: câu xin tư vấn không gửi ảnh, câu hỏi chung vẫn gửi ảnh).
- **Chưa xác định được:** log chụp bị cắt phần cuối nên không biết lần đó do luật từ khóa hay do AI tự đặt `send_catalog`. Hai chỗ sửa trên chặn được cả hai đường.

### 10.3. Kiểm tra sau khi sửa

- `npm test`: 87 test, 87 qua, 0 lỗi, tính cả mục 10.5 và 10.6 (cần chạy `npm install` trước, vì test mới nạp `lib/products.js` phụ thuộc `@vercel/blob`).
- Chưa chạy thử trên bot thật. Sau khi deploy, theo dõi 2 dòng log: `Khách mới đưa địa chỉ mà AI quên xin SĐT` (chỉ nên xuất hiện khi khách thật sự gửi địa chỉ) và `Gửi ảnh tổng hợp mẫu mã cho khách` (chỉ nên xuất hiện khi khách hỏi chung các màu).
- **Giới hạn đã biết:** nhóm từ "câu xin tư vấn" (`mặc`, `hợp`, `tuổi`...) là danh sách cố định. Nếu có khách xin tư vấn bằng cách nói khác (vd "da em ngăm, màu nào ổn nhất") mà vẫn bị gửi ảnh thì cần thêm từ vào biến `adviceAsk` trong `isCatalogQuestion`.

### 10.4. Vì sao hai lỗi trên không nằm trong các thay đổi 1–4 ở trên

- Các thay đổi 1–4 chỉ đụng `lib/attributes.js` và `app/api/webhook/route.js` (lỗi thiếu size). Không thay đổi nào chạm `looksLikeAddress`, `isCatalogQuestion` hay `contactAsk`.
- Hai lỗi cùng một kiểu: bot ĐOÁN ý khách bằng từ khóa/độ dài câu, và có một chốt chặn tự gửi tin cho khách dựa trên phép đoán đó. Đoán sai ở đầu vào thì chốt chặn đẩy sai ra thành tin gửi khách (`contactAsk` dùng `looksLikeAddress`; chốt chặn "khách không xin ảnh" dùng `isCatalogQuestion`).

### 10.5. Luật nhận địa chỉ CHẶT cho chỗ hệ thống tự gửi câu xin SĐT

- **Vấn đề còn lại sau 10.1:** `looksLikeAddress` vẫn coi mọi tin chat thường từ 6 từ trở lên là địa chỉ, ví dụ "Cho chị xin thêm chút thông tin nữa nha", "Để chị suy nghĩ thêm rồi nhắn lại nha". Nếu khách nhắn các câu này lúc bot đang chờ SĐT thì bot có thể thêm câu xin SĐT sai chỗ.
- **Cách sửa:** thêm hàm `looksLikeAddressStrict` (`lib/replyDedupe.js`) chạy song song với `looksLikeAddress`. Chỉ đổi đúng 1 chỗ gọi: `gaveAddress` của `missingContactAsk` trong `app/api/webhook/route.js` (khoảng dòng 1719). Các chỗ gọi `looksLikeAddress` còn lại (nhặt địa chỉ lưu đơn, chờ khách gửi nốt nửa còn lại, `attributes.js`) giữ nguyên.
- **Luật chặt coi là địa chỉ khi:**
  1. có từ khóa địa chỉ thật (đường, phường, xã, số nhà, tp...), hoặc dạng "12 Nguyễn Trãi Hà Nội"; hoặc
  2. tin KẾT THÚC bằng tên 1 trong 63 tỉnh thành (tên cũ trước sáp nhập, `PROVINCES_63`; 34 tỉnh mới đều mang tên một tỉnh cũ; nhận cả không dấu và cách gọi HCM/TPHCM/Sài Gòn/Hà Nội viết liền), có ít nhất 3 từ nội dung khác (không tính chị/em/ạ/nha/về/gửi...), không phải câu hỏi, không hỏi phí/thời gian ship, không có từ về sản phẩm (cái, màu, size, kg...). Đuôi "ạ/nha/nhé/Việt Nam" được bỏ qua.
  3. Tỉnh có tên trùng tên người (Thanh Hóa, Hải Dương, Khánh Hòa, Thái Bình, Hà Giang, Hòa Bình, Quảng Ninh, Vĩnh Phúc, Bình Dương, Phú Thọ, Hà Nam, Huế, Phú Yên, Nam Định) phải kèm số hoặc dấu phẩy/chấm phẩy mới tính, để "Nguyễn Thị Thanh Hoa" không bị đọc thành địa chỉ.
- **File đổi:** `lib/replyDedupe.js`, `app/api/webhook/route.js`, `tests/contactAsk.test.mjs` (3 test mới: đủ 63 tỉnh; 14 câu KHÔNG phải địa chỉ; 11 địa chỉ thật vẫn nhận ra).
- **Cái được/mất:** câu chat thường không còn kéo theo câu xin SĐT sai chỗ. Đổi lại, địa chỉ viết trơn không có từ khóa và không kết thúc bằng tên tỉnh (vd "Cầu Giấy Hà Nội") sẽ không được lưới an toàn này nhận; lúc đó chỉ còn trông vào AI tự xin nốt SĐT (các chỗ dùng luật lỏng vẫn nhận được).
- **Giới hạn đã biết:** câu kiểu "Chị đang ở nhà Hà Nội" đã được loại nhờ bộ từ bỏ qua (`ADDR_STOP`), nhưng một câu chat dài có đủ 3 từ nội dung rồi kết thúc bằng tên tỉnh vẫn có thể lọt. Nếu gặp ca thật, thêm từ vào `ADDR_STOP` hoặc `SHIP_Q_RE`.

### 10.6. Chỗ LƯU địa chỉ vào đơn cũng dùng luật chặt

- **Vấn đề:** `pickAddressFromTexts` lấy địa chỉ từ tin khách khi AI quên điền `customer_info.address` (chỉ chạy sau khi shop vừa xin SĐT/địa chỉ). Hàm này dùng `looksLikeAddress` (luật lỏng) nên theo code, câu chat thường từ 6 từ trở lên như "Để chị suy nghĩ thêm rồi nhắn lại nha" có thể bị lưu thành địa chỉ giao hàng của khách và đi thẳng vào đơn. Đây là kết luận từ đọc code và chạy hàm riêng lẻ, chưa thử trên bot thật.
- **Cách sửa:** chuyển hàm ra file mới `lib/pickAddress.js` (để chạy test được; file route của Next không export được hàm phụ) và đổi sang `looksLikeAddressStrict`. `webhook/route.js` chỉ import lại hàm này.
- **Nguyên tắc:** AI điền `customer_info.address` là nguồn chính (đã được đối chiếu với tin khách thật trong `verifyCustomerInfo`). Luật chặt chỉ là lưới dự phòng khi AI không điền.
- **Cái mất:** địa chỉ viết trơn, không từ khóa và không kết thúc bằng tên tỉnh (vd "Cầu Giấy Hà Nội"), sẽ không tự lưu được nếu AI không điền.
- **File đổi:** `lib/pickAddress.js` (mới), `app/api/webhook/route.js`, `tests/contactAsk.test.mjs` (thêm 2 test: câu chat thường không bị lưu thành địa chỉ; địa chỉ thật được lấy, bỏ SĐT, bỏ qua câu dặn dò).
- **Chưa đổi (còn luật lỏng):**
  - `contactHalfOnly` (khoảng dòng 113–135 của `route.js`, quyết định chờ khách gửi nốt nửa còn lại). Đoán sai ở đây chỉ làm bot chờ thêm `PAIR_WAIT_MS` trước khi trả lời, không gửi sai nội dung.
  - `gaveContact` trong `isComplexTurn` (khoảng dòng 1205) và `attributes.js` dòng 477. Chưa kiểm tra kỹ hậu quả nên chưa đổi.
  - Nếu thấy bot trả lời chậm bất thường sau khi shop xin SĐT/địa chỉ mà khách nhắn câu chat thường, thì đây là chỗ cần xem trước.

### 10.7. Cách áp dụng

Chép vào repo rồi push lên GitHub để Vercel deploy (giữ đúng đường dẫn): `lib/replyDedupe.js`, `lib/products.js`, `lib/botPrompt.js`, `lib/pickAddress.js` (file MỚI), `app/api/webhook/route.js`, `tests/contactAsk.test.mjs`, `docs/LICH_SU_SUA_LOI_BOT.md`.

## 11. Hai lỗi sửa thêm trong `lib/attributes.js` (cùng ngày 27/10/2026)

### 11.1. Báo đơn thiếu chiều dài váy dù bot đã tư vấn "dài 92cm"

- **Hiện tượng:** khách đưa chiều cao (1m62), bot tư vấn "mặc chân váy dài 92cm là vừa đẹp". Đến lúc khách gửi SĐT, tin báo đơn chỉ có `Màu trắng, size L, SL:1`, thiếu chiều dài. Log: `Thuộc tính: Size=chosen(L) | Chiều dài váy=measured | màu=chosen(Trắng)`, kèm `Chưa tư vấn giá trị cho: Chiều dài váy → nhờ AI viết lại`.
- **Nguyên nhân (đã tái hiện bằng cách chạy lại từng tin của hội thoại thật):** lời tư vấn (`proposed`) bị hai tin của khách làm mất, dù cả hai KHÔNG phải từ chối:
  1. `Nặng 55-56 gì đó lâu ko cân lại` ("ko cân lại" = lâu chưa cân)
  2. `Cho kiểm tra hàng trước khi thanh toán ko sop` ("ko sop" = "không shop", trợ từ hỏi)
  Nhánh từ chối chung chung trong `attributeStatus` coi mọi tin có chữ `ko/k/không/chưa/thôi/khác/đổi` mà không nhắc tới thuộc tính nào là từ chối, rồi hủy MỌI lời tư vấn đang chờ (biến `NEGATE`).
- **Cách sửa:** thay `NEGATE` bằng `refusesAdvice(text)`. Chỉ coi là từ chối thật khi:
  - tin chỉ là lời từ chối đơn thuần (`BARE_NO`: "không", "ko", "thôi", "chưa", "sai"...), hoặc
  - có cụm từ chối rõ (`REFUSAL_RE`: "không lấy / không vừa / không hợp / chưa ưng / không chọn ..."), hoặc
  - có tín hiệu đổi ý (`CHANGE_RE`: "đổi", "dài hơn", "ngắn hơn", "khác"), hoặc có chữ "thôi".
  Chữ "ko/k/chưa" đứng một mình trong câu khác (`lâu ko cân lại`, `ko sop`, `chưa cần gấp`) không còn bị tính là từ chối.
- **Sửa kèm theo:**
  - Nhận câu hỏi nghi ngờ kết thúc bằng "không em / không ạ / ko nha..." là câu hỏi (trước đây chỉ nhận vài trợ từ ngắn), để "mặc vậy ổn không em" không bị coi là đồng ý ngầm. Trước khi sửa `NEGATE`, những câu này được giữ lại nhờ vô tình bị `NEGATE` chặn.
  - Khách nhắn đúng chữ "không" / "thôi" thì hủy lời tư vấn (trước đây chữ "không" đứng một mình bị coi là câu hỏi nên không hủy được).
- **Test:** nhóm 9 trong `tests/scenarios.test.mjs` (dựng lại đúng hội thoại thật, kiểm tra từng tin không làm mất lời tư vấn, 6 câu "ko/chưa" không phải từ chối, 10 câu từ chối thật).

### 11.2. Báo đơn không nhận màu "cam" (sản phẩm có màu "Cam Đất")

- **Hiện tượng:** khách nhắn `Màu cam`, bot trả lời "em lấy chân váy màu cam nha chị", nhưng tin báo đơn chỉ có `size L, dài 75cm, SL:1`, thiếu màu.
- **Nguyên nhân:** màu trong sản phẩm tên là `Cam Đất` (2 từ). Hàm `matchValues` chỉ khớp khi khách gõ đủ "cam đất"; gọi tắt "màu cam" không khớp nên `Màu=missing`.
- **Cách sửa:** thêm hàm `headAlias` và khớp theo TỪ ĐẦU của giá trị nhiều từ ("màu cam", "lấy cam", "chọn cam" → Cam Đất). Điều kiện an toàn:
  - chỉ khi từ đầu là duy nhất trong các giá trị (nhiều màu "Xanh lá", "Xanh dương" thì không đoán);
  - từ đầu từ 3 chữ trở lên và phải có chữ báo hiệu đứng trước (màu, lấy, chọn, đổi, thêm, mua, đặt); nhắn trơn "cam" chỉ nhận khi shop vừa hỏi màu;
  - từ đầu 2 chữ có dấu ("Đỏ đô" → "màu đỏ") chỉ nhận khi khách gõ ĐÚNG có dấu "đỏ", để "lấy đồ", "để em đo" không bị đọc thành màu đỏ;
  - các chữ dễ nhầm vẫn bị che: "cảm ơn", "cam kết", "cam on".
  `colorQtys` cũng đọc được số lượng theo tên gọi tắt ("2 cam 1 trắng").
- **Giới hạn đã biết:** gọi tắt bằng chữ KHÔNG dấu cho từ đầu 2 chữ (vd "mau do" cho "Đỏ đô") chưa được nhận, vì trùng với "do/đo/đồ". Khách gõ kiểu đó thì chỉ còn trông vào bước đối chiếu tin AI (`reconcileWithReply`, thay đổi 2) hoặc AI tự xin lại màu.
- **Test:** nhóm 10 trong `tests/scenarios.test.mjs`.

### 11.3. Kiểm tra

- `npm test`: 98 test, 98 qua, 0 lỗi (cần `npm install` trước vì `contactAsk.test.mjs` nạp `@vercel/blob` và `@neondatabase/serverless`).
- Chưa chạy thử trên bot thật. Sau khi deploy, nếu thấy đơn thiếu màu/size/chiều dài, lấy dòng log `Thuộc tính: ...` kèm tin khách để biết bộ nhận diện bỏ sót ở đâu.

## 12. Tính năng mới: chốt đơn xong thì tự tắt bot với khách đó

- **Yêu cầu của chủ shop:** khi bot chat tới câu cuối "Đơn hàng giao trong khoảng từ 3-4 ngày chị để ý điện thoại giúp em nha." thì tắt bot với khách đó luôn (các tin khách nhắn sau đó như "Sipbo giao kiểm tra hàng nếu ko như ý..." do chủ shop tự trả lời).
- **Cách làm (dùng công tắc tắt bot theo từng khách đã có sẵn: cột `conversations.bot_off`, hàm `setConversationBotOff` trong `lib/conversations.js`):**
  1. `lib/priceLadder.js`: thêm `isOrderClosingMessage(text)`. Chỉ nhận ĐÚNG cấu trúc câu mà `buildOrderMessages` sinh ra (`Đơn hàng giao trong khoảng từ X-Y ngày <xưng hô> để ý điện thoại giúp <xưng hô> nha.`, hoặc `... khoảng N ngày ...`). Câu do AI tự viết kiểu "ship khoảng 3-4 ngày" khi khách hỏi giao hàng KHÔNG bị nhận nhầm.
  2. `app/api/webhook/route.js`, trong `sendTexts`: sau khi `sendMessage` gửi thành công từng tin, nếu tin đó là BẢNG ĐƠN (`looksLikeOrderBlock`, có dòng SĐT) thì đánh dấu `orderBlockSent`; chỉ khi bảng đơn đã gửi rồi mà tin sau đó là câu chốt thì mới đánh dấu `closingSent` (thứ tự bắt buộc: lên đơn trước, câu giao hàng sau); hết vòng gửi thì gọi `setConversationBotOff(senderId, true)` và ghi log `Đã gửi câu chốt đơn → tắt bot với khách này.`. Nếu khách nhắn thêm khiến câu chốt không được gửi thì không tắt.
  3. Công tắc tính năng: `offAfterOrder` trong cài đặt (`/api/settings`), mặc định BẬT (chỉ tắt khi giá trị là `false`). Ô tích nằm trong `app/admin/products/page.js`, mục "Thông tin & quy tắc của shop cho bot", dòng "Chốt đơn xong thì tự tắt bot với khách đó".
- **Khi bot đã tắt với một khách:** webhook vẫn LƯU tin khách nhắn và vẫn ghi/cập nhật đơn (`wantOrderSync`, `syncAutoOrder`), chỉ không trả lời; tin nhắn bồi (`nudge`) cũng bỏ qua khách này (`lib/nudge.js` lọc `bot_off`). Muốn bot trả lời lại thì gạt nút cạnh tên khách trong khung chat (nút có sẵn).
- **Khi nào KHÔNG tắt:** (a) shop chưa ghi thời gian giao hàng (vd "Giao hàng 3-4 ngày") trong ô thông tin shop thì hệ thống không sinh câu chốt, nên bot không tự tắt; (b) đơn chỉ được cập nhật (khách đổi màu, địa chỉ...) thì không gửi lại câu chốt nên không tắt lần nữa; (c) công tắc `offAfterOrder` đang tắt.
- **Hệ quả cần biết:** sau khi tắt, nếu khách nhắn muốn đổi/thêm hàng thì bot không trả lời, chủ shop phải vào xem. Khách quay lại mua đơn MỚI sau vài tuần cũng không được bot trả lời cho tới khi chủ shop gạt bật lại nút của khách đó. Hệ thống chưa tự bật lại bot sau một khoảng thời gian.
- **Test:** `tests/orderClose.test.mjs` (8 test: câu chốt được nhận diện, 1 mốc ngày và cách xưng hô khác, thiếu thời gian giao hàng thì không có câu chốt, đơn chỉ cập nhật thì không chốt lại, 9 câu không phải câu chốt, kiểm tra webhook chỉ tắt sau khi gửi thành công và tôn trọng `offAfterOrder`). `npm test`: 106 test, 106 qua.
- **Chưa kiểm tra trên bot thật:** phần gọi `setConversationBotOff` trong webhook mới được kiểm bằng đọc code và test cấu trúc, chưa chạy với Facebook và Neon thật. Sau khi deploy, theo dõi log `Đã gửi câu chốt đơn → tắt bot với khách này.` và xem nút gạt cạnh tên khách có chuyển sang tắt không.

## 13. Lỗi bot gửi cả "Bước phân tích tình huống" cho khách (28/10/2026)

- Hiện tượng: khách nhắn "Can nang 61 kg chieu cao 145" → bot gửi nguyên đoạn "ক্ষমতার / Bước phân tích tình huống: ... Tin nhắn: 1. ... 2. ..." (kèm 1 chữ Bengali lạ ở đầu) thay vì 2 tin ngắn.
- Nguyên nhân: AI không trả JSON (lần thử 2 trong `generateReply` tắt `responseMimeType`, hoặc AI dự phòng Groq) mà viết chữ thường theo đúng tiêu đề "PHÂN TÍCH TÌNH HUỐNG..." trong prompt. `parseModelJson` ra null → `salvageMessages` coi là "chữ bình thường" → gửi cả đoạn cho khách.
- Cách sửa:
  - `lib/replyGuard.js` (mới): gỡ chữ lạ (Bengali, Thái, Hindi, Hán...), nhận ra phần phân tích bị lộ và chỉ lấy phần sau "Tin nhắn:" (tối đa 2 tin); không có phần đó thì bỏ hết để hệ thống gọi AI lại.
  - `app/api/webhook/route.js`: `salvageMessages` và 3 chỗ lọc tin đầu ra đều đi qua `cleanReplyList`. `lib/botPlayground.js` (trang Dạy bot) cũng vậy.
  - `lib/botPrompt.js`: đổi tiêu đề thành "GHI CHÚ NỘI BỘ...", thêm luật cấm viết "Bước phân tích", "Tin nhắn:"... và cấm chèn chữ ngôn ngữ khác.
- Test: `tests/replyGuard.test.mjs` (có ca lỗi thật y như ảnh).

## 14. Gemini vẫn timeout dù đã có nhánh dự phòng song song (31/10/2026)

- Hiện tượng (log Vercel 18:38): `gemini-3.5-flash` treo ở CẢ 3 key (key env, 6, 7) cùng lúc, tới 20-22s mới ngắt, rồi sang Groq. Groq `gpt-oss-120b` báo 429 (hết 8000 token/phút) nên rơi xuống `gpt-oss-20b` viết câu trả lời → khách chờ ~22s và nhận câu trả lời của AI yếu hơn. Cùng lúc đó các lần gọi khác vẫn OK trong 1.5-3.5s (`gemini-3.5-flash-lite` 1.5s, `gemini-3.5-flash` 1.7-3.5s).
- Nguyên nhân: treo là lỗi phía Google trên CẢ MODEL ở thời điểm đó, đổi key không giúp (key nằm ở 5 project khác nhau mà vẫn treo cùng lúc). Nhưng nhánh dự phòng song song trong `lib/gemini.js` (làm ngày 26/10) xếp hàng theo thứ tự "cùng model, key kế tiếp" trước, "model kế tiếp" sau (hàm sắp `queue.sort`), nên 3 lần gọi đều đâm vào đúng model đang treo.
- Cách sửa (chỉ `lib/gemini.js`): khi gọi nhánh dự phòng, `pickNext(true)` ưu tiên (model, key) có MODEL chưa đang chạy; không còn model nào khác thì mới dùng key khác của cùng model. Ghi log "timeout sau Ns" đúng số giây thật của lần gọi đó (trước đây luôn in 20s dù lần gọi muộn bị cắt sớm hơn do giới hạn tổng 22s).
- Không đổi: thời gian chờ mỗi lần gọi (20s), thời gian chờ trước khi gọi nhánh dự phòng (5s), tổng 22s trước khi sang Groq, cầu dao 30s, thứ tự model.
- Test: `tests/hedgeModel.test.mjs` (3 test: model đầu treo → nhánh dự phòng sang model khác thắng ngay; chỉ có 1 model → dùng key khác; model đầu nhanh → không gọi thêm). Test 1 lỗi trên bản cũ, qua trên bản mới.
- Giới hạn: nếu CẢ HAI model đều treo cùng lúc thì vẫn phải chờ tới 22s rồi mới sang Groq. Không có cách nào làm Google hết treo, chỉ giảm thời gian khách phải chờ.
- Ghi chú về bộ test: 10 test hiện lỗi từ TRƯỚC khi sửa — 9 test trong `tests/paidFallback.test.mjs` và `tests/modelPick.test.mjs` nói về tính năng "key Gemini trả phí" (`GOOGLE_PAID_API_KEY`) mà `lib/gemini.js` hiện tại không có; 1 test (`contactAsk.test.mjs`) lỗi chỉ vì chưa chạy `npm install`.

## 15. Khách hẹn "mai gửi địa chỉ / thông tin" mà bot vẫn xin thêm SĐT (01/11/2026)

- Hiện tượng (ảnh chụp chat): bot xin SĐT + địa chỉ, khách trả lời `Mai chị gửi địa chỉ cty nha y`. Bot đáp đúng "dạ vâng ạ, mai chị gửi địa chỉ công ty cho em nhé ạ" nhưng ngay sau đó tự gửi thêm `Em xin thêm số điện thoại nữa nha chị.`
- Nguyên nhân: câu hẹn có chữ "địa chỉ" nên `looksLikeAddressStrict` (lib/replyDedupe.js) coi là khách VỪA ĐƯA địa chỉ. Hậu quả: (1) chốt chặn `missingContactAsk` (lib/contactAsk.js) thấy "có địa chỉ, thiếu SĐT" nên tự thêm câu xin SĐT; (2) lưới an toàn `pickAddressFromTexts` có thể lưu nguyên câu hẹn làm địa chỉ giao hàng; (3) `partialPairTopics` mở khóa cho phép hỏi lại nửa còn lại.
- Cách sửa:
  - `lib/laterStop.js`: thêm `analyzeDefer` nhận ra khách HẸN GỬI SAU ("mai/tối/lát nữa/để sau/khi nào tiện + gửi/đưa/nhắn/ib + địa chỉ/SĐT/thông tin", "chưa có địa chỉ", "mai tư vấn cho chị"), trả về chủ đề được hẹn và phần tin còn lại sau khi bỏ câu hẹn. Không nhầm các câu như "mai gửi hàng cho chị", "ship mai tới không", "chiều dài váy chị gửi em", "mai chị gửi tiền cọc". Thêm `dropAsksForDeferred`: bỏ câu bot xin lại thông tin đã hẹn, giữ câu đáp lời hẹn. `saidLater` (dùng cho tin bồi trong lib/nudge.js) cũng hiểu câu hẹn này nên không nhắn bồi.
  - `app/api/webhook/route.js`: khi khách hẹn gửi sau thì (a) không lưu câu hẹn làm địa chỉ; (b) không chạy `missingContactAsk` và khối tự xin SĐT/địa chỉ sau khi tư vấn xong; (c) không mở khóa hỏi nốt nửa còn lại; (d) bỏ câu AI lỡ xin lại, AI chỉ toàn câu xin thì thay bằng "Dạ vâng ạ, khi nào tiện chị gửi em nhé ạ"; (e) `skipAskClean` = true để câu đáp lời hẹn không bị bộ lọc chống hỏi lặp cắt mất.
  - `lib/botPrompt.js`: thêm luật "KHÁCH HẸN GỬI SAU / TƯ VẤN SAU" vào cả prompt đầy đủ và prompt gọn của Groq.
- Test: `tests/deferInfo.test.mjs` (8 test, có đúng câu trong ảnh). Toàn bộ bộ test: 147 test, 9 lỗi cũ (tính năng key Gemini trả phí) vẫn như trước, không có lỗi mới. `next build` chạy qua.
- Giới hạn: chỉ nhận các cách nói hẹn phổ biến (mai, tối, chiều, lát nữa, sau, khi nào tiện...). Cách nói lạ chưa có trong danh sách thì vẫn như cũ; thêm từ vào `TIME_ALTS` trong `lib/laterStop.js`.

## 16. Khách bị bỏ rơi mà chủ shop không biết (02/11/2026)

- Vấn đề: sau khi chốt đơn bot tự TẮT với khách đó; khách nhắn tiếp ("bao giờ giao", "đổi địa chỉ") thì bot im và không ai báo cho chủ shop. Bot lỗi / chủ shop bận cũng vậy — Telegram chỉ báo lỗi hệ thống, không báo "khách đang chờ".
- Cách sửa (file mới `lib/unanswered.js`):
  - BÁO NGAY qua Telegram khi khách nhắn lúc bot đang tắt với khách đó (cùng khách chỉ báo 1 lần / 5 phút).
  - NHẮC LẠI khi khách nhắn xong quá `UNANSWERED_ALERT_MIN` phút (mặc định 10) mà tin cuối vẫn là của khách; gom nhiều khách vào 1 tin; mỗi tin khách chỉ báo 1 lần (cột mới `conversations.unanswered_alert_at`, tự tạo khi chạy). Chỉ xét khách nhắn trong 22 giờ gần nhất.
  - KHÔNG báo: tin chỉ là "cảm ơn / ok / dạ / emoji", các lần bot CHỦ Ý im lặng (khách lặp lại thông tin đã chốt, tin gửi trùng), giờ nghỉ đêm 23h-6h (sáng 6h báo gộp).
  - Chạy ở 2 chỗ: mỗi lần gọi `/api/nudge/run` (hẹn giờ mỗi phút, cùng cái đang chạy nhắn bồi) và kèm mỗi lần webhook chạy (giới hạn 1 lần / 60 giây). Muốn nhắc đúng giờ cả khi không có khách nào nhắn thêm thì BẮT BUỘC có hẹn giờ gọi `/api/nudge/run` mỗi phút.
  - Câu lệnh lấy khách + đánh dấu "đã báo" là 1 lệnh duy nhất nên 2 lượt chạy cùng lúc không báo trùng; gửi Telegram lỗi thì trả lại trạng thái chưa báo để phút sau thử lại.
- Cần có: `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` trên Vercel (đã dùng cho báo lỗi). Chưa có thì mọi thứ im lặng.
- Cài đặt (không bắt buộc): `UNANSWERED_ALERT_MIN` (đặt 0 = chỉ báo ngay, không nhắc lại), `UNANSWERED_ALERT=off` để tắt hẳn.
- Test: `tests/unanswered.test.mjs` (6 test: lọc tin cảm ơn/ok, cài đặt, nội dung tin báo). Câu lệnh SQL đã thử trên Postgres thật (PGlite): chọn đúng khách, không báo trùng, trả lại trạng thái khi gửi lỗi.

## 17. Khách chọn 2 màu nhưng đơn chỉ ghi "Màu đen, SL:2" (02/11/2026)

- Hiện tượng (ảnh chụp chat): bot hỏi "Chị lấy chân váy màu nào ạ?", khách trả lời `Chốt chị 2 váy =380 miễn phí ( màu đen và xanh ) Sđt 0974161328 . Hồi cù, Hoàng Sơn...`. Bot lên đơn `Màu đen, size S, dài 75cm, SL:2` (mất màu xanh; lẽ ra `Màu xanh + đen ... SL:2`).
- Dựng lại được lỗi bằng test. Hai nguyên nhân cộng lại (`lib/attributes.js`):
  1. Thuộc tính của sản phẩm tên "Chiều dài váy" có chữ "váy" trùng tên sản phẩm "Chân váy 3 tầng". Câu shop hỏi "chị lấy chân VÁY MÀU nào ạ?" bị hiểu là hỏi cả chiều dài lẫn màu → bot không biết đang hỏi màu, nên không đọc kỹ câu trả lời về màu.
  2. Tin có SĐT/địa chỉ chỉ được đọc phần khách "nói rõ là chọn" và chỉ lấy 2 chữ sau chữ "màu" → "màu đen và xanh" chỉ lấy "đen và", rơi mất "xanh".
- Cách sửa:
  - Từ trong tên thuộc tính nhiều từ mà trùng tên sản phẩm (vd "váy") không còn dùng riêng lẻ để nhận ra thuộc tính (tên đầy đủ "chiều dài váy", từ "chiều", "dài" vẫn nhận). Tên thuộc tính chỉ 1 từ giữ nguyên.
  - Đọc cả danh sách màu sau chữ "màu": "màu đen và xanh", "màu đen + kem", "màu đen, trắng và kem". Sau dấu phẩy chỉ lấy 1 chữ để "màu đen, Lê Hồng Phong" không bị đọc thêm màu Hồng từ tên đường.
- Test: `tests/multiColor.test.mjs` (7 test, có đúng câu trong ảnh). Toàn bộ bộ test: 160 test, 9 lỗi cũ (Gemini trả phí) như trước.
- Chưa xác định: tổng tiền trong đơn đó là 350k trong khi khách ghi 380k. Quy tắc của bot: tổng tiền = mức thấp nhất shop ĐÃ BÁO cho đúng số lượng đó, nên 350k nghĩa là trong chat từng có câu báo 350k cho 2 váy. Nếu không đúng thì cần xem phần chat phía trên và bảng giá của sản phẩm.

## 18. Khách đặt 2 váy KHÁC NHAU mà đơn chỉ ghi 1 váy, 185k (02/11/2026)

- Hiện tượng (ảnh chụp chat): khách nhắn `Cho 1 chân váy màu kem chiêu dài 75cm sai m. 1 váy màu chắng dài 92 cm sai xl`. AI trả lời đúng "đã ghi nhận 2 chân váy gồm 1 kem M 75cm và 1 trắng XL 92cm", nhưng tin báo đơn do hệ thống ghép chỉ có `Màu kem, size M, dài 75cm, SL:1`, tổng 185k (giá 1 váy) thay vì 350k.
- Nguyên nhân (`lib/attributes.js`): (1) khách gõ sai "sai m / sai xl" (thay cho size), "chắng" (thay cho trắng) nên bộ đọc chỉ nhận món đầu; (2) kể cả khi gõ đúng, bộ đọc chỉ gộp thành "màu kem + trắng, size M + XL, dài 75 + 92" — mất việc màu nào đi với size/dài nào; (3) số lượng lấy theo "1 váy" cuối cùng nên ra 1.
- Cách sửa:
  - `fixTypos`: sửa lỗi gõ phổ biến trước khi đọc ("sai/siz/sz + cỡ" → size, "chắng" → trắng, "màu sanh" → xanh). Câu thường như "sai rồi", "em gửi sai size" không bị đổi.
  - `extractItems`/`formatItems`: nhận ra khách liệt kê NHIỀU MÓN, mỗi món bắt đầu bằng số lượng ("1 váy…", "1 chân váy…", "1 cái…", "1 màu…"); tách từng món, đọc màu/size/dài RIÊNG cho từng món. Tin báo đơn ghi mỗi món một dòng: `Màu kem, size M, dài 75cm, SL:1` / `Màu trắng, size XL, dài 92cm, SL:1`; SL = tổng các món; giá theo bảng giá của tổng số lượng (350k); đơn lưu (`lines`) cũng đúng từng món.
  - Chỉ dùng khi chắc chắn: món nào thiếu thông tin mà món khác có, món có 2 giá trị cho 1 mục ("đen hoặc trắng"), hoặc khách nhắn tiếp đổi/thêm/bớt ("đổi cái trắng thành đen", "lấy thêm 1 cái") → bỏ danh sách món, chạy như cũ (như trước khi sửa).
- Test: `tests/multiItem.test.mjs` (9 test, có đúng tin trong ảnh). Toàn bộ: 169 test, 9 lỗi cũ (Gemini trả phí) như trước.
- Giới hạn: khách đổi ý SAU khi đã liệt kê nhiều món thì bot quay về cách gộp cũ (không ghép cặp màu/size) — chủ shop nên kiểm tra tay đơn đó.

## 19. AI + hệ thống cùng đọc đơn, không hỏi lại khách (02/11/2026)

- Yêu cầu của chủ shop: không hỏi khách xác nhận lại đơn, muốn đọc đơn đúng từ 95% trở lên. Trước đây chỉ hệ thống đọc bằng luật nên mỗi kiểu khách nhắn lạ (gõ sai, nhiều món khác nhau...) lại phải thêm luật.
- Cách làm (lib/orderItems.js, lib/orderReading.js):
  1. AI ghi danh sách món trong CÙNG câu trả lời (trường mới `order_items`, không tốn thêm lần gọi AI; cả prompt đầy đủ và prompt gọn của Groq): `[{ "qty": 1, "values": { "Màu": "Kem", "Size": "M", "Chiều dài váy": "75cm" } }]`.
  2. Hệ thống KIỂM từng giá trị AI ghi: phải trùng đúng một giá trị trong danh sách của sản phẩm (không cho "3XL" khớp nhầm "XL", không có "70cm"), và khách phải thật sự nhắc tới (có xét gõ sai 1-2 chữ cái, ch/tr, s/x). Giá trị nào không qua thì bỏ CẢ bản AI (`ai_invalid`).
  3. Đối chiếu với cách đọc bằng luật: giống nhau (`agree`, nếu AI ghi nhiều món thì nhận cách ghép cặp màu/size/dài của AI) | AI đọc được thêm điều luật bỏ sót (`ai_filled`, chỉ ĐIỀN mục còn trống, không ghi đè mục luật đã đọc chắc) | mâu thuẫn (`conflict`) thì dùng bản HỆ THỐNG và báo Telegram "Đơn của ... cần bạn xem" (cùng khách 1 lần / 10 phút, không báo ban đêm) | AI không ghi món (`ai_none`, không tính vào tỉ lệ).
  4. Nhiều món thì danh sách món được lưu (cột mới `conversations.order_items`) để các lượt sau và ĐƠN LƯU dùng đúng từng món; khách nhắn tiếp đổi/thêm/bớt thì không dùng nữa. Tiền và định dạng tin báo đơn vẫn do hệ thống tính.
  5. Mỗi lượt đọc được ghi vào bảng `order_reading_log` (mỗi kết quả khác nhau của cùng khách chỉ ghi 1 lần; SĐT trong chữ khách nhắn bị che). Trang chủ shop xem: `/admin/doc-don` (nút "%" trên thanh trên của trang chat): tỉ lệ hai bên giống nhau, tỉ lệ dùng được, tỉ lệ cần xem, và danh sách các lượt cần xem kèm chữ khách nhắn.
- Đây là tỉ lệ HAI BÊN ĐỌC GIỐNG NHAU, chưa phải tỉ lệ đúng tuyệt đối so với ý khách. Muốn biết tỉ lệ đúng thật cần đối chiếu một số đơn với đơn đúng do chủ shop xác nhận.
- Lỗi AI đọc sai: bản AI chỉ được dùng khi (a) mọi giá trị hợp lệ và có trong chữ khách, (b) và hoặc giống hệ thống hoặc bổ sung chứ không mâu thuẫn. Mọi trường hợp mâu thuẫn dùng bản hệ thống.
- Test: `tests/orderReading.test.mjs` (13 test). Câu lệnh SQL (ghi nhật ký, thống kê, lưu danh sách món) đã thử trên Postgres thật (PGlite). Toàn bộ: 182 test, 9 lỗi cũ (Gemini trả phí) như trước. Chưa thử với AI thật (không gọi được Gemini trong môi trường phát triển) — cần theo dõi trang /admin/doc-don vài ngày đầu.

## 20. Tin báo đơn thiếu chiều dài dù bot đã tư vấn 85cm (03/11/2026)

- Hiện tượng (ảnh chụp chat): shop tư vấn "chị cao 1m54 mặc chân váy dài 85cm", khách trả lời `Xem hàng ko ưng ko nhận nha sop` rồi `Màu đen đi`. Tin báo đơn chỉ có `Màu đen, size L, SL:1`, thiếu chiều dài.
- Nguyên nhân (`lib/attributes.js`): câu "xem hàng ko ưng ko nhận" (xem hàng, không ưng thì không nhận) có chữ "ko ưng" và "ko nhận" nên `refusesAdvice` hiểu là khách TỪ CHỐI lời tư vấn gần nhất (85cm) → bỏ giá trị chiều dài. Size L không mất vì đã được chốt trước đó.
- Cách sửa: câu nói về xem/kiểm tra/nhận/hoàn/đổi trả hàng, COD ("cho kiểm tra hàng", "ko ưng thì hoàn hàng", "ship cod", "nhận hàng rồi mới thanh toán") KHÔNG còn bị coi là từ chối lời tư vấn. Từ chối thật ("không lấy dài 85cm", "thôi", "đổi dài 92cm", "dài hơn chút") vẫn hoạt động.
- Kèm theo, phần AI+hệ thống (mục 19): giá trị AI ghi được chấp nhận nếu có trong chữ khách HOẶC trong lời tư vấn của shop ở 10 tin gần nhất (size/chiều dài thường do shop tư vấn theo số đo rồi khách đồng ý ngầm). Trước đó mục 19 sẽ coi "85cm" là khách không nhắc → bỏ bản AI. Giờ nếu luật bỏ sót một giá trị shop đã tư vấn mà AI ghi đúng thì AI điền vào (ai_filled).
- Test: `tests/deliveryTalk.test.mjs` (4 test, có đúng cuộc chat trong ảnh). Toàn bộ: 186 test, 9 lỗi cũ (Gemini trả phí) như trước.

## 21. Rà soát các kiểu đọc nhầm đơn (03/11/2026)

Dựng ~170 tình huống khách nhắn thật (gõ tắt, không dấu, địa chỉ có số, tên đường trùng tên màu, vừa chọn vừa hỏi, đổi ý, hỏi ship/đổi trả, số đo trùng chiều dài, số lượng...) kèm đáp án đúng, chạy qua bot, sửa mọi ca sai. Bộ này giờ là test cố định (`tests/stressReading.test.mjs`, `tests/addressStress.test.mjs`).

Các lỗi tìm ra và đã sửa:
1. **Lỗ hổng gốc**: khi khách vừa gửi SĐT + địa chỉ mà đơn còn thiếu size / chiều dài (chưa chốt), "chốt chặn" trong webhook vẫn tự ghép tin báo đơn thiếu thông tin. Giờ nếu còn thiếu thuộc tính chưa chốt thì KHÔNG tự ghép (trừ khi khách chủ động bảo kiểm tra đơn); AI sẽ tư vấn / hỏi nốt phần thiếu (`attributesComplete`).
2. **"vâng ạ" gõ không dấu**: "vang a mau den" bị đọc là màu Vàng + Đen → 2 cái, giá 350k. Giờ "vang" đứng trước/sau chữ xã giao (a, chị, em, nha...) không bị tính là màu Vàng.
3. **"m" = mình**: "m lấy màu đen nha" bị đọc là size M. Giờ chữ m đứng trước động từ (lấy, muốn, chọn...) hoặc sau "cho/với/của" không phải size.
4. **Đổi ý ngay trong một tin**: "lấy đen nhé à thôi lấy màu trắng" bị tính 2 màu (2 cái, 350k). Giờ chỉ đọc phần sau "à thôi / thôi lấy / nhầm / lộn / ý chị là" cho thuộc tính được nói lại.
5. **Chê giá trị**: "85 dài quá, lấy 75", "size L nhỏ quá, lấy XL" → coi là từ chối giá trị bị chê.
6. **Vừa chọn vừa hỏi trong một tin**: "màu đen, ngắn hơn chút được không", "màu đen ạ. mặc có nóng không em", "lấy màu đen, sao shop không trả lời sớm" trước đây coi cả tin là câu hỏi nên mất màu. Giờ chỉ bỏ vế câu hỏi, đọc vế còn lại ("màu đen, có không shop?" vẫn là câu hỏi cả tin).
7. **Số lượng**: shop hỏi "chị lấy mấy cái ạ?" khách trả lời trơn "2" → 2 cái (trước ra 1 cái); "đen 2c" = 2 cái.
8. **"đỏ" nhắn trơn** khi shop vừa hỏi màu (giá trị "Đỏ đô") → nhận.
9. **Viết tắt tỉnh** HN / HP / DN / SG trong địa chỉ ("Cty abc 123 Nguyễn Trãi Thanh Xuân HN") → nhận là địa chỉ.

Đã kiểm tra và đọc ĐÚNG (không cần sửa): số đo trùng chiều dài (nặng 75kg, cao 1m85, "75 ký"...), SĐT / địa chỉ chứa 75/85/92 hoặc tên trùng màu (Hồng Hà, thôn Vàng, Nguyễn Thị Hồng...), "cảm ơn" không dấu (cam on), câu hỏi ship / bớt giá / đổi trả / kiểm tra hàng, khách tự đổi size / dài, nhiều món khác nhau.

Giới hạn còn lại: (a) khách chọn màu bằng chữ trơn "đen" ngay trong tin có SĐT khi bot chưa hỏi màu (hiếm) thì chưa đọc; (b) khách chê chung chung ("chưa ưng lắm") rồi chọn tiếp thì bot sẽ tư vấn lại chiều dài thay vì chốt thiếu.
- Test: 406 test, 9 lỗi cũ (Gemini trả phí) như trước.

## 22. Khách đưa lựa chọn sản phẩm cùng tin với SĐT / địa chỉ (04/11/2026)

- Vấn đề: tin có SĐT hoặc địa chỉ chỉ được đọc phần khách NÓI RÕ là chọn ("màu đen", "size M"). Khách nhắn kiểu `đen - 0972985918 - ngõ 75 Kim Mã`, `0912345678 đen 12 Lê Lợi HN`, `đen M 85 0912345678 12 Lê Lợi` thì mất màu / size / dài.
- Cách sửa (`contactResidual` trong lib/attributes.js): tách tin thành phần SẢN PHẨM và phần GIAO HÀNG — bỏ SĐT (kể cả có nhãn sđt/zalo), bỏ đoạn địa chỉ (từ chữ mở đầu địa chỉ như số/ngõ/thôn/xã/phường/quận/đường/cty... hoặc "12 Lê Lợi" tới chữ báo phần sản phẩm như lấy/màu/size), sau SĐT mà toàn chữ địa chỉ viết liền thì bỏ cả đoạn. Phần còn lại mới đọc, kể cả chữ trơn ("đen", "M", "85").
- Chỉ đọc chữ trơn khi shop vừa hỏi đúng thuộc tính đó hoặc thuộc tính đó CHƯA chốt (đã chốt rồi thì chỉ đọc khi khách nói rõ, như trước).
- Chống đọc nhầm: tên người trùng tên màu viết hoa ("Nguyễn Thị Hồng", "Hồng 0912.. 12 Hà Nội" khi shop vừa xin SĐT) là TÊN; phần còn lại kết thúc bằng tên tỉnh/thành ("hồng hà hà nội") là địa chỉ; số trong địa chỉ (ngõ 75, số 92, 85 Hồng Bàng) không bị đọc thành chiều dài. Nếu shop vừa hỏi màu mà khách nhắn "Hồng 0912345678 12 Lê Lợi HN" thì là chọn màu hồng.
- Test: thêm vào tests/stressReading.test.mjs (nhóm run4 + run5, ~42 ca). Toàn bộ: 448 test, 9 lỗi cũ (Gemini trả phí) như trước.
- Giới hạn: `0912345678 đen Hà Nội` (màu + tỉnh viết liền sau SĐT, không có chữ mở đầu địa chỉ) bị coi là địa chỉ nên chưa đọc màu.

## 23. Bot hỏi lại chiều cao dù khách đã nói "cao m150" (04/11/2026)

- Hiện tượng (ảnh chụp chat + nhật ký Vercel): khách nhắn `Mình cao m150 năng 53kg`. Bot tư vấn đúng "size M, dài 75cm" nhưng ngay sau đó hỏi lại "Chị cao tầm mét mấy ạ?". Nhật ký: `Thuộc tính: Size=measured | Chiều dài váy=missing` — bot thấy cân nặng nhưng không nhận ra chiều cao nên coi chiều dài là chưa có số đo.
- Nguyên nhân: bộ nhận chiều cao (`HEIGHT_TEXT_RE`) chỉ hiểu "1m50", "1,5m", "150cm", "cao 150"; không hiểu "m150", "1met50", "1 mét 50", "một mét rưỡi", "1m rưỡi", "cao m50", "1m50cm". Cân nặng chỉ hiểu khi có chữ "kg / ký / cân / nặng", nên "1m50 53", "1m50/53", "53", "1m5 50k" bị mất cân nặng.
- Cách sửa (`lib/replyDedupe.js`):
  - Mở rộng `HEIGHT_TEXT_RE` cho các cách viết trên (cả "150/53").
  - `normalizeBodyText`: chuẩn hóa số đo trước khi đọc, dùng tin shop ngay trước làm ngữ cảnh: khách trả lời trơn "160", "1.6", "m6", "mét 6" khi shop vừa hỏi chiều cao → cao 1m60; trả lời trơn "53" khi shop vừa hỏi cân nặng → 53kg; viết liền "1m50 53", "1m50/53", "53 1m50", "150 53", "1m5 50k" → thêm "kg" cho số cân nặng. Không đoán khi shop không hỏi số đo; số đứng sau số nhà / ngõ / size / dài / giá / lấy không bị đọc thành cân nặng; SĐT không bị đụng. Dùng ở `attributeStatus` (đơn) và `bodyInfoGiven` (tin nhắn bồi).
- Kèm theo (phần AI + hệ thống, mục 19): khi một mục (size / chiều dài) đang chờ shop tư vấn (`measured`), giá trị AI ghi cho mục đó trong cùng lượt là lời tư vấn của chính bot nên bị bỏ qua khi kiểm, không còn bị ghi nhật ký là "AI ghi sai — khách không hề nhắc" (như dòng `Đọc đơn [ai_invalid] Size: "M" khách không hề nhắc` trong nhật ký).
- Test: `tests/bodyMeasure.test.mjs` (7 test, có đúng câu trong ảnh). Toàn bộ: 455 test, 9 lỗi cũ (Gemini trả phí) như trước.
- Giới hạn: con số trơn ("160", "53") chỉ hiểu khi shop vừa hỏi đúng chiều cao / cân nặng ngay trước đó.

## 24. Bot không gom được tin ngắn: Facebook chỉ chuyển tin kế tiếp sau khi lượt trước xong (06/11/2026)

- Hiện tượng (ảnh chat + nhật ký Vercel): khách nhắn liền `1m60`, `Nặng 50kg`, `Có vừa k`; bot trả lời riêng từng tin (còn hỏi cân nặng dù khách vừa nói). Nhật ký có dòng `Tin ngắn → chờ 6 giây...` và đúng 6,1 giây sau mới chạy tiếp, nên luật 6 giây CÓ chạy.
- Nguyên nhân: webhook giữ kết nối với Facebook mở đến hết lượt (chờ 6 giây + soạn + gửi), chỉ trả 200 ở cuối. Giờ các tin đến Vercel: `1m60` lúc :15, `Nặng 50kg` lúc :30, `Có vừa k` lúc :44, mỗi tin đến ngay sau khi lượt trước xong, trong khi ảnh chat cho thấy khách gõ cả 3 tin trước khi bot nói xong câu đầu. Nên khi hết 6 giây, tin kế tiếp chưa vào database và bot trả lời riêng. (Đây là suy luận từ giờ trong nhật ký; Facebook không công bố rõ cách chuyển tin.)
- Cách sửa (`app/api/webhook/route.js`): hàm POST kiểm tra chữ ký xong thì trả 200 NGAY; toàn bộ phần xử lý (hàm `processWebhookBody`: gom tin, soạn, gửi, nhắn bồi) chạy nền bằng `waitUntil` của gói `@vercel/functions` (thêm vào package.json). Vẫn tính trong `maxDuration` 60 giây. Đặt biến `WEBHOOK_BACKGROUND=0` trên Vercel để quay về cách cũ.
- Các luật chờ khác (khách mới 12 giây, chờ đủ SĐT + địa chỉ 30 giây, ảnh 15 giây) cùng nằm trong lượt xử lý nên cũng chạy theo cách mới.
- Cách kiểm tra sau khi sửa: nhật ký Vercel, ô tìm `Tin ngắn`: 3 tin gõ liền nhau phải hiện cách nhau vài giây (không còn 14 đến 15 giây) và chỉ tin cuối trả lời.
- Test: route webhook không có test tự động (cần Facebook thật). Toàn bộ: 479 test, 9 lỗi cũ (Gemini trả phí) như trước.


## 25. Bot xin SĐT dồn dập dù mỗi mục chỉ được hỏi 1 lần (06/11/2026)

- Luật chủ shop muốn: mỗi mục (size, màu, chiều dài, SĐT, địa chỉ) hỏi MỘT lần, hỏi luôn lần đầu. Khách hỏi sang chuyện khác thì bot chỉ trả lời, không hỏi lại. Hỏi lại là việc của tin bồi sau "Thời gian hỏi lại".
- Lỗi thấy trong chat thật: khách đã gửi địa chỉ, bot xin SĐT, rồi "xin thêm SĐT nữa". Khách chỉ trả lời "Vay 75cm di nhe" mà bot xin SĐT lần thứ 3 ngay lập tức.
- Nguyên nhân: ngoại lệ "khách VỪA đưa một nửa cặp SĐT/địa chỉ thì được xin nốt nửa kia" kiểm tra bằng `verified.address` / `verified.phone`. Đó là thông tin AI trích đối chiếu với TOÀN BỘ lịch sử chat, nên khách đã đưa từ lượt trước thì lượt nào cũng đúng → chống hỏi lặp bị mở khóa (`partialPairTopics` → `unblockTopics`) và chốt chặn `missingContactAsk` cũng thêm câu xin.
- Cách sửa: file mới `lib/contactGiven.js` (`addressInTexts`, `phoneInTexts`) chỉ xét tin khách VỪA nhắn ở lượt này (`currentTexts`). Địa chỉ AI trích chỉ tính khi các từ của nó có trong tin vừa nhắn. Dùng ở 2 chỗ trong `app/api/webhook/route.js`: `partialPairTopics` và lời gọi `missingContactAsk`. Ngoại lệ "khách gửi một nửa thì xin nốt nửa còn lại" vẫn giữ nhưng chỉ chạy đúng lượt khách gửi nửa đó.
- Test: `tests/contactGiven.test.mjs` (6 test, gồm đúng đoạn chat trên). Toàn bộ xem mục 26. Route webhook không có test tự động nên cần kiểm tra thật.
- Cách kiểm tra sau khi sửa: nhắn đủ địa chỉ, để bot xin SĐT, rồi chỉ trả lời chiều dài/màu → bot chỉ xác nhận lựa chọn, không xin SĐT lại; SĐT chỉ được hỏi lại bằng tin bồi sau thời gian cài đặt.
- Chưa sửa (đã báo chủ shop, chờ quyết định): chốt chặn tin bồi chỉ nhận dấu "?" nên câu xin kết thúc bằng "ạ/nha" không bị chặn; tin bồi gửi lỗi vẫn bị đánh dấu đã gửi; tin bồi không có test.

## 26. Thêm test cho tin bồi và luật "mỗi mục hỏi 1 lần" (06/11/2026)

- `lib/nudge.js`: `composeNudge` giờ được export và nhận thêm tham số cuối `io` (hàm đọc tin nhắn / thông tin khách / tin bot đã gửi / tên khách / gọi Gemini). Chạy thật dùng bản mặc định nên hành vi không đổi; test truyền bản giả nên không cần database, không cần key.
- `tests/nudge.test.mjs` (27 test): hàm nhỏ (`endsWithQuestion`, `readAskConfig`, giờ nghỉ đêm 23h-6h, cửa sổ 10 phút), soạn câu bồi không dùng AI (hỏi lại đúng mục shop vừa hỏi, chỉ 1 mục, đủ thông tin thì xin SĐT + địa chỉ, đã có SĐT thì không bồi hoặc chỉ xin địa chỉ, câu chốt của chủ shop, đồ vật không hỏi chiều cao cân nặng, giọng trống không), và kiểm tra câu AI soạn (không phải câu hỏi, hỏi gộp 2 loại, nói "lên đơn" quá sớm, gọi tên khách, trùng câu cũ, mở đầu "Em ạ", JSON lỗi, AI báo skip).
- `tests/askOnce.test.mjs` (9 test): luật "mỗi mục hỏi 1 lần" qua `removeInfoAsks`, `recentAskedTopics`, `missingContactAsk`, và chạy lại đúng đoạn chat bot xin SĐT dồn dập (mục 25). Đã thử đổi lại về cách kiểm tra cũ (dùng `verified.address`) thì 4 test đỏ, tức test bắt được lỗi.
- 2 test đánh dấu `todo` (chưa sửa, `npm test` vẫn xanh nhưng báo TODO):
  1. Bảng thuộc tính xếp Màu trước mà shop vừa hỏi chiều cao cân nặng → bồi hỏi màu thay vì hỏi lại chiều cao cân nặng.
  2. Sản phẩm có bảng thuộc tính + khách vừa nói "thôi chị không mua nữa" → bồi vẫn nhắn, vì bước soạn từ bảng bỏ qua AI và `customerWantsLater` chỉ hiểu "để sau / tham khảo", không hiểu lời từ chối.
- Không test được ở đây: câu SQL chọn khách đủ điều kiện bồi (`findNudgeCandidates`: thời gian im, 22 giờ, đơn thật, chủ shop đã nhắn tay, bot tắt...) và route webhook — cần database / Facebook thật.
- Kết quả chạy toàn bộ khi đủ gói npm: 511 đạt, 9 lỗi cũ (nhóm test key trả phí Gemini, `tests/paidFallback.test.mjs`), 2 todo ở trên.

## 27. Tin dài vẫn bị chờ gom (06/11/2026)

- Nghi vấn chủ shop: cơ chế chờ gom tin đang gom cả tin dài. Chú thích trong code nói tin từ 5 chữ trở lên "không chờ thêm", nhưng luật "nhắn dồn" (`BURST_WAIT_MS`, 1,2 giây) không phân biệt dài/ngắn.
- Nguyên nhân (đọc code `app/api/webhook/route.js`, khối "Khách cũ nhắn liền mấy tin ngắn"): tin chữ dài vẫn chờ 1,2 giây khi khách đã có từ 2 tin chưa được trả lời, hoặc bot vừa nhắn trong 10 giây. Sau khi chờ, nếu có tin mới hơn thì tin dài tự dừng. Nếu tin mới đó là tin ngắn (chờ 6 giây) thì tin dài bị kéo theo, trả lời trễ và gộp chung.
- Cách sửa: hàm `burstWaitApplies` và `isLongMessage` (`lib/shortMessage.js`). Tin chữ từ `SHORT_MSG_WORDS` chữ trở lên, không kèm ảnh, không còn bị chờ 1,2 giây. Tin ngắn và tin kèm ảnh giữ luật cũ.
- Test: `tests/burstWait.test.mjs` (5 test). Route webhook không có test tự động.
- Chưa đổi (là chủ ý thiết kế, chờ chủ shop quyết định): khách mới chờ 12 giây (`FIRST_CONTACT_WAIT_MS`, tin dài cũng chờ); tin chỉ có SĐT hoặc chỉ có địa chỉ (thường dài) chờ tới 30 giây (`PAIR_WAIT_MS`); ảnh không kèm chữ chờ 15 giây.
- Cách kiểm tra sau khi sửa: nhật ký Vercel không còn dòng chờ cho tin dài; khách nhắn 1 câu dài ngay sau lượt bot vừa trả lời thì bot trả lời ngay.

## 28. Khách gõ lạ ("M61", "5ok") → bot hỏi lại số đo: thêm lớp "AI dịch lại chính tả" (07/11/2026)

- Lỗi thật: shop hỏi chiều cao cân nặng, khách trả lời `M61` rồi `5ok nha` (1m61, 50kg). AI hiểu đúng và tư vấn "chị cao 1m61 nặng 50kg thì mặc size M dài 92cm", nhưng ngay sau đó bot nhắn thêm "Chị tầm bao cân ạ?".
- Đã chạy thử các hàm cũ với đúng 2 tin này: `bodyInfoGiven(["M61","5ok nha"])` trả `height:false, weight:false`; đối chiếu tin AI (`crossCheckBody`) chỉ bắt được chiều cao vì "5ok" đọc ra số 5 chứ không phải 50.
- Nguyên nhân gốc: các luật (nhận số đo, nhận thuộc tính, nhắn bồi, tạo đơn) chỉ biết những kiểu viết đã được dạy từng cái một. Câu hỏi thừa nhiều khả năng đến từ lượt NHẮN BỒI (`lib/nudge.js`), vì lượt này đọc lại tin khách THÔ từ database nên không bao giờ biết AI đã hiểu gì ở lượt trước. Đã mô phỏng lượt bồi với dữ liệu của ảnh: tin thô → "Chị nhắn em cân nặng giúp nha?".
- Cách sửa (không vá thêm từng kiểu gõ):
  1. AI trả thêm trường `khach_viet_lai` trong cùng JSON (không tốn thêm lượt gọi AI): từng tin MỚI của khách viết lại đúng chính tả / đúng dạng hệ thống hiểu ("cao 1m61", "50kg", "size L", đúng tên màu trong bảng thuộc tính). Prompt: `lib/botPrompt.js`; số tin cần viết lại được ghi ở cuối câu lệnh bằng `rewriteTurnNote`.
  2. Hệ thống KIỂM TRA bản AI viết lại (`acceptRewrite`, `lib/customerRewrite.js`): mọi số phải có trong tin gốc (cho phép "1m" đứng trước số chiều cao, và chữ o gõ thay số 0), mọi số từ 2 chữ số của tin gốc (SĐT, cân nặng, số nhà) phải còn nguyên, không thêm quá 4 chữ. Sai thì bỏ bản đó, dùng tin thô như cũ.
  3. Bản đã qua kiểm tra lưu vào cột mới `messages.text_norm` (`setMessageNorm`, `lib/conversations.js`; cột tự tạo ở `lib/db.js`). Cột `text` giữ nguyên chữ khách gõ nên chủ shop vẫn xem đúng tin gốc.
  4. Trạng thái thuộc tính được tính lại bằng bản đúng chính tả ngay trong lượt (`app/api/webhook/route.js`, khối "AI DỊCH LẠI CHÍNH TẢ"), nên câu xin lại số đo bị bỏ (`dropKnownBodyAsks`). Từ lượt sau, `ruleRows` đưa bản dịch vào lịch sử cho luật thuộc tính, nhắn bồi (`lib/nudge.js`) và tạo đơn (`lib/autoOrder.js`).
  5. Sửa kèm: `dropKnownBodyAsks` và `askedTopics` chưa nhận ra cách hỏi "tầm bao cân" / "bao cân" (`lib/bodyCross.js`, `lib/replyDedupe.js`).
- Test: `tests/customerRewrite.test.mjs` (11 test, gồm đúng đoạn chat trong ảnh và các ca chặn AI bịa số), `tests/nudgeRewrite.test.mjs` (2 test, dùng io giả).
- Giới hạn đã biết: (a) lượt hiện tại bot vẫn dựng "TRẠNG THÁI THUỘC TÍNH" cho AI từ tin thô, nên AI có thể vẫn viết câu hỏi thừa; câu đó bị bỏ sau khi có bản dịch, trừ khi nó là tin duy nhất (bot không được im lặng). (b) Kiểm tra chỉ chặn bịa SỐ; AI có thể viết thêm chữ khách không nói (vd tự thêm "size M") và hệ thống không phân biệt được, nên prompt cấm rõ điều này. (c) Khách mới nhắn lần đầu chưa có id tin trong database thì bản dịch chỉ dùng trong lượt đó, không lưu. (d) Route webhook không có test tự động; đã kiểm tra bằng đọc diff và chạy mô phỏng nhắn bồi.
- Cách kiểm tra sau khi sửa: nhật ký Vercel có dòng `AI dịch lại chính tả khách: "5ok nha" → "nặng 50kg nha"` và `Thuộc tính (sau khi dịch lại chính tả)`. Khách gõ `M61` rồi `5ok` thì bot không còn hỏi lại cân nặng.

## 29. Khách chỉ nói "Tp Cần Thơ" để hỏi ship → bot lại đi xin số điện thoại (07/11/2026)

- Lỗi thật (ảnh chat): khách hỏi "Bao lâu nhận được bạn", bot đáp 3-4 ngày; khách nhắn tiếp "Tp Cần Thơ" (chỉ nói mình ở đâu để biết ship bao lâu). Bot trả lời xin chiều cao cân nặng, rồi hệ thống tự thêm câu "Em xin thêm số điện thoại nữa nha chị." dù khách chưa đưa địa chỉ nhận hàng nào.
- Đã chạy thử trước khi sửa: `looksLikeAddress("Tp Cần Thơ")` và `looksLikeAddressStrict("Tp Cần Thơ")` đều trả `true`.
- Nguyên nhân gốc: `tp` nằm trong danh sách từ khóa địa chỉ (`ADDR_KEYWORD_RE`, `lib/replyDedupe.js`). Chỉ cần có chữ "tp" (hoặc "tỉnh", "quận", "huyện") là tin bị coi là địa chỉ, nên chốt chặn "khách vừa đưa địa chỉ mà chưa có SĐT" (`lib/contactAsk.js`, gọi ở `app/api/webhook/route.js`) tự gửi câu xin SĐT.
- Cách sửa: hàm mới `isLocationOnlyText` (`lib/replyDedupe.js`). Tin KHÔNG có từ khóa địa chỉ cụ thể (số nhà, ngõ, hẻm, đường, phố, phường, xã, thôn, xóm, khu, ấp, làng, tổ, địa chỉ...), không có chữ số, và (a) là câu hỏi ship/thời gian/phí, hoặc (b) chỉ gồm tên tỉnh/thành + từ đệm (tp, ở, mình ở, giao về, nha, ạ...) thì là nói NƠI Ở, không phải địa chỉ. Cả `looksLikeAddress` và `looksLikeAddressStrict` trả `false` cho các tin này, nên các chỗ dùng chung (xin SĐT tự động, lưu địa chỉ vào đơn `pickAddressFromTexts`, chờ nửa cặp `contactHalfOnly`, `addressInTexts`) đều hết nhầm.
- Sửa kèm: `verifyCustomerInfo` (`route.js`) không lưu địa chỉ AI trích mà chỉ là tên tỉnh/thành (vd "Cần Thơ"), vì lưu thì bot tưởng đã có địa chỉ và về sau không xin địa chỉ thật.
- Không đổi: địa chỉ thật vẫn nhận như cũ ("12 Nguyễn Trãi, phường Ninh Kiều, Cần Thơ", "Phường 5 tp Cần Thơ", "Số 5 ngõ 3 Cầu Giấy Hà Nội", "Thôn Tân Lập xã Phong Điền Cần Thơ"). Tin có phường/xã/đường kèm câu hỏi (vd "xã Phong Điền tp cần thơ ship lâu ko") vẫn bị coi là có địa chỉ.
- Test: `tests/locationOnly.test.mjs` (4 test: 11 câu chỉ nói nơi ở, 5 địa chỉ thật, đúng ca trong ảnh, và địa chỉ thật vẫn xin SĐT).
- Chạy toàn bộ: 474 đạt, 16 lỗi. 16 lỗi này có sẵn ở bản zip gốc trước khi sửa (nhóm test "AI đã nhận số đo / khach_da_cho" và nhóm key trả phí Gemini), danh sách giống hệt, không do mục này.
- Cách kiểm tra sau khi sửa: nhật ký Vercel không còn dòng "Khách mới đưa địa chỉ mà AI quên xin SĐT → hệ thống thêm câu xin" khi khách chỉ nhắn tên tỉnh/thành.

## 30. Khách "phân vân giữa màu kem và trắng" → bot ép "lấy cả hai hoặc chọn một trong hai" (07/11/2026)

- Lỗi thật (ảnh chat): khách nhắn "Mình đang phân vân giữa màu kem và trắng". Bot tư vấn "kem và trắng đều dễ mặc" rồi viết "Chị lấy cả hai màu hoặc chọn một trong hai màu giúp em nha chị." Khách thấy bị ép.
- Đã chạy thử đúng đoạn chat: hệ thống ghi `Màu: chosen [Trắng, Kem]` (hiểu khách đã chọn CẢ HAI màu), nên lời dặn AI là "các mục đã đủ → xin số điện thoại và địa chỉ". AI vừa phải xin SĐT vừa thấy khách chưa chốt nên viết ra câu ép nửa vời đó.
- Nguyên nhân gốc: `attributeStatus` (`lib/attributes.js`) đọc mọi màu xuất hiện trong tin khách là "khách chọn", kể cả khi khách đang nói phân vân.
- Cách sửa (3 lớp):
  1. Nhận biết phân vân: tin có "phân vân / lưỡng lự / chưa biết chọn / do dự" (hoặc có từ nối "giữa / hay / hoặc" và có từ 2 giá trị trở lên) mà không có chữ chốt ("chốt", "lấy luôn", "đặt luôn", "lên đơn") thì mục đó giữ trạng thái `missing` kèm danh sách `undecided`, KHÔNG ghi vào đơn. Khách chọn rõ ở tin sau thì tự hết phân vân. `reconcileWithReply` và `applyItemsToStatus` không được tự điền mục đang phân vân.
  2. Lời dặn AI (`needText`, `attributeTurnNote`): chỉ tư vấn nhẹ 1-2 câu, không hỏi "lấy cả hai hay chọn một", không hỏi lại "chọn được màu nào chưa", không xin SĐT/địa chỉ, kết bằng câu mở cho khách thong thả.
  3. Chốt chặn bằng code (`softenPushyChoice`, gọi ở cuối `generateReply` trong `route.js`): nếu AI vẫn viết câu ép chọn thì bỏ đúng câu đó, giữ phần tư vấn; không còn gì thì thay bằng 1 câu mở nhẹ. Tin nhắn bồi (`buildAttrAsk`) cho mục đang phân vân cũng đổi thành câu nhẹ: "Chị đã chọn được giữa màu kem và trắng chưa ạ? Cần em tư vấn thêm thì chị cứ nhắn em nha."
- Nhật ký Vercel: dòng "Thuộc tính" có thêm `(đang phân vân: Kem/Trắng)`; khi chốt chặn chạy có dòng "Khách đang phân vân → bỏ câu ép chọn của AI".
- Các kiểu nói đã phủ (sau khi thử 19 câu): "phân vân giữa", "lưỡng lự", "lăn tăn", "do dự", "khó chọn", "chưa quyết (được)", "kem hay trắng", "kem hoặc trắng", "kem với trắng để mình suy nghĩ thêm / để mình xem", nhờ tư vấn ("kem và trắng, bạn thấy màu nào hợp mình", "nên lấy màu nào"), và chưa nêu màu nào ("chưa biết chọn màu nào" → coi là phân vân giữa tất cả màu, lời dặn AI nói chung chứ không liệt kê hết 8 màu). Với size/chiều dài (chọn theo số đo) thì AI được dặn chốt 1 giá trị theo số đo khách đã cho, không dùng câu tư vấn kiểu màu.
- Cố ý KHÔNG đổi: "Lấy cả kem và trắng, mỗi màu 1 cái", "Chốt kem và trắng" (chọn cả hai thật); "Mình lấy kem, để mình hỏi chồng đã" và "lấy màu kem nhé, hơi phân vân về giá" (đã chọn rõ, phân vân chuyện khác); "Mình ưng cả kem lẫn trắng" (mơ hồ, vẫn ghi cả hai).
- Test: `tests/undecided.test.mjs` (13 test, gồm đúng đoạn chat trong ảnh, các kiểu nói phân vân, khách chọn rõ vẫn ghi đúng, và câu hỏi màu bình thường không bị đụng).
- Chạy toàn bộ: 487 đạt, 16 lỗi sẵn có từ bản zip gốc (giống hệt danh sách trước khi sửa).
- Giới hạn đã biết: (a) luật theo từ khóa, kiểu viết lạ chưa biết có thể lọt. (b) Chất lượng câu tư vấn nhẹ phụ thuộc AI và thông tin sản phẩm chủ shop đã nhập; hệ thống cấm bịa. (c) Route webhook không có test tự động.

## 31. Khách phân vân / cân nhắc CHUYỆN KHÁC (không phải màu/size): bot vẫn ép chốt, xin SĐT (07/11/2026)

- Hỏi: sau mục 30, phân vân màu/size đã xử lý, còn các kiểu khác ("để mình hỏi chồng đã", "để mình xem đã", "lăn tăn", "hơi mắc, để cân nhắc", "không biết chất lượng có tốt không", "sợ mặc không vừa") thì sao?
- Đã chạy thử 17 câu trước khi sửa: chỉ "để suy nghĩ thêm" và "lát nữa/để sau" làm bot ngừng nhắn bồi. "Hỏi chồng/mẹ", "để xem đã", "để coi lại", "lăn tăn", "còn phân vân", "chưa chắc", "hơi mắc để cân nhắc", "xem thêm shop khác" đều KHÔNG được nhận. Quan trọng hơn: khi các mục màu/size đã đủ mà khách nói "để mình suy nghĩ", lời dặn AI vẫn là "Các mục đã đủ → theo Bước 3: xin số điện thoại và địa chỉ nhận hàng" (ép chốt).
- Cách sửa (file mới `lib/hesitate.js`, nối vào `lib/attributes.js`, `lib/laterStop.js`, `app/api/webhook/route.js`):
  1. `analyzeHesitation` đọc các tin khách vừa nhắn, ra 2 loại: `defer` (để xem/coi/tính/suy nghĩ/cân nhắc, hỏi chồng/vợ/mẹ/người nhà, bàn với chồng, còn phân vân, lăn tăn, lưỡng lự, chưa chắc/chưa quyết, xem thêm shop khác) và `doubt` (không biết chất lượng có tốt không, sợ mặc không vừa, hơi mắc/đắt, nghi ngại, chưa tin). Không tính khi khách đã chốt rõ ("lấy luôn", "chốt", "lên đơn") hoặc đang đưa SĐT; "để mình xem ảnh" cũng không tính.
  2. Lời dặn AI (`hesitateNote`): đáp ngắn thân thiện; với `doubt` thì giải đáp đúng nỗi lo bằng thông tin có thật của sản phẩm/chính sách (không bịa); KHÔNG ép chốt, KHÔNG hối, KHÔNG dọa hết hàng, KHÔNG xin SĐT/địa chỉ, kết bằng câu mở nhẹ nhàng.
  3. `attributeTurnNote(product, status, { hold: true })`: khi khách đang cân nhắc thì đuôi lời dặn không còn bảo xin SĐT/địa chỉ hay hỏi chốt mục còn thiếu (riêng mục khách đã đưa số đo vẫn nói giá trị tư vấn).
  4. Chốt chặn bằng code ở cuối `generateReply`: bỏ câu xin SĐT/địa chỉ (dùng lại `dropAsksForDeferred`) và câu ép chốt/thúc giục/dọa hết hàng (`dropPushyClose`) của AI; không còn gì thì thay bằng 1 câu "chị cứ thong thả cân nhắc, cần em tư vấn thêm thì nhắn em nhé ạ". Tắt luôn câu hệ thống tự thêm xin SĐT khi khách đang cân nhắc.
  5. Tin nhắn bồi: loại `defer` được coi như "khách hẹn để sau" (`saidLater`) → bot KHÔNG nhắn bồi. Loại `doubt` (lo lắng) vẫn có thể được bồi vì khách đang chờ được giải đáp.
- Nhật ký Vercel: dòng "Khách đang cân nhắc/lo lắng (defer|doubt): ..." và, khi chốt chặn chạy, "Khách đang cân nhắc → bỏ câu xin thông tin/ép chốt".
- Test: `tests/hesitate.test.mjs` (7 test: 12 câu cân nhắc, 4 câu lo lắng, 9 câu KHÔNG được tính, bồi/không bồi, lời dặn AI, mục đã đủ không còn bảo xin SĐT, chốt chặn bỏ câu ép).
- Chạy toàn bộ: 494 đạt, 16 lỗi sẵn có từ bản zip gốc (giống hệt danh sách trước khi sửa).
- Giới hạn đã biết: (a) luật theo từ khóa, kiểu nói lạ/viết tắt có thể lọt. (b) "Chắc mình không mua nữa" (khách từ chối) vẫn đi theo nhóm phàn nàn cũ, chưa đổi. (c) Chất lượng câu giải đáp nỗi lo phụ thuộc thông tin sản phẩm chủ shop đã nhập. (d) Phần gắn vào webhook chưa có test tự động, mới thử bằng tình huống mô phỏng.

## 32. Luật "khách đang cân nhắc" nhận nhầm khách bình thường và bỏ sót khách phân vân thật (07/11/2026)

- Hỏi: tiếp mục 31, rà lại luật từ khóa `lib/hesitate.js` + chốt chặn "ép chọn màu" (`softenPushyChoice`) xem có sai không.
- Đã chạy thử `analyzeHesitation` TRƯỚC khi sửa:
  - **Nhận nhầm khách bình thường là đang phân vân** (bot khi đó không xin SĐT/địa chỉ, và không nhắn bồi): "Cho mình xem thêm ảnh màu kem", "Xem lại hình màu trắng giúp mình", "Mình muốn tham khảo váy này", "Để mình thử size M nha", "Mình xem lại rồi, lấy màu kem nha". Nặng hơn: **"Cho mình hỏi còn size M không"** cũng bị coi là phân vân (luật "hỏi + con" định bắt "hỏi con (cái)"), cùng "hỏi mã giảm giá", "để bạn tư vấn giúp mình", "xem lại đơn hàng", "xem lại giúp mình".
  - **Bỏ sót khách phân vân thật**: "Chưa chốt đâu nha, để mình hỏi chồng" (luật "đã chốt" thấy chữ "chốt" nên bỏ qua cả câu), "Mình hỏi ý kiến chồng cái đã", "Đợi lương rồi mình mua", "Từ từ đã shop ơi", "Hàng có đúng như hình không, mình sợ lừa".
- Cách sửa (`lib/hesitate.js`):
  1. "để mình xem / coi / tham khảo" + đối tượng cụ thể (ảnh, hình, màu, size, giá, đơn, thử...) hoặc "rồi" → không tính là hẹn cân nhắc. "xem lại / tham khảo" đứng riêng chỉ tính khi hết câu hoặc đi kèm "nha / đã / sau / thêm"... ("xem thêm" thì bắt buộc có đuôi đó).
  2. "để mình thử ..." bỏ khỏi luật. "để bạn tư vấn" không còn bị đọc là "để bàn".
  3. "hỏi chồng / vợ / mẹ / bố..." bỏ "con" và "ma" khỏi danh sách người (trùng "hỏi còn", "hỏi mã"); thêm "hỏi ý kiến chồng", "hỏi con gái / con trai".
  4. "chưa / không / đừng + chốt / lên đơn / lấy luôn" không còn tính là đã chốt. "chưa chốt", "chưa lên đơn", "chưa đặt hàng" được nhận là phân vân.
  5. Thêm: "từ từ", "đợi lương / tết / tháng sau", "chưa có tiền", "thôi không mua / không mua nữa" (loại `defer`, nên cũng không bị nhắn bồi), và lo lắng "sợ bị lừa", "hàng có đúng như hình không" (loại `doubt`).
- Chốt chặn "ép chọn màu" (`softenPushyChoice` trong `lib/attributes.js`): ngoài danh sách cụm cũ, thêm lớp THEO CẤU TRÚC: khi khách đang phân vân một mục, mọi câu HỎI hoặc câu đòi chọn / báo lại có nhắc đúng giá trị đang phân vân (kem, trắng) hoặc đúng tên mục (màu) đều bị bỏ. Trước đây 2 câu lọt: "Chị muốn lấy kem hay trắng ạ?" và "Chị lấy màu nào thì báo em nha." Vẫn giữ: câu tư vấn ("Kem và trắng đều dễ mặc ạ"), câu mở nhẹ ("chị cứ thong thả chọn, cần em tư vấn thì nhắn em nha"), câu xin chiều cao cân nặng để tư vấn size.
- Liên quan nhắn bồi: `saidLater` (`lib/laterStop.js`) gọi `analyzeHesitation`, nên sửa `hesitate.js` cũng sửa luôn việc có nhắn bồi hay không (khách "xem thêm ảnh" vẫn được bồi; khách "chưa chốt, để hỏi chồng" thì không).
- Test: `tests/hesitate.test.mjs` +5 test (13 câu bình thường không bị nhận nhầm, 11 câu phân vân thật, 3 câu lo lắng, "chưa chốt" vs chốt thật, nhắn bồi), `tests/undecided.test.mjs` +2 test (4 câu ép chọn lạ bị bỏ; 4 câu tư vấn / mở nhẹ / xin số đo được giữ).
- Chạy toàn bộ: 464 đạt, 16 lỗi sẵn có từ bản zip gốc (cùng danh sách trước khi sửa; do sandbox thiếu thư viện `@neondatabase/serverless`, `@vercel/blob` và vài test model dự phòng).
- Giới hạn đã biết: (a) vẫn là luật từ khóa, kiểu viết tắt / sai chính tả lạ có thể lọt, cách chữa tiếp là cờ AI báo "khách đang cân nhắc" trong cùng lượt gọi (giống `khach_viet_lai`), lưu theo từng tin nhắn. (b) "Hơi mắc, nhưng mình vẫn lấy" vẫn bị tính là lo lắng (`doubt`): bot chỉ đáp nhẹ và hoãn xin SĐT 1 lượt. (c) Phần gắn vào webhook vẫn chưa có test tự động.

## 33. Sau khi thêm ô "Bán theo vỉ / hộp / gói", bot không trả lời được: ReferenceError "Cannot access 'i' before initialization" (11/11/2026)

- Lỗi thật (nhật ký Vercel, `/api/webhook`): mỗi tin khách của sản phẩm CÓ bảng giá mặc cả (chân váy) đều in dòng "Bảng giá mặc cả: {...}" rồi ngay sau đó "Lỗi xử lý tin nhắn: ReferenceError: Cannot access 'i' before initialization" → bot không gửi được câu trả lời nào. (Tên `i` là do Vercel nén code đổi tên biến; biến thật là `qLabel`.)
- Đã tái hiện bằng cách chạy riêng từng bước sau dòng log đó: `attributeStatus`, `computePriceContext`, `customerQtyHint`, `qtyFromReplies`, `summaryDetail` đều chạy được; chỉ `priceTurnNote` (`lib/priceLadder.js`) văng đúng lỗi "Cannot access 'qLabel' before initialization".
- Nguyên nhân gốc: lúc thêm tính năng bán theo vỉ, dòng khai báo `const qLabel = ctx.pack ? packLabel(q, ctx.pack) : \`${qLabel}\`` ở nhánh sản phẩm THƯỜNG lại dùng chính `qLabel` đang khai báo (đúng ra là `${q} cái`). Sản phẩm bán theo vỉ đi nhánh còn lại nên chạy bình thường, vì vậy các test bán theo vỉ vẫn đạt, nhưng MỌI sản phẩm thường có bảng giá đều hỏng.
- Cách sửa (chỉ 1 dòng, `lib/priceLadder.js` trong `priceTurnNote`): nhánh sản phẩm thường dùng `${q} cái`. Nhánh bán theo vỉ không đổi ("2 vỉ (10 viên)").
- Đã quét toàn bộ code tìm dòng `const/let X = ... X ...` cùng kiểu: không còn chỗ nào khác.
- Không đổi: bảng giá, cách mặc cả, tin báo đơn, tính năng bán theo vỉ, các phần còn lại của bot.
- Test: `tests/priceNote.test.mjs` (4 test: 5 tình huống giá của sản phẩm thường không văng lỗi, số lượng ghi "N cái", sản phẩm bán theo vỉ vẫn ghi "2 vỉ (10 viên)", sản phẩm không có bảng giá trả rỗng). Đã thử trên code cũ: 2 test đỏ đúng lỗi trên; sau khi sửa đều xanh.
- Chạy toàn bộ: 478 đạt, 16 lỗi sẵn có từ bản zip gốc (cùng danh sách trước khi sửa; do môi trường chạy thử thiếu thư viện `@neondatabase/serverless`, `@vercel/blob` và vài test key trả phí Gemini).
- Cách kiểm tra sau khi sửa: nhật ký Vercel không còn dòng "Lỗi xử lý tin nhắn: ReferenceError ..." sau dòng "Bảng giá mặc cả"; bot trả lời lại khách bình thường.
- Bài học: route webhook không có test tự động, và test bán theo vỉ chỉ chạy nhánh bán theo vỉ. Mỗi lần thêm nhánh mới cần test cả nhánh cũ (sản phẩm thường).

## 34. Rà lại toàn bộ tính năng "Bán theo vỉ / hộp / gói" sau lỗi #33 (11/11/2026)

- Hỏi: sau khi sửa lỗi #33, kiểm tra xem tính năng mới còn gây phát sinh gì cho bot không.
- Đã kiểm tra, KHÔNG có vấn đề:
  - Trang admin: ô "Bán theo vỉ" nạp lên form, nhân bản, bấm Lưu đều giữ đúng giá trị (`cleanForm` copy nguyên `...form`; sản phẩm lưu cả khối JSON).
  - Sản phẩm không điền ô vỉ: `packConfig` trả null, mọi nhánh pack bỏ qua, kết quả giống cũ.
  - Quét tự động toàn bộ 130 file (`route.js` không có test cũng được quét) tìm lỗi dùng biến trước khi khai báo / khai báo trùng bằng bộ biên dịch TypeScript: 0 lỗi. Công cụ này đã thử trên bản lỗi cũ và bắt đúng dòng `priceLadder.js:383` của lỗi #33. Mọi file không có JSX qua kiểm tra cú pháp bằng Node.
  - Chạy 72 tổ hợp (sản phẩm thường / bán theo vỉ / số viên mơ hồ × mọi loại quyết định giá) qua `computePriceContext` + `priceTurnNote`: 0 lỗi.
- Đã phát hiện và sửa 4 lỗi (chỉ ảnh hưởng sản phẩm đã điền ô bán theo vỉ; sản phẩm thường giữ nguyên từng chữ):
  1. **Địa chỉ "Ba Vì" bị đọc thành 3 vỉ.** Bỏ dấu thì "vỉ / vì / vị / vĩ" đều thành "vi", nên "xã Ba Vì" → 3 vỉ (15 viên, 79k); "2 vì thấy rẻ", "hai vị khách", "Tam Vì" cũng bị. Sửa: `detectPackQty` (`lib/packQty.js`) nhận số lượng theo đúng dấu của đơn vị (hàm `light` giữ dấu). Số bằng chữ số ("2 vỉ", "2 vi", "10 viên", "20 vien") nhận cả có dấu lẫn gõ không dấu; số bằng chữ ("ba vỉ", "hai vỉ") chỉ nhận khi đơn vị có dấu đúng. Hệ quả chấp nhận: khách gõ không dấu hẳn và viết số bằng chữ ("lay ba vi") không được nhận, bot sẽ hỏi lại số lượng.
  2. **Số viên không tròn vỉ ("7 viên", mỗi vỉ 5) vẫn bị hệ thống tự ghép tin chốt đơn "SL:1 vỉ, 39k"** khi khách đưa SĐT + địa chỉ, trái với cam kết "không tự chọn". Trước đây chỉ dặn AI hỏi lại trong lời nhắc, còn tin chốt đơn do hệ thống ghép không biết. Sửa: `buildSummaryText` (`lib/priceLadder.js`) trả rỗng khi `ctx.packAmbig` → mọi đường ghép/ép gửi tin chốt đơn trong webhook đều không gửi, giữ câu AI hỏi lại "1 vỉ (5 viên) hay 2 vỉ (10 viên) ạ?". Đơn lưu tự động / nút "Tạo đơn" gắn cờ `qty_ambiguous` (`lib/orderFacts.js`, `lib/autoOrder.js`), hiện dòng "⚠️ Cần xác minh" trong admin.
  3. **Khách trả lời trơn "2", "vỉ 2", "hai" sau câu hỏi lại vẫn bị coi là mơ hồ** (sẽ làm bot kẹt hỏi mãi sau sửa #2). Sửa: `bareNumberReply` (`lib/packQty.js`) + `qtyHintFromTexts` chỉ dùng số trơn để gỡ mơ hồ khi số đó đúng là 1 trong 2 phương án (thấp/cao) của lần hỏi lại; số khác (vd "3") vẫn hỏi tiếp.
  4. **Nhãn "cái" với sản phẩm bán theo vỉ**: câu thay thế của chốt chặn giá (khi bot lỡ báo giá dưới sàn) ghi "cho 2 cái", dòng ghi chú trang "Dạy bot" ghi "2 cái". Sửa thành "2 vỉ (10 viên)" (`guardPriceMessages`, `priceVerdictText`); sản phẩm thường vẫn "2 cái".
- Không đổi (ghi lại để chủ shop quyết):
  - Khách nói "lấy 2 cái" với sản phẩm bán theo vỉ → hiện hiểu là 2 vỉ (69k, 10 viên). Với pin, "2 cái" có thể là 2 viên. Chờ chủ shop chọn: giữ như cũ, hoặc coi "cái / chiếc / cục" là số viên (2 viên không tròn vỉ → bot hỏi lại).
  - Chốt chặn giá (`guardPriceMessages`) cắt câu có số tiền trong khoảng 60%–100% giá thấp nhất của 1 vỉ (Pin: khoảng 15k–25k), nên câu nhắc "phí ship 20k" cũng bị cắt. Pin đang freeship nên ít gặp; nếu sau này tính ship cho Pin thì cần cho qua các câu nói về ship.
  - Sản phẩm bán theo vỉ nhưng KHÔNG có bảng giá mặc cả: số viên không tròn vỉ chưa bị chặn ghép đơn (cờ ở trang admin vẫn có).
- Test: `tests/packSafety.test.mjs` (9 test: địa chỉ Ba Vì và chữ vì/vị, các cách nói số vỉ thật không bị siết quá tay, tin vừa có số lượng vừa có địa chỉ, không ghép đơn khi mơ hồ, cờ `qty_ambiguous`, gỡ mơ hồ bằng câu trả lời ngắn, sản phẩm thường không đổi, nhãn đơn vị).
- Chạy toàn bộ: 487 đạt, 16 lỗi sẵn có từ bản zip gốc (cùng danh sách trước khi sửa; do sandbox thiếu thư viện `@neondatabase/serverless`, `@vercel/blob` và vài test key trả phí Gemini).
- Cách kiểm tra sau khi sửa (Vercel): khách nhắn "cho 7 viên" rồi đưa SĐT + địa chỉ → bot hỏi "1 vỉ hay 2 vỉ", chưa có tin "Em lên đơn ạ"; khách đáp "2" / "2 vỉ" → tin chốt đơn ghi "SL:2 vỉ (10 viên)". Địa chỉ có "Ba Vì" không làm đổi số lượng.

## 35. Khách đã đưa đủ SĐT + địa chỉ mà bot vẫn xin lại SĐT + địa chỉ (23/11/2026)

- Chat thật: khách nhắn 1 tin có đủ màu, cân nặng, chiều cao, SĐT và địa chỉ (`Màu trắng nặng 55ki cao 1m 55 sđt 0919944458 tỉnh vĩnh long...`). Bot trả 3 tin: (1) tư vấn size L, dài 85cm; (2) **"Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ." (thừa)**; (3) "Vậy em lên đơn size L và chiều dài váy 85cm cho chị nha?". Tin (2) làm khách gõ lại "sdt 091994".
- Nguyên nhân (2 lớp):
  1. `attributeTurnNote` (`lib/attributes.js`) dặn AI vô điều kiện: khách vừa đưa số đo và các mục khác đã đủ thì "gửi THÊM 1 tin xin SĐT và địa chỉ", không kiểm tra khách đã đưa chưa. Gemini làm đúng lời dặn.
  2. Bộ lọc "bỏ câu xin lại thông tin đã có" (`knownTopics` trong `route.js`) bị TẮT vì biến `customerTouchesInfo` coi tin có chữ "sđt" / "địa chỉ" là khách đang đổi thông tin. Ở đây khách đang ĐƯA thông tin. Tin (2) kết thúc bằng "ạ." (không có "?") nên `buildAdviceConfirm` cũng không coi nó là câu hỏi và vẫn thêm tin (3).
- Đã sửa:
  - `lib/attributes.js`: `attributeTurnNote` nhận thêm `opts.haveContact`. Khách đã có đủ SĐT + địa chỉ thì dặn AI "KHÔNG xin lại", chưa có thì giữ lời dặn cũ.
  - `app/api/webhook/route.js`: tính `haveContactNow` (đã lưu từ trước hoặc vừa gõ trong tin này, dùng `phoneInTexts` / `addressInTexts`) và truyền vào `attributeTurnNote`.
  - `lib/knownInfo.js` (file mới): `customerTouchesInfo(texts, { givingContact })`. Có từ đổi/sửa (đổi, mới, khác, sai, nhầm, sửa, thay) thì vẫn tắt bộ lọc như cũ. Chỉ nhắc chữ "sđt/địa chỉ" mà KHÔNG kèm SĐT/địa chỉ thật (vd "địa chỉ shop ở đâu") thì vẫn tắt. Nhắc chữ KÈM SĐT/địa chỉ thật (đang đưa thông tin) thì KHÔNG tắt. `route.js` dùng hàm này thay cho regex cũ.
- Test: `tests/noReAskContact.test.mjs` (8 test): tin thật của khách, ca đổi/hỏi thông tin vẫn tắt bộ lọc, câu xin lại trong log bị bỏ, lời dặn AI theo `haveContact`, kết quả cuối còn 2 tin.

## 36. Bot hay kết câu "nhé ạ", "nha ạ" nghe không giống người chat (23/11/2026)

- Nguyên nhân:
  1. Prompt (`lib/botPrompt.js`) tự khuyên "muốn lịch sự thì dùng nhé ạ", và có câu mẫu "dạ vâng ạ, khi nào tiện chị gửi em nhé ạ"; `lib/nudge.js` cũng có mẫu "cho mình nhé ạ?". Gemini bắt chước.
  2. Bộ sửa chữ `fixUnitWords` (`lib/replyDedupe.js`) chỉ bỏ "nha ạ", cố ý giữ "nhé ạ".
  3. Các câu cứng do code tự viết (hẹn gửi sau, khách cân nhắc, đã nhận thông tin, gửi ảnh, xin địa chỉ, xin chốt đơn) kết bằng "nhé ạ" / "nha ạ".
- Đã sửa:
  - `lib/botPrompt.js`: luật mới "TUYỆT ĐỐI không viết nha ạ / nhé ạ / nhe ạ; cuối câu chỉ dùng nha hoặc nhé; muốn lịch sự thì dùng dạ ở đầu câu hoặc ạ đứng riêng". Sửa luôn các câu mẫu. Dòng luật ở bước xin chiều cao cân nặng cũng cấm cả "nha ạ".
  - `lib/replyDedupe.js` (`fixUnitWords`, chạy lúc gửi tin cho mọi đường gửi của bot): "nha / nhá / nhé / nhe + ạ" thành chỉ còn "nha / nhé...". "Dạ vâng ạ", "em nhận được rồi ạ", "nha, chị ạ" giữ nguyên.
  - Câu cứng trong `route.js`, `lib/nudge.js`, `lib/adviceConfirm.js`, `lib/attributes.js`, `lib/contactAsk.js`, `lib/laterStop.js` (chú thích): bỏ chữ "ạ" thừa. Test `contactAsk.test.mjs` cập nhật theo.
- Không đổi: tin cũ trong lịch sử chat có "nhé ạ" vẫn được nhận diện bình thường (các test dùng "nhé ạ" làm dữ liệu vào vẫn đạt).
- Chạy toàn bộ: 495 đạt, 16 lỗi sẵn có (cùng danh sách trước khi sửa, do sandbox thiếu thư viện và các lỗi nền từ trước). Không có lỗi mới.

## 37. Khách 59kg mà bot tư vấn size 2XL (25/11/2026)

- Hiện tượng (sản phẩm "Chân váy 3 tầng"): khách nhắn "Cao 145 nặng 59", bot trả lời "mặc size 2XL, dài 75cm". Bảng của chủ shop ghi L: 54–60kg, 2XL: 68–75kg nên đúng phải là size L. Khách cãi "chị chưa nặng tới 60 mà" bot mới đổi sang L.
- Nguyên nhân: không có đoạn code nào đổi cân nặng thành size. Cả dòng chữ "S: 37-46kg M:47–53kg L: 54–60kg ..." được đưa cho AI tự so số, mà AI chạy nhanh (log "suy nghĩ 0") nên so nhầm. Code chỉ kiểm tra size AI nói có nằm trong danh sách (S, M, L, XL, 2XL) hay không, không kiểm tra có hợp cân nặng không.
- Đã sửa:
  - `lib/sizeByWeight.js` (file mới): đọc các khoảng kg trong ô "Cách chọn" (`weightRanges`), lấy cân nặng khách nói gần nhất (`weightFromMessages`, đọc được "nặng 59", "59kg", "53" trả lời trơn), tính size đúng (`sizeForWeight`).
  - `app/api/webhook/route.js`: trước khi gọi AI dặn thẳng "khách nặng 59kg → Size = L" (`sizeAdviceNote`); sau khi AI trả lời, nếu AI nói MỘT size khác bảng thì tự đổi lại thành size đúng trước khi gửi (`fixSizeByWeight`, chạy cả sau lần AI viết lại).
  - `lib/botPrompt.js`: thêm luật "size phải là size có khoảng kg chứa cân nặng khách" (bản chính + bản gọn cho Groq).
- Không sửa khi: khách tự nói size ("XL là đc"), khách hỏi về một size ("2xL 68kg có rộng không"), tin liệt kê nhiều size ("có size S, M, L, XL, 2XL"), cân nặng vượt bảng (trên 75kg), khách nói 2 con số cân nặng khác nhau, ô "Cách chọn" không ghi khoảng kg (bot chạy như cũ).
- Cách ghi bảng để hệ thống đọc được: mỗi size một khoảng, dạng `L: 54–60kg` (dấu gạch `-`, `–`, `—` hoặc `~` đều được).
- Test: `tests/sizeByWeight.test.mjs` (11 test), gồm đúng ca 1m45 59kg.

## 38. Khách nói "đẹp thì mua thêm màu trắng" bot ghi luôn màu trắng vào đơn (25/11/2026)

- Hiện tượng: khách lấy váy đen, rồi nhắn "Về mặt (mặc) đẹp thì mua thêm cái màu trắng" và "Nhận về mặt đẹp mới mua thêm màu trắng". Bot hiểu là đã mua, ghi màu Đen + Trắng, báo đơn 2 váy 360k. Khách phải nhắn "Chỉ lấy 1 cái màu đen thôi", chủ shop sửa tay còn 195k.
- Nguyên nhân: code đã có luật nhận khách do dự (`hesitate.js`) và hẹn nhắn sau (`laterStop.js`) nhưng chưa có luật nào nhận "mua thêm CÓ ĐIỀU KIỆN" (đẹp thì mua, nhận về ưng mới mua). Cả bộ đọc màu lẫn AI thấy "mua thêm màu trắng" nên coi là đã chọn.
- Đã sửa:
  - `lib/laterBuy.js` (file mới): `splitLaterBuy` / `dropLaterBuy` bỏ đúng cái vế mua thêm có điều kiện ra khỏi chữ mà luật đọc đơn nhìn thấy (4 dạng: "đẹp/ưng/vừa... thì/mới mua thêm", "nhận về... mới mua", "lần sau mua thêm", "nếu... mua thêm"). Vế khác trong cùng tin vẫn đọc ("Lấy màu đen, đẹp thì mua thêm màu trắng" → chỉ còn "Lấy màu đen,").
  - Gắn vào `lib/attributes.js` (`attributeStatus`), `lib/orderFacts.js` (`deriveOrderFacts`: tin báo đơn và đơn lưu), và `app/api/webhook/route.js` (đọc đơn của AI: màu trắng AI ghi thêm bị loại vì "khách không nhắc"; đọc số lượng).
  - `route.js` + `lib/botPrompt.js`: dặn AI không ghi món đó vào đơn, không tính 2 cái, chỉ đáp nhẹ "dạ vâng, chị nhận hàng ưng thì nhắn em lên thêm đơn nha" (`laterBuyTurnNote`).
- Không coi là mua thêm có điều kiện: "lấy thêm cái trắng nữa", "cho chị mua thêm 1 cái trắng" (mua thêm thật), điều kiện về giá ("bớt thì mua thêm", "miễn ship thì lấy thêm" → do bảng giá mặc cả lo), "váy đẹp thì lấy màu đen" (không có chữ thêm/tiếp/nữa).
- Test: `tests/laterBuy.test.mjs` (8 test), gồm đúng 2 tin thật của khách và đơn lưu.
- Chạy toàn bộ: 542 đạt, 17 lỗi sẵn có (cùng danh sách ở bản gốc: test key trả phí Gemini, khach_da_cho, 1 test "nối câu xin"). Không có lỗi mới. `next build` thành công.

## 39. Khách nhắn "Gửi bản màu" bot không gửi ảnh, chủ shop phải gửi tay (25/11/2026)

- Hiện tượng: khách nhắn "Gửi bản màu" (gõ thiếu g, đúng là "bảng màu"). Bot trả lời chữ "Dạ em gửi chị xem bảng màu váy bên shop nhé" nhưng KHÔNG có ảnh; chủ shop phải gửi 2 ảnh bằng tay (log: dòng "Echo từ chủ Page ... attachments: 2").
- Log: AI đã hiểu đúng ("khách xin xem bảng màu, shop gửi ảnh tổng hợp màu", `send_catalog: true`) nhưng ngay sau đó có dòng "Chặn gửi ảnh: khách không xin xem ảnh: Gửi bản màu".
- Nguyên nhân (2 lớp):
  1. Bộ chặn ảnh trong `route.js` (`unaskedImages` / `blockImages`) chỉ cho gửi khi khách có chữ ảnh/hình/xem/video hoặc `isCatalogQuestion` (lib/products.js) nhận ra câu xin bảng màu. `isCatalogQuestion` nhận "bảng màu", "xem màu", "gửi màu" nhưng KHÔNG nhận "bản màu" → coi là khách không xin ảnh → bỏ luôn quyết định gửi ảnh của AI.
  2. Khi chặn ảnh, code không bỏ câu bot vừa hứa "em gửi chị xem bảng màu" → khách thấy hứa suông.
- Đã sửa:
  - `lib/products.js` (`isCatalogQuestion`): nhận thêm "bản màu", "bản mầu", "bnag/bagn màu".
  - `lib/imageAsk.js` (file mới): `catalogAskByAi` — AI đã đặt `send_catalog = true` VÀ tin khách có nhắc màu/mẫu kèm chữ gửi/xem/xin/cho thì KHÔNG chặn (kể cả khi khách gõ sai kiểu khác); tin đang có SĐT/địa chỉ (chốt đơn) thì không áp dụng. `dropImagePromises` — ảnh vẫn bị chặn mà tin có câu hứa gửi ảnh/bảng màu thì bỏ câu đó, giữ phần còn lại (rỗng thì còn "Dạ vâng ạ.").
  - `app/api/webhook/route.js`: dùng 2 hàm trên ngay trong đoạn chặn ảnh (`catalogByAi`, và khối "Ảnh bị CHẶN ... bỏ câu hứa suông"). Các trường hợp riêng cũ (khách tự gửi ảnh, xin ảnh người mẫu, ảnh đã gửi rồi) giữ nguyên.
- Test: `tests/imageAsk.test.mjs` (4 test), gồm đúng câu "Gửi bản màu".
- Chạy toàn bộ: 546 đạt, 17 lỗi sẵn có (cùng danh sách ở bản gốc), không có lỗi mới. `next build` thành công.

## 40. Khách hỏi vòng bụng, bồi hỏi "chọn giúp em màu và chiều dài váy" thay vì xin chiều cao cân nặng (26/11/2026)

- Hiện tượng (khách Di Dung): khách hỏi "Vòng bụng 104cm mặc vừa không shop", bot trả lời đúng (1 tin, không hỏi gì thêm). Khoảng 2 phút sau có thêm tin "Chị chọn giúp em màu và chiều dài váy chị muốn lấy ạ?" trong khi khách CHƯA đưa chiều cao cân nặng (phải xin chiều cao cân nặng trước, màu sau).
- Nguyên nhân: tin thứ hai là tin nhắn BỒI (log webhook lúc 14:01 chỉ có 1 tin trả lời; câu này không có trong cài đặt chủ shop). Trong `lib/nudge.js`, câu hỏi soạn sẵn đúng mục thiếu (`buildAttrAsk`) chỉ chạy khi các tin gần nhất của shop có câu hỏi về thuộc tính ("thuoc tinh" nằm trong `pending`). Khi các tin gần nhất của shop không có câu hỏi nào, bồi rơi sang nhánh "câu chốt": dùng câu chủ shop cài sẵn (nếu có) hoặc nhờ AI viết 1 câu chốt. Nhánh đó không xem bảng thuộc tính nên AI tự viết "màu và chiều dài váy", bỏ qua bước xin chiều cao cân nặng.
- Đã sửa (`lib/nudge.js`): có bảng thuộc tính và còn mục chưa chốt (size / chiều dài / màu) thì bồi luôn soạn câu hỏi đúng mục thiếu theo thứ tự của chủ shop (bộ "kích thước" → "Chị cho em xin chiều cao cân nặng để em chọn váy nha?"; thiếu mỗi màu → hỏi màu), KHÔNG nhờ AI và KHÔNG dùng câu chốt cài sẵn. Đủ mục mà chưa có SĐT thì vẫn xin SĐT + địa chỉ như cũ.
- Test: `tests/nudgeAttrAsk.test.mjs` (4 test), gồm đúng ca vòng bụng 104cm.
- Chưa sửa (chủ shop dặn tạm bỏ): khách dùng chữ "M" thay "mình" bị đọc thành size M; "3xl" bị đọc thành XL; bot xin SĐT khi còn thiếu màu.
- Chạy toàn bộ: 550 đạt, 17 lỗi sẵn có (cùng danh sách ở bản gốc), không có lỗi mới.

## 41. Khách gửi ĐỊA CHỈ + SĐT bằng ảnh chụp: bot đọc được nhưng không lưu số, không tự tạo đơn (26/11/2026)

- Hiện tượng (khách Hue Hue): shop xin SĐT + địa chỉ, khách gửi 1 ảnh chụp ghi chú "Số 163 Đg phạm khắc vinh, P Nam Cường, Tp Yên Bái, Dt 0818686370". Bot trả lời "dạ em nhận được thông tin rồi ạ" (log cho thấy AI đã đọc đúng địa chỉ trong ảnh) nhưng hồ sơ khách KHÔNG có số điện thoại (không hiện "có SĐT" ở danh sách khách), bot không tự tạo đơn nháp; chủ shop phải bấm "Tạo đơn" và gõ tay SĐT + địa chỉ.
- Nguyên nhân (2 chỗ):
  1. `verifyCustomerInfo` (route.js) chỉ nhận SĐT/địa chỉ AI điền nếu chúng có trong CHỮ khách nhắn (chống AI bịa). Tin chỉ có ảnh thì chữ rỗng → SĐT và địa chỉ AI đọc từ ảnh bị bỏ.
  2. Tự tạo đơn (`syncAutoOrder`) chỉ chạy khi tin khách có chữ SĐT (`extractPhone(text)`), nên ảnh chụp SĐT không kích hoạt.
- Đã sửa:
  - `lib/imageContact.js` (file mới): `acceptImageContact` — khi lượt này khách có gửi ảnh VÀ trong vài tin shop gần nhất có xin SĐT/địa chỉ/thông tin nhận hàng, thì nhận SĐT (đúng 10 số di động 03/05/07/08/09, chấp nhận +84/84) và địa chỉ (có số nhà, hoặc ít nhất 2 từ chỉ đường/phường/quận; chỉ tên tỉnh/thành thì không) mà AI đọc từ ảnh.
  - `app/api/webhook/route.js`: `verifyCustomerInfo` nhận thêm `imageEvidence` (khách có gửi ảnh); sau khi trả lời xong, nếu tin khách chỉ có ảnh thì lấy SĐT vừa lưu trong hồ sơ để gọi `syncAutoOrder` → tự tạo đơn nháp như khi khách gõ số.
- Không nhận từ ảnh khi shop chưa xin SĐT/địa chỉ (tránh AI đọc nhầm số trên ảnh hàng, ảnh feedback), số sai dạng (số bàn 02..., 11 số, thiếu số), hoặc địa chỉ chỉ là tên tỉnh/thành.
- Test: `tests/imageContact.test.mjs` (5 test), gồm đúng ảnh "Số 163 Đg phạm khắc vinh ... 0818686370".
- Chạy toàn bộ: 555 đạt, 17 lỗi sẵn có (cùng danh sách ở bản gốc), không có lỗi mới. `next build` thành công.

## 42. Khách hỏi đi hỏi lại cùng một mối lo (phí ship/hoàn hàng, chất vải): bot mỗi lần giải thích một kiểu (27/11/2026)

- Hiện tượng: khách hỏi về chất vải ("Vãi mềm ko zậy", "vãi ko xinh", "Thô") và phí ship khi hoàn hàng ("C trả lại mất lòng nha", "Trả zề ko trả ship đâu đó", "Ko đc mấy 30k ship"). Bot trả lời 3 lần cho mỗi chủ đề, mỗi lần một câu khác ("hoàn hàng thoải mái", "hỗ trợ phí ship hoàn", "bên em hỗ trợ phí ship hoàn hàng") → khách không yên tâm (nghe như chỉ hỗ trợ một phần), còn bực thêm. Chủ shop muốn: từ lần thứ 2, 3... bot đáp thẳng theo lời khách + nội dung sản phẩm, vd "Dạ vâng, bên em hoàn toàn miễn phí ship, chị không mất tiền gì hết ạ".
- Nguyên nhân: (1) `lib/botPrompt.js` dặn "khách hỏi lại điều đã trả lời: trả lời lại ngắn bằng cách nói khác" → mỗi lần AI đổi cách nói thay vì khẳng định; (2) dặn "không nhắc lại nguyên lời khách" nên AI không nói thẳng "không mất 30k"; (3) hệ thống không đếm khách nhắc lại lần thứ mấy.
- Đã sửa:
  - `lib/repeatConcern.js` (file mới): đếm số tin khách (16 tin gần nhất) nói về cùng 1 chủ đề: ship/hoàn hàng/đổi trả, chất vải/chất liệu, size vừa không, hàng thật/giống hình. Từ lần thứ 2 trả về lời dặn cho AI (`repeatConcernNote`): KHÔNG giải thích lại, chỉ 1 tin ngắn (~25 từ), không hỏi thêm màu/size/SĐT, không giục chốt. Chủ đề khách ĐÒI điều shop đồng ý được (ship/hoàn hàng) → đáp "Dạ vâng, ...", được dùng lại chữ của khách, chỉ khẳng định "miễn phí hoàn toàn" khi Nội dung sản phẩm ghi đúng vậy. Chủ đề khách CHÊ/NGHI NGỜ (vải, size, hàng thật) → KHÔNG đáp "vâng", bác lại bằng 1-2 đặc điểm thật trong Nội dung.
  - `app/api/webhook/route.js`: tính `repeatNote` mỗi lượt và ghép vào `promptNotes` (log: "Khách nhắc lại mối lo: ...").
  - `lib/botPrompt.js`: sửa 3 dòng lời dặn (lần đầu hỏi lại thì nói cách khác; từ lần 2 thì khẳng định thẳng; được dùng lại chữ khách khi nhắc lại mối lo).
- Dùng chung cho mọi sản phẩm: bot chỉ dặn CÁCH trả lời, nội dung lấy từ Nội dung / Lưu ý của chính sản phẩm khách đang hỏi; sản phẩm chưa ghi chính sách thì bot không hứa thêm.
- Test: `tests/repeatConcern.test.mjs` (5 test), gồm đúng đoạn chat vải và ship của khách (đếm 1→2→3→4).

## 43. Khách đã đưa địa chỉ mà chưa có SĐT: bot xin SĐT liên tục; khách phân vân màu thì bot "cần thì nhắn em" (28/11/2026)

- Hiện tượng: khách đưa địa chỉ, bot xin SĐT (đúng). Sau đó khách đổi size ("Em gửi cho c cỡ M"), lo dáng người ("Bụng to mông to") → bot trả lời xong lại xin SĐT. Khách "đang phân vân màu trắng vs màu kem" → bot tư vấn xong kết "chị cứ thong thả chọn, cần em tư vấn thêm thì nhắn em nha" (nghe như đuổi khách). Chủ shop muốn: xin đúng 1 lần rồi chỉ tư vấn, việc xin lại do tin nhắn bồi lo; không spam; nhưng cũng đừng để mãi mà thiếu → sau ~4 lần bot trả lời thì tự xin lại 1 câu, không chờ bồi; khách phân vân thì tư vấn để khách chọn màu.
- Nguyên nhân:
  1. `skipAskClean` (route.js) bật hễ AI có điền SĐT/địa chỉ vào `customer_info` ở lượt đó. AI chép lại địa chỉ đã lưu ở mọi lượt sau → từ khi khách đưa địa chỉ, bộ lọc chống hỏi lặp bị tắt hết → câu xin SĐT lọt qua mỗi lượt.
  2. `isWorryText` (replyDedupe.js) chỉ nhận lo dáng người khi có động từ ("bụng to mặc được không"); "Bụng to mông to" không được nhận nên luật "lo lắng thì chỉ trấn an, không xin gì thêm" không chạy.
  3. Lời dặn khi khách phân vân màu (attributes.js) bảo AI "kết bằng câu mở nhẹ nhàng cho khách thong thả (vd chị cứ thong thả chọn, cần em tư vấn thêm thì nhắn em nha), KHÔNG kết thúc bằng câu hỏi bắt khách chốt"; chốt chặn `softenPushyChoice` còn cố tình GIỮ các câu kiểu đó và dùng chính câu đó làm câu thay thế; tin bồi khi phân vân cũng kết "Cần em tư vấn thêm thì chị cứ nhắn em nha".
- Đã sửa:
  - `app/api/webhook/route.js`: `gaveContactThisTurn` (khách THẬT SỰ vừa đưa SĐT/địa chỉ bằng chữ hoặc ảnh ở lượt này) — `skipAskClean` chỉ bật khi có cái này, không còn bật chỉ vì AI chép lại thông tin đã lưu. Thêm khối "xin theo nhịp" (`cadenceAskAdded`).
  - `lib/contactCadence.js` (file mới): `repliesSinceContactAsk` đếm số lượt bot đã đáp kể từ lần xin SĐT/địa chỉ gần nhất (tin bồi cũng tính là một lần xin, mỗi cụm tin khách liên tiếp có bot đáp = 1 lượt); `contactAskDue` đến lần thứ 4 (đổi bằng biến môi trường `CONTACT_ASK_EVERY`, 0 = tắt) thì bot bỏ câu xin của AI và thêm đúng 1 câu xin phần còn thiếu (`cadenceContactAsk`, đổi cách nói so với tin gần đây), rồi đếm lại từ đầu. Hoãn sang lượt sau khi: khách đang lo/chê/phân vân/hẹn gửi sau/nhắc lại mối lo, còn thiếu màu/size, hoặc khách vừa đưa SĐT/địa chỉ.
  - `lib/replyDedupe.js`: `isWorryText` nhận thêm "bụng to", "mông to", "mình hơi mập"... (không cần động từ).
  - `lib/attributes.js`: lời dặn khi phân vân → "TƯ VẤN ĐỂ KHÁCH CHỐT": nêu ngắn điểm khác nhau, gợi ý MỘT lựa chọn kèm lý do thật, hỏi nhẹ 1 câu nêu đúng lựa chọn đó; cấm câu "cần thì nhắn em"; vẫn không xin SĐT/địa chỉ lượt đó. `softenPushyChoice`: bỏ câu "thong thả / cần em tư vấn thêm thì nhắn em", giữ câu gợi ý đúng 1 màu, bỏ câu hỏi chọn giữa nhiều màu; câu thay thế = "Chị hay mặc tông nào hơn để em gợi ý giúp chị chọn giữa trắng và kem nha?". Tin bồi khi phân vân dùng câu tư vấn tương tự.
- Chưa sửa (chủ shop dặn bỏ qua): tin "Dạ." trơ trọi sau khi bộ lọc cắt câu hỏi màu; địa chỉ viết tắt ("ph", "ng", "bt") không được nhận; "M" = "mình" bị đọc thành size M.
- Test: `tests/contactCadence.test.mjs` (7 test, gồm đúng đoạn chat đếm 0→1→2→3 rồi xin lại ở lần 4), `tests/undecidedAdvise.test.mjs` (7 test).
- Chạy toàn bộ: 574 đạt, 17 lỗi sẵn có (cùng danh sách ở bản gốc), không có lỗi mới. `next build` thành công, quét `no-undef` không báo biến thiếu.

## 44. Khách nhắn "M 40" (M = mình), thiếu màu sau khi nhận SĐT, tin bồi cho khách đã chọn đủ nhưng còn lo (29/11/2026)

**Lỗi 1: "M 40" bị đọc là size M**
- Hiện tượng (khách Nguyen Vuong): shop xin chiều cao cân nặng, khách nhắn "M 40" (= "mình 40kg"). Bot hỏi chiều dài 75/85/92cm rồi xin chiều cao, không báo size S (40kg theo bảng); khách tự sửa "Sai s dài 75".
- Nguyên nhân: `matchValues` (attributes.js) đọc chữ "M" đứng một mình thành size M khi shop vừa hỏi mục đó → `Size=chosen(M)`; số 40 không có "kg" nên không được nhận là cân nặng → bot tưởng đã chọn size nên nhảy sang hỏi chiều dài.
- Đã sửa: `lib/mNumber.js` (file mới). `maskPronounM`: chữ "m" đứng trước một con số hoặc trước cao / nặng / eo / bụng / mông / sợ / lo / hơi / rất / muốn / đang là "mình", không tính size M (có chữ size/sz/cỡ ngay trước thì vẫn là size M); gắn vào đầu `matchValues`. `ambiguousMNumber`: tin khách CHỈ là "M" + số không đơn vị trong khoảng 30–99 (vd "M 40", "m40", "M 48 ạ") vừa có thể là 40kg vừa có thể là 1m40 → `route.js` HỎI LẠI theo ý chủ shop: "Dạ chị cho em hỏi M40 là chị cao 1m40 hay nặng 40kg vậy ạ?" (không đoán, không gọi AI nghĩ tiếp; chỉ khi shop đang xin chiều cao/cân nặng).
- Không đổi: "size M", "M", "sz m", "lấy M", "size M 48kg" vẫn là size M; "M 40kg" là cân nặng; "M 155" là chiều cao.

**Lỗi 2: bot báo "nhận được SĐT rồi" mà không xin màu còn thiếu**
- Hiện tượng: khách đưa địa chỉ rồi SĐT, còn thiếu màu; bot nói "dạ em nhận được số điện thoại rồi ạ" và dừng; chủ shop phải nhắn tay "Chị lấy chân váy màu nào ạ".
- Nguyên nhân: khi khách đưa nốt nửa thông tin liên hệ, code chỉ biết thêm câu xin SĐT/địa chỉ còn thiếu, không biết thêm câu xin MÀU/SIZE còn thiếu; câu hỏi màu lại bị bộ lọc chống hỏi lặp chặn (đã hỏi trước đó) và tin bồi chưa kịp chạy.
- Đã sửa (`route.js`, `attrAskAfterContactAdded`): khi khách VỪA đủ SĐT + địa chỉ ở lượt này mà còn thiếu màu / size / chiều dài (và khách không đang phân vân/lo lắng/hẹn gửi sau) → bot giữ câu "nhận được rồi" và thêm luôn câu hỏi mục còn thiếu bằng câu chủ shop đã cài (`buildAttrAsk`); câu này không bị bộ lọc chống hỏi lặp cắt.

**Lỗi 3: tin bồi cho khách đã chọn đủ nhưng từng lo ngại (khách Nguyễn Hiên)**
- Hiện tượng: khách chọn xong váy/màu/size, nhắn lo "M sợ to ý", bot trấn an, khách im lặng; tin bồi chỉ xin lại SĐT + địa chỉ; chủ shop phải nhắn tay.
- Đã sửa: `lib/doubtNudge.js` (file mới) + `lib/nudge.js`: khách đã chọn ĐỦ, chưa có SĐT, từng nhắn lo ngại/băn khoăn SAU KHI shop bắt đầu xin SĐT/địa chỉ → tin bồi = "Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!" (không qua AI, đổi cách nói nếu vừa dùng). Chỉ bồi câu này MỘT lần; khách vẫn im thì lần bồi sau quay lại xin SĐT/địa chỉ bình thường. Khách không lo ngại gì thì bồi như cũ.

- Test: `tests/mNumber.test.mjs` (6), `tests/doubtNudge.test.mjs` (6, gồm đúng đoạn chat Nguyễn Hiên chạy qua `composeNudge`), `tests/contactThenAttr.test.mjs` (3).
- Chạy toàn bộ: 589 đạt, 17 lỗi sẵn có (cùng danh sách ở bản gốc), không có lỗi mới. `next build` thành công, quét `no-undef` không báo biến thiếu.
- Chưa làm (chủ shop dặn để lại): để AI tự đánh dấu "khách đang băn khoăn"; mở chặn hỏi mục kế tiếp khi khách chỉ không phản đối đề xuất của shop; "1,5m" bị đọc thành size M (đã được sửa một phần: tin có "M" + số không còn thành size M, nhưng "cao 1,5m" riêng lẻ chưa).


## 45. Chỉnh thời gian giả gõ: tin đầu 0,75s, tin thứ 2 1,25s, tin lên đơn 2s (30/11/2026)

- Yêu cầu của chủ shop: tin nhắn đầu bot giả gõ 0,75s; nếu có tin thứ 2 thì 1,25s; tin lên đơn giả gõ 2s. (Trước đó: mọi tin đều 1s.)
- Đã sửa:
  - `lib/typingDelay.js` (file mới): `typingDelayMs(index, text)` — tin lên đơn (có dòng "SĐT: ...", `looksLikeOrderBlock`) = 2000ms dù là tin thứ mấy; còn lại tin đầu = 750ms, tin thứ 2 trở đi = 1250ms. Cố định, không lệch ngẫu nhiên. Đổi bằng biến môi trường (ms): `TYPING_FIRST_MS`, `TYPING_NEXT_MS`, `TYPING_ORDER_MS`.
  - `app/api/webhook/route.js` (`sendTexts`): dùng `typingDelayMs`; bỏ các hằng cũ `TYPING_MIN_MS/MAX_MS/PER_CHAR_MS`, `SECOND_MSG_HOLD_MS`, `SECOND_MIN_MS/MAX_MS`, `humanJitter`, `clampMs`. Tin đầu vẫn tính từ lúc bắt đầu "đang gõ" (AI soạn lâu hơn thì gửi ngay khi soạn xong); tin thứ 2 trở đi chờ đủ thời gian rồi mới gửi. Các kiểm tra "khách nhắn thêm thì hủy" giữ nguyên.
- Câu chốt "Đơn hàng giao trong khoảng 3-4 ngày..." gửi sau bảng đơn tính là tin thứ 2 → 1,25s.
- Không đổi: tin bồi (nudge), gửi ảnh (600ms giữa các ảnh).
- Test: `tests/typingDelay.test.mjs` (4 test). Toàn bộ: 543 đạt, 19 lỗi sẵn có (giống hệt bản gốc upload), không có lỗi mới.

## 46. Khách nói chiều dài không có trong bảng (vd 70cm): bot hỏi lại nghe máy móc (30/11/2026)

- Hiện tượng: khách nói 70cm trong khi váy chỉ có 75/85/92cm, bot trả đúng một câu mẫu cứng: "Dạ chiều dài bên em có 75cm, 85cm và 92cm ạ. Ý chị là chọn chiều dài 75cm đúng không chị?" — đọc như đọc bảng, không nhắc gì đến con số khách vừa nói. Chủ shop muốn bớt máy móc.
- Nguyên nhân: `buildConfirmAsk` (lib/attributes.js) chỉ có 1 khuôn câu cố định (liệt kê cả danh sách + "Ý chị là chọn ... đúng không"), câu hỏi lại là 1 khuôn ngắn duy nhất.
- Đã sửa (`lib/attributes.js`): vẫn do HỆ THỐNG soạn (không để AI tự chốt, không ghi nhận số lạ vào đơn — luật cũ giữ nguyên), nhưng nói như người thật: nhắc ĐÚNG con số khách nói, báo là chưa có, đưa số gần nhất rồi hỏi lấy số đó nhé. Ví dụ:
  - "Dạ 70cm thì bên em chưa có ạ, gần nhất là 75cm. Chị lấy chiều dài 75cm nha chị?"
  - "Chị ơi 83cm thì em chưa có, 85cm là gần nhất thôi ạ. Chị lấy chiều dài 85cm nhé?"
  - "Dạ 70cm bên em chưa có chị ơi, bên em có 75cm, 85cm và 92cm ạ. Chị lấy chiều dài 75cm cho gần nhất nha?"
  - Có 3 kiểu nói, xoay theo con số khách đưa (cùng số thì cùng kiểu). Khách chưa trả lời mà phải hỏi lại (tin bồi...) thì đổi sang kiểu khác, cuối cùng là câu ngắn "Vậy chị lấy chiều dài 75cm nha chị?", hết kiểu thì không hỏi nữa (không lặp nguyên văn). Khách nhắn số trần "83" thì ghi "83cm". Sản phẩm cấm xưng hô dùng "shop/mình".
  - Tên thuộc tính ("chiều dài") phải nằm trong CÂU HỎI (câu có dấu ?): hệ thống chỉ biết khách đang trả lời về mục nào khi câu hỏi có tên mục (`askedAttrSet`). Nhờ vậy khách trả trơn "85", "không, 85" vẫn được hiểu là chọn chiều dài 85cm; "ok / đúng rồi" chốt đúng số đã hỏi.
  - Dặn AI (`needText`, trường hợp chờ xác nhận): bỏ câu mẫu "Ý khách là chọn ... đúng không?", thay bằng dặn nói tự nhiên.
- Không đổi: cách nhận ra số ngoài bảng (`offeredOutOfList`), việc chưa xin SĐT/địa chỉ và chưa lên đơn cho tới khi khách xác nhận giá trị hợp lệ.
- Test: `tests/confirmAskRepeat.test.mjs` viết lại (8 test, gồm mọi kiểu câu × mọi kiểu khách trả lời "85" / "không, 85" / "85cm" / "đúng rồi"), `tests/attributes.test.mjs` sửa câu mẫu theo hàm. Toàn bộ: 547 đạt, 19 lỗi sẵn có (giống hệt bản gốc upload), không có lỗi mới.
- Chưa làm (cùng kiểu máy móc, chủ shop chưa yêu cầu): câu hỏi "M40 là chị cao 1m40 hay nặng 40kg" (`mNumberClarifyAsk`), các câu xin SĐT/địa chỉ cố định.

## 47. Khách nói chiều dài không có trong bảng mà CHƯA cho chiều cao: bot phải xin chiều cao để chọn giúp (30/11/2026)

- Yêu cầu của chủ shop (nối tiếp mục #46): khách nói số lạ (vd 70cm) mà chưa cho chiều cao thì bot xin chiều cao để chọn chiều dài, không chỉ đoán "số gần nhất".
- Cách hoạt động (`lib/attributes.js`):
  - Khi khách nói số ngoài bảng cho mục chọn THEO số đo (cách chọn có "theo chiều cao" / "cân nặng") mà khách CHƯA đưa số đo đó → ghi `pending.noBodyYet = true`. Bot xin đúng số đo còn thiếu (`bodyToAsk`: chiều cao / cân nặng / cả hai, mục "cặp" mà khách mới nói một nửa thì xin nốt nửa còn lại), có nhắc con số khách nói. Ví dụ:
    - "Dạ 70cm thì bên em chưa có ạ. Chị cho em xin chiều cao để em chọn chiều dài vừa nhất cho chị nha?"
    - "Chị ơi 70cm bên em chưa có, bên em có 75cm, 85cm và 92cm ạ. Chị cho em xin chiều cao để em tư vấn chiều dài hợp nhất nha?"
    - Có 3 kiểu + câu ngắn "Chị cho em xin chiều cao nha chị?", hỏi lại thì đổi kiểu, hết thì thôi (như #46).
  - Khách ĐÃ cho chiều cao từ trước, hoặc mục chiều dài không chọn theo số đo → giữ cách cũ (hỏi số gần nhất, "Chị lấy chiều dài 75cm nha chị?").
  - Khách đưa chiều cao sau đó (1m60, "mình cao 1m6", 160...) → bỏ số lạ 70cm, mục chuyển sang trạng thái "đã có số đo" để AI tư vấn chiều dài hợp theo cách chọn của shop; không tự chốt gì thay khách.
  - Khách nhắn "ok / dạ / đúng rồi" ngay sau câu xin chiều cao → KHÔNG chốt 75cm (bot chưa gợi ý số nào). Nhưng nếu câu hỏi gần nhất của shop đã hỏi lấy đúng 1 số gần nhất (câu kiểu cũ) thì "ok/đúng" vẫn chốt số đó như trước.
  - Khách chọn thẳng giá trị có trong bảng ("85", "85cm", "không, 85") → nhận bình thường.
  - Dặn AI (`needText`) có nhánh riêng cho trường hợp này; `app/api/webhook/route.js` và tin bồi (`buildAttrAsk`) truyền số đo khách đã cho vào `buildConfirmAsk`.
- Test: `tests/confirmNeedHeight.test.mjs` (9 test). Toàn bộ: 556 đạt, 19 lỗi sẵn có (giống hệt bản gốc upload), không có lỗi mới.

## 48. Chốt đơn xong bot không tự tắt + bot gửi 2 tin trùng ý khi khách nói số đo (05/12/2026)

### 48a. Chốt đơn xong không tự tắt bot
- Hiện tượng: khách Đoàn Thủy gửi SĐT, bot gửi bảng "Em lên đơn ạ: ..." nhưng KHÔNG gửi câu "Đơn hàng giao trong khoảng từ 3-4 ngày chị để ý điện thoại giúp em nha" → bot không tắt, khách nhắn tiếp ("Mình dc kiểm tra hàng k đấy bạn", "Hàng chất lượng kém là m trả lại nhé") bot vẫn trả lời.
- Điều kiện tắt bot (giữ nguyên): bảng đơn đã gửi thành công RỒI câu chốt cũng gửi thành công (`closingSent`) và công tắc `offAfterOrder` không tắt.
- Nguyên nhân tìm được (log Vercel không có dòng "Đã gửi câu chốt đơn → tắt bot với khách này."):
  1. **Chính (lỗi code)**: `app/api/webhook/route.js`, vòng `sendTexts` kiểm tra `superseded()` ("khách vừa nhắn thêm → dừng") trước MỖI tin, kể cả câu chốt. Bảng đơn gửi xong, đến lúc gửi câu chốt (chờ giả gõ ~1,25 giây) mà khách nhắn thêm đúng khoảng đó → `return false` → câu chốt bị bỏ, `closingSent` không bao giờ true, và đoạn tắt bot nằm SAU vòng lặp nên bị bỏ luôn. Lượt sau (trả lời tin mới của khách) là tin thường nên không bao giờ gửi lại câu chốt. Khách gõ nhanh ngay sau khi gửi SĐT (khi đang thấy "đang gõ") là hay dính nhất.
  2. **Phụ (cấu hình/đọc chữ)**: câu chốt chỉ có khi hệ thống đọc ra "số ngày giao" từ ô "Thông tin shop" (`parseDeliveryDays`, `lib/orderContext.js`). Trước đây câu phải có chữ giao/ship/vận chuyển cùng câu với số ngày; kiểu "Ship COD toàn quốc. Thời gian nhận hàng 3-4 ngày" (số ngày ở câu khác, chỉ có chữ "nhận hàng") đọc ra rỗng → không có câu chốt → không tắt bot. Đã loại trừ: bộ lọc "bỏ câu xin lại thông tin" KHÔNG cắt nhầm câu chốt (có chữ "điện thoại" nhưng đã thử, giữ nguyên).
- Đã sửa:
  - Câu chốt đi liền sau bảng đơn đã gửi thì LUÔN gửi nốt, không bị `superseded()` chặn (`isClosingLine`).
  - Việc tắt bot tách thành hàm `turnOffIfClosed()`, gọi cả khi vòng gửi thoát sớm và khi gửi xong.
  - Khách nhắn tin ngay lúc bot vừa tự tắt (chờ khóa xong thấy bot đã tắt) → báo chủ shop qua Telegram (`notifyBotOffMessage`) thay vì im lặng; tin vẫn lưu để chủ shop trả lời tay.
  - `parseDeliveryDays` đọc thêm câu có chữ "nhận hàng / tới nơi / đến nơi / về tới" (vẫn bỏ số ngày đổi trả, hoàn, bảo hành...).
- Không đổi: shop KHÔNG ghi thời gian giao hàng ở đâu cả thì vẫn không có câu chốt, bot không tự tắt (theo thiết kế cũ, test `orderClose.test.mjs`); đơn chỉ "cập nhật" không gửi lại câu chốt.
- Cách kiểm tra trên Vercel Logs sau khi chốt đơn: phải thấy dòng `Đã gửi câu chốt đơn → tắt bot với khách này.` Không thấy → xem ô Thông tin shop đã có câu "giao hàng 3-4 ngày" chưa.

### 48b. Khách nói "cao 1m55 nặng 45kg, size S vừa k" → bot gửi 2 tin cùng ý
- Hiện tượng: bot gửi 2 tin liền: "Dạ chị nặng 45kg thì size S là vừa đẹp ạ, đúng với size chị đã chọn rồi nha." và "Dạ chị cao 1m55 nặng 45kg mặc size S dài 85cm là vừa đẹp luôn ạ. Chị cho em xin số điện thoại nhận hàng để em lên đơn nha." — khách đọc thấy lặp, tin 1 còn thiếu chiều cao.
- Nguyên nhân: khách đã chọn size S rồi nói lại số đo → `lib/bodyChange.js` (mục 04/12) tạo câu báo số đo của hệ thống (mode "report") rồi `route.js` luôn ghép nó lên ĐẦU các tin của AI, kể cả khi AI đã tự nói đúng size/dài theo số đo.
- Đã sửa: hàm mới `bodyReportRedundant()` (`lib/bodyChange.js`): các tin khác của lượt đã nói đúng giá trị theo số đo cho TẤT CẢ mục cần báo → bỏ câu báo của hệ thống, chỉ gửi tin AI (1 tin gọn: "Dạ chị cao 1m55 nặng 45kg mặc size S dài 85cm là vừa đẹp luôn ạ. Chị cho em xin số điện thoại..."). AI chưa nói giá trị đó (hoặc nói giá trị khác) thì vẫn giữ câu báo như cũ. Trường hợp "có phần khác lựa chọn → hỏi đổi" (mode "ask") không đổi.
- Test: `tests/orderCloseRobust.test.mjs` (8 test mới), `tests/orderClose.test.mjs` sửa 1 chỗ theo cấu trúc mới. Toàn bộ: 641 đạt, 20 lỗi sẵn có (giống hệt bản gốc upload), không có lỗi mới.
- Quan sát thêm, CHƯA sửa: khách nhắn "Hàng chất lượng kém là m trả lại nhé" thì bot trả lời mẫu "Dạ vâng, em nhận được thông tin mới của chị rồi ạ, em cập nhật đơn cho chị nha." (câu cập nhật đơn của hệ thống) — không hợp với câu khách đang lo lắng/muốn trả hàng.

## 49. Khách gõ "M57N 65kg": bot tư vấn xong vẫn xin lại chiều cao (06/12/2026)
- Hiện tượng: khách nhắn "M57N 65kg" (M57N = cao 1m57, nặng). Bot trả lời đúng "Dạ chị cao 1m57 nặng 65kg thì mặc size XL và chân váy dài 85cm là vừa đẹp ạ." rồi gửi thêm "Em xin chiều cao để chọn chiều dài váy nha chị?" và "Chị chọn được chân váy màu nào chưa ạ".
- Nguyên nhân: bộ đọc luật không hiểu "M57N" là chiều cao nên báo AI "chiều dài váy: CHƯA có chiều cao, hãy xin chiều cao". AI hiểu đúng chính tả nhưng vẫn làm theo, nên vừa tư vấn vừa xin chiều cao.
  1. Lượt đầu: hệ thống bắt được và BỎ câu xin (log "Bỏ câu xin lại số đo khách đã đưa").
  2. Hệ thống thấy tin chưa nói chiều dài váy → nhờ AI viết lại (`retryForAdvice`). AI viết lại vẫn nhận trạng thái cũ nên chèn lại câu xin chiều cao.
  3. Bản viết lại thay thẳng `messages` mà KHÔNG qua bộ lọc `dropKnownBodyAsks` nữa → câu xin lọt ra khách.
- Đã sửa: `app/api/webhook/route.js`, ngay sau khi nhận bản AI viết lại (và sau `fixSizeByWeight`) → chạy `dropKnownBodyAsks(redone, attrNow.body)`; có câu bị bỏ thì ghi log "Bỏ câu xin lại số đo khách đã đưa (trong bản AI viết lại)". Chỉ bỏ câu xin số đo khách ĐÃ đưa; khách mới đưa một nửa (vd chỉ cân nặng) thì vẫn được xin nửa còn lại; không bao giờ bỏ hết tin (bot không im lặng).
- Test: `tests/redoDropBodyAsk.test.mjs` (3 test, dùng đúng 3 tin thật bot đã gửi). Toàn bộ: 644 đạt, 20 lỗi sẵn có (giống hệt bản gốc upload), không có lỗi mới.
- Cách kiểm tra trên Vercel Logs: khi khách gõ số đo lạ như "M57N 65kg" thì phải thấy dòng "Bỏ câu xin lại số đo khách đã đưa (trong bản AI viết lại)" và bot không gửi tin xin chiều cao.

## 50. Khách gõ "Kim Thanh Ninh Bình, sđt …" bot vẫn xin lại địa chỉ (06/12/2026)
- Hiện tượng: shop xin SĐT + địa chỉ, khách trả "Kim Thanh Ninh Bình,sđt 0364799739" (xã/phường + tỉnh). Bot nhận SĐT nhưng gửi "Dạ em nhận được thông tin rồi ạ" + "Em xin thêm địa chỉ nhận hàng nữa nha chị."
- Nguyên nhân (2 chỗ, đều ở lưới an toàn tự nhặt địa chỉ khi AI không điền / điền "Ninh Bình" bị coi là chỉ nói nơi ở):
  1. `looksLikeAddressStrict` (`lib/replyDedupe.js`) đòi ≥3 chữ trước tên tỉnh; "Kim Thanh" chỉ có 2 chữ nên không được nhận.
  2. `hasClearAddressSignal` không bỏ nhãn "sđt/zalo" nên chữ "sđt" đứng sau địa chỉ làm tin không còn "kết thúc bằng tên tỉnh" (hỏng cả "12 Nguyễn Trãi Hà Nội sđt 09…").
- Đã sửa: bỏ nhãn SĐT trong `hasClearAddressSignal`; thêm `looksLikeAreaProvince` (`lib/replyDedupe.js`): 2-6 chữ nội dung + tên tỉnh/thành ở cuối, không số, không câu hỏi, không nói hàng/giá/số đo/màu, không có chữ "tên"; tỉnh trùng tên người (Hà Nam, Nam Định...) vẫn đòi dấu phẩy. Chỉ dùng trong `pickAddressFromTexts` (`lib/pickAddress.js`, lưới an toàn sau khi shop đã xin địa chỉ), KHÔNG dùng ở chỗ hệ thống tự gửi tin. Chỉ nói tỉnh ("Ninh Bình") vẫn bị coi là chưa đủ địa chỉ.
- Test: `tests/addressAreaProvince.test.mjs` (6 test).
- Lưu ý: tên người + tên tỉnh dài ≥2 chữ không có chữ "tên" (vd "Thu Hà Hà Nội") có thể bị nhận nhầm là địa chỉ; chủ shop sẽ thấy trong đơn.

## 51. Khách gõ "dài 92p": bot xin lại chiều cao; khách "vẫn lấy 92cm" bot viết "em đổi" (06/12/2026)
- Hiện tượng (ca thật, có log): "Màu trắng sai xl dài 92p" → bot xin chiều cao; "Cao 1m62" → bot hỏi đổi 92→85 (đúng thiết kế); "Không, vẫn lấy dài 92cm ạ" → bot viết "Dạ em đổi chân váy dài 92cm cho chị nha." (phải là "giữ").
- Nguyên nhân:
  1. Bộ đọc luật không hiểu "92p" (hiểu "92 phân", "92") → báo AI "chiều dài: chưa chọn, xin chiều cao". AI vừa soạn câu xin chiều cao vừa dịch "92p" → "92cm"; hệ thống tính lại trạng thái (chiều dài = chosen 92cm) nhưng KHÔNG có bước bỏ câu xin chiều cao khi mục theo chiều cao đã chọn xong (bước bỏ câu xin chỉ chạy khi khách đã đưa số đo, mục 49).
  2. Trạng thái đúng (chosen 92cm) nhưng AI lỡ viết "đổi" vì câu hỏi liền trước có chữ "đổi".
- Đã sửa:
  - `lib/attributes.js` (`matchValues`): giá trị dạng số có đơn vị cm nhận thêm "92p" / "92 p" (chỉ khi số đúng bằng giá trị trong bảng; "10p nữa" không bị đọc thành 10cm).
  - `lib/bodyCross.js`: hàm mới `dropUnneededHeightAsks`; `app/api/webhook/route.js` gọi sau bước đối chiếu số đo: mọi mục theo chiều cao (kind height/pair) đã chosen/measured/proposed thì bỏ câu xin chiều cao (cân nặng vẫn giữ nếu chưa có). Log: "Bỏ câu xin chiều cao (mục theo chiều cao khách đã chọn xong)".
  - `lib/bodyChange.js`: `declinesChange` nhận thêm "vẫn lấy / vẫn giữ / cứ lấy"; hàm mới `fixKeepWording`: câu không phải câu hỏi, có chữ "đổi" và nhắc đúng giá trị CŨ khách giữ (không nhắc giá trị mới, không có chữ "sang") → "đổi" thành "giữ". `route.js` gọi trước khối chặn SĐT sai. Log: "Khách giữ nguyên lựa chọn mà AI viết "đổi" → sửa thành "giữ"".
- Test: `tests/phanAndKeep.test.mjs` (8 test, dùng đúng các câu thật). Khi bỏ câu xin chiều cao mà AI chưa nhắc chiều dài thì tin còn lại chỉ có câu xác nhận màu/size (không thêm nội dung mới); khi "92p" đọc đúng ngay từ đầu thì AI tự xác nhận đủ và xin SĐT/địa chỉ.

## 52. Khách gõ dính chữ bằng dấu chấm "Chiều.cao.1m60.nang.51..em.lay.size.M": bot xin lại chiều cao (07/12/2026)
- Hiện tượng: khách (gõ mọi tin kiểu "Vậy.co.tui.k.") trả lời lúc shop xin chiều cao cân nặng. Bot trả "Dạ chị cao 1m60 nặng 51kg thì mặc size M là vừa đẹp ạ" (đúng) nhưng sau đó vẫn có tin "Váy em có 3 chiều dài 75 -85 -95cm Chị cho em xin chiều cao để chọn chân váy phù hợp ạ?" (câu hỏi bồi chủ shop viết sẵn cho chiều dài váy; log có tin bot gửi lúc 21:45).
- Nguyên nhân (2 chỗ):
  1. Luật đọc số đo/thuộc tính không đọc được tin dính dấu chấm (log: "Chiều dài váy=missing") → AI soạn thêm tin xin chiều cao ngay lượt đó (bị bộ lọc "hỏi lại quá sớm" bỏ nhờ may), và tin bồi sau đó đọc lại bằng luật nên vẫn tưởng khách chưa đưa chiều cao.
  2. Hệ thống ĐÃ có cơ chế nhớ cách AI đọc (AI viết "khach_viet_lai" → lưu `messages.text_norm` → mọi luật, tin bồi, tạo đơn đọc bản đó). Lần này bản AI viết lại ("Chiều cao 1m60 nặng 51kg em lấy size M" = 9 chữ) bị `acceptRewrite` (`lib/customerRewrite.js`) loại vì đếm "chữ" theo khoảng trắng: tin gốc dính dấu chấm chỉ là 1 chữ → coi là "AI viết thêm cả đoạn" (giới hạn +4 chữ). Log lượt đó cũng không có dòng "AI dịch lại chính tả khách".
- Đã sửa:
  - `lib/customerRewrite.js`: `acceptRewrite` đếm theo từng cụm chữ/số (bỏ dấu câu) thay vì theo khoảng trắng; các kiểm tra chống bịa số / mất số giữ nguyên.
  - `lib/customerRewrite.js`: hàm mới `dotsToSpaces` (đổi dấu chấm giữa chữ-chữ / chữ-số / số-chữ thành dấu cách, chỉ khi tin có ≥3 chỗ dính; không đụng số thập phân "1.62m", giá "195.000đ", SĐT, email, link) và `ruleRows` dùng nó cho tin khách chưa có `text_norm` → tin bồi, tạo đơn và các lượt sau đọc được cả tin cũ đã lưu.
  - `app/api/webhook/route.js`: tin khách của lượt hiện tại (`attrCurrent`) cũng được đổi dấu chấm trước khi luật đọc → AI nhận trạng thái đúng ("chiều dài: đã có chiều cao 1m60") ngay từ đầu, không xin lại chiều cao.
  - Tin gốc trong kho dữ liệu và trang quản trị GIỮ NGUYÊN (chỉ luật đọc bản đã đổi).
- Test: `tests/dotJoined.test.mjs` (6 test, dùng đúng câu thật).
- Kiểm tra trên Vercel Logs: khách gõ dính dấu chấm thì thuộc tính phải ra "Chiều dài váy=measured" ngay lượt đầu (không còn "missing") và có dòng "AI dịch lại chính tả khách: … → …".

## 53. Khách trả lời "Gửi màu kem ạ" (chốt màu) mà bot gửi ảnh tổng hợp tất cả màu (08/12/2026)
- Hiện tượng: shop hỏi "Chị đã chọn được màu chân váy nào chưa ạ?", khách nhắn "Gửi màu kem ạ". AI hiểu đúng là chốt kem ("da em lấy màu kem cho chị nha" + xin SĐT/địa chỉ) nhưng bot còn gửi thêm ảnh tổng hợp 8 màu. Log: "Gửi ảnh tổng hợp mẫu mã cho khách: Gửi màu kem a".
- Nguyên nhân: `isCatalogQuestion` (`lib/products.js`) coi cụm "gui mau / xem mau / xin mau" là xin bảng màu, kể cả khi liền sau là tên 1 màu cụ thể ("gửi màu kem"). Luật theo từ khóa này chạy bất kể AI ghi nhãn gì.
- Đã sửa: "gửi / xem / xin màu" + tên màu cụ thể (trắng, đen, kem, vàng, xanh, hồng, đỏ, cam, tím, nâu, ghi, xám, bạc, nude, rêu) KHÔNG còn là xin bảng màu. "Gửi màu ạ", "gửi màu cho mình xem", "gửi bảng màu", "có mấy màu"... vẫn gửi ảnh tổng hợp như cũ.
- Test: `tests/catalogColor.test.mjs` (3 test).

## 54. Khách chốt "lấy XL" trong tin dài mà đơn ghi size L cũ (08/12/2026)
- Hiện tượng: khách "60kg mặc size mấy" (bot: size L, khách im lặng = đồng ý ngầm), rồi nhắn "Chị lấy 1xanh 1đen dài 75 cm lấy XL". AI xác nhận đúng "size XL" nhưng tin báo đơn ghi "size L" cho cả 2 váy; khách phải nhắn lại "Chị lấy XL".
- Nguyên nhân: `matchValues` (`lib/attributes.js`) chỉ nhận size chữ nhắn trơn ("XL", "M") khi tin ≤ 6 chữ hoặc shop vừa hỏi size; tin này dài hơn nên "XL" không được đọc, trạng thái vẫn là L (đồng ý ngầm trước đó). Bản AI đọc đơn (XL) bị coi là mâu thuẫn với luật (L) → `readOrder` (`lib/orderItems.js`) bỏ AI, dùng luật → size L.
- Đã sửa: size NHIỀU chữ (XL, 2XL, XXL, XS...) nhận cả khi nhắn trơn trong tin dài (không thể là viết tắt "mình"); size một chữ (S, M, L) trong tin dài vẫn chỉ nhận khi có chữ "size" hoặc tin ngắn.
- Kiểm tra bằng đúng ca: trước khi sửa `verdict: conflict` → đơn size L; sau khi sửa `verdict: ai_filled` → "1x XL 75cm Xanh + 1x XL 75cm Đen".
- Test: `tests/bareXl.test.mjs` (3 test).
- Lưu ý (chưa sửa): luật chưa đọc "1xanh", "1đen" (số lượng dính liền tên màu) nên trạng thái màu vẫn "missing"; đơn đúng màu là nhờ bản đọc của AI.

## 55. Khách cao 1m49 mà bot tư vấn dài 85cm (bảng ghi 75cm: 1m40–1m50) (08/12/2026)
- Hiện tượng: khách "Cao 1m49 nặng 48k ..." → bot "chị cao 1m49 nặng 48kg thì mặc size M và lấy váy dài 85cm là vừa đẹp ạ" (size M đúng, chiều dài sai); khách hỏi lại "85 có dài quá kg".
- Nguyên nhân: size theo cân nặng đã có bước hệ thống tự tính + sửa AI từ 25/11 (`lib/sizeByWeight.js`) nhưng chiều dài theo chiều cao chưa có bước tương đương, AI tự đọc ô "Cách chọn" rồi so số nên nhầm ở sát mốc 1m50.
- Đã sửa: file mới `lib/lengthByHeight.js` (cùng cách với size): đọc bảng chiều cao → chiều dài bằng `heightRanges` có sẵn; (1) `lengthAdviceNote` dặn thẳng AI "khách cao 1m49 → Chiều dài váy = 75cm (khoảng 1m40–1m50)"; (2) `fixLengthInMessages` sửa câu AI nói ĐÚNG MỘT chiều dài khác bảng. Nối trong `route.js` cạnh bước size (cả đường viết lại tin). Log: "---- Chiều dài theo bảng chiều cao: 149cm → Chiều dài váy=75cm", "Sửa chiều dài AI nói sai theo bảng chiều cao: 85cm → 75cm".
- Không sửa khi: khách đã chọn chiều dài; khách tự nhắc một chiều dài trong lượt (kể cả nhắn trơn "85 có dài quá kg"); khách đang nói chuyện dài/ngắn/đổi ("dài hơn có không"); câu có dấu ?; câu liệt kê nhiều chiều dài ("75 -85 -92cm"); số không có đơn vị cm.
- Mốc kiểm tra: 1m45/1m49/1m50 → 75cm; 1m51/1m57/1m62/1m64 → 85cm; 1m65/1m70 → 92cm.
- Test: `tests/lengthByHeight.test.mjs` (7 test).
- Toàn bộ test (đã `npm ci`): 737 đạt, 17 lỗi có sẵn giống hệt bản gốc upload (718 test, 701 đạt, 17 lỗi): các test khóa key/model Gemini và `aiRecognized` (khach_da_cho). Khi chưa cài thư viện (thiếu `@vercel/blob`) thì có thêm vài test không chạy được, không liên quan.

## 56. Luật mới: mục luật chỉ ghi "chọn ngầm" mà AI đọc khác → theo AI (yêu cầu chủ shop 09/12/2026) + nhận màu dính số lượng
- Yêu cầu: ca mục 54 (shop tư vấn size L, khách nhắn tiếp không phản đối, rồi "…lấy XL"): "AI đọc mà khách không phản bác thì coi như AI đúng và lấy theo AI".
- Cách hoạt động trước đây: `readOrder` (`lib/orderItems.js`) so bản AI đọc đơn với bản luật; khác nhau → `conflict` → luật thắng (size L ngầm).
- Đã sửa:
  - `lib/attributes.js`: `status.list[i].by` cho biết mục đã chọn theo cách nào ("accepted" = chọn ngầm: shop tư vấn size/chiều dài, khách nhắn tiếp không phản đối; "customer" = khách tự nói; "confirmed" = khách đồng ý rõ).
  - `lib/orderItems.js`: hàm `aiBeatsImplicit`. Khi mâu thuẫn mà MỌI chỗ khác biệt đều ở mục "chọn ngầm" → `ai_filled`, dùng bản AI (ghi chú: "luật chỉ ghi chọn ngầm (khách không nói) → theo AI vì khách không phản đối"). Điều kiện chặt: (1) giá trị AI khác phải có chữ của KHÁCH làm căn cứ (không tính lời shop) — AI tự bịa vẫn bị loại `ai_invalid`; (2) các mục còn lại luật đã đọc thì AI phải bao trùm; (3) AI không được ghi ít món/số lượng hơn luật; (4) mục "chọn ngầm" mà AI bỏ trống thì giữ như cũ.
  - Mục khách TỰ NÓI rõ ("size L") mà AI ghi khác → vẫn là mâu thuẫn, theo luật như cũ (khách đã gõ rõ thì luật đúng).
  - `lib/attributes.js` (`matchValues`): số lượng 1 chữ số dính liền tên màu ("1xanh 1đen", "2den 1trang") được nhận, kèm số lượng (trước đây luật đọc màu = missing và bản AI bị loại vì "khách không hề nhắc Đen"). Số 2 chữ số dính liền ("12xanh") không tính.
- Test: `tests/aiBeatsImplicit.test.mjs` (7 test) và 1 test thêm trong `tests/bareXl.test.mjs`.
- Toàn bộ test: 762 test, 745 đạt, 17 lỗi có sẵn giống hệt bản gốc upload.

## 57. Số nhà "190/11" bị đọc là chiều cao 1m90 → bot hỏi đổi chiều dài 75cm sang 92cm (09/12/2026)
- Hiện tượng (khách Huỳnh Túy Loan, đơn #506): khách đã chốt size S, dài 75cm, 2 váy (trắng + đen). Khi gửi địa chỉ "190/11 Phan Văn Trị P 12 Q Bình Thạnh TpHCM .NAY là Phường Bình Thạnh .0909982494", bot trả lời "chị cao 1m90 thì dài 92cm hợp với chị ạ... chị có muốn đổi từ dài 75cm sang dài 92cm không ạ?"; đơn bị gắn cảnh báo "Cần xác minh: chiều dài váy 75cm/92cm"; chủ shop phải nhắn tay "dạ em nhắn nhầm ạ".
- Log: "Khách nói lại số đo, khác lựa chọn đã chốt => hệ thống bơi lại + hỏi đổi: Chiều dài váy: 75cm→92cm" và "Chiều dài váy=confirm(92cm)".
- Nguyên nhân: `HEIGHT_TEXT_RE` (`lib/replyDedupe.js`) có nhánh đọc kiểu cao/nặng "165/55" (3 chữ số 130–199, dấu / hoặc -, rồi số 2–3 chữ số). Số nhà "190/11" khớp nhánh này → 190cm. `heightsIn` (`lib/bodyRules.js`) → `bodyRestated` → `evalBodyChange` (`lib/bodyChange.js`) coi là khách nói lại số đo.
- Đã sửa:
  - `lib/replyDedupe.js`: nhánh "/" chỉ nhận khi số sau dấu / là cân nặng hợp lý (30–160) và KHÔNG theo sau là chữ địa chỉ (đường, phố, phường, quận, ngõ, hẻm, xã, huyện, tp, p, q). "190/11", "150/22", "160/9" không còn khớp.
  - `lib/bodyRules.js` (`heightsIn`): tin có dấu hiệu địa chỉ/SĐT (đường, phường, quận, ngõ, hẻm, tp/tphcm, P12/Q1, SĐT 10 số, "địa chỉ"...) thì số trần kiểu "175/55 Phan Văn Trị" là số nhà, bỏ qua. Số đo có đơn vị ("1m65", "165cm", "cao 165") trong tin địa chỉ vẫn đọc bình thường.
- Test: `tests/addressNotHeight.test.mjs` (4 test: đúng câu thật, các kiểu số nhà khác, "165/55" / "160/50 mặc size gì" / "155-48" vẫn đọc đúng, `HEIGHT_TEXT_RE`).
- Toàn bộ test: 766 test, 749 đạt, 17 lỗi có sẵn giống hệt trước đó (khóa key/model Gemini và `aiRecognized`).
- Hạn chế: số nhà trần 3 chữ số + cân nặng thật (vd "190/55" không kèm chữ địa chỉ nào) vẫn có thể bị đọc là cao/nặng; hiếm gặp vì tin địa chỉ gần như luôn có tên đường/phường/SĐT.

## 58. "Sz 2XL: 1 váy xanh 1 váy đen" mà bảng đơn mất size và chiều dài (11/12/2026)
- Hiện tượng: khách gửi địa chỉ + "Sz 2XL :1 váy xanh 1 váy đen" → đơn chỉ ghi "Màu xanh, SL:1 / Màu đen, SL:1"; khách phải nhắn lại "Sz 2XL shop ơi" (lúc đó bot đã tự tắt sau chốt đơn, đúng cài đặt).
- Nguyên nhân: đơn nhiều món được tách từ chữ "1 váy"; size đứng trước (và chiều dài shop tư vấn) không thuộc món nào, mà bảng đơn nhiều món chỉ in giá trị của từng món.
- Đã sửa:
  - `lib/attributes.js` (`summaryDetail` → `itemLines`): mục không món nào ghi mà khách đã chốt đúng một giá trị → gắn vào mọi dòng. Không ghi vào danh sách lưu (`itemsRaw`) nên khách đổi sau đó không bị giá trị cũ đè.
  - `lib/orderItems.js` (`readOrder`): gắn giá trị dùng chung vào cả hai bên trước khi so, AI ghi lại size ở từng món không còn bị coi là mâu thuẫn.
- Không đoán: khách nói 2 size mà không rõ váy nào → đơn không ghi size.
- Test: `tests/sharedSizeItems.test.mjs` (5 test). Toàn bộ: 771 test, 754 đạt, 17 lỗi có sẵn như trước.

## 59. Khách lấy màu kem mà bảng đơn ghi màu đen (11/12/2026)
- Hiện tượng: khách chọn kem, hỏi phối áo màu gì; bot trả lời "phối cùng áo... màu trắng, đen... đều rất đẹp" → khi khách gửi SĐT, đơn ghi "Màu đen".
- Nguyên nhân: câu phối đồ bị đọc thành shop khuyên lấy váy đen, tin có SĐT được coi là đồng ý và ghi đè màu khách đã chọn.
- Đã sửa (`lib/attributes.js`, `PAIRING_RE`): câu shop tư vấn phối đồ không được tính là gợi ý màu.
- Chủ shop chọn chỉ sửa ý này; KHÔNG đổi quy tắc "tin có SĐT = đồng ý gợi ý của shop". Câu khen màu đồ mặc kèm không có chữ phối/mặc với (vd "áo màu đen nhìn rất hợp") vẫn có thể ghi đè.
- Test: `tests/pairingAdvice.test.mjs` (3 test). Toàn bộ: 774 test, 757 đạt, 17 lỗi có sẵn như trước.

## 60. Váy trắng ghi thành kem, "75cm chưa có", hỏi cân nặng 2 lần (13/12/2026)
- Màu: khách nhắn "Lấy 1 váy trắng nhé 180k miễn ship đúng ko" → đuôi "đúng ko" bị coi là câu hỏi nên màu trắng không được ghi, chữ "Ok" sau đó nhận luôn màu kem shop từng gợi ý. Sửa (`lib/attributes.js`): tin có chữ lấy/chốt/đặt/mua và chỉ kết thúc bằng "đúng ko / phải ko" thì tính là khách đã chọn. Câu hỏi thật ("có váy trắng không?", "màu trắng ok ko") vẫn là câu hỏi.
- "Dạ 75cm thì bên shop chưa có ạ, gần nhất là 85cm": là câu mẫu trong code dành cho số khách nói không có bán (70cm → 75cm), bị dùng nhầm cho trường hợp khách đã chọn 75cm nhưng theo số đo hợp 85cm. Sửa (`buildConfirmAsk`): trường hợp này hỏi "Chị có muốn đổi từ 75cm sang 85cm không ạ?".
- Quy tắc mới của chủ shop: shop hỏi đổi theo số đo mà khách không trả lời (nói chuyện khác, gửi SĐT/địa chỉ, "thích mặc vừa ko thích dài"...) → theo bảng thuộc tính. Khách nói rõ không đổi / nêu giá trị khác thì theo khách; khách hỏi câu khác thì vẫn chờ. Test cũ trong `tests/bodyChange.test.mjs` (vẫn chờ khi khách gửi SĐT) đã đổi theo quy tắc này.
- Hỏi cân nặng 2 lần: AI đã tự hỏi cân nặng, hệ thống lại nối thêm câu hỏi giống hệt sau khi khách đưa SĐT + địa chỉ. Sửa (`messagesAskAttr` + `app/api/webhook/route.js`): AI đã hỏi đúng mục đó rồi thì không nối thêm.
- Test: `tests/colorLengthDupAsk.test.mjs` (9 test). Toàn bộ: 783 test, 766 đạt, 17 lỗi có sẵn như trước.

## 61. Khách chốt 1 váy mà đơn báo SL:2, 360k vì số nhà "7/2c" (13/12/2026)
- Hiện tượng (khách Hồng Vân): khách nhắn "1 váy màu kem size L", sau đó gửi địa chỉ "7/2c đường Hòa Bình khóm 9 phường Bạc Liêu tỉnh Cà Mau 0823958670" → tin lên đơn ghi "SL:2", "Tổng tiền: 360k (freeship)" (giá 2 váy). Chủ shop phải nhắn tay báo lại đơn 1 váy 195k.
- Log: "Bảng giá mặc cả: {soLuong:2, thapNhatDaBao:360000...}" rồi "Đọc đơn [conflict] AI đọc ít hơn luật" — AI đọc đúng 1 váy nhưng luật đọc 2 nên theo luật.
- Nguyên nhân: `detectQty` (`lib/priceLadder.js`) có nhánh `re5` đọc "2c" = 2 cái (cho kiểu khách gõ "đen 2c", "1c trắng 1c cam"). Số nhà "7/2c" bị khớp "2c" → 2 cái, và hàm lấy lần nhắc CUỐI nên đè lên "1 váy" khách nói trước đó.
- Đã sửa (`lib/priceLadder.js`, `detectQty`):
  - `re5` không nhận khi ngay trước số có dấu "/" hoặc "-" (7/2c, 12/3c, 45-3c).
  - Không nhận khi ngay trước là chữ địa chỉ: số, hẻm, ngõ, ngách, nhà, lô, tổ, khu, tòa, đường, phố, phòng, căn hộ, kdc, khóm, ấp, thôn, xóm ("hẻm 2c", "số 5c").
  - "đen 2c", "kem 2c", "1c trắng 1c cam" vẫn đọc đúng.
- Test: `tests/addressNotQty.test.mjs` (4 test, gồm đúng câu thật). Toàn bộ: 728 test, 707 đạt, 21 lỗi có sẵn — giống hệt danh sách lỗi của bản gốc upload (khóa/model Gemini, aiRecognized...), không có lỗi mới.
- Hạn chế: số nhà kiểu "5c" đứng sau chữ lạ không nằm trong danh sách trên (vd "Lê Lợi 5c") vẫn có thể bị đọc là 5 cái; nếu gặp thì thêm chữ đó vào danh sách.

## 62. Cổng "số trong tin có SĐT / địa chỉ" + lớp AI soát (13/12/2026)
- Chủ shop hỏi: có cách nào nhận diện số nhà để không lẫn với số lượng / chiều dài; rồi chọn hướng "luật chữ + AI soát xem tin còn thông tin khác không".
- Vì sao làm: số nhà bị đọc nhầm đã lặp nhiều lần ("sn 294" → giá 294k; "190/11" → cao 1m90; "7/2c" → 2 cái, mục #61), mỗi lần vá riêng một chỗ.
- Đã làm:
  - `lib/houseNumber.js` (mới, không import gì): nhận số nhà ("7/2c", "190/11", "sn 85", "hẻm 2c", "92" dính trước "đường"). Dùng chung cho 2 nơi dưới.
  - `lib/contactScrub.js` (mới):
    - LỚP 1 (luật chữ, không tốn AI) `numberTextOf(text)`: tin có SĐT/địa chỉ → bỏ SĐT + địa chỉ + số nhà rồi mới đọc số. Tin thường → nguyên văn (không đổi hành vi cũ). Đã gắn vào `detectQty` (`lib/priceLadder.js`) nên MỌI nơi đọc số lượng được bảo vệ (báo giá, tin lên đơn, đọc đơn, nhắc khách...), kể cả tin cũ trong lịch sử chat.
    - LỚP 2 (AI soát) `numberTextsOf` / `otherInfoOf`: chỉ gọi với tin có SĐT/địa chỉ mà sau lớp 1 VẪN CÒN chữ số (vd "Lê Lợi 5c Q1 HCM 0909..."). AI phải TRÍCH NGUYÊN VĂN phần thông tin đơn hàng (số lượng, màu, size, dài, cao/nặng, giá); hệ thống kiểm từng đoạn có thật trong tin (bịa → bỏ; toàn bịa → không tin AI). Số lượng/giá chỉ đọc từ các đoạn đó. Tối đa 3 lần gọi AI mỗi lượt, flash-lite, ngân sách 3,5 giây. AI lỗi/hết giờ/hết quota/không có key → tự quay về lớp 1.
    - Tắt lớp AI: biến môi trường `CONTACT_SCRUB_AI=off` (lớp luật chữ vẫn chạy). Log: "---- AI soát tin có SĐT/địa chỉ: ...".
  - `app/api/webhook/route.js`: `attrCurrentNum` (tin khách lượt này đã lọc) dùng ở 4 chỗ đọc số lượng/giá: `computePriceContext` (2 lần), `minQty`, `qtyHintNow`.
  - `lib/attributes.js`: `contactResidual(text, { dropHouseNo })`. Lỗi phát hiện khi kiểm tra lớp thuộc tính: "92 đường Hòa Bình phường 3 Cà Mau 0912..." bị ghi dài 92cm, "sn 85 thôn 3 xã Tân Lập 0912..." bị ghi dài 85cm (số nhà còn sót sau khi cắt địa chỉ rồi bị đọc "chữ trơn"). Mục shop KHÔNG vừa hỏi giờ đọc bản đã bỏ số nhà; mục shop vừa hỏi (khách trả lời trơn "85, số 5 ngõ 3...") giữ cách cũ.
- Test: `tests/contactScrub.test.mjs` (13 test, gồm toàn tuyến cuộc chat khách Hồng Vân với AI giả), `tests/addressNotLength.test.mjs` (4 test; trên bản gốc 2 test hỏng đúng lỗi cũ). Toàn bộ: 745 test, 724 đạt, 21 lỗi có sẵn — cùng danh sách tên với bản gốc upload (so theo tên), không có lỗi mới.
- Chưa kiểm với Gemini thật (môi trường thử không có khóa): prompt AI và cách AI trả JSON cần chạy thử trên Vercel; nếu log cho thấy AI trả lạ thì hệ thống tự dùng luật chữ.
- Hạn chế: số nhà trơ trọi không kèm chữ địa chỉ và không có AI (hết quota) vẫn có thể lọt, vd "Lê Lợi 5c Q1" chỉ lớp AI mới bắt được. Chiều cao (`heightsIn`) chưa nối vào cổng này vì sẽ tạo vòng import; đã có vá riêng từ mục #57.

## 64. Bot chèn thêm câu "Vậy em lên đơn..." và hai ý dính 1 tin cách dòng (15/12/2026)

- AI viết "em lên đơn ... giao trong 3-4 ngày" dạng khẳng định khi khách chưa đồng ý chiều dài → hệ thống chèn thêm câu xin chốt. Nay đổi chính câu AI thành câu hỏi (`lib/adviceConfirm.js`, `askWithinMessages`).
- Tin có dòng trống (do gộp khi khách nhắn liền nhiều tin) nay gửi thành nhiều tin Messenger (`lib/bubbles.js`). Lịch sử chat vẫn lưu 1 tin như cũ; câu mở đầu quảng cáo và bảng đơn không tách.

## 65. Hỏi chiều dài mà bot hỏi lại; size và chiều dài thành 2 tin (17/12/2026)
- Khách "Dai vay nhieu cm shop": AI chỉ xin lại chiều cao cân nặng. Nay hệ thống lấy số đo từ thuộc tính để trả lời, chưa xin lại (câu bồi lo sau).
- Tin tư vấn size + tin tư vấn chiều dài liền nhau → gộp 1 tin.
- File: lib/lengthReply.js (mới), app/api/webhook/route.js, tests/lengthReply.test.mjs.
## 66. Khách nói "kiểm hàng nếu ko đúng gửi lại" mà bot nhắc lại size + chiều dài (20/12/2026)
- Khách (1m55, 52kg, đã được tư vấn size M, dài 85cm): "Mình kiểm hàng nếu ko đúng là mình gửi lại nha". AI trả lời đúng chuyện kiểm hàng, nhưng hệ thống thêm 2 tin "Dạ chị nặng 52kg thì size M là vừa ạ" + "Dạ chị cao 1m55 thì chiều dài váy 85cm là vừa ạ".
- Nguyên nhân: luật nhận ra chuyện xem / kiểm / trả hàng (DELIVERY_TALK_RE) chỉ biết "kiểm tra hàng", không biết "kiểm hàng" và "gửi lại" → "ko đúng" bị đọc là khách TỪ CHỐI size / chiều dài → hai mục tụt về "measured" → bước KIỂM TRA CUỐI tự thêm lại câu tư vấn. AI thì đã hiểu đúng nhưng nhãn y_khach chưa được dùng cho việc này.
- Sửa 1 (luật): DELIVERY_TALK_RE hiểu thêm "kiểm hàng" và "nếu ko đúng / ko vừa / ko ưng ... (mình) gửi lại / trả lại / hoàn".
- Sửa 2 (AI quyết trước): nhãn y_khach có thêm "doi_tu_van" (khách không đồng ý / muốn đổi size, chiều dài, màu). AI ghi "khac" hoặc "xin_anh" mà luật chỉ thấy lời từ chối MỀM (ko đúng / ko vừa / ko hợp / ko ưng... — không có lấy / chọn / muốn / mua, đổi, dài hơn, thôi) trong tin LƯỢT NÀY → tin AI, giữ size / chiều dài đã tư vấn. Từ chối rõ vẫn theo luật. AI không ghi nhãn (lỗi, model dự phòng quên) → chạy như cũ.
- File: lib/attributes.js (DELIVERY_TALK_RE, softRefusalOnly, attributeStatus nhận opts.aiKeepsAdvice), lib/intentLabel.js (nhãn doi_tu_van, aiKeepsAdvice), lib/botPrompt.js (mô tả nhãn), app/api/webhook/route.js, tests/aiKeepsAdvice.test.mjs.
- Giới hạn: tin cũ trong lịch sử vẫn đọc bằng luật (chỉ tin lượt này được AI quyết trước); các câu nói kiểu "kiểm hàng / gửi lại" đã được luật 1 che.

## 67. Khách nói "chị hay mặc 2 xl" mà đơn vẫn size XL (21/12/2026)
- Khách lo XL chật, nhắn "Chị hay mặc 2 xl" ngay sau khi bot xin SĐT. AI trả lời size 2XL nhưng hệ thống vẫn ghi XL.
- Nguyên nhân: (1) sau câu xin SĐT, tin không có chữ size/lấy/đổi bị coi là tin liên hệ; (2) câu "em đổi sang size 2xl cho mình nhé" bị cắt vì "cho mình nhé" bị tưởng là câu hỏi lại; (3) "2 xl" bị đọc là XL; (4) "2xl" lặp 2 lần bị ghi cả 2XL và XL.
- Yêu cầu chủ shop: khách kể thói quen → bot HỎI LẠI "Dạ vậy em đổi sang size 2XL cho chị nhé?" rồi mới đổi. Đồng ý → 2XL; "không" / "giữ XL" → XL; không trả lời mà gửi SĐT/địa chỉ → 2XL; nói thẳng "đổi 2xl" / "lấy 2xl" → đổi luôn. Đổi xong bot báo lại.
- File: lib/habitSize.js (mới), lib/attributes.js, lib/bodyChange.js, lib/orderFacts.js, lib/replyDedupe.js, app/api/webhook/route.js, tests/habitSize.test.mjs.
- Kiểm tra: 867 test, 850 đạt, 17 lỗi có sẵn (giống bản gốc). Đã chạy giả lập đoạn chat với AI và cơ sở dữ liệu giả, bảng size giả định; chưa thử với Gemini thật.

## 68. Khách nhắn "85 ngắn em à" bị đọc thành khách trả giá 85k (22/12/2026)
- Khách chê chiều dài 85cm ngắn ("85 ngắn em à"), bot trả lời "Dạ 85k thì em chưa để được ạ, 1 cái em để chị 210k nha".
- Nguyên nhân: khi đọc số tiền, code bỏ dấu tiếng Việt nên "ngắn" thành "ngan" giống "ngàn" (nghìn) → "85 ngắn" = 85.000đ.
- Sửa (lib/priceLadder.js): chữ "ngắn / ngăn" CÓ dấu không bao giờ tính là tiền. Khách gõ không dấu "85 ngan em a" mà bot vừa nói "dài 85cm" thì cũng không tính là tiền.
- Test: tests/ngan.test.mjs. Chạy lại đúng đoạn chat: bản cũ ra câu 85k, bản mới không còn.

## 69. Khách nói "lưng 110" / "vòng 2 >90", chủ shop nhắn "cạp mặc đến tầm 100" và bot không gửi bảng size (22/12/2026)
- "Lưng 110cm" bị đọc thành chiều dài váy (bot trả lời "110cm em chưa có, 92cm gần nhất"). Nguyên nhân: danh sách số đo cơ thể chỉ có eo, bụng, mông, ngực.
- Chủ shop gõ tay "Cạp mặc đến tầm 100 ạ" bị đọc thành giá 100k đã thỏa thuận → đơn ghi "Tổng tiền: 100k". Nguyên nhân: số trần trong tin chủ shop được coi là giá.
- Khách hỏi "Shop có bảng size không?" → bot hứa "shop gửi chị xem trước ạ" nhưng không gửi ảnh, chủ shop phải gửi tay. Nguyên nhân: luật chặn ảnh chỉ nhận "xem bảng size", "xin ảnh bảng size".
- Sửa: lib/attributes.js (lưng, cạp + số, vòng 1/2/3 là vòng eo), lib/dealPrice.js (số sau cạp/lưng/eo/vòng 2 và "mặc được đến tầm N" không phải tiền), lib/priceLadder.js, lib/customerTurn.js, lib/botPrompt.js (dặn AI lưng/cạp/vòng 2 = vòng eo), lib/imageAsk.js + app/api/webhook/route.js (khách hỏi bảng size / có những size nào thì gửi ảnh chủ shop đặt tên "bảng size" trong kho ảnh).
- Test: tests/waistAndSizeChart.test.mjs. Chạy lại đúng đoạn chat: bản cũ không gửi ảnh, bản mới gửi ảnh bảng size.

## 70. Khách hỏi bảng size, bot nói gửi nhưng không có ảnh (26/12/2026)
- Log: "Không gửi lại 1 ảnh đã gửi cho khách: S3". Ảnh bảng size đã gửi trước đó nên bị luật chống gửi trùng bỏ mất, câu chữ thì vẫn gửi.
- Sửa: app/api/webhook/route.js — khách hỏi bảng size thì luôn gửi lại ảnh. Ảnh khác vẫn không gửi trùng.

## 71. Bot tự gửi lại bảng size khi khách chỉ nhắc tới (26/12/2026)
- Khách: "lấy size XL ... theo như bảng size e cho phía trên" → bot gửi lại ảnh (lộ ra sau mục 70).
- Sửa: lib/imageAsk.js (asksSizeChart) bỏ qua câu nhắc lại, trừ khi có kèm lời xin gửi. Test: tests/size-chart-ref.test.mjs.

## 72. "1m52,53 kg" không đọc được cân nặng, bot không hỏi màu (26/12/2026)
- Số dính sau dấu phẩy bị bỏ qua → câu AI xin cân nặng bị cắt, không còn câu hỏi màu.
- Sửa: lib/bodyRules.js, lib/replyDedupe.js đọc được kiểu này; lib/colorAsk.js thêm câu hỏi màu khi còn thiếu. Test: tests/comma-weight-color.test.mjs.

## 73. "1m52 ,53kg": sót cân nặng, tư vấn dài và size bị tách (26/12/2026)
- Đọc được cân nặng khi có dấu cách trước dấu phẩy (bổ sung mục 72).
- Câu tư vấn theo số đo được chèn trước câu hỏi màu để gộp được với câu chiều dài.
