// Lỗi 28/11/2026: khách "đang phân vân màu trắng vs màu kem" → bot trả lời xong còn kết bằng "chị cứ thong thả chọn, cần em tư vấn thêm thì
// nhắn em nha" (nghe như đuổi khách). Chủ shop muốn bot TƯ VẤN ĐỂ KHÁCH CHỌN: gợi ý 1 màu kèm lý do, hỏi nhẹ để khách chốt.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, attributeTurnNote, softenPushyChoice, buildAttrAsk, nextAttrToAsk } from "../lib/attributes.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên." },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "Khách tự chọn hoặc khách bảo tư vấn" },
  ],
};
const attrs = productAttributes(product);
const status = attributeStatus(attrs, [B("Chị chọn màu nào ạ?")], ["C đang phân vân màu trắng vs màu kem"], "");
const clean = (msgs) => softenPushyChoice(msgs, status, { kh: "chị", tu: "em" }).messages;

test("khách đang phân vân giữa Trắng / Kem (chưa chọn)", () => {
  const color = status.list.find((x) => x.attr.name === "màu");
  assert.equal(color.state, "missing");
  assert.deepEqual(color.undecided.slice().sort(), ["Kem", "Trắng"]);
});

test("LỖI THẬT: bỏ câu 'cần em tư vấn thêm thì nhắn em nha', GIỮ câu gợi ý màu trắng và lý do", () => {
  const out = clean([
    "Dạ cả hai màu trắng và kem đều rất dễ mặc và tôn da ạ.",
    "Chị cứ thong thả chọn, cần em tư vấn thêm thì nhắn em nha.",
    "Nếu khó chọn lấy màu trắng ấy chị.",
    "Dễ mặc dễ phối đồ hơn ạ.",
  ]);
  assert.deepEqual(out, ["Dạ cả hai màu trắng và kem đều rất dễ mặc và tôn da ạ.", "Nếu khó chọn lấy màu trắng ấy chị.", "Dễ mặc dễ phối đồ hơn ạ."]);
});

test("câu hỏi nhẹ gợi ý ĐÚNG 1 màu được giữ", () => {
  const msgs = ["Dạ cả hai màu đều dễ mặc ạ.", "Em thấy màu trắng dễ phối đồ hơn, chị lấy màu trắng nha?"];
  assert.deepEqual(clean(msgs), msgs);
});

test("câu ép chọn / hỏi chọn giữa nhiều màu / hỏi chung bị bỏ và thay bằng 1 câu tư vấn hỏi nhẹ sở thích", () => {
  for (const t of ["Chị muốn lấy kem hay trắng ạ?", "Chị chọn được màu nào chưa ạ?", "Chị lấy cả hai hoặc chọn một trong hai màu giúp em nha", "Chị chọn màu trắng giúp em nha?"]) {
    const out = clean([t]);
    assert.equal(out.length, 1, t);
    assert.match(out[0], /hay mặc tông nào hơn để em gợi ý giúp chị chọn giữa trắng và kem/, t);
    assert.doesNotMatch(out[0], /cần .*nhắn/, t);
  }
});

test("câu thay thế không bao giờ là kiểu 'cần thì nhắn em'", () => {
  const out = clean(["Chị cứ thong thả chọn, cần em tư vấn thêm thì nhắn em nha."]);
  assert.doesNotMatch(out.join(" "), /nhắn em|cần em/);
});

test("lời dặn AI: tư vấn để khách chốt, không dùng câu 'cần thì nhắn em', không xin SĐT", () => {
  const note = attributeTurnNote(product, status, {});
  assert.match(note, /TƯ VẤN ĐỂ KHÁCH CHỐT/);
  assert.match(note, /KHÔNG kết bằng câu kiểu/);
  assert.match(note, /KHÔNG xin số điện thoại/);
});

test("tin nhắn bồi khi khách phân vân màu: hỏi tông khách hay mặc để gợi ý, không 'cần thì nhắn em'", () => {
  const hist = [B("Chị cho em xin chiều cao cân nặng"), C("1m50 53kg"), B("Dạ chị mặc size M, dài 75cm ạ."), B("Chị chọn màu nào ạ?")];
  const st = attributeStatus(attrs, hist, ["C đang phân vân màu trắng vs màu kem"], "");
  const ask = buildAttrAsk(nextAttrToAsk(st), st, { pronounText: "chị em" });
  assert.match(ask, /hay mặc tông nào hơn/);
  assert.doesNotMatch(ask, /nhắn em/);
});
