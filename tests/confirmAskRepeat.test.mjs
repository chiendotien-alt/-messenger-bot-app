import test from "node:test";
import assert from "node:assert/strict";
import { buildConfirmAsk, productAttributes, attributeStatus } from "../lib/attributes.js";

const item = { attr: { name: "Chiều dài", values: ["75cm", "85cm", "92cm"] }, pending: { raw: "83", suggested: "85cm" }, picked: [] };
const opt = { kh: "chị", tu: "em" };

test("lần đầu: nói tự nhiên — nhắc đúng số khách nói, báo chưa có, đưa số gần nhất rồi hỏi lấy số đó", () => {
  const t = buildConfirmAsk(item, opt);
  assert.match(t, /83cm/);
  assert.match(t, /chưa có/);
  assert.match(t, /85cm/);
  assert.match(t, /\?$/);
  assert.doesNotMatch(t, /đúng không/); // không còn kiểu máy móc "Ý chị là chọn chiều dài ... đúng không chị?"
  assert.match(t, /chiều dài/i); // có tên mục để khách trả trơn "85" vẫn hiểu là trả lời về chiều dài
});

test("khách nhắn số trần (83) vẫn ghi đủ đơn vị theo bảng: 83cm", () => {
  assert.match(buildConfirmAsk(item, opt), /83cm/);
});

test("số khác nhau thì có thể đổi kiểu nói, cùng số thì ổn định", () => {
  const mk = (raw) => buildConfirmAsk({ ...item, pending: { raw, suggested: "85cm" } }, opt);
  assert.equal(mk("83cm"), mk("83cm"));
  const kinds = new Set(["70cm", "81cm", "83cm", "88cm"].map(mk).map((t) => t.replace(/\d+cm/g, "N")));
  assert.ok(kinds.size >= 2, "các số khác nhau nên có ít nhất 2 kiểu nói");
});

test("đã hỏi rồi, khách chưa trả lời → hỏi lại bằng kiểu khác, không lặp nguyên văn; cuối cùng là câu ngắn", () => {
  const asked = [];
  const seen = new Set();
  for (let i = 0; i < 3; i++) {
    const t = buildConfirmAsk(item, { ...opt, avoid: asked });
    assert.ok(t, "lần " + (i + 1) + " vẫn phải hỏi được");
    assert.ok(!seen.has(t), "không lặp nguyên văn");
    seen.add(t);
    asked.push(t);
  }
  const last = buildConfirmAsk(item, { ...opt, avoid: asked });
  assert.equal(last, "Vậy chị lấy chiều dài 85cm nha chị?");
});

test("đã hỏi hết các kiểu → không hỏi tiếp bằng câu giống hệt", () => {
  const asked = [];
  for (let i = 0; i < 4; i++) asked.push(buildConfirmAsk(item, { ...opt, avoid: asked }));
  assert.equal(buildConfirmAsk(item, { ...opt, avoid: asked }), "");
});

test("câu cũ chỉ đổi xưng hô vẫn nhận ra là đã hỏi", () => {
  const first = buildConfirmAsk(item, opt);
  const sameOtherPronoun = buildConfirmAsk(item, { kh: "mình", tu: "em" });
  assert.notEqual(buildConfirmAsk(item, { kh: "mình", tu: "em", avoid: [sameOtherPronoun] }), sameOtherPronoun);
  assert.notEqual(buildConfirmAsk(item, { ...opt, avoid: [first] }), first);
});

test("sản phẩm cấm xưng hô (neutral): dùng shop / mình", () => {
  const t = buildConfirmAsk(item, { neutral: true });
  assert.match(t, /shop/);
  assert.doesNotMatch(t, /\b(chị|em|anh)\b/i);
});

test("mọi kiểu câu hỏi: khách trả trơn \"85\" / \"không, 85\" / \"85cm\" đều được hiểu là chọn chiều dài 85cm", () => {
  const attrs = productAttributes({ name: "Chân váy", attributes: [{ name: "Chiều dài", values: "75cm, 85cm, 92cm", how: "theo chiều cao" }] });
  const asks = [];
  for (let i = 0; i < 4; i++) asks.push(buildConfirmAsk({ ...item, pending: { raw: "70cm", suggested: "75cm" } }, { ...opt, avoid: asks }));
  assert.equal(asks.filter(Boolean).length, 4);
  for (const ask of asks) {
    const hist = [{ from: "customer", text: "70cm" }, { from: "bot", text: ask }];
    for (const reply of ["85", "không, 85", "85cm", "Không, chị muốn 85cm"]) {
      const st = attributeStatus(attrs, hist, [reply], "");
      const l = st.list.find((x) => x.attr.name === "Chiều dài");
      assert.equal(l.state, "chosen", `${reply} sau câu: ${ask}`);
      assert.deepEqual(l.picked, ["85cm"], `${reply} sau câu: ${ask}`);
    }
    // khách đồng ý → chốt đúng số đã hỏi (75cm)
    const yes = attributeStatus(attrs, hist, ["đúng rồi"], "");
    assert.deepEqual(yes.list.find((x) => x.attr.name === "Chiều dài").picked, ["75cm"], ask);
  }
});
