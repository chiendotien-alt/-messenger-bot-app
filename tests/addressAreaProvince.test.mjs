// Lỗi 06/12/2026 (ca thật): shop xin SĐT + địa chỉ, khách trả "Kim Thanh Ninh Bình,sđt 0364799739" (xã/phường + tỉnh, chỉ 2 chữ trước tên tỉnh)
// → bot vẫn xin lại địa chỉ. Nay lưới an toàn nhận "tên vùng 2 chữ trở lên + tên tỉnh" và không bị chữ "sđt" đứng sau địa chỉ làm hỏng.
import test from "node:test";
import assert from "node:assert/strict";
import { pickAddressFromTexts } from "../lib/pickAddress.js";
import { addressInTexts } from "../lib/contactGiven.js";
import { looksLikeAreaProvince, hasClearAddressSignal } from "../lib/replyDedupe.js";

const both = (t) => [pickAddressFromTexts([t], { requireClearSignal: true }), pickAddressFromTexts([t], { requireClearSignal: false })];

test("ca thật: 'Kim Thanh Ninh Bình,sđt 0364799739' → nhận địa chỉ, bỏ SĐT", () => {
  assert.deepEqual(both("Kim Thanh Ninh Bình,sđt 0364799739"), ["Kim Thanh Ninh Bình", "Kim Thanh Ninh Bình"]);
});

test("xã/phường + tỉnh ở các cách viết khác", () => {
  assert.deepEqual(both("Kim Thanh, Ninh Bình"), ["Kim Thanh, Ninh Bình", "Kim Thanh, Ninh Bình"]);
  assert.deepEqual(both("Kim Thanh Ninh Bình"), ["Kim Thanh Ninh Bình", "Kim Thanh Ninh Bình"]);
  assert.deepEqual(both("Cẩm Xuyên Hà Tĩnh sđt 0912345678"), ["Cẩm Xuyên Hà Tĩnh", "Cẩm Xuyên Hà Tĩnh"]);
});

test("đã lưu địa chỉ thì lượt này được tính là khách vừa đưa địa chỉ", () => {
  assert.equal(addressInTexts(["Kim Thanh Ninh Bình,sđt 0364799739"], "Kim Thanh Ninh Bình", { requireClearSignal: true }), true);
});

test("chữ 'sđt' đứng sau địa chỉ không làm mất dấu hiệu 'kết thúc bằng tên tỉnh'", () => {
  assert.equal(hasClearAddressSignal("12 Nguyễn Trãi Hà Nội sđt 0912345678"), true);
  assert.equal(hasClearAddressSignal("Kim Thanh Ninh Bình,sđt 0364799739"), true);
});

test("KHÔNG nhận nhầm: chỉ nói tỉnh / nơi ở / câu hỏi / có chữ tên / số đo / màu / giá", () => {
  for (const t of ["Ninh Bình", "Mình ở Ninh Bình", "Ship về Ninh Bình mất mấy ngày", "Tên Lan Anh Ninh Bình", "Mình cao 1m60 nặng 55kg Ninh Bình", "Chị lấy màu kem Ninh Bình"]) {
    assert.deepEqual(both(t), ["", ""], t);
  }
});

test("tỉnh trùng tên người (Hà Nam, Nam Định...) vẫn đòi dấu phẩy mới tin là địa chỉ", () => {
  assert.equal(looksLikeAreaProvince("Kim Thanh Hà Nam"), false);
  assert.equal(looksLikeAreaProvince("Kim Thanh, Hà Nam"), true);
});
