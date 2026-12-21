import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, matchValues } from "../lib/attributes.js";
import { buildBodyChangeText } from "../lib/bodyChange.js";
import { switchedSize } from "../lib/habitSize.js";
import { removeInfoAsks } from "../lib/replyDedupe.js";

// Lỗi 21/12/2026: đang ghi XL, khách "Xl đang lo chật" + "Chị hay mặc 2 xl" → phải hỏi lại rồi mới đổi 2XL.
const attrs = productAttributes({ name: "Váy Dạ", attributes: [
  { name: "Màu", values: "Đen, Kem, Nâu", how: "" },
  { name: "Size", values: "M, L, XL, 2XL, 3XL", how: "theo cân nặng" },
  { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
] });
const C = (text) => ({ from: "customer", text });
const B = (text) => ({ from: "bot", text });
const hist = [
  C("Cao 1,63 nặng 66 bụng khá to"),
  B("Dạ chị cao 1m63 thì chân váy dài 92cm là vừa đẹp ạ"),
  B("Dạ size XL phù hợp với cân nặng của mình ạ, chị đã chọn được màu nào chưa ạ?"),
  C("200 k nhé"),
  B("chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ"),
];
const ASK = "Dạ vậy em đổi sang size 2XL cho chị nhé?";
const size = (st) => st.list[1];
const is = (st, state, v) => { assert.equal(size(st).state, state, JSON.stringify(size(st))); assert.deepEqual(size(st).picked, [v]); };

for (const cur of [
  ["Chị hay mặc 2 xl"],
  ["Xl đang lo chật", "Chị hay mặc 2 xl"],
  ["Chị hay mặc 2 xl", "Xl đang lo chật", "Chị hay mặc 2 xl"], // đúng thứ tự route.js đưa vào
  ["Xl đang lo chật. Chị hay mặc 2xl"],
  ["chị mặc 2xl cơ"],
]) {
  test(`kể thói quen → hỏi lại, chưa đổi: ${cur.join(" / ")}`, () => {
    const st = attributeStatus(attrs, hist, cur);
    is(st, "confirm", "2XL");
    assert.equal(st.bodyChange?.mode, "ask");
    assert.equal(buildBodyChangeText(st.bodyChange, { kh: "chị" }), ASK);
  });
}

const asked = [...hist, C("Xl đang lo chật"), C("Chị hay mặc 2 xl"), B(ASK)];
for (const [t, v] of [["Ừ em", "2XL"], ["ok em", "2XL"], ["đúng rồi", "2XL"], ["không em", "XL"], ["thôi giữ XL", "XL"], ["0912345678 số 5 ngõ 3 Kim Mã Hà Nội", "2XL"]]) {
  test(`trả lời câu hỏi đổi: ${t} → ${v}`, () => {
    const st = attributeStatus(attrs, asked, [t]);
    is(st, "chosen", v);
    assert.equal(st.bodyChange, null);
    assert.equal(switchedSize(attributeStatus(attrs, asked, []).list, st.list), v === "2XL" ? "2XL" : "");
  });
}

test("nói thẳng đổi / lấy 2xl → đổi luôn", () => {
  for (const t of ["đổi 2xl", "lấy 2 xl", "cho chị size 2xl"]) is(attributeStatus(attrs, hist, [t]), "chosen", "2XL");
});

test("'2xl' không bị đọc thành 2 cái XL; '2 cái XL' vẫn là XL", () => {
  assert.deepEqual(matchValues(attrs[1], "size 2xl nhé, lấy 2xl"), ["2XL"]);
  assert.deepEqual(matchValues(attrs[1], "lấy 2 cái XL"), ["XL"]);
});

test("câu báo đổi size không bị cắt như câu hỏi lại", () => {
  const s = "dạ size 2xl mặc thoải mái lắm ạ, em đổi sang size 2xl cho mình nhé";
  assert.equal(removeInfoAsks(s, new Set(["size"])), s);
});
