// Lỗi 05/12/2026 — khách hỏi "Xem màu?" bot gửi 1 ảnh mặc định (Kem) thay vì ảnh tổng hợp; và nhớ màu khách đang hỏi riêng khi khách nhắn "xem màu".
import test from "node:test";
import assert from "node:assert/strict";
import { asksAllColors, rememberedColorItems } from "../lib/imageAsk.js";

const items = [
  { code: "S1", label: "Kem" }, { code: "S2", label: "Đen" }, { code: "S3", label: "Trắng" }, { code: "S4", label: "Đỏ đô" },
];

test("'Xem màu?' KHÔNG phải đòi xem TẤT CẢ → có thể dùng màu đang nhớ (còn không có màu nhớ thì ra ảnh tổng hợp)", () => {
  assert.equal(asksAllColors("Xem màu?"), false);
  assert.equal(asksAllColors("Chất liệu vải? Xem màu?"), false);
});

test("đòi xem nhiều/tất cả màu → không dùng bộ nhớ màu", () => {
  for (const t of ["Gửi hết lên đây chị xem nào?", "cho chị xem các màu", "có mấy màu vậy", "bảng màu đâu em", "còn màu nào nữa không", "xem tất cả màu", "có màu khác không"]) {
    assert.equal(asksAllColors(t), true, t);
  }
});

test("khách đang hỏi riêng màu đen rồi nhắn 'xem màu' → nhớ màu đen", () => {
  const prev = ["màu đen có không shop", "váy này vải gì vậy"]; // mới nhất trước
  const r = rememberedColorItems(items, prev);
  assert.deepEqual(r.map((x) => x.label), ["Đen"]);
});

test("lấy màu nhắc GẦN NHẤT; màu cũ hơn không đè", () => {
  const r = rememberedColorItems(items, ["màu trắng đẹp á", "màu đen có không"]);
  assert.deepEqual(r.map((x) => x.label), ["Trắng"]);
});

test("giữa chừng khách đã hỏi chung (các màu) → không nhớ màu cũ", () => {
  assert.deepEqual(rememberedColorItems(items, ["có mấy màu vậy", "màu đen có không"]), []);
});

test("chưa nhắc màu nào / nhắc quá xa (>5 tin) → không có màu nhớ (gửi ảnh tổng hợp)", () => {
  assert.deepEqual(rememberedColorItems(items, ["Chất liệu vải?"]), []);
  const far = ["a", "b", "c", "d", "e", "màu đen có không"];
  assert.deepEqual(rememberedColorItems(items, far), []);
});
