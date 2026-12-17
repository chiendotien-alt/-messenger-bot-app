// Lỗi 17/12/2026 — bot tư vấn "… thì size L, chiều dài 92cm là vừa đẹp ạ" mà hệ thống không ghi nhận size L → không lên đơn
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, attributesComplete } from "../lib/attributes.js";

const attrs = productAttributes({ name: "Váy Dạ Hoa", attributes: [
  { name: "Size", values: "XS, S, M, L, XL, 2XL, 3XL", how: "theo cân nặng: XS: 33-39kg S: 40-46kg M: 47-53kg L: 54-60kg XL: 61-67kg 2XL: 68-75kg 3XL: 76-80kg" },
  { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  { name: "Màu", values: "Đen, Nâu", how: "" },
]});
const run = (advice) => attributeStatus(attrs, [
  { from: "customer", text: "Cao1,6 m , nặng 60kg ,chân váy đen dài bn em" },
  { from: "bot", text: advice },
  { from: "bot", text: "chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha" },
], ["Tổ 21 phường Thống nhất, Hoà bình, Phú thọ 0385170663 -1 chân váy màu đen"]);

test("'thì size L' được tính là shop đã tư vấn → đủ thuộc tính", () => {
  const st = run("dạ chị cao 1m6 nặng 60kg thì size L, chiều dài 92cm là vừa đẹp ạ");
  assert.deepEqual(st.list.map((x) => x.picked.join()), ["L", "92cm", "Đen"]);
  assert.ok(attributesComplete(st));
});

test("'thì size L bên em hết rồi' không phải lời tư vấn", () => {
  const st = run("dạ 60kg thì size L bên em hết rồi ạ");
  assert.equal(st.list[0].state, "measured");
});
