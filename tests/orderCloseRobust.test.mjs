// 05/12/2026: (1) chốt đơn xong bot KHÔNG tự tắt khi khách nhắn thêm đúng lúc giữa bảng đơn và câu chốt;
//             (2) khách nói "cao 1m55 nặng 45kg, size S vừa k" → bot gửi 2 tin nói cùng một ý (báo số đo của hệ thống + tin AI).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseDeliveryDays } from "../lib/orderContext.js";
import { bodyRestated, evalBodyChange, buildBodyChangeText, bodyReportRedundant } from "../lib/bodyChange.js";
import { productAttributes, attributeStatus, matchValues } from "../lib/attributes.js";

const src = fs.readFileSync(new URL("../app/api/webhook/route.js", import.meta.url), "utf8");

test("Webhook: câu chốt đi liền sau bảng đơn KHÔNG bị bỏ khi khách nhắn thêm (ngoại lệ của superseded)", () => {
  assert.match(src, /const isClosingLine = orderBlockSent && isOrderClosingMessage\(messages\[i\]\);/);
  assert.match(src, /if \(!isClosingLine && \(await superseded\(\)\)\)/);
});

test("Webhook: việc tắt bot là hàm riêng, được gọi cả khi vòng gửi tin thoát sớm và khi gửi xong", () => {
  assert.match(src, /const turnOffIfClosed = async \(\) => \{\s*if \(!closingSent \|\| settings\?\.offAfterOrder === false\) return;/);
  const calls = src.split("await turnOffIfClosed();").length - 1;
  assert.equal(calls, 2, "gọi ở chỗ thoát sớm và ở cuối vòng gửi");
  assert.match(src, /setConversationBotOff\(senderId, true\)/);
  // thoát sớm vì khách nhắn thêm: phải gọi turnOffIfClosed TRƯỚC return false
  const early = src.indexOf("Khách nhắn thêm ngay trước lúc gửi → dừng");
  const call = src.indexOf("await turnOffIfClosed();", early);
  const ret = src.indexOf("return false;", early);
  assert.ok(call > early && call < ret);
});

test("Webhook: tin của khách đến lúc bot vừa tự tắt → báo chủ shop (Telegram), không im lặng", () => {
  const at = src.indexOf("Bot vừa bị tắt cho khách này, bỏ qua:");
  assert.ok(at > 0);
  assert.match(src.slice(at, at + 500), /notifyBotOffMessage/);
});

test("Đọc thời gian giao hàng: cả kiểu 'nhận hàng 3-4 ngày' (câu không có chữ giao/ship) vẫn ra", () => {
  assert.deepEqual(parseDeliveryDays("Giao hàng 3-4 ngày"), { min: 3, max: 4 });
  assert.deepEqual(parseDeliveryDays("Ship COD toàn quốc. Thời gian nhận hàng khoảng 3 đến 4 ngày"), { min: 3, max: 4 });
  assert.deepEqual(parseDeliveryDays("Được kiểm tra hàng. Nhận hàng sau 3-4 ngày"), { min: 3, max: 4 });
  // số ngày đổi trả vẫn KHÔNG bị lấy
  assert.equal(parseDeliveryDays("Khi nhận hàng được kiểm tra. Đổi trả trong 7 ngày"), null);
  assert.equal(parseDeliveryDays("Nhận hàng xong đổi trả trong 7 ngày nếu lỗi"), null);
});

// ---- Tin báo số đo thừa ----
const SIZE_HOW = "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg";
const LEN_HOW = "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên.";
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem", how: "" },
    { name: "Size", values: "S, M, L, XL, 2XL", how: SIZE_HOW },
    { name: "Chiều dài", values: "75cm, 85cm, 92cm", how: LEN_HOW },
  ],
};
const attrs = productAttributes(product);

// Đúng ca khách: đã chọn size S, chưa chọn chiều dài; nói lại cao 1m55 nặng 45kg
const bcOf = () => {
  const list = [
    { state: "missing", picked: [] },
    { state: "chosen", picked: ["S"] },
    { state: "missing", picked: [] },
  ];
  return evalBodyChange({ attrs, list, restated: bodyRestated(["Mình cao 1m55 nặng 45kg"]) });
};

test("Ca thật: báo số đo (trùng size S) + tin AI đã nói size S theo số đo → câu báo của hệ thống là THỪA", () => {
  const bc = bcOf();
  assert.equal(bc.mode, "report");
  assert.match(buildBodyChangeText(bc, { kh: "chị" }), /size S/);
  const ai = ["Dạ chị cao 1m55 nặng 45kg mặc size S dài 85cm là vừa đẹp luôn ạ.", "Chị cho em xin số điện thoại nhận hàng để em lên đơn nha."];
  assert.equal(bodyReportRedundant(bc, { attrs, messages: ai, matchValues }), true);
});

test("Tin AI chưa nói giá trị theo số đo (chỉ xin SĐT) → vẫn giữ câu báo số đo", () => {
  const bc = bcOf();
  assert.equal(bodyReportRedundant(bc, { attrs, messages: ["Chị cho em xin số điện thoại nhận hàng nha."], matchValues }), false);
  assert.equal(bodyReportRedundant(bc, { attrs, messages: [], matchValues }), false);
});

test("Tin AI nói size KHÁC giá trị theo số đo → không coi là đã nói, vẫn giữ câu báo", () => {
  const bc = bcOf();
  assert.equal(bodyReportRedundant(bc, { attrs, messages: ["Dạ chị mặc size M là vừa ạ."], matchValues }), false);
});

test("Webhook: câu báo số đo chỉ ghép khi KHÔNG thừa", () => {
  assert.match(src, /bodyReportRedundant\(attrNow\.bodyChange, \{ attrs, messages, matchValues \}\)/);
});
