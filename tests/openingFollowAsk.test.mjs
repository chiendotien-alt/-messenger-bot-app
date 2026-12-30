import test from "node:test";
import assert from "node:assert/strict";
import { isOpeningWorry, isFirstTurnAfterOpening } from "../lib/openingFollowAsk.js";

test("câu lo lắng sau mở đầu", () => {
  for (const t of ["Có đc ktra ko", "có được kiểm tra hàng không", "ko ưng có được đổi ko", "hàng có giống hình không", "mất ship không"])
    assert.equal(isOpeningWorry([t]), true, t);
  for (const t of ["giá bao nhiêu", "để chị xem đã", "không mua nữa đâu", "màu nâu", "ok"]) assert.equal(isOpeningWorry([t]), false, t);
});

test("chỉ tin đầu tiên sau câu mở đầu", () => {
  const opening = ["Giảm giá đón tết", "Chị cho em xin chiều cao"];
  const base = [{ from: "customer", text: "(khách mới nhắn)" }, { from: "bot", text: opening[0] }, { from: "bot", text: opening[1] }];
  assert.equal(isFirstTurnAfterOpening([...base, { from: "customer", text: "Có đc ktra ko" }], opening, ["Có đc ktra ko"]), true);
  const later = [...base, { from: "customer", text: "giá" }, { from: "bot", text: "229k" }, { from: "customer", text: "có được kiểm tra không" }];
  assert.equal(isFirstTurnAfterOpening(later, opening, ["có được kiểm tra không"]), false);
  assert.equal(isFirstTurnAfterOpening([{ from: "customer", text: "hi" }], opening, ["hi"]), false);
});
