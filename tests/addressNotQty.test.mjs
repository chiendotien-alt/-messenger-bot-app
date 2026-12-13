import test from "node:test";
import assert from "node:assert/strict";
import { detectQty } from "../lib/priceLadder.js";

// Lỗi 13/12/2026: khách chốt "1 váy màu kem size L", gửi địa chỉ "7/2c đường Hòa Bình..." → "2c" bị đọc là 2 cái → đơn SL:2, 360k.
test("số nhà 7/2c không phải số lượng", () => {
  assert.equal(detectQty("7/2c đường Hòa Bình khóm 9 phường Bạc Liêu tỉnh Cà Mau 0823958670"), null);
});

test("các kiểu số nhà khác có chữ c", () => {
  assert.equal(detectQty("12/3c Lê Lợi"), null);
  assert.equal(detectQty("hẻm 2c Nguyễn Trãi"), null);
  assert.equal(detectQty("số 5c ngõ 7"), null);
  assert.equal(detectQty("45-3c Trần Phú"), null);
});

test("viết tắt c = cái vẫn đọc đúng", () => {
  assert.equal(detectQty("đen 2c"), 2);
  assert.equal(detectQty("kem 2c"), 2);
  assert.equal(detectQty("1c trắng 1c cam"), 1);
  assert.equal(detectQty("lấy 2 váy"), 2);
});

test("tin chốt + địa chỉ cùng lúc: số lượng lấy đúng, không bị số nhà đè", () => {
  assert.equal(detectQty("1 váy kem size L. 7/2c đường Hòa Bình Bạc Liêu 0823958670"), 1);
});
