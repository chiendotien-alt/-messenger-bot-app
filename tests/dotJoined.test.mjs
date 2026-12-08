// Lỗi 07/12/2026 (ca thật): khách gõ dính chữ bằng dấu chấm "Chiều.cao.1m60.nang.51..em.lay.size.M".
// 1) luật không đọc được → xin lại chiều cao; 2) bản AI viết lại đúng bị loại vì tin gốc chỉ có "1 chữ" → text_norm không lưu → tin bồi hỏi lại chiều cao.
import test from "node:test";
import assert from "node:assert/strict";
import { dotsToSpaces, acceptRewrite, ruleRows } from "../lib/customerRewrite.js";
import { productAttributes, attributeStatus } from "../lib/attributes.js";

const RAW = "Chiều.cao.1m60.nang.51..em.lay.size.M";
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
};
const attrs = productAttributes(product);

test("dotsToSpaces: đổi dấu chấm dính chữ thành dấu cách khi có ≥3 chỗ dính", () => {
  assert.equal(dotsToSpaces(RAW), "Chiều cao 1m60 nang 51 em lay size M");
  assert.equal(dotsToSpaces("Vậy.co.tui.k."), "Vậy co tui k.");
});

test("dotsToSpaces: KHÔNG đụng số thập phân, giá, SĐT, email, link, tin bình thường", () => {
  for (const t of ["Cao 1.62m nặng 50kg", "Giá 195.000đ nhé", "0912.345.678", "tp.hcm", "ok.", "Mình lấy size M. Cảm ơn shop.", "abc.def@gmail.com", "https://www.facebook.com/a.b.c.d", "chị ơi.cho em hỏi.giá nhé"]) {
    assert.equal(dotsToSpaces(t), t, t);
  }
});

test("luật đọc được tin gõ dính sau khi đổi dấu chấm: có chiều cao + cân nặng, size M đã chọn", () => {
  const raw = attributeStatus(attrs, [], [RAW], "");
  assert.equal(raw.body.height, false); // trước khi sửa: không đọc được
  const fixed = attributeStatus(attrs, [], [dotsToSpaces(RAW)], "");
  assert.equal(fixed.body.height, true);
  assert.equal(fixed.body.weight, true);
  assert.equal(fixed.list[1].state, "chosen"); // Size = M
  assert.equal(fixed.list[2].state, "measured"); // chiều dài theo chiều cao 1m60
});

test("ruleRows: tin khách gõ dính (chưa có text_norm) được đổi dấu chấm; có text_norm thì dùng text_norm; tin bot không đụng", () => {
  const rows = ruleRows([
    { from: "customer", text: RAW },
    { from: "customer", text: RAW, text_norm: "Chiều cao 1m60 nặng 51kg em lấy size M" },
    { from: "bot", text: "Dạ chị.cao.1m60.nang.51.em.lay.size.M" },
  ]);
  assert.equal(rows[0].text, "Chiều cao 1m60 nang 51 em lay size M");
  assert.equal(rows[0].rawText, RAW);
  assert.equal(rows[1].text, "Chiều cao 1m60 nặng 51kg em lấy size M");
  assert.equal(rows[2].text, "Dạ chị.cao.1m60.nang.51.em.lay.size.M");
});

test("acceptRewrite: nhận bản viết lại đúng của tin gõ dính (trước đây bị loại vì đếm 1 chữ)", () => {
  assert.equal(acceptRewrite(RAW, "Chiều cao 1m60 nặng 51kg em lấy size M"), "Chiều cao 1m60 nặng 51kg em lấy size M");
});

test("acceptRewrite: vẫn chặn AI bịa số / viết thêm cả đoạn", () => {
  assert.equal(acceptRewrite(RAW, "Chiều cao 1m70 nặng 51kg em lấy size M"), ""); // bịa số
  assert.equal(acceptRewrite(RAW, "Chiều cao 1m60 nặng 52kg em lấy size M"), ""); // đổi số
  assert.equal(acceptRewrite("ok", "Dạ chị cao nặng thì em lấy size M cho chị nha em"), ""); // thêm cả đoạn
  assert.equal(acceptRewrite("M57N 65kg", "cao 1m57 nặng 65kg"), "cao 1m57 nặng 65kg"); // ca cũ vẫn nhận
});
