import test from "node:test";
import assert from "node:assert/strict";
import { asksModelShot, blocksAiPhoto } from "../lib/photoIntent.js";

test("xin xem mẫu / dáng không có chữ ảnh", () => {
  for (const t of ["Xin mẫu em ơi", "Chụp cả váy xen dáng", "Xem lại dáng váy", "cho chị xem mẫu", "gửi mẫu chị xem", "xin mau em", "chụp toàn thân đi em", "xem cả váy"])
    assert.equal(asksModelShot(t), true, t);
});

test("không nhầm với đặt hàng / hỏi khác", () => {
  for (const t of ["lấy mẫu này", "gửi mẫu đen về cho chị", "gửi cả váy đen và nâu cho chị", "xin màu đen", "nhận hàng được xem mẫu không", "để chị xem lại mẫu sau", "không cần chụp dáng đâu", "giá bao nhiêu"])
    assert.equal(asksModelShot(t), false, t);
  assert.equal(blocksAiPhoto("chị lấy cái đen"), true);
  assert.equal(blocksAiPhoto("cho ngắm thử coi"), false);
});
