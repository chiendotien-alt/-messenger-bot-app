// Lỗi 08/12/2026 (ca thật): bảng "75cm: cao từ 1m40 đến 1m50. 85cm: từ 1m51 đến 1m64. 92cm: từ 1m65 trở lên",
// khách nhắn "Cao 1m49 nặng 48k ..." mà bot tư vấn "dài 85cm" (đúng phải 75cm).
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";
import { heightFromMessages, lengthAdviceFor, lengthAdviceNote, fixLengthInMessages } from "../lib/lengthByHeight.js";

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
const ASK = B("chị cho em xin chiều cao với cân nặng để em chọn size và chiều dài váy nha");
const advice = (text, hist = [ASK]) => {
  const st = attributeStatus(attrs, hist, [text], "");
  return lengthAdviceFor(attrs, st, [...hist, C(text)], [text]);
};

test("ca thật: 'Cao 1m49 nặng 48k ...' → bảng ra 75cm (không phải 85cm)", () => {
  const t = "Cao 1m49 nặng 48k cho 1 váy màu đen sn 205l2 thôn8 cư bua phường buôn ma thuật 0376991094";
  assert.equal(heightFromMessages([ASK, C(t)]), 149);
  const a = advice(t);
  assert.equal(a.length, 1);
  assert.equal(a[0].label, "75cm");
});

test("các mốc của bảng: 1m40..1m50 → 75, 1m51..1m64 → 85, từ 1m65 → 92", () => {
  const pick = (h) => advice(`mình cao ${h} nặng 50kg`)[0]?.label;
  assert.equal(pick("1m45"), "75cm");
  assert.equal(pick("1m49"), "75cm");
  assert.equal(pick("1m50"), "75cm");
  assert.equal(pick("1m51"), "85cm");
  assert.equal(pick("1m57"), "85cm");
  assert.equal(pick("1m62"), "85cm");
  assert.equal(pick("1m64"), "85cm");
  assert.equal(pick("1m65"), "92cm");
  assert.equal(pick("1m70"), "92cm");
});

test("sửa tin AI nói sai: dài 85cm → 75cm cho khách cao 1m49", () => {
  const a = advice("Cao 1m49 nặng 48k");
  const r = fixLengthInMessages(["dạ chị cao 1m49 nặng 48kg thì mặc size M và lấy váy dài 85cm là vừa đẹp ạ."], a);
  assert.equal(r.messages[0], "dạ chị cao 1m49 nặng 48kg thì mặc size M và lấy váy dài 75cm là vừa đẹp ạ.");
  assert.deepEqual(r.changes, [{ from: "85cm", to: "75cm" }]);
});

test("không sửa khi AI đã nói đúng, khi liệt kê nhiều chiều dài, khi là câu hỏi", () => {
  const a = advice("Cao 1m49 nặng 48k");
  assert.equal(fixLengthInMessages(["Dạ chị cao 1m49 thì dài 75cm là vừa đẹp ạ."], a).changes.length, 0);
  assert.equal(fixLengthInMessages(["Váy em có 3 chiều dài 75 -85 -92cm ạ."], a).changes.length, 0);
  assert.equal(fixLengthInMessages(["Váy bên em có chiều dài 75cm, 85cm, 92cm chị nhé."], a).changes.length, 0);
  assert.equal(fixLengthInMessages(["Chị có muốn lấy dài 85cm không ạ?"], a).changes.length, 0);
  assert.equal(fixLengthInMessages(["Váy này giá 85k ạ."], a).changes.length, 0);
});

test("khách tự chọn / tự nhắc một chiều dài → theo khách, không sửa", () => {
  assert.equal(advice("Cao 1m49 nặng 48k lấy dài 85cm").length, 0); // khách tự nói 85cm
  const hist = [ASK, C("Cao 1m49 nặng 48k"), B("Dạ chị mặc dài 75cm ạ"), C("85 có dài quá kg")];
  const st = attributeStatus(attrs, hist.slice(0, 3), ["85 có dài quá kg"], "");
  assert.equal(lengthAdviceFor(attrs, st, hist, ["85 có dài quá kg"]).length, 0);
});

test("chưa có chiều cao → không có gợi ý", () => {
  assert.equal(advice("mình 48kg lấy màu đen").length, 0);
});

test("lời dặn AI nói rõ chiều dài đúng theo bảng", () => {
  const note = lengthAdviceNote(advice("Cao 1m49 nặng 48k"));
  assert.ok(note.includes("khách cao 1m49"));
  assert.ok(note.includes("Chiều dài váy = 75cm"));
  assert.equal(lengthAdviceNote([]), "");
});
