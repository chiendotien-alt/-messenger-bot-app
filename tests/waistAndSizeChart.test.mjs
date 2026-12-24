import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";
import { hasMoney, ownerPriceLines } from "../lib/dealPrice.js";
import { asksSizeChart, sizeChartCodes, imagesUnasked } from "../lib/imageAsk.js";

// Lỗi 22/12/2026: "lưng 110" bị đọc thành chiều dài; "Cạp mặc đến tầm 100 ạ" của chủ shop bị đọc thành giá 100k.
const attrs = productAttributes({ name: "Váy Dạ Hoa", attributes: [
  { name: "Màu", values: "Đen, Nâu", how: "" },
  { name: "Size", values: "M, L, XL, 2XL, 3XL", how: "theo cân nặng" },
  { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
] });
const hist = [{ from: "customer", text: "Chiều dài bn" }, { from: "bot", text: "dạ chiều dài váy có ba mức là 75cm, 85cm và 92cm ạ" }];

test("lưng / cạp / vòng 2 + số không bị đọc thành chiều dài", () => {
  for (const t of ["Lưng 110cm", "lưng 110", "cạp 100", "Chị vòng 2 >90", "vòng 2 là 95cm", "eo 110"]) {
    const st = attributeStatus(attrs, hist, [t]);
    assert.equal(st.list[2].state, "missing", t + " → " + JSON.stringify(st.list[2]));
  }
});
test("'85cm cạp chun' vẫn là chiều dài 85cm", () => {
  assert.deepEqual(attributeStatus(attrs, hist, ["lấy dài 85cm cạp chun nhé"]).list[2].picked, ["85cm"]);
});
test("chủ shop nói vòng eo không bị tính là giá", () => {
  for (const t of ["Cạp mặc đến tầm 100 ạ", "cạp mặc đến 100 ạ", "Lưng 110 thì mặc được đến tầm 100 ạ", "vòng 2 tầm 95"]) assert.equal(hasMoney(t), false, t);
  assert.deepEqual(ownerPriceLines([{ from: "admin", text: "Cạp mặc đến tầm 100 ạ" }]), []);
});
test("giá thật của chủ shop vẫn được nhận", () => {
  for (const t of ["175 nha chị", "chốt 330 2 cái", "tầm 100k nha", "cạp chun mặc thoải mái, 200 nha"]) assert.equal(hasMoney(t), true, t);
});

const product = { sampleImages: ["u1", "u2", "u3"], realImages: ["r1"], imageLabels: { u1: "Đen", u2: "nâu", u3: "bảng size", r1: "ảnh chất vải" } };
test("khách hỏi bảng size / có những size nào → nhận ra", () => {
  for (const t of ["Shop có bảng size không?", "cho xin bảng size", "gửi bảng size cho mình", "bảng size đâu shop", "bảng size ạ", "có những size nào vậy", "size chart", "cho mình xem size"]) assert.equal(asksSizeChart(t), true, t);
});
test("câu thường về size không bị nhầm là xin bảng size", () => {
  for (const t of ["mình mặc size nào ạ", "size L vừa không", "lấy size XL", "cao 1m6 nặng 55kg"]) assert.equal(asksSizeChart(t), false, t);
});
test("tìm đúng ảnh tên 'bảng size' trong kho ảnh", () => {
  assert.deepEqual(sizeChartCodes(product), ["S3"]);
  assert.deepEqual(sizeChartCodes({ sampleImages: ["a"], imageLabels: { a: "Đen" } }), []);
});
test("xin bảng size thì ảnh không bị chặn", () => {
  assert.equal(imagesUnasked({ photoWord: asksSizeChart("Shop có bảng size không?") }), false);
});
