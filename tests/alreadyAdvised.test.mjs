import test from "node:test";
import assert from "node:assert/strict";
import { withoutAlreadyAdvised } from "../lib/alreadyAdvised.js";
import { productAttributes, attributeStatus, measuredItems } from "../lib/attributes.js";

const attrs = productAttributes({
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Đen, Nâu", how: "" },
    { name: "Size", values: "S, M, L, XL, 2XL, 3XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
});
const history = [
  { from: "customer", text: "Cao 1m72 nặng 90kg" },
  { from: "bot", text: "dạ chiều cao 1m72 của chị tương ứng với chiều dài váy 92cm ạ, nhưng cân nặng 90kg thì vượt size lớn nhất bên em rồi ạ" },
  { from: "admin", text: "nếu lấy chị thử lấy 3xl bên em cạp chun chắc là vừa đó ạ" },
];
const run = (text, hist = history) => {
  const status = attributeStatus(attrs, history.map((m) => ({ ...m, from: m.from === "customer" ? "customer" : "page" })), [text]);
  const lacking = measuredItems(status);
  assert.equal(lacking.length, 1);
  const table = [{ attr: lacking[0].attr, label: "92cm" }];
  return withoutAlreadyAdvised(lacking, { history: hist, currentTexts: [text], table }).length;
};

test("đã báo rồi, khách hỏi chuyện khác → không nhắc lại", () => {
  assert.equal(run("Nếu vừa chắc chắn sẽ lấy. Nếu không vừa không trả tiền síp"), 0);
});

test("chưa báo, hỏi lại chiều dài, hoặc đưa số đo mới → vẫn báo", () => {
  assert.equal(run("Nếu không vừa không trả tiền síp", [history[0]]), 1);
  assert.equal(run("váy dài bao nhiêu em"), 1);
  assert.equal(run("Cao m 72 nặng 90kg"), 1);
});
