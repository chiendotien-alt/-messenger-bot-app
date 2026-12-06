// Lỗi 06/12/2026 (ca thật): khách "Màu trắng sai xl dài 92p" → bot không hiểu "92p", xin lại chiều cao;
// khách "Cao 1m62" → bot hỏi đổi 92→85; khách "Không, vẫn lấy dài 92cm ạ" → bot viết "em đổi chân váy dài 92cm" (phải là "giữ").
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";
import { declinesChange, parseChangePairs, fixKeepWording } from "../lib/bodyChange.js";
import { dropUnneededHeightAsks } from "../lib/bodyCross.js";

const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
};
const attrs = productAttributes(product);
const B = (text) => ({ from: "bot", text });
const hist = [B("Bên trên em có gửi bảng màu, không biết chị đã chọn được màu nào chưa ạ?")];
const lenState = (txt) => {
  const st = attributeStatus(attrs, hist, [txt], "");
  const x = st.list[2];
  return `${x.state}${x.picked.length ? "(" + x.picked.join("+") + ")" : ""}`;
};

test("khách gõ 'dài 92p' / '92 p' = 92 phân → chiều dài đã chọn 92cm", () => {
  assert.equal(lenState("Màu trắng sai xl dài 92p"), "chosen(92cm)");
  assert.equal(lenState("Màu trắng size xl dài 92 p"), "chosen(92cm)");
  assert.equal(lenState("Màu trắng size xl 92p"), "chosen(92cm)");
});

test("'p' không bị đọc nhầm: 10p (10 phút), số ngoài bảng, số điện thoại", () => {
  assert.equal(lenState("mình đợi 10p nhé"), "missing");
  assert.equal(lenState("Màu trắng size xl dài 70p").startsWith("chosen"), false);
  assert.equal(lenState("Màu trắng size xl, sđt 0912345678"), "missing");
});

test("khách trả lời 'không, vẫn lấy ...' = từ chối đổi", () => {
  assert.equal(declinesChange("Không, vẫn lấy dài 92cm ạ"), true);
  assert.equal(declinesChange("Không, vẫn lấy ạ"), true);
  assert.equal(declinesChange("cứ lấy như cũ nha"), true);
  assert.equal(declinesChange("ok đổi đi"), false);
  assert.equal(declinesChange("lấy 85cm nha"), false);
});

const ask = "Dạ chị cao 1m62 thì dài 85cm hợp với chị ạ. Chị đang chọn dài 92cm. Chị có muốn đổi từ dài 92cm sang dài 85cm không ạ?";

test("ca thật: khách giữ 92cm mà AI viết 'em đổi' → sửa thành 'em giữ'", () => {
  const pairs = parseChangePairs(ask);
  const r = fixKeepWording(["Dạ em đổi chân váy dài 92cm cho chị nha.", "Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ."], pairs, ["92cm"]);
  assert.equal(r.messages[0], "Dạ em giữ chân váy dài 92cm cho chị nha.");
  assert.equal(r.messages[1], "Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ.");
  assert.equal(r.fixed.length, 1);
});

test("khách ĐỒNG Ý đổi sang 85cm → giữ nguyên chữ 'đổi'", () => {
  const pairs = parseChangePairs(ask);
  const r = fixKeepWording(["Dạ em đổi chân váy dài 85cm cho chị nha."], pairs, ["85cm"]);
  assert.equal(r.messages[0], "Dạ em đổi chân váy dài 85cm cho chị nha.");
  assert.equal(r.fixed.length, 0);
});

test("câu hỏi đổi, câu có 'sang', hoặc không có câu hỏi đổi trước đó → không sửa", () => {
  const pairs = parseChangePairs(ask);
  assert.equal(fixKeepWording(["Chị có muốn đổi dài 92cm không ạ?"], pairs, ["92cm"]).fixed.length, 0);
  assert.equal(fixKeepWording(["Dạ em đổi từ dài 92cm sang dài 85cm cho chị nha."], pairs, ["92cm"]).fixed.length, 0);
  assert.equal(fixKeepWording(["Dạ em đổi chân váy dài 92cm cho chị nha."], [], ["92cm"]).fixed.length, 0);
});

test("mục chiều dài đã chọn (sau khi AI dịch chính tả) → bỏ câu xin chiều cao thừa, giữ tin còn lại", () => {
  const st = attributeStatus(attrs, hist, ["Màu trắng size XL dài 92cm"], "");
  const r = dropUnneededHeightAsks(["Dạ em lấy chân váy màu trắng size XL cho chị nha.", "Em xin chiều cao để chọn chiều dài váy nha chị?"], st);
  assert.equal(r.messages.length, 1);
  assert.equal(r.dropped.length, 1);
  assert.ok(r.messages[0].includes("màu trắng size XL"));
});

test("chiều dài CHƯA chọn → vẫn được xin chiều cao", () => {
  const st = attributeStatus(attrs, hist, ["Mình lấy size S, màu kem"], "");
  assert.equal(st.list[2].state, "missing");
  const r = dropUnneededHeightAsks(["Dạ em lấy chân váy màu kem size S cho chị nha.", "Em xin chiều cao để chọn chiều dài váy nha chị ạ?"], st);
  assert.equal(r.messages.length, 2);
  assert.equal(r.dropped.length, 0);
});
