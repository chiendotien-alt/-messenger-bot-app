import test from "node:test";
import assert from "node:assert/strict";
import { splitGluedBody } from "../lib/gluedBody.js";
import { productAttributes, attributeStatus } from "../lib/attributes.js";

const attrs = productAttributes({
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
});

test("tách chiều cao dính cân nặng", () => {
  assert.equal(splitGluedBody("1m52,53 kg"), "1m52, 53 kg");
  assert.equal(splitGluedBody("1m52.53kg"), "1m52, 53kg");
  assert.equal(splitGluedBody("152,53kg"), "152, 53kg");
  for (const t of ["52,5kg", "1.60m", "195,000", "cao 1m6,85cm", "0912.345.678"]) assert.equal(splitGluedBody(t), t, t);
});

test("'1m52,53 kg': size và chiều dài đã đo, chỉ còn thiếu màu", () => {
  for (const t of ["1m52,53 kg", "1m52.53kg", "1m52,53"]) {
    const s = attributeStatus(attrs, [{ from: "page", text: "Chị cho em xin chiều cao và cân nặng nhé?" }], [t]);
    const by = Object.fromEntries(s.list.map((x) => [x.attr.name, x.state]));
    assert.deepEqual(by, { "Màu": "missing", "Size": "measured", "Chiều dài váy": "measured" }, t);
  }
});
