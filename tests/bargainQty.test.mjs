import test from "node:test";
import assert from "node:assert/strict";
import { computePriceContext, guardPriceMessages } from "../lib/priceLadder.js";

const two = { priceLadder: [{ qty: 1, list: "225", steps: "210, 195", floor: "195" }, { qty: 2, list: "400", steps: "380", floor: "370" }] };
const three = { priceLadder: [{ qty: 1, list: "199", floor: "195" }, { qty: 3, list: "550", floor: "500" }] };
const run = (product, msg, last = "Chị cho em xin cân nặng nhé?", outgoing = []) =>
  computePriceContext({ product, customerNow: [msg], lastShopText: last, outgoing });
const reply = (c, text) => guardPriceMessages([text], c, { tu: "em", kh: "chị" }).messages.join(" ");

test("200 1 váy (không có k) sau câu hỏi cân nặng → đồng ý", () => {
  for (const m of ["200 1 váy nhé", "200k 1 váy"]) assert.deepEqual(run(two, m).decision, { type: "accept", amount: 200000 });
});

test("AI từ chối giá được nhận → thay bằng câu đồng ý", () => {
  const out = reply(run(two, "200k 1 váy"), "Dạ giá này em chưa bán được chị ạ. Chị cho em xin cân nặng nhé?");
  assert.match(out, /1 cái em để chị 200k/);
  assert.match(out, /cân nặng/);
  assert.doesNotMatch(out, /chưa/);
});

test("360 3 váy (bảng không có dòng 3 cái) → không đồng ý", () => {
  const c = run(two, "360 3 váy nhé");
  assert.equal(c.decision.type, "counter");
  const out = reply(c, "Dạ vâng 360k 3 váy em chốt cho chị ạ.");
  assert.match(out, /360k thì em chưa/);
  assert.doesNotMatch(out, /chốt/);
});

test("360 3 váy (có dòng 3 cái, sàn 500) → không đồng ý, kể cả AI chỉ nói 'được ạ'", () => {
  const c = run(three, "360 3 váy nhé");
  assert.equal(c.decision.type, "counter_last");
  assert.match(reply(c, "Dạ được chị nhé."), /chưa để được/);
});

test("câu từ chối trơn 'dạ chưa được' cũng bị thay", () => {
  assert.match(reply(run(two, "200k 1 váy"), "Dạ chưa được chị ơi."), /để chị 200k/);
});

test("AI trả lời đúng thì giữ nguyên câu của AI", () => {
  const ok = "Dạ được chị nhé, em để chị 200k ạ.";
  assert.equal(reply(run(two, "200k 1 váy"), ok), ok);
});

test("khách đưa số đo không bị hiểu thành giá", () => {
  assert.equal(run(two, "165 55").offer, null);
  assert.equal(run(two, "1 váy 165").offer, null);
});

test("sau khi báo giá 3 cái, lượt chốt vẫn giữ đúng tổng tiền", () => {
  const outgoing = [{ from: "bot", text: "Dạ 360k thì em chưa để được ạ, 3 cái em để chị 590k nha." }];
  const c = computePriceContext({ product: two, customerNow: ["ok em"], customerRecent: ["360 3 váy nhé"], outgoing });
  assert.equal(c.dealTotal, 590000);
});
