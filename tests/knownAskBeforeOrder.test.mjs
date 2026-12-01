// Lỗi 01/12/2026: khách đưa SĐT + địa chỉ TRƯỚC rồi mới chốt size/màu → lượt chốt đơn bot vẫn xin lại SĐT/địa chỉ (câu AI nằm trước bảng đơn của hệ thống).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { protectFromKnownAskCleaner } from "../lib/knownInfo.js";
import { removeInfoAsks } from "../lib/replyDedupe.js";

const KNOWN = new Set(["so dien thoai", "dia chi", "ten nguoi nhan"]);
const ASK = "Dạ chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ";
const BLOCK = "Em lên đơn ạ:\nChân váy 3 tầng\nMàu đen, size M, dài 75cm, SL:1\nTổng tiền: 350k (freeship)\nSĐT 0985962683 · Thôn Liên Ba, xã Thống Nhất Lạc Thủy Hb";
const DELIVERY = "Đơn hàng giao trong khoảng từ 3-4 ngày chị để ý điện thoại giúp em nha.";

test("LỖI THẬT: câu AI xin lại SĐT/địa chỉ đứng TRƯỚC bảng đơn bị lọc, bảng đơn và tin sau nó giữ nguyên", () => {
  const msgs = [ASK, BLOCK, DELIVERY];
  const out = msgs.map((m, i) => (protectFromKnownAskCleaner(msgs, i, true) ? m : removeInfoAsks(m, KNOWN)));
  assert.equal(out[0], ""); // bỏ cả tin xin lại
  assert.equal(out[1], BLOCK);
  assert.equal(out[2], DELIVERY);
});

test("tin AI trước bảng đơn có phần trả lời thật: chỉ bỏ câu xin lại, giữ phần còn lại", () => {
  const msgs = ["Dạ chị mặc size M là vừa nha. " + ASK, BLOCK];
  assert.equal(protectFromKnownAskCleaner(msgs, 0, true), false);
  assert.equal(removeInfoAsks(msgs[0], KNOWN), "Dạ chị mặc size M là vừa nha.");
});

test("lượt thường (không phải chốt đơn hệ thống) không được bảo vệ; lượt chốt đơn không có bảng đơn thì bảo vệ như cũ", () => {
  assert.equal(protectFromKnownAskCleaner([ASK], 0, false), false);
  assert.equal(protectFromKnownAskCleaner(["Dạ em cập nhật đơn rồi ạ"], 0, true), true);
  assert.equal(protectFromKnownAskCleaner([], 0, true), true);
});

test("khi shop CHƯA có SĐT/địa chỉ thì câu xin vẫn được giữ (bộ lọc không có chủ đề đã biết)", () => {
  assert.equal(removeInfoAsks(ASK, new Set()), ASK);
});

test("route.js dùng bộ bảo vệ theo từng tin, không còn bỏ qua cả lượt chốt đơn", () => {
  const src = fs.readFileSync(new URL("../app/api/webhook/route.js", import.meta.url), "utf8");
  assert.match(src, /protectFromKnownAskCleaner\(messages, i, reply\.systemOrder\)/);
  assert.doesNotMatch(src, /if \(!reply\.systemOrder && \(reply\.knownTopics/);
});
