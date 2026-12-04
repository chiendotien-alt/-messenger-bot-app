// 04/12/2026: khách ĐÃ chọn size + chiều dài, tư vấn một lúc rồi khách nói lại chiều cao / cân nặng → bot trước đây bỏ qua và xin luôn SĐT/địa chỉ.
// Giờ: bot tính lại size (theo cân nặng) và chiều dài (theo chiều cao) theo bảng của chủ shop, rồi
//   - trùng lựa chọn → báo lại cho khách (bot vẫn xin SĐT/địa chỉ như bình thường);
//   - khác lựa chọn → báo lại + hỏi khách có muốn đổi phần khác không, chờ khách trả lời.
import test from "node:test";
import assert from "node:assert/strict";
import { heightsIn, cmOf, cmToText, heightRanges, weightRanges, lengthForHeight, sizeForWeight, bodyRec } from "../lib/bodyRules.js";
import { bodyRestated, evalBodyChange, buildBodyChangeText, parseChangePairs, declinesChange, acceptsChange } from "../lib/bodyChange.js";
import { productAttributes, attributeStatus, attributeTurnNote, confirmItems } from "../lib/attributes.js";

const SIZE_HOW = "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg";
const LEN_HOW = "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên.";
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem", how: "" },
    { name: "Size", values: "S, M, L, XL, 2XL", how: SIZE_HOW },
    { name: "Chiều dài", values: "75cm, 85cm, 92cm", how: LEN_HOW },
  ],
};
const attrs = productAttributes(product);
const C = (t) => ({ from: "customer", text: t });
const S = (t) => ({ from: "shop", text: t });
const st = (s) => Object.fromEntries(s.list.map((x) => [x.attr.name, x.state === "chosen" || x.state === "confirm" ? `${x.state}:${x.picked.join("+")}` : x.state]));

// Cuộc chat: khách cao 1m58 nặng 55kg → shop tư vấn size L, dài 85cm → khách lấy màu kem. (đã chọn: Kem / L / 85cm)
const chatMatch = [
  C("Cho mình một chiếc"), S("Chị cho em xin chiều cao cân nặng nhé?"), C("cao 1m58 nặng 55kg"),
  S("Dạ chị cao 1m58 nặng 55kg thì mặc size L và lấy chân váy dài 85cm là vừa đẹp ạ."), C("Lấy màu kem nha"),
];
// Cuộc chat: khách cao 1m50 nặng 55kg → shop tư vấn size L, dài 85cm (đúng bảng thì 1m50 phải là 75cm) → khách lấy màu kem.
const chatDiff = [
  C("Cho mình một chiếc"), S("Chị cho em xin chiều cao cân nặng nhé?"), C("cao 1m50 nặng 55kg"),
  S("Dạ chị cao 1m50 nặng 55kg thì mặc size L và lấy chân váy dài 85cm là vừa đẹp ạ."), C("Lấy màu kem nha"),
];

test("Đọc bảng: chiều cao → chiều dài (nhiều cách viết) và cân nặng → size", () => {
  assert.deepEqual(heightRanges(attrs[2]).map((r) => [r.label, r.min, r.max]), [["75cm", 140, 150], ["85cm", 151, 164], ["92cm", 165, Infinity]]);
  assert.deepEqual(weightRanges(attrs[1]).map((r) => r.label), ["S", "M", "L", "XL", "2XL"]);
  // chủ shop viết số trước, mỗi giá trị 1 dòng
  const alt = { name: "Chiều dài", values: ["70cm", "80cm", "90cm"], how: "1m40-1m50: 70cm\n1m51-1m60: 80cm\n1m61 trở lên: 90cm" };
  assert.deepEqual(heightRanges(alt).map((r) => [r.label, r.min, r.max]), [["70cm", 140, 150], ["80cm", 151, 160], ["90cm", 161, Infinity]]);
  // bảng chỉ ghi chung "theo chiều cao" → không đọc được, KHÔNG đoán
  assert.deepEqual(heightRanges({ name: "Chiều dài", values: ["75cm", "85cm"], how: "theo chiều cao" }), []);
});

test("Chiều cao khách viết: 1m55, 1,55m, 155cm, cao 160, m160, 1m rưỡi, 1m5", () => {
  for (const [t, cm] of [["cao 1m55 nặng 52kg", 155], ["1,6m 55kg", 160], ["155cm", 155], ["cao 160", 160], ["m160 50kg", 160], ["mình cao 1m rưỡi", 150], ["1m5", 150]]) {
    assert.deepEqual(heightsIn(t), [cm], t);
  }
  assert.equal(cmToText(155), "1m55");
  assert.equal(cmToText(150), "1m50");
  assert.equal(cmOf("1m60"), 160);
});

test("Tính chiều dài / size theo số đo: đúng mốc, mốc biên, vượt bảng thì không đoán", () => {
  const hr = heightRanges(attrs[2]);
  for (const [cm, want] of [[135, "75cm"], [150, "75cm"], [151, "85cm"], [164, "85cm"], [165, "92cm"], [185, "92cm"]]) assert.equal(lengthForHeight(hr, cm).label, want, String(cm));
  const wr = weightRanges(attrs[1]);
  assert.equal(sizeForWeight(wr, 55).label, "L");
  assert.equal(sizeForWeight(wr, 90), null);
  assert.deepEqual(bodyRec(attrs[1], { cm: 155, kg: 52 }), { label: "M", basis: "weight" });
  assert.deepEqual(bodyRec(attrs[2], { cm: 155, kg: 52 }), { label: "85cm", basis: "height" });
  assert.equal(bodyRec(attrs[2], { kg: 52 }), null); // chiều dài cần chiều cao
  assert.equal(bodyRec(attrs[0], { cm: 155, kg: 52 }), null); // Màu không theo số đo
});

test("Số đo khách nói lượt này: lấy tin mới nhất; tin nói 2 số khác nhau thì không đoán", () => {
  assert.deepEqual(bodyRestated(["Chị cao 1m55 nặng 52kg nha"]), { cm: 155, kg: 52 });
  assert.deepEqual(bodyRestated(["cao 1m50", "nặng 48kg"]), { cm: 150, kg: 48 });
  assert.deepEqual(bodyRestated(["mình 59kg bạn mình 68kg"]), { cm: 0, kg: 0 });
  assert.deepEqual(bodyRestated(["Cho mình màu kem"]), { cm: 0, kg: 0 });
});

test("TRÙNG lựa chọn → hệ thống báo lại (mode report), không hỏi đổi", () => {
  const s = attributeStatus(attrs, chatMatch, ["mình cao 1m58 nặng 55kg đó"], "");
  assert.equal(s.bodyChange?.mode, "report");
  assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "chosen:L", "Chiều dài": "chosen:85cm" });
  assert.equal(confirmItems(s).length, 0);
  assert.equal(
    buildBodyChangeText(s.bodyChange, { kh: "chị" }),
    "Dạ chị cao 1m58 nặng 55kg thì size L và dài 85cm là vừa đẹp ạ, đúng với size và chiều dài chị đã chọn rồi nha.",
  );
  // dặn AI không nói lại, hệ thống đã tự báo
  assert.match(attributeTurnNote(product, s, {}), /ĐÃ TỰ BÁO LẠI/);
});

test("Chỉ nói lại cân nặng → chỉ so size (chiều dài theo chiều cao, không đụng)", () => {
  const s = attributeStatus(attrs, chatMatch, ["nhầm mình nặng 55kg thôi"], "");
  assert.equal(s.bodyChange?.mode, "report");
  assert.deepEqual(s.bodyChange.items.map((x) => x.attrName), ["Size"]);
  assert.equal(buildBodyChangeText(s.bodyChange, { kh: "chị" }), "Dạ chị nặng 55kg thì size L là vừa đẹp ạ, đúng với size chị đã chọn rồi nha.");
});

test("KHÁC lựa chọn (cả size và chiều dài) → báo lại + hỏi đổi, chờ khách trả lời (mode ask)", () => {
  const s = attributeStatus(attrs, chatDiff, ["mình cao 1m50 nặng 48kg"], "");
  assert.equal(s.bodyChange?.mode, "ask");
  assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "confirm:M", "Chiều dài": "confirm:75cm" });
  assert.equal(confirmItems(s).every((x) => x.fresh && x.pending.kind === "bodyChange"), true);
  assert.equal(
    buildBodyChangeText(s.bodyChange, { kh: "chị" }),
    "Dạ chị cao 1m50 nặng 48kg thì size M và dài 75cm hợp với chị ạ. Chị đang chọn size L và dài 85cm. Chị có muốn đổi từ size L sang size M, từ dài 85cm sang dài 75cm không ạ?",
  );
  assert.match(attributeTurnNote(product, s, {}), /CÒN MỤC CHỜ KHÁCH XÁC NHẬN/);
});

test("KHÁC lựa chọn một phần (size đúng, chiều dài khác) → chỉ hỏi đổi chiều dài", () => {
  const s = attributeStatus(attrs, chatDiff, ["mình cao 1m50 nặng 55kg"], "");
  assert.equal(s.bodyChange?.mode, "ask");
  assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "chosen:L", "Chiều dài": "confirm:75cm" });
  assert.equal(
    buildBodyChangeText(s.bodyChange, { kh: "chị" }),
    "Dạ chị cao 1m50 nặng 55kg thì size L và dài 75cm hợp với chị ạ. Size L đúng như chị chọn, còn chiều dài chị đang chọn là 85cm, chị có muốn đổi từ dài 85cm sang dài 75cm không ạ?",
  );
});

test("Sản phẩm cấm xưng hô anh/chị → câu hỏi dùng 'mình', không có 'chị'", () => {
  const s = attributeStatus(attrs, chatDiff, ["mình cao 1m50 nặng 48kg"], "");
  assert.doesNotMatch(buildBodyChangeText(s.bodyChange, { neutral: true, kh: "chị" }), /chị|anh/);
});

// Lượt sau: lịch sử đã có câu hỏi đổi của hệ thống
const askS = attributeStatus(attrs, chatDiff, ["mình cao 1m50 nặng 48kg"], "");
const chatAsked = [...chatDiff, C("mình cao 1m50 nặng 48kg"), S(buildBodyChangeText(askS.bodyChange, { kh: "chị" }))];

test("Khách ĐỒNG Ý đổi (đổi đi / ok đổi nha chị / vâng / dạ / được) → lấy giá trị theo số đo", () => {
  for (const r of ["đổi đi", "ok đổi nha chị", "vâng", "dạ", "được", "ok"]) {
    const s = attributeStatus(attrs, chatAsked, [r], "");
    assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "chosen:M", "Chiều dài": "chosen:75cm" }, r);
    assert.equal(s.bodyChange, null, r);
  }
});

test("Khách KHÔNG đổi (không đổi / giữ nguyên / thôi) → giữ lựa chọn cũ", () => {
  for (const r of ["không đổi", "ko đổi nha", "giữ nguyên nha", "giữ như cũ nha chị", "thôi"]) {
    const s = attributeStatus(attrs, chatAsked, [r], "");
    assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "chosen:L", "Chiều dài": "chosen:85cm" }, r);
  }
});

test("Khách tự nói giá trị → theo khách (lấy size L thôi / size M dài 85 nhé)", () => {
  assert.deepEqual(st(attributeStatus(attrs, chatAsked, ["lấy size L thôi"], "")), { Màu: "chosen:Kem", Size: "chosen:L", "Chiều dài": "chosen:85cm" });
  assert.deepEqual(st(attributeStatus(attrs, chatAsked, ["size M dài 85 nhé"], "")), { Màu: "chosen:Kem", Size: "chosen:M", "Chiều dài": "chosen:85cm" });
});

test("Khách chưa trả lời mà gửi tên + SĐT + địa chỉ → vẫn chờ (chưa chốt đổi), AI được dặn hỏi lại ngắn", () => {
  const s = attributeStatus(attrs, chatAsked, ["Nguyễn Thị Hoa 0965263789 thị trấn Nông Cống, Thanh Hóa"], "");
  assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "confirm:M", "Chiều dài": "confirm:75cm" });
  assert.equal(confirmItems(s).some((x) => x.fresh), false); // không phải câu hỏi mới → hệ thống không gửi lại nguyên câu cũ
  assert.match(attributeTurnNote(product, s, {}), /CHƯA trả lời rõ/);
});

test("Khách đã từ chối đổi rồi, sau đó nói lại đúng số đo đó → không báo / không hỏi lại", () => {
  const h = [...chatAsked, C("không đổi"), S("Dạ vâng em giữ size L, dài 85cm cho chị nha. Chị cho em xin số điện thoại và địa chỉ nhận hàng nha.")];
  const s = attributeStatus(attrs, h, ["mình cao 1m50 nặng 48kg nha"], "");
  assert.equal(s.bodyChange, null);
  assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "chosen:L", "Chiều dài": "chosen:85cm" });
});

test("Khách vừa nói số đo vừa tự chọn size trong cùng tin → theo khách, chỉ so mục còn lại", () => {
  const s = attributeStatus(attrs, chatMatch, ["mình cao 1m58 nặng 55kg lấy size XL"], "");
  assert.deepEqual(st(s), { Màu: "chosen:Kem", Size: "chosen:XL", "Chiều dài": "chosen:85cm" });
  assert.deepEqual(s.bodyChange?.items.map((x) => x.attrName), ["Chiều dài"]);
});

test("Tin không có số đo / chưa chọn gì → không báo gì", () => {
  assert.equal(attributeStatus(attrs, chatMatch, ["Nguyễn Thị Hoa 0965263789 thị trấn Nông Cống"], "").bodyChange, null);
  // khách chưa chọn size/chiều dài (mới đưa số đo lần đầu) → luồng cũ, không phải "nói lại số đo"
  const s = attributeStatus(attrs, [C("Cho mình một chiếc"), S("Chị cho em xin chiều cao cân nặng nhé?")], ["cao 1m58 nặng 55kg"], "");
  assert.equal(s.bodyChange, null);
});

test("Bảng 'Cách chọn' không đọc được hoặc số đo vượt bảng → không đoán, không báo", () => {
  const p2 = { name: "Váy", attributes: [{ name: "Size", values: "S, M, L", how: "theo chiều cao cân nặng" }, { name: "Chiều dài", values: "75cm, 85cm", how: "theo chiều cao" }] };
  const a2 = productAttributes(p2);
  const chat = [C("cao 1m58 nặng 55kg"), S("Dạ size L dài 85cm là vừa đẹp ạ."), C("ok lấy size L dài 85cm")];
  assert.equal(attributeStatus(a2, chat, ["mình cao 1m50 nặng 48kg"], "").bodyChange, null);
  // nặng hơn mốc cao nhất của bảng → size không có trong bảng, chỉ so chiều dài
  const s = attributeStatus(attrs, chatMatch, ["mình cao 1m58 nặng 90kg"], "");
  assert.deepEqual(s.bodyChange?.items.map((x) => x.attrName), ["Chiều dài"]);
});

test("Nhận lại câu hỏi đổi đã gửi + nhận lời khách", () => {
  assert.deepEqual(parseChangePairs("Chị có muốn đổi từ size L sang size M, từ dài 85cm sang dài 75cm không ạ?"), [
    { from: "size L", to: "size M" },
    { from: "dài 85cm", to: "dài 75cm" },
  ]);
  assert.deepEqual(parseChangePairs("Dạ chị cho em xin số điện thoại nha"), []);
  assert.equal(declinesChange("đổi không?"), false);
  assert.equal(acceptsChange("đổi không?"), false);
  assert.equal(acceptsChange("không đổi"), false);
  assert.equal(declinesChange("không đổi"), true);
});
