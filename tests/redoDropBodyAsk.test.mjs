// Lỗi 06/12/2026: khách gõ "M57N 65kg" → bot tư vấn size XL + dài 85cm đúng nhưng vẫn gửi thêm "Em xin chiều cao để chọn chiều dài váy nha chị?".
// Nguyên nhân: bản AI "viết lại để tư vấn" thay thẳng tin cũ và không qua bộ lọc bỏ câu xin số đo khách đã đưa.
// Nay route.js lọc lại bản viết lại bằng dropKnownBodyAsks (test này giữ cho bộ lọc xử lý đúng 3 tin thật bot đã gửi).
import test from "node:test";
import assert from "node:assert/strict";
import { dropKnownBodyAsks } from "../lib/bodyCross.js";

const redo = [
  "Dạ chị cao 1m57 nặng 65kg thì mặc size XL và chân váy dài 85cm là vừa đẹp ạ.",
  "Em xin chiều cao để chọn chiều dài váy nha chị?",
  "Chị chọn được chân váy màu nào chưa ạ",
];

test("bản AI viết lại: bỏ câu xin chiều cao khi khách đã đưa cả chiều cao và cân nặng", () => {
  const r = dropKnownBodyAsks(redo, { height: true, weight: true });
  assert.equal(r.dropped.length, 1);
  assert.equal(r.messages.length, 2);
  assert.ok(!r.messages.some((m) => /xin chiều cao/i.test(m)));
  assert.ok(r.messages[0].includes("size XL"));
  assert.ok(r.messages[1].includes("màu nào"));
});

test("bản AI viết lại: chưa biết số đo thì giữ nguyên câu xin", () => {
  const r = dropKnownBodyAsks(redo, { height: false, weight: false });
  assert.equal(r.dropped.length, 0);
  assert.equal(r.messages.length, 3);
});

test("khách mới đưa cân nặng thì vẫn được xin chiều cao", () => {
  const r = dropKnownBodyAsks(redo, { height: false, weight: true });
  assert.equal(r.dropped.length, 0);
});
