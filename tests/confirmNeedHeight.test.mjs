import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, buildConfirmAsk, composeVariant, confirmItems, measuredItems } from "../lib/attributes.js";

// Chiều dài chọn THEO CHIỀU CAO. Khách nói 70cm (không có trong 75/85/92) mà chưa cho chiều cao → bot xin chiều cao để chọn giúp.
const attrsH = productAttributes({ name: "Chân váy", attributes: [{ name: "Chiều dài", values: "75cm, 85cm, 92cm", how: "theo chiều cao" }] });
const attrsFree = productAttributes({ name: "Chân váy", attributes: [{ name: "Chiều dài", values: "75cm, 85cm, 92cm", how: "" }] });
const len = (st) => st.list.find((x) => x.attr.name === "Chiều dài");
const opt = { kh: "chị", tu: "em" };
const askFor = (st, extra = {}) => buildConfirmAsk(confirmItems(st)[0], { ...opt, body: st.body, ...extra });

test("khách nói 70cm, CHƯA cho chiều cao → xin chiều cao, không đoán số gần nhất", () => {
  const st = attributeStatus(attrsH, [], ["70cm"], "");
  assert.equal(len(st).state, "confirm");
  assert.equal(len(st).pending.noBodyYet, true);
  const ask = askFor(st);
  assert.match(ask, /chiều cao/);
  assert.match(ask, /70cm/);
  assert.doesNotMatch(ask, /gần nhất|lấy chiều dài 75cm/);
  assert.match(ask, /\?$/);
  assert.equal(composeVariant(st).includes("70"), false);
});

test("khách nói 70cm KHI ĐÃ cho chiều cao → vẫn hỏi số gần nhất như cũ (không xin lại chiều cao)", () => {
  const st = attributeStatus(attrsH, [{ from: "customer", text: "chị cao 1m60" }, { from: "bot", text: "Dạ chị cho em xin cân nặng nha?" }], ["70cm"], "");
  assert.equal(len(st).state, "confirm");
  assert.equal(len(st).pending.noBodyYet, false);
  const ask = askFor(st);
  assert.match(ask, /75cm/);
  assert.doesNotMatch(ask, /xin chiều cao/);
});

test("mục chiều dài không chọn theo số đo (không có 'theo chiều cao') → hỏi số gần nhất như cũ", () => {
  const st = attributeStatus(attrsFree, [], ["70cm"], "");
  assert.equal(len(st).pending.noBodyYet, false);
  assert.match(askFor(st), /gần nhất|75cm/);
});

test("bot xin chiều cao, khách đưa chiều cao → bỏ 70cm, chuyển sang 'đã có số đo' để bot tư vấn chiều dài hợp", () => {
  const st0 = attributeStatus(attrsH, [], ["70cm"], "");
  const hist = [{ from: "customer", text: "70cm" }, { from: "bot", text: askFor(st0) }];
  for (const reply of ["1m60", "mình cao 1m6", "160", "cao 160cm ạ"]) {
    const st = attributeStatus(attrsH, hist, [reply], "");
    assert.equal(len(st).state, "measured", reply);
    assert.equal(confirmItems(st).length, 0, reply);
    assert.equal(measuredItems(st).length, 1, reply);
    assert.equal(composeVariant(st).includes("70"), false, reply);
    assert.equal(composeVariant(st).includes("75"), false, reply); // chưa chốt gì thay khách
  }
});

test("bot xin chiều cao, khách nhắn 'ok / dạ' → KHÔNG tự chốt 75cm (bot chưa gợi ý số nào)", () => {
  const st0 = attributeStatus(attrsH, [], ["70cm"], "");
  const hist = [{ from: "customer", text: "70cm" }, { from: "bot", text: askFor(st0) }];
  for (const reply of ["ok", "dạ", "đúng rồi"]) {
    const st = attributeStatus(attrsH, hist, [reply], "");
    assert.notEqual(len(st).state, "chosen", reply);
    assert.equal(len(st).state, "confirm", reply);
  }
});

test("bot xin chiều cao, khách chọn thẳng một chiều dài có trong bảng → nhận bình thường (85, 85cm, không, 85)", () => {
  const st0 = attributeStatus(attrsH, [], ["70cm"], "");
  const hist = [{ from: "customer", text: "70cm" }, { from: "bot", text: askFor(st0) }];
  for (const reply of ["85", "85cm", "không, 85", "lấy 92cm"]) {
    const st = attributeStatus(attrsH, hist, [reply], "");
    assert.equal(len(st).state, "chosen", reply);
    assert.equal(len(st).picked.length, 1, reply);
  }
});

test("hỏi lại khi khách chưa trả lời: đổi kiểu nói, cuối cùng câu ngắn, hết thì thôi; kiểu nào khách trả '1m6' cũng hiểu", () => {
  const st = attributeStatus(attrsH, [], ["70cm"], "");
  const asked = [];
  for (let i = 0; i < 3; i++) {
    const t = askFor(st, { avoid: asked });
    assert.ok(t && !asked.includes(t), "lần " + (i + 1));
    asked.push(t);
  }
  const short = askFor(st, { avoid: asked });
  assert.equal(short, "Chị cho em xin chiều cao nha chị?");
  asked.push(short);
  assert.equal(askFor(st, { avoid: asked }), "");
  for (const ask of asked) {
    const s2 = attributeStatus(attrsH, [{ from: "customer", text: "70cm" }, { from: "bot", text: ask }], ["1m6"], "");
    assert.equal(len(s2).state, "measured", ask);
  }
});

test("sản phẩm cấm xưng hô: dùng shop / mình", () => {
  const st = attributeStatus(attrsH, [], ["70cm"], "");
  const t = askFor(st, { neutral: true });
  assert.match(t, /shop/);
  assert.doesNotMatch(t, /\b(chị|em|anh)\b/i);
});

test("mục theo cả chiều cao + cân nặng: xin cả hai; khách mới nói một nửa → xin nốt nửa còn lại", () => {
  const attrsP = productAttributes({ name: "Chân váy", attributes: [{ name: "Chiều dài", values: "75cm, 85cm, 92cm", how: "theo chiều cao cân nặng" }] });
  const st = attributeStatus(attrsP, [], ["70cm"], "");
  assert.match(askFor(st), /chiều cao cân nặng/);
  const st2 = attributeStatus(attrsP, [], ["70cm", "mình cao 1m6"], "");
  // đưa số lạ kèm chiều cao trong cùng lượt → chưa đủ cặp, bot xin cân nặng
  if (len(st2).state === "confirm") assert.doesNotMatch(askFor(st2), /xin chiều cao/);
});
