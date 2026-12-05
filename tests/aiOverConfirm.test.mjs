import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, confirmItems } from "../lib/attributes.js";
import { readOrder } from "../lib/orderItems.js";
import { aiOverridesConfirm } from "../lib/aiOverConfirm.js";

// Lớp bảo vệ thứ 2 (05/12/2026): luật thấy số lạ ngoài danh sách chiều dài, nhưng AI đã ghi đúng giá trị hợp lệ → tin AI, không hỏi lại khách
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Đen, Kem, Trắng, Hồng", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo chiều cao cân nặng" },
    { name: "Chiều dài", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
};
const attrs = productAttributes(product);
const C = (text) => ({ from: "customer", text });
const B = (text) => ({ from: "bot", text });
const hist = [
  C("Cao 1,54m, nặng 54kg, size ?"),
  B("Dạ chị cao 1m54 thì mặc chân váy dài 85cm và size L là vừa đẹp ạ."),
  B("Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha."),
];
const aiItems = [{ qty: 1, values: { "Màu": "Đen", "Size": "L", "Chiều dài": "85cm" } }];

// Dựng đúng tình huống "luật thấy số lạ": ép một tin có số 2 chữ số nhỏ đi kèm chữ lấy, không bị chặn bởi lớp sửa thứ 1
// (dùng "lấy 12" — số 12 không có chữ cái/váy/cm theo sau, không bắt đầu bằng 0)
function setup(customerText, aiRaw) {
  const status = attributeStatus(attrs, hist, [customerText], "");
  const reading = readOrder({
    attrs, status, aiRaw,
    customerTexts: [...hist.filter((m) => m.from === "customer").map((m) => m.text), customerText],
    shopTexts: hist.filter((m) => m.from !== "customer").map((m) => m.text),
  });
  return { status, reading };
}

test("Luật thấy số lạ 12 (nhỏ hơn nửa 75cm) + AI ghi đúng 85cm hợp lệ → tin AI, trả 85cm", () => {
  const { status, reading } = setup("Chị lấy 12 màu đen nha", aiItems);
  const it = confirmItems(status).find((x) => x.attr.name === "Chiều dài");
  assert.ok(it, "luật phải thấy số lạ (đây là điều kiện của test)");
  assert.equal(aiOverridesConfirm({ item: it, attrs, reading, customerText: "Chị lấy 12 màu đen nha" }), "85cm");
});
test("Khách ghi rõ cm hoặc chữ dài → vẫn hỏi lại (không tin AI)", () => {
  const { status, reading } = setup("Chị lấy 12cm màu đen nha", aiItems);
  const it = confirmItems(status).find((x) => x.attr.name === "Chiều dài");
  assert.ok(it);
  assert.equal(aiOverridesConfirm({ item: it, attrs, reading, customerText: "Chị lấy 12cm màu đen nha" }), null);
  assert.equal(aiOverridesConfirm({ item: it, attrs, reading, customerText: "Chị lấy dài 12 màu đen" }), null);
});
test("Số trông giống chiều dài thật (70) → vẫn hỏi lại dù AI ghi 85cm", () => {
  const { status, reading } = setup("Chị lấy 70 màu đen nha", aiItems);
  const it = confirmItems(status).find((x) => x.attr.name === "Chiều dài");
  assert.ok(it);
  assert.equal(aiOverridesConfirm({ item: it, attrs, reading, customerText: "Chị lấy 70 màu đen nha" }), null);
});
test("AI không ghi order_items, hoặc ghi giá trị không hợp lệ (bịa) → không tin AI", () => {
  for (const aiRaw of [null, [], [{ qty: 1, values: { "Chiều dài": "1cm" } }], [{ qty: 1, values: { "Màu": "Xanh" } }]]) {
    const { status, reading } = setup("Chị lấy 12 màu đen nha", aiRaw);
    const it = confirmItems(status).find((x) => x.attr.name === "Chiều dài");
    assert.ok(it);
    assert.equal(aiOverridesConfirm({ item: it, attrs, reading, customerText: "Chị lấy 12 màu đen nha" }), null);
  }
});
test("AI ghi 2 món khác chiều dài → không chắc → hỏi lại", () => {
  const two = [
    { qty: 1, values: { "Màu": "Đen", "Chiều dài": "75cm" } },
    { qty: 1, values: { "Màu": "Kem", "Chiều dài": "85cm" } },
  ];
  const { status, reading } = setup("Chị lấy 12 màu đen nha", two);
  const it = confirmItems(status).find((x) => x.attr.name === "Chiều dài");
  if (it) assert.equal(aiOverridesConfirm({ item: it, attrs, reading, customerText: "Chị lấy 12 màu đen nha" }), null);
});
test("Đổi ý theo số đo (bodyChange) không bị lớp này đụng tới", () => {
  assert.equal(aiOverridesConfirm({ item: { attr: attrs[2], pending: { kind: "bodyChange", raw: "85cm", suggested: "75cm" } }, attrs, reading: { ai: { ok: true, items: aiItems.map((x) => ({ qty: 1, values: { 2: "85cm" } })) } }, customerText: "1m40" }), null);
});
