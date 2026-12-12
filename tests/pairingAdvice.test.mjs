// Lỗi 11/12/2026 (ca thật): khách lấy màu kem, hỏi phối áo màu gì; bot trả lời "...áo màu trắng, đen... đều rất đẹp" → đơn ghi Màu đen.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const attrs = productAttributes({
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng", how: "Khách tự chọn" },
  ],
});
const color = (history, last) => attributeStatus(attrs, history, [last], "").list[1];
const phone = "0912345678 thôn Đông, Sóc Sơn, Hà Nội";

test("ca thật: tư vấn phối áo trắng, đen → váy vẫn màu kem", () => {
  const x = color([
    C("Cho mhk 1cái màu kem"), B("Dạ em lấy chân váy màu kem cho chị nha."),
    C("Cho mnk hỏi váy màu kem thì phối với áo màu ji"),
    B("Dạ chân váy màu kem rất dễ phối đồ ạ."),
    B("Chị có thể phối cùng áo sơ mi hoặc áo kiểu màu trắng, đen hoặc các tông màu sáng đều rất đẹp ạ."),
    C("Mnk nặng 48 kg"), B("Dạ chị nặng 48kg thì mình mặc size M ạ."),
  ], phone);
  assert.deepEqual(x.picked, ["Kem"]);
});

test("chưa chọn màu mà shop chỉ tư vấn phối đồ → không tự ghi màu", () => {
  const x = color([B("Váy này mặc với áo màu đen là đẹp lắm ạ.")], phone);
  assert.equal(x.state, "missing");
});

test("shop khuyên màu váy bình thường, khách ok → vẫn nhận", () => {
  assert.deepEqual(color([B("Màu đen chị mặc cũng đẹp, chị lấy màu đen nha.")], "ok em").picked, ["Đen"]);
});
