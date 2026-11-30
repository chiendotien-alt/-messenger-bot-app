import test from "node:test";
import assert from "node:assert/strict";
import { typingDelayMs } from "../lib/typingDelay.js";

const ORDER = "Đơn của chị:\nChân váy xanh, size M\nTổng tiền: 180k (gồm ship)\nSĐT: 0912345678 · 12 Lê Lợi, Hà Nội\nChị kiểm tra giúp em rồi em lên đơn nha";

test("tin đầu 0,75s, tin thứ 2 trở đi 1,25s", () => {
  assert.equal(typingDelayMs(0, "Dạ váy này mặc vừa ạ", {}), 750);
  assert.equal(typingDelayMs(1, "Chị lấy màu nào ạ?", {}), 1250);
  assert.equal(typingDelayMs(2, "Dạ", {}), 1250);
});

test("tin lên đơn 2s dù là tin thứ mấy", () => {
  assert.equal(typingDelayMs(0, ORDER, {}), 2000);
  assert.equal(typingDelayMs(1, ORDER, {}), 2000);
});

test("câu chốt giao hàng gửi sau bảng đơn tính là tin thứ 2 (1,25s)", () => {
  assert.equal(typingDelayMs(1, "Đơn hàng giao trong khoảng từ 3-4 ngày chị để ý điện thoại giúp em nha", {}), 1250);
});

test("đổi được bằng biến môi trường, giá trị sai thì dùng mặc định", () => {
  assert.equal(typingDelayMs(0, "a", { TYPING_FIRST_MS: "500" }), 500);
  assert.equal(typingDelayMs(1, "a", { TYPING_NEXT_MS: "abc" }), 1250);
  assert.equal(typingDelayMs(0, ORDER, { TYPING_ORDER_MS: "3000" }), 3000);
});
