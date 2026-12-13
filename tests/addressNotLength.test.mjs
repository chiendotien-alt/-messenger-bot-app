// Lỗi 13/12/2026: số nhà dính trước chữ "đường/thôn/phường" bị đọc là CHIỀU DÀI váy
// ("92 đường Hòa Bình..." → dài 92cm; "sn 85 thôn 3..." → dài 85cm). Số nhà không phải chiều dài / size / số lượng.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";
import { stripHouseNumbers, stripTrailingHouseNo } from "../lib/houseNumber.js";

const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: từ 1m51 đến 1m64. 92cm: từ 1m65 trở lên." },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh", how: "Khách tự chọn" },
  ],
};
const attrs = productAttributes(product);
const B = (text) => ({ from: "bot", text });
const ASK_CONTACT = B("Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha.");
const state = (text, hist = [ASK_CONTACT]) => {
  const st = attributeStatus(attrs, hist, [text], "");
  return Object.fromEntries(st.list.map((x) => [x.attr.name, x.picked.join("+") || x.state]));
};

test("số nhà dính trước chữ địa chỉ KHÔNG phải chiều dài", () => {
  for (const t of [
    "92 đường Hòa Bình phường 3 Cà Mau 0912345678",
    "sn 85 thôn 3 xã Tân Lập 0912345678",
    "75 Nguyễn Trãi phường 5 quận 3 TpHCM 0912345678",
    "Hẻm 75 đường Hòa Bình 0912345678",
    "7/2c đường Hòa Bình khóm 9 phường Bạc Liêu tỉnh Cà Mau 0823958670",
  ]) {
    assert.equal(state(t)["Chiều dài váy"], "missing", t);
  }
});

test("khách vừa chọn vừa gửi địa chỉ: phần chọn vẫn đọc đúng", () => {
  assert.deepEqual(
    (({ Size, "Chiều dài váy": d, màu }) => ({ Size, d, màu }))(state("kem size L 92 đường Hòa Bình 0912345678")),
    { Size: "L", d: "missing", màu: "Kem" }
  );
  assert.equal(state("đen - 0972985918 - ngõ 75 Kim Mã")["màu"], "Đen");
  assert.equal(state("lấy dài 85 sn 92 thôn 3 xã Tân Lập 0912345678")["Chiều dài váy"], "85cm");
});

test("shop vừa hỏi chiều dài, khách trả lời trơn rồi gửi địa chỉ → vẫn nhận (hành vi cũ giữ nguyên)", () => {
  const hist = [B("Chị muốn chọn chiều dài váy nào ạ? 75cm, 85cm hay 92cm?")];
  assert.equal(state("85, số 5 ngõ 3 Láng Hạ Hà Nội 0912345678", hist)["Chiều dài váy"], "85cm");
});

test("houseNumber: stripHouseNumbers / stripTrailingHouseNo", () => {
  assert.equal(stripHouseNumbers("1 váy kem 7/2c"), "1 váy kem");
  assert.equal(stripHouseNumbers("1 váy sn 12 ngõ 5"), "1 váy"); // "sn 12" và "ngõ 5" đều là số nhà
  assert.equal(stripHouseNumbers("190/11"), "");
  assert.equal(stripTrailingHouseNo("kem size L 92 ").trim(), "kem size L");
  assert.equal(stripTrailingHouseNo("85, ").trim(), "85,"); // có dấu phẩy: không phải số nhà dính chữ địa chỉ
});
