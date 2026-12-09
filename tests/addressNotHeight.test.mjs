// Lỗi 09/12/2026 (ca thật, khách Huỳnh Túy Loan, đơn #506): khách đã chốt size S, dài 75cm, rồi gửi địa chỉ
// "190/11 Phan Văn Trị P 12 Q Bình Thạnh TpHCM .NAY là Phường Bình Thạnh .0909982494".
// Bộ đọc chiều cao nhận "190/11" (kiểu cao/nặng "165/55") là cao 1m90 → bot hỏi "chị cao 1m90 thì dài 92cm hợp, đổi từ 75cm sang 92cm không ạ?"
// và đơn bị gắn cảnh báo "cần xác minh chiều dài".
import test from "node:test";
import assert from "node:assert/strict";
import { heightsIn, weightsIn } from "../lib/bodyRules.js";
import { HEIGHT_TEXT_RE, normalizeBodyText } from "../lib/replyDedupe.js";
import { bodyRestated } from "../lib/bodyChange.js";

const norm = (t) => normalizeBodyText(t, "");

test("ca thật: địa chỉ '190/11 Phan Văn Trị...' không phải chiều cao 1m90", () => {
  const t = "190/11 Phan Văn Trị P 12 Q Bình Thạnh TpHCM .NAY là Phường Bình Thạnh .0909982494";
  assert.deepEqual(heightsIn(norm(t)), []);
  assert.deepEqual(bodyRestated([norm(t)]), { cm: 0, kg: 0 });
});

test("số nhà dạng khác (số thứ hai nhỏ hơn 30 hoặc theo sau là tên đường/phường) không phải chiều cao", () => {
  for (const t of [
    "Số 150/22 Lê Văn Sỹ",
    "160/9 Nguyễn Trãi",
    "175/55 Phan Văn Trị P12 Bình Thạnh",
    "180/40 đường Nguyễn Huệ quận 1",
    "165/50 ngõ 12 Cầu Giấy",
  ]) {
    assert.deepEqual(heightsIn(norm(t)), [], t);
  }
});

test("cao/nặng viết kiểu '165/55' vẫn đọc đúng", () => {
  for (const [t, cm] of [
    ["165/55", 165],
    ["160/50 mặc size gì", 160],
    ["155-48 size nào vậy", 155],
    ["Cao 1m65 nặng 55kg", 165],
    ["165/55kg", 165],
  ]) {
    assert.deepEqual(heightsIn(norm(t)), [cm], t);
  }
});

test("HEIGHT_TEXT_RE (dùng ở nhiều nơi) cũng không khớp số nhà", () => {
  assert.equal(HEIGHT_TEXT_RE.test("190/11 phan van tri p 12"), false);
  assert.equal(HEIGHT_TEXT_RE.test("165/55"), true);
});
