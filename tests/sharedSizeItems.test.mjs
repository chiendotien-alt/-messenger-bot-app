// Lỗi 11/12/2026 (ca thật): khách "... Sz 2XL :1 váy xanh 1 váy đen." → bảng đơn chỉ có màu, mất size và chiều dài.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, summaryDetail } from "../lib/attributes.js";
import { readOrder } from "../lib/orderItems.js";
import { deriveOrderFacts } from "../lib/orderFacts.js";
import { buildSummaryText } from "../lib/priceLadder.js";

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
const hist = [
  C("65ky 160 sz mấy?"),
  B("Dạ chị cao 1m60 nặng 65kg thì mặc size XL và chọn chiều dài 85cm là vừa đẹp ạ."),
  B("Chị lấy chân váy màu nào ạ?"),
];
const real = "Gửi về 46A Lý Bôn p2 TPCM tỉnh Cà Mau 0919030422.          Sz 2XL :1 váy xanh  1 váy đen.";
const lines = (st) => summaryDetail(st, 2).items.map((it) => it.parts.join(", "));

test("ca thật: size nói một lần cho cả đơn → ghi vào cả 2 váy", () => {
  const st = attributeStatus(attrs, hist, [real], "");
  assert.deepEqual(lines(st), ["Màu xanh, size 2XL, dài 85cm", "Màu đen, size 2XL, dài 85cm"]);
  const block = buildSummaryText({ product, ctx: null, noPrice: true, bare: true, detail: summaryDetail(st, 2), info: { phone: "0919030422", address: "46A Lý Bôn, phường 2, Cà Mau" } });
  assert.match(block, /Màu xanh, size 2XL, dài 85cm, SL:1\nMàu đen, size 2XL, dài 85cm, SL:1/);
  // danh sách được lưu không mang giá trị gắn thêm (để khách đổi sau đó không bị giá trị cũ đè)
  assert.ok(st.itemsRaw.every((it) => it.values[0] === undefined && it.values[1] === undefined));
});

test("mỗi váy một size → giữ riêng từng váy", () => {
  const st = attributeStatus(attrs, hist, ["1 váy xanh size XL, 1 váy đen size 2XL"], "");
  assert.deepEqual(lines(st), ["Màu xanh, size XL, dài 85cm", "Màu đen, size 2XL, dài 85cm"]);
});

test("nói 2 size mà không rõ váy nào → không đoán", () => {
  const st = attributeStatus(attrs, hist, ["Sz XL và 2XL: 1 váy xanh 1 váy đen"], "");
  assert.ok(lines(st).every((l) => !l.includes("size")));
});

test("AI ghi đủ size/chiều dài hoặc không ghi → đều khớp, không báo mâu thuẫn", () => {
  const st = attributeStatus(attrs, hist, [real], "");
  const run = (extra) => readOrder({
    attrs, status: st, customerTexts: ["65ky 160 sz mấy?", real], shopTexts: hist.filter((m) => m.from === "bot").map((m) => m.text), sysQty: 2,
    aiRaw: [{ qty: 1, values: { màu: "Xanh", ...extra } }, { qty: 1, values: { màu: "Đen", ...extra } }],
  }).verdict;
  assert.equal(run({ Size: "2XL", "Chiều dài váy": "85cm" }), "agree");
  assert.equal(run({}), "agree");
});

test("đơn lưu ghi đủ size; khách đổi chiều dài sau đó → lấy chiều dài mới", () => {
  const first = deriveOrderFacts({ product, messages: [...hist, C(real)] });
  assert.ok(first.lines.every((l) => l.specs.join(" ").includes("2XL") && l.specs.join(" ").includes("85cm")));
  const later = deriveOrderFacts({ product, messages: [...hist, C(real), C("đổi sang dài 92cm nha")], savedItems: { items: first.status.itemsRaw.map((it) => ({ qty: it.qty, values: { màu: it.values[2] } })), src: real } });
  const text = JSON.stringify(later.lines);
  assert.ok(text.includes("92cm") && !text.includes("85cm"));
});
