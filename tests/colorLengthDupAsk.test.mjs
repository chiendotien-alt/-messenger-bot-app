// Lỗi 13/12/2026: (1) "Lấy 1 váy trắng nhé ... đúng ko" bị coi là câu hỏi → đơn ghi màu kem; (2) hỏi đổi 75→85 dùng nhầm câu "75cm bên shop chưa có";
// (3) shop hỏi đổi mà khách không ý kiến gì → theo bảng thuộc tính; (4) AI đã hỏi cân nặng, hệ thống nối thêm câu hỏi y hệt.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, nextAttrToAsk, buildAttrAsk, messagesAskAttr } from "../lib/attributes.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const attrs = productAttributes({
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên." },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng", how: "Khách tự chọn" },
  ],
});
const [SIZE, LEN, COLOR] = [0, 1, 2];

// ---- (1) màu
const afterKem = [B("chị lấy màu kem nhé")];
test("ca thật: 'Lấy 1 váy trắng nhé ... đúng ko' → màu trắng, 'Ok' sau đó không đổi thành kem", () => {
  const h = [...afterKem, C("Lấy 1 váy trắng nhé 180k miễn ship đúng ko"), B("dạ đúng rồi chị, 1 váy trắng giá 180k miễn ship nha"), B("Dạ em lấy size M dài 85cm cho chị ạ.")];
  assert.deepEqual(attributeStatus(attrs, h, ["Ok"], "").list[COLOR].picked, ["Trắng"]);
});
test("câu hỏi thật vẫn là câu hỏi (không chọn)", () => {
  assert.notDeepEqual(attributeStatus(attrs, [], ["Có váy trắng không ạ?"], "").list[COLOR].picked, ["Trắng"]);
  assert.notDeepEqual(attributeStatus(attrs, [], ["màu trắng ok ko"], "").list[COLOR].picked, ["Trắng"]);
});

// ---- (2)(3) hỏi đổi 75 → 85
const base = [
  C("cho mình váy xanh dài 75cm"), B("Dạ em xin cân nặng chiều cao để chọn size váy ạ?"), C("53kg, 1,52"),
  B("Dạ chị cao 1m52 thì dài 85cm hợp với chị ạ. Chị đang chọn 75cm. Chị có muốn đổi từ dài 75cm sang dài 85cm không ạ?"),
];
const phone = "Dung My - 0919192569 100 nguyễn trung trực phường vĩnh bảo rạch giá Kiên Giang";
const lenOf = (...cust) => attributeStatus(attrs, [...base, ...cust.slice(0, -1).flatMap((t) => [C(t)])], [cust[cust.length - 1]], "").list[LEN];

test("khách gửi SĐT/địa chỉ mà không trả lời câu đổi → theo bảng 85cm", () => {
  const x = lenOf(phone);
  assert.equal(x.state, "chosen");
  assert.deepEqual(x.picked, ["85cm"]);
});
test("khách nói 'thích mặc vừa, ko thích dài' (không nêu số) → theo bảng 85cm", () => {
  assert.deepEqual(lenOf("Chị thích mặc vừa, ko thích dài").picked, ["85cm"]);
});
test("khách nói rõ không đổi / nêu 75 → giữ 75cm", () => {
  assert.deepEqual(lenOf("không đổi, giữ nguyên nha").picked, ["75cm"]);
  assert.deepEqual(lenOf("lấy dài 75cm thôi nhé").picked, ["75cm"]);
});
test("khách hỏi chuyện khác (câu hỏi) → vẫn chờ trả lời, chưa tự chốt", () => {
  assert.equal(lenOf("váy này có dày không ạ?").state, "confirm");
});
test("câu hỏi đổi là câu đổi, không còn 'bên shop chưa có'", () => {
  const st = attributeStatus(attrs, base, ["ok chờ chút"], "");
  const pending = attributeStatus(attrs, base, ["váy này có dày không ạ?"], "");
  const ask = buildAttrAsk(nextAttrToAsk(pending), pending, { pronounText: "chị em", avoid: [] });
  assert.match(ask, /có muốn đổi từ 75cm sang 85cm không/);
  assert.doesNotMatch(ask, /chưa có/);
  assert.ok(st); // trạng thái vẫn tính được
});
test("số khách nói thật sự không có bán vẫn dùng câu cũ", () => {
  const st = attributeStatus(attrs, [B("Chị lấy chiều dài nào ạ?")], ["dài 70cm nhé"], "");
  const ask = buildAttrAsk(nextAttrToAsk(st), st, { pronounText: "chị em", avoid: [] });
  assert.match(ask, /70cm.*chưa có/);
});

// ---- (4) hỏi cân nặng 2 lần
test("AI đã hỏi cân nặng rồi thì không nối thêm câu hỏi; AI chưa hỏi thì vẫn nối", () => {
  const st = attributeStatus(attrs, [B("Váy có 3 chiều dài ạ. Chị cho em xin chiều cao và cân nặng nhé?")], ["C 1 cai 85cm màu kem đến 66 Đinh Tiên Hoàng, Bảo Lộc 0988427093 cho kiểm hàng nhé sốp"], "");
  const next = nextAttrToAsk(st);
  assert.equal(next.attr.name, "Size");
  assert.equal(messagesAskAttr(st, ["dạ em nhận được địa chỉ rồi ạ", "Chị cho em xin cân nặng để em chọn size váy cho chị nhé?"], next), true);
  assert.equal(messagesAskAttr(st, ["dạ em nhận được địa chỉ và số điện thoại rồi ạ, chị được kiểm hàng trước khi thanh toán nha"], next), false);
});
