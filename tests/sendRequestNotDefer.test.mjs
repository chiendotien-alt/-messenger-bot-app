// Lỗi 01/12/2026: khách nhắn "E gửi riêng 2 váy trắng đen chị xem lại nhé" (= nhờ shop gửi ảnh trắng và đen để chị xem lại)
// → luật cũ coi "xem lại nhé" là khách hẹn xem sau → bot đáp "chị cứ thong thả xem rồi cần gì nhắn em nha" và KHÔNG gửi ảnh.
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHesitation } from "../lib/hesitate.js";
import { saidLater } from "../lib/laterStop.js";
import { asksShopToSend, impliedPhotoRequest, photoAskLevel, pickImagesByColorName } from "../lib/imageAsk.js";
import { photoGate } from "../lib/intentLabel.js";
import { buildSystemPrompt, buildCompactSystemPrompt } from "../lib/botPrompt.js";

const REQ = [
  "E gửi riêng 2 váy trắng đen chị xem lại nhé",
  "Em gửi riêng váy đen chị xem lại nha",
  "gửi lại mẫu trắng cho chị xem lại",
  "cho chị xem lại 2 màu trắng đen nhé",
];

test("LỖI THẬT: nhờ shop gửi riêng/gửi lại + 'xem lại nhé' KHÔNG phải khách hẹn để sau", () => {
  for (const t of REQ) {
    assert.equal(analyzeHesitation([t]).hesitating, false, t);
    assert.equal(saidLater(t), false, t);
  }
});

test("khách tự hẹn xem lại vẫn là hẹn để sau (không đổi)", () => {
  for (const t of ["để chị xem lại nhé", "chị xem lại nha", "để mình xem lại đã", "em gửi sđt sau, để em xem lại", "Em gửi hàng về địa chỉ này chị xem lại"])
    assert.equal(analyzeHesitation([t]).kind, "defer", t);
});

test("nhận ra khách nhờ shop gửi, không nhầm với gửi hàng/gửi đơn/gửi SĐT", () => {
  assert.equal(asksShopToSend("E gửi riêng 2 váy trắng đen chị xem lại nhé"), true);
  assert.equal(impliedPhotoRequest("E gửi riêng 2 váy trắng đen chị xem lại nhé"), true);
  assert.equal(impliedPhotoRequest("gửi lại đơn giúp chị"), false);
  assert.equal(impliedPhotoRequest("em gửi hàng về địa chỉ này nhé"), false);
  assert.equal(impliedPhotoRequest("em gửi sđt sau"), false);
  assert.equal(impliedPhotoRequest("gửi giúp chị số tài khoản"), false);
});

test("câu gửi riêng không có chữ ảnh = dấu hiệu YẾU: AI ghi xin_anh (hoặc không ghi nhãn) thì gửi ảnh, AI ghi 'khac' thì không", () => {
  const level = photoAskLevel("E gửi riêng 2 váy trắng đen chị xem lại nhé");
  assert.equal(level, "weak");
  assert.equal(photoGate({ level, aiIntent: "xin_anh" }).allow, true);
  assert.equal(photoGate({ level, aiIntent: null }).allow, true);
  assert.equal(photoGate({ level, aiIntent: "khac" }).allow, false);
});

test("gửi riêng trắng đen → chọn đúng ảnh Trắng và Đen theo tên ảnh, không kèm màu khác", () => {
  const items = [{ label: "Trắng" }, { label: "Đen" }, { label: "Kem" }, { label: "Đỏ đô" }];
  assert.deepEqual(pickImagesByColorName(items, "E gửi riêng 2 váy trắng đen chị xem lại nhé").map((x) => x.label), ["Trắng", "Đen"]);
});

test("prompt dặn AI: nhờ gửi riêng = xin ảnh, 'chị xem lại' là lời nhờ", () => {
  for (const p of [buildSystemPrompt("CAT", "shop", null, "", {}, "", ""), buildCompactSystemPrompt("CAT", "shop", null, "", {}, "", "")]) {
    assert.match(p, /gửi riêng \/ gửi lại/);
    assert.match(p, /KHÔNG phải hẹn để sau/);
  }
});
