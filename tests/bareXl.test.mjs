// Lỗi 08/12/2026 (ca thật): khách "60kg mặc size mấy" (bot nói L) rồi nhắn "Chị lấy 1xanh 1đen dài 75 cm lấy XL" (tin dài hơn 6 chữ)
// → "XL" không được nhận, đơn ghi size L cũ. Nay size nhiều chữ (XL, 2XL, XXL, XS) nhận cả khi nhắn trơn trong tin dài.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, matchValues } from "../lib/attributes.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên." },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "Khách tự chọn hoặc khách bảo tư vấn" },
  ],
};
const attrs = productAttributes(product);
const size = attrs[0];

test("'lấy XL' trong tin dài → nhận size XL", () => {
  assert.deepEqual(matchValues(size, "Chị lấy 1xanh 1đen dài 75 cm lấy XL"), ["XL"]);
  assert.deepEqual(matchValues(size, "Chị lấy 1xanh 1đen dài 75 cm lấy 2xl"), ["2XL"]);
});

test("size một chữ (S, M, L) trong tin dài vẫn KHÔNG nhận (dễ nhầm với chữ khác)", () => {
  assert.deepEqual(matchValues(size, "Chị lấy 1xanh 1đen dài 75 cm lấy L"), []);
  assert.deepEqual(matchValues(size, "Chị cho em hỏi váy này m thấy rẻ quá ạ nhé shop"), []);
  assert.deepEqual(matchValues(size, "Chị lấy 1xanh 1đen dài 75 cm lấy size L"), ["L"]); // có chữ size thì nhận như cũ
});

test("ca thật: 60kg bot nói L, khách chốt 'lấy XL' → trạng thái chuyển sang XL (không còn L)", () => {
  const hist = [
    B("Bên trên em có gửi bảng màu, không biết chị đã chọn được màu nào chưa ạ?"),
    C("60kg mặc size mấy"),
    B("dạ 60kg thì mình mặc size L ạ"),
    B("chị cho em xin chiều cao để em chọn chiều dài váy nha chị ạ"),
    C("Chị mua 2 cái 350k được kg"),
    B("dạ được chị, 2 cái shop lấy 350k freeship nha chị"),
  ];
  const before = attributeStatus(attrs, hist, ["Chị mua 2 cái 350k được kg"], "");
  void before;
  const st = attributeStatus(attrs, hist, ["Chị lấy 1xanh 1đen dài 75 cm lấy XL"], "");
  assert.equal(st.list[0].state, "chosen");
  assert.deepEqual(st.list[0].picked, ["XL"]);
  assert.deepEqual(st.list[1].picked, ["75cm"]);
});

test("số lượng dính liền tên màu '1xanh 1đen' / '2den 1trang' → đọc đúng màu và số lượng (trước đây trạng thái màu = missing)", () => {
  const color = attrs[2];
  assert.deepEqual(matchValues(color, "Chị lấy 1xanh 1đen dài 75 cm lấy XL"), ["Xanh", "Đen"]);
  const st = attributeStatus(attrs, [], ["2den 1trang"], "");
  assert.equal(st.list[2].state, "chosen");
  assert.deepEqual(st.list[2].qtys, { Trắng: 1, Đen: 2 });
  assert.deepEqual(matchValues(color, "ngõ 12xanh"), []); // số 2 chữ số dính liền không phải số lượng
});
