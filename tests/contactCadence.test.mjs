// Lỗi 28/11/2026: khách đã đưa địa chỉ (chưa có SĐT); bot xin SĐT liên tục sau mỗi câu tư vấn (đổi size, "Bụng to mông to"...).
// Chủ shop muốn: xin ĐÚNG 1 lần, sau đó chỉ tư vấn; nhưng sau ~4 lần bot trả lời mà vẫn thiếu thì xin lại 1 câu (không chờ tin bồi).
import test from "node:test";
import assert from "node:assert/strict";
import { repliesSinceContactAsk, contactAskDue, cadenceContactAsk, contactAskEvery } from "../lib/contactCadence.js";
import { isWorryText } from "../lib/replyDedupe.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });

// Đoạn chat thật của khách (28/11/2026)
const chat = [
  B("Chị gửi giúp em số điện thoại và địa chỉ nhận hàng luôn nha?"),
  C("28 đường bái phường lộc vượng tp nam định"),
  B("Dạ chị cho em xin thêm số điện thoại để em lên đơn gửi hàng nha."), // lần xin SĐT (gần nhất)
  C("Em gửi cho c cỡ M"),
  B("Dạ em đổi sang size M cho chị nha."),
  C("Bụng to mông to"),
  B("Dạ chân váy cạp chun co dãn nên bụng và mông to mặc vẫn vừa vặn chị nhé."),
  C("C đang phân vân màu trắng vs màu kem"),
  B("Dạ cả hai màu đều dễ mặc ạ."),
];

test("mặc định xin lại sau 4 lần bot trả lời (đổi bằng CONTACT_ASK_EVERY)", () => {
  assert.equal(contactAskEvery(), 4);
});

test("đếm số lượt bot đã đáp kể từ lần xin SĐT/địa chỉ gần nhất", () => {
  assert.equal(repliesSinceContactAsk(chat.slice(0, 3)), 0); // vừa xin xong
  assert.equal(repliesSinceContactAsk(chat.slice(0, 5)), 1); // đổi size
  assert.equal(repliesSinceContactAsk(chat.slice(0, 7)), 2); // bụng to mông to
  assert.equal(repliesSinceContactAsk(chat.slice(0, 9)), 3); // phân vân màu
  assert.equal(repliesSinceContactAsk([B("Dạ vâng ạ"), C("Ok")]), -1); // bot chưa từng xin → luật thường lo
});

test("chỉ đến lượt xin lại ở lần trả lời thứ 4, không sớm hơn", () => {
  assert.equal(contactAskDue(chat.slice(0, 3)), false); // lượt 1 sau khi xin
  assert.equal(contactAskDue(chat.slice(0, 5)), false); // lượt 2
  assert.equal(contactAskDue(chat.slice(0, 7)), false); // lượt 3
  assert.equal(contactAskDue(chat.slice(0, 9)), true); // lượt 4 → xin lại
  assert.equal(contactAskDue(chat.slice(0, 9), 0), false); // 0 = tắt
  assert.equal(contactAskDue(chat.slice(0, 9), 6), false); // đặt 6 lần thì chưa tới
});

test("sau khi bot xin lại thì đếm lại từ đầu (kể cả khi xin bằng tin nhắn bồi)", () => {
  const more = [...chat, C("Giao mấy ngày vậy shop"), B("Dạ 3 đến 4 ngày ạ. Chị cho em xin số điện thoại để em lên đơn nha?")];
  assert.equal(repliesSinceContactAsk(more), 0);
  assert.equal(contactAskDue(more), false);
  // tin bồi tự gửi (không có khách nhắn) cũng tính là một lần xin
  const nudged = [...chat, B("Chị cho em xin số điện thoại nhé?")];
  assert.equal(repliesSinceContactAsk(nudged), 0);
});

test("khách nhắn liên tiếp nhiều tin trước khi bot đáp = 1 lượt", () => {
  const rows = [B("Chị cho em xin số điện thoại nha?"), C("ok"), C("để mình xem"), B("Dạ vâng ạ."), C("Giá bao nhiêu")];
  assert.equal(repliesSinceContactAsk(rows), 1);
});

test("câu xin lại: đúng phần còn thiếu, ngắn, đổi cách nói so với tin bot gần đây", () => {
  const first = cadenceContactAsk({ havePhone: false, haveAddress: true, kh: "chị", tu: "em" });
  assert.match(first, /số điện thoại/);
  assert.doesNotMatch(first, /địa chỉ/);
  const second = cadenceContactAsk({ havePhone: false, haveAddress: true, kh: "chị", tu: "em", avoid: [first] });
  assert.notEqual(second, first);
  assert.match(cadenceContactAsk({ havePhone: true, haveAddress: false, kh: "chị", tu: "em" }), /địa chỉ nhận hàng/);
  assert.match(cadenceContactAsk({ havePhone: false, haveAddress: false, kh: "chị", tu: "em" }), /số điện thoại và địa chỉ/);
  assert.equal(cadenceContactAsk({ havePhone: true, haveAddress: true }), ""); // đủ rồi thì không xin
  assert.match(cadenceContactAsk({ havePhone: false, haveAddress: true, neutral: true }), /^Mình cho shop xin/);
});

test("'Bụng to mông to', 'mình hơi mập' được nhận là khách lo dáng người; câu thường thì không", () => {
  for (const t of ["Bụng to mông to", "Mình hơi mập", "Bụng to có mặc được không"]) assert.equal(isWorryText(t), true, t);
  for (const t of ["Em gửi cho c cỡ M", "Cao 1m50 nặng 53kg", "Lấy màu trắng", "Giao mấy ngày vậy shop"]) assert.equal(isWorryText(t), false, t);
});
