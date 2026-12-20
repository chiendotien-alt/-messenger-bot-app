import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, measuredItems, softRefusalOnly } from "../lib/attributes.js";
import { normalizeIntent, aiKeepsAdvice } from "../lib/intentLabel.js";

// Lỗi 20/12/2026: khách nói "Mình kiểm hàng nếu ko đúng là mình gửi lại nha" → bot trả lời đúng chuyện kiểm hàng
// nhưng hệ thống tự thêm 2 tin "Dạ chị nặng 52kg thì size M là vừa ạ" + "Dạ chị cao 1m55 thì chiều dài váy 85cm là vừa ạ"
// vì luật so chữ đọc "ko đúng" là khách TỪ CHỐI size / chiều dài vừa tư vấn.
const product = {
  name: "Váy Dạ Hoa",
  attributes: [
    { name: "Màu", values: "Nâu, Đen, Xanh", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
};
const attrs = productAttributes(product);
const C = (text) => ({ from: "customer", text });
const B = (text) => ({ from: "bot", text });
const hist = [
  C("Cao 155 và nặng 52kg"),
  B("dạ chị cao 1m55 nặng 52kg thì mình mặc size m chiều dài 85cm là vừa đẹp ạ"),
  B("chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha"),
];
const run = (text, opts) => attributeStatus(attrs, hist, [text], "", opts);
const pick = (st, name) => st.list.find((x) => x.attr.name === name);
const keepsAdvice = (st) => pick(st, "Size").state === "chosen" && pick(st, "Size").picked[0] === "M" && pick(st, "Chiều dài váy").state === "chosen" && pick(st, "Chiều dài váy").picked[0] === "85cm";

// ---- Việc 1: luật nhận ra chuyện kiểm hàng / gửi lại hàng ----
for (const t of [
  "Mình kiểm hàng nếu ko đúng là mình gửi lại nha",
  "Mình kiểm hàng nha",
  "nếu không đúng mình gửi lại nha",
  "Mình kiểm hàng nếu ko vừa là mình gửi lại nha",
  "Nhận hàng mình kiểm, ko ưng mình hoàn lại nha",
]) {
  test(`kiểm hàng / gửi lại không phải từ chối tư vấn: ${t}`, () => {
    const st = run(t);
    assert.ok(keepsAdvice(st), JSON.stringify(st.list.map((x) => [x.attr.name, x.state, x.picked])));
    assert.equal(measuredItems(st).length, 0);
  });
}

// ---- Từ chối thật vẫn phải được nhận ra (luật cũ không bị yếu đi) ----
for (const t of ["không lấy size M", "Không, chị muốn dài hơn", "đổi cho chị size L", "ko vừa em ơi", "thôi"]) {
  test(`khách từ chối / đổi thật vẫn theo luật: ${t}`, () => {
    const st = run(t);
    assert.ok(!keepsAdvice(st), `lẽ ra phải coi là từ chối: ${t}`);
  });
}

// ---- Việc 2: AI quyết trước với lời từ chối MỀM ----
test("softRefusalOnly: chỉ nhận lời từ chối mềm", () => {
  assert.equal(softRefusalOnly("ko đúng"), true);
  assert.equal(softRefusalOnly("ko vừa em ơi"), true);
  assert.equal(softRefusalOnly("ko ưng"), true);
  assert.equal(softRefusalOnly("không lấy"), false);
  assert.equal(softRefusalOnly("ko đúng, ko lấy"), false);
  assert.equal(softRefusalOnly("không"), false);
  assert.equal(softRefusalOnly("thôi ko vừa"), false);
  assert.equal(softRefusalOnly("ko vừa, đổi cho chị size L"), false);
  assert.equal(softRefusalOnly("chị cao 1m55"), false);
});

test("AI ghi nhãn khac + luật thấy 'ko vừa' mềm → tin AI, giữ size M và dài 85cm", () => {
  const without = run("ko vừa em ơi");
  assert.ok(!keepsAdvice(without)); // không có AI: cách cũ, theo luật
  const withAi = run("ko vừa em ơi", { aiKeepsAdvice: true });
  assert.ok(keepsAdvice(withAi));
  assert.equal(measuredItems(withAi).length, 0);
});

test("AI ghi nhãn khac nhưng khách từ chối RÕ (không lấy / đổi / dài hơn) → vẫn theo luật", () => {
  for (const t of ["không lấy size M", "Không, chị muốn dài hơn", "đổi cho chị size L", "ko vừa, đổi cho chị size L"]) {
    const st = run(t, { aiKeepsAdvice: true });
    assert.ok(!keepsAdvice(st), `vẫn phải coi là từ chối: ${t}`);
  }
});

test("tin cũ trong lịch sử không bị AI-quyết-trước đổi (chỉ tin của lượt này)", () => {
  const h2 = [...hist, C("ko vừa em ơi")];
  const st = attributeStatus(attrs, h2, ["ok"], "", { aiKeepsAdvice: true });
  assert.ok(!keepsAdvice(st));
});

test("nhãn ý khách: doi_tu_van hợp lệ, chỉ khac / xin_anh mới giữ lời tư vấn", () => {
  assert.equal(normalizeIntent("doi_tu_van"), "doi_tu_van");
  assert.equal(normalizeIntent("đổi tư vấn"), "doi_tu_van");
  assert.equal(aiKeepsAdvice("khac"), true);
  assert.equal(aiKeepsAdvice("xin_anh"), true);
  assert.equal(aiKeepsAdvice("doi_tu_van"), false);
  assert.equal(aiKeepsAdvice("tu_choi"), false);
  assert.equal(aiKeepsAdvice("do_du"), false);
  assert.equal(aiKeepsAdvice(null), false);
});
