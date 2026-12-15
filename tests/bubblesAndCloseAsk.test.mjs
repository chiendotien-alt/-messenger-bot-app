import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, attributesComplete } from "../lib/attributes.js";
import { buildAdviceConfirm, askWithinMessages } from "../lib/adviceConfirm.js";
import { splitBubbles } from "../lib/bubbles.js";
import { removeInfoAsks } from "../lib/replyDedupe.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const attrs = productAttributes({
  name: "Chân váy 3 tầng", description: "x",
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "" },
    { name: "Size", values: "S, M, L, XL, 2XL", how: "theo chiều cao cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
});
// Cuộc chat thật ngày 15/12/2026 (SĐT, địa chỉ đã đổi)
const before = [
  B("Bên trên em có gửi bảng màu, không biết chị đã chọn được màu nào chưa ạ?"),
  C("2 váy đen hồng"), C("2xl"),
  B("dạ em lấy 2 chân váy size 2XL màu đen và màu hồng nha chị\n\nEm xin chiều cao để chọn chiều dài váy nha chị?"),
];
const burst = ["Đường số 1 phường an xuyên Cà Mau 0900000000", "Cao 1m62"];
const advice = "dạ chị cao 1m62 thì chân váy dài 92cm là vừa đẹp ạ";
const order = "em lên đơn 2 chân váy đen và hồng size 2XL, dài 92cm cho chị nha";
const st = () => attributeStatus(attrs, before, burst, "");

test("khách nhận đúng 2 tin: tư vấn chiều dài + câu hỏi lên đơn, không có câu thứ ba", () => {
  for (const ai of [[`${advice}\n\n${order}, giao trong 3-4 ngày`], [`${advice}, ${order}, giao trong 3-4 ngày ạ.`], [advice, `${order}, giao trong 3-4 ngày`]]) {
    assert.ok(buildAdviceConfirm({ status: st(), messages: ai, haveContact: true, kh: "chị" }), "trạng thái phải là còn chờ khách đồng ý");
    assert.deepEqual(askWithinMessages(ai).flatMap((m) => splitBubbles(m)), [advice, `${order}?`]);
  }
});

test("khách đáp Ok → đủ thuộc tính để ghép đơn, không bị hỏi lại", () => {
  const msg = askWithinMessages([`${advice}\n\n${order}, giao trong 3-4 ngày`]);
  const after = [...before, ...burst.map(C), ...msg.map(B)];
  assert.equal(attributesComplete(attributeStatus(attrs, after, ["Ok"], "")), true);
  assert.equal(buildAdviceConfirm({ status: st(), messages: [advice], haveContact: true, recentBotTexts: msg }), null);
});

test("câu lên đơn không lặp lại giá trị thì Ok vẫn nhận chiều dài vừa tư vấn", () => {
  const msg = askWithinMessages([`${advice}\n\nEm lên đơn cho chị nha, giao trong 3-4 ngày ạ`]);
  assert.deepEqual(splitBubbles(msg[0]), [advice, "Em lên đơn cho chị nha?"]);
  assert.equal(attributesComplete(attributeStatus(attrs, [...before, ...burst.map(C), ...msg.map(B)], ["ok"], "")), true);
});

test("bộ lọc câu xin lại thông tin đã có không cắt câu hỏi lên đơn", () => {
  const ask = `${order}?`;
  assert.equal(removeInfoAsks(ask, new Set(["so dien thoai", "dia chi", "chieu cao", "can nang"])), ask);
});

test("không đụng khi AI không viết câu lên đơn, hoặc nói đã lên đơn xong, hoặc đang xin SĐT", () => {
  assert.equal(askWithinMessages([advice]), null);
  assert.equal(askWithinMessages(["Em lên đơn cho chị rồi ạ"]), null);
  assert.equal(askWithinMessages(["Chị cho em xin địa chỉ để em lên đơn nha"]), null);
});

test("tách tin: chỉ tách ở dòng trống, giữ bảng đơn và danh sách, tối đa 3 tin", () => {
  assert.deepEqual(splitBubbles("a\nb"), ["a\nb"]);
  assert.deepEqual(splitBubbles("Giá bên em:\n\n- 1 váy 195k\n\n- 2 váy 360k"), ["Giá bên em:\n- 1 váy 195k\n- 2 váy 360k"]);
  const block = "Em lên đơn ạ:\nChân váy\n\nSĐT 0900000000 · Cà Mau";
  assert.deepEqual(splitBubbles(block), [block]);
  assert.equal(splitBubbles("1\n\n2\n\n3\n\n4").length, 3);
});

test("các đoạn khác trong câu trả lời vẫn giữ nguyên chỗ xuống dòng", () => {
  const msg = askWithinMessages([`Dạ váy lụa mềm ạ.\n\n${advice}\n\n${order}, giao trong 3-4 ngày`]);
  assert.deepEqual(splitBubbles(msg[0]), ["Dạ váy lụa mềm ạ.", advice, `${order}?`]);
});
