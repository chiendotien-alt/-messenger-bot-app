// Lỗi 29/11/2026: khách nhắn "M 40" (M = mình, 40kg?) → hệ thống đọc là size M và không nhận 40 là số đo → bot không báo size S.
// Chủ shop muốn: M40 mơ hồ thì HỎI LẠI "M40 là mình cao 1m40 hay nặng 40kg vậy ạ?".
import test from "node:test";
import assert from "node:assert/strict";
import { maskPronounM, ambiguousMNumber, mNumberClarifyAsk } from "../lib/mNumber.js";
import { productAttributes, attributeStatus } from "../lib/attributes.js";

const B = (text) => ({ from: "bot", text });
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên." },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "Khách tự chọn hoặc khách bảo tư vấn" },
  ],
};
const attrs = productAttributes(product);
const ask = B("Chị cho em xin chiều cao cân nặng để em chọn váy nha?");
const sizeOf = (t) => attributeStatus(attrs, [ask], [t], "").list[0];

test("LỖI THẬT: 'M 40', 'M sợ to ý', 'M cao 1m50 nặng 48' KHÔNG còn bị đọc là size M", () => {
  for (const t of ["M 40", "m40", "M sợ to ý", "M cao 1m50 nặng 48", "M eo 100 bạn ơi", "M nặng 48kg"]) {
    assert.notEqual(sizeOf(t).state, "chosen", t);
  }
});

test("M 48kg → cân nặng 48kg, size đo theo bảng (chưa tự chọn)", () => {
  const s = sizeOf("m 48kg");
  assert.equal(s.state, "measured");
});

test("khách THẬT SỰ nói size M thì vẫn nhận: 'size M', 'M', 'sz m', 'lấy M', 'size M 48kg'", () => {
  for (const t of ["size M", "M", "sz m", "Lấy M nha", "size M 48kg"]) {
    const s = sizeOf(t);
    assert.equal(s.state, "chosen", t);
    assert.deepEqual(s.picked, ["M"], t);
  }
});

test("maskPronounM chỉ che chữ m là 'mình'", () => {
  assert.equal(maskPronounM("M 40"), "_ 40");
  assert.equal(maskPronounM("Chị cao 1m50"), "Chị cao 1m50"); // m trong 1m50 là mét
  assert.equal(maskPronounM("size M 40kg"), "size M 40kg");
  assert.equal(maskPronounM("M sợ to ý"), "_ sợ to ý");
  assert.equal(maskPronounM("Đổi cho m sz 76kg"), "Đổi cho m sz 76kg"); // m + sz: để luật khác xử lý, không đoán
});

test("tin chỉ có 'M' + số không đơn vị (30–99) là mơ hồ cao 1m hay nặng kg → hỏi lại", () => {
  assert.deepEqual(ambiguousMNumber("M 40"), { raw: "M 40", n: 40 });
  assert.deepEqual(ambiguousMNumber("m40"), { raw: "M40", n: 40 });
  assert.deepEqual(ambiguousMNumber("M 48 ạ"), { raw: "M 48", n: 48 });
  for (const t of ["M 40kg", "M cao 1m40", "M 155", "M 20", "size M", "Lấy M 40", "40"]) assert.equal(ambiguousMNumber(t), null, t);
});

test("câu hỏi lại đúng ý chủ shop: 'M40 là mình cao 1m40 hay nặng 40kg vậy ạ?'", () => {
  const a = ambiguousMNumber("m40");
  assert.equal(mNumberClarifyAsk({ ...a, kh: "chị", tu: "em" }), "Dạ chị cho em hỏi M40 là chị cao 1m40 hay nặng 40kg vậy ạ?");
  assert.match(mNumberClarifyAsk({ ...a, neutral: true }), /^Cho shop hỏi M40 là mình cao 1m40 hay nặng 40kg/);
});
