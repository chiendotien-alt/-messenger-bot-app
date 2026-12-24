import test from "node:test";
import assert from "node:assert/strict";
import { amountsIn, computePriceContext } from "../lib/priceLadder.js";

// Lỗi 22/12/2026: "85 ngắn em à" (dài 85cm thấy ngắn) bị đọc thành 85 ngàn → bot trả lời như khách trả giá 85k.
const product = { name: "Váy Dạ Hoa", priceLadder: [{ qty: 1, list: "229k", floor: "200k", steps: "210k" }, { qty: 2, list: "440k", floor: "400k", steps: "" }] };
const outgoing = [{ from: "bot", text: "dạ chị cao khoảng 1m6 nặng 53kg thì size M và chiều dài 85cm là vừa đẹp nha" }, { from: "bot", text: "chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha" }];
const ctx = (t, out = outgoing) => computePriceContext({ product, outgoing: out, customerNow: [t], customerRecent: [t], lastShopText: out.at(-1).text, minQty: 0 });

test("'ngắn/ngăn' có dấu không bao giờ là tiền", () => {
  for (const t of ["85 ngắn em à", "85 ngắn quá", "dài 85 ngắn", "92 ngăn"]) assert.deepEqual(amountsIn(t, { bare: true }), [], t);
});
test("'ngàn / nghìn / k' vẫn là tiền", () => {
  for (const t of ["85 ngàn", "85 nghìn", "85k", "200 ngàn nhé", "200 ngan nhe"]) assert.equal(amountsIn(t)[0]?.value, parseInt(t, 10) * 1000, t);
});
test("cả đoạn chat thật: '85 ngắn em à' không bị coi là khách trả giá", () => {
  assert.equal(ctx("85 ngắn em à").offer, null);
});
test("gõ không dấu '85 ngan em a' khi bot vừa nói dài 85cm → không phải trả giá", () => {
  assert.equal(ctx("85 ngan em a").offer, null);
});
test("gõ không dấu nhưng bot chưa nói số cm đó → vẫn hiểu là 85 ngàn (trả giá)", () => {
  const out = [{ from: "bot", text: "Giảm giá đón tết: 1 váy 229K, chị lấy mấy cái ạ" }];
  assert.equal(ctx("85 ngan nhe", out).offer, 85000);
});
