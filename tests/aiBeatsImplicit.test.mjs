// Yêu cầu của chủ shop 09/12/2026: shop tư vấn size, khách nhắn tiếp không phản đối (luật ghi "chọn ngầm"), rồi AI đọc được khách nói size KHÁC
// (vd "…lấy XL"/"…lấy M") → theo AI, không giữ size cũ luật ghi ngầm. Giá trị AI phải có chữ của khách làm căn cứ.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";
import { readOrder, describeItems } from "../lib/orderItems.js";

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

const base = [
  B("Bên trên em có gửi bảng màu, không biết chị đã chọn được màu nào chưa ạ?"),
  C("60kg mặc size mấy"),
  B("dạ 60kg thì mình mặc size L ạ"),
  B("chị cho em xin chiều cao để em chọn chiều dài váy nha chị ạ"),
  C("Chị mua 2 cái 350k được kg"),
  B("dạ được chị, 2 cái shop lấy 350k freeship nha chị"),
];
const ai2 = (size) => [
  { qty: 1, values: { màu: "Xanh", Size: size, "Chiều dài váy": "75cm" } },
  { qty: 1, values: { màu: "Đen", Size: size, "Chiều dài váy": "75cm" } },
];
function run(hist, cur, aiRaw) {
  const status = attributeStatus(attrs, hist, [cur], "");
  const customerTexts = hist.filter((m) => m.from === "customer").map((m) => m.text).concat(cur);
  const shopTexts = hist.filter((m) => m.from !== "customer").map((m) => m.text);
  return { status, r: readOrder({ attrs, status, aiRaw, customerTexts, shopTexts, sysQty: 2 }) };
}

test("luật ghi size L là 'chọn ngầm' (khách im lặng sau lời tư vấn của shop)", () => {
  const st = attributeStatus(attrs, base, ["Chị mua 2 cái 350k được kg"], "");
  assert.equal(st.list[0].state, "chosen");
  assert.equal(st.list[0].by, "accepted");
  assert.deepEqual(st.list[0].picked, ["L"]);
});

test("khách nhắn dài '…lấy M nha' (luật không đọc được M trơn trong tin dài), AI đọc M → theo AI, không giữ L ngầm", () => {
  const { status, r } = run(base, "Chị lấy 1xanh 1đen dài 75 cm lấy M nha", ai2("M"));
  assert.deepEqual(status.list[0].picked, ["L"]); // luật vẫn ghi L ngầm
  assert.equal(r.verdict, "ai_filled");
  assert.equal(describeItems(attrs, r.final), "1x M 75cm Xanh + 1x M 75cm Đen");
  assert.ok(r.notes.some((n) => n.includes("chọn ngầm")));
});

test("khách tự nói rõ size L (không phải chọn ngầm) mà AI ghi XL → vẫn là mâu thuẫn, theo luật", () => {
  const hist = [...base, C("Chị lấy 1xanh 1đen dài 75 cm size L nha")];
  const { status, r } = run(hist, "địa chỉ 12 Nguyễn Trãi Hà Nội 0912345678", ai2("XL"));
  assert.equal(status.list[0].by, "customer");
  assert.notEqual(r.verdict, "ai_filled");
  assert.equal(r.final, null);
});

test("AI ghi size khách không hề nhắc → bỏ bản AI (chống bịa), không đổi size ngầm", () => {
  const { r } = run(base, "Chị lấy 1xanh 1đen dài 75 cm nha", ai2("2XL"));
  assert.equal(r.verdict, "ai_invalid");
  assert.equal(r.final, null);
});

test("AI không ghi size (bỏ trống) → giữ size ngầm của luật", () => {
  const aiNoSize = [
    { qty: 1, values: { màu: "Xanh", "Chiều dài váy": "75cm" } },
    { qty: 1, values: { màu: "Đen", "Chiều dài váy": "75cm" } },
  ];
  const { r } = run(base, "Chị lấy 1xanh 1đen dài 75 cm nha", aiNoSize);
  assert.notEqual(r.final && describeItems(attrs, r.final).includes(" M "), true);
  assert.notEqual(r.verdict, "ai_invalid");
});

test("AI ghi ÍT món hơn luật → không thắng", () => {
  const aiOne = [{ qty: 1, values: { màu: "Xanh", Size: "M", "Chiều dài váy": "75cm" } }];
  const { r } = run(base, "Chị lấy 1xanh 1đen dài 75 cm lấy M nha", aiOne);
  assert.notEqual(r.verdict, "ai_filled");
});

test("ca thật (XL trong tin dài): trước đây conflict → size L; nay ra XL", () => {
  const hist = [...base];
  const { r } = run(hist, "Chị lấy 1xanh 1đen dài 75 cm lấy XL", ai2("XL"));
  assert.ok(["ai_filled", "agree"].includes(r.verdict), r.verdict);
});
