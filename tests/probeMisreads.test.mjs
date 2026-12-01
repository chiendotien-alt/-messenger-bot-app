// Bộ câu khách hay nhắn để kiểm tra luật so chữ (hẹn để sau / từ chối / xin ảnh). Mỗi lần có câu bot hiểu sai thì thêm vào đây,
// để sửa câu mới không làm hỏng câu cũ. (Tạo 01/12/2026 sau các lỗi "hình như", "không còn quan tâm", "gửi riêng trắng đen")
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHesitation } from "../lib/hesitate.js";
import { analyzeDefer } from "../lib/laterStop.js";
import { photoAskLevel } from "../lib/imageAsk.js";

const isDefer = (t) => analyzeHesitation([t]).kind === "defer" || analyzeDefer([t]).defer;
const isDecline = (t) => analyzeHesitation([t]).kind === "decline";
const asksPhoto = (t) => photoAskLevel(t) !== "none";

const DEFER_YES = ["để chị xem lại nhé", "để mình hỏi chồng đã", "chị suy nghĩ thêm nha", "để em tham khảo thêm", "để chị cân nhắc", "chị còn phân vân", "để hôm nào có lương chị mua", "mai chị nhắn lại nhé", "chị tính sau nha", "để chị hỏi bạn chị đã", "để mai chị lấy", "để mai em gửi địa chỉ nhé shop giao"];
const DEFER_NO = ["gửi chị xem thử màu đen nhé", "cho chị xem lại ảnh mẫu trắng", "em gửi lại ảnh chị xem", "chị xem lại đơn giúp em nhé", "em tư vấn giúp chị xem nên lấy size nào", "chị xem hình rồi, màu đẹp, lấy 2 cái", "xem rồi, chị lấy màu kem", "chị xem video rồi thấy ok", "gửi ảnh thật chị xem với", "shop cho chị xem feedback khách mua nhé", "em ơi cho chị xem bảng size", "chị xem rồi lấy size M", "em gửi mã vận đơn để chị theo dõi", "chị đang xem, đợi chị xíu nhé", "E gửi riêng 2 váy trắng đen chị xem lại nhé"];
const DECLINE_YES = ["tôi không còn quan tâm", "thôi chị không mua nữa", "hết nhu cầu rồi em", "chị không cần nữa đâu", "em không mua đâu", "thôi nhé, chị không lấy", "mình không có nhu cầu", "thôi nha em không mua"];
const DECLINE_NO = ["không quan tâm màu gì cũng được", "chị không cần size M, lấy L", "không cần giao gấp đâu", "không lấy áo, chỉ lấy váy", "chưa cần mua gấp nhưng cho hỏi giá", "mình không mua cho mình, mua cho mẹ", "shop không còn size M hả", "chị không cần ship nhanh", "em không cần tư vấn thêm, chốt đơn nha"];
const PHOTO_YES = ["gửi ảnh váy đen", "cho xem hình thật", "có ảnh khách mặc ko", "xem màu kem", "gửi mình xem mẫu trắng", "em gửi mẫu đen chị xem", "có video ko e", "gửi clip đi", "chụp thêm hình váy trắng", "gửi hình bảng size", "chị muốn xem mặc lên người", "còn mẫu nào khác ko gửi chị xem", "e gửi ảnh thật chị xem nhé", "có hình thực tế không shop", "gửi hình thực tế đi em"];
const PHOTO_NO = ["màu kem hình như ngả vàng", "hình thức thanh toán thế nào", "anh chị shop ơi", "vải có nhăn không", "size M cho 50kg", "ship về Hà Nội mấy ngày", "chị lấy màu đen", "hình như váy hơi ngắn", "để chị xem lại", "xem giá bao nhiêu", "cho chị hỏi giá", "chị xem lại địa chỉ", "em gửi hàng về địa chỉ này nhé", "gửi sđt cho em nha", "tư vấn giúp chị xem mặc size nào vừa", "hình thức giao hàng là gì"];

test("hẹn để sau: nhận đúng", () => { for (const t of DEFER_YES) assert.equal(isDefer(t), true, t); });
test("KHÔNG phải hẹn để sau", () => { for (const t of DEFER_NO) assert.equal(isDefer(t), false, t); });
test("khách từ chối: nhận đúng", () => { for (const t of DECLINE_YES) assert.equal(isDecline(t), true, t); });
test("KHÔNG phải từ chối", () => { for (const t of DECLINE_NO) assert.equal(isDecline(t), false, t); });
test("xin ảnh: nhận đúng (kể cả 'hình thực tế')", () => { for (const t of PHOTO_YES) assert.equal(asksPhoto(t), true, t); });
test("KHÔNG phải xin ảnh (hình như, hình thức, gửi hàng, gửi SĐT, xem mặc size nào...)", () => { for (const t of PHOTO_NO) assert.equal(asksPhoto(t), false, t); });
