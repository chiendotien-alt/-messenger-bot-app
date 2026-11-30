// Lỗi 29/11/2026 (khách Nguyễn Hiên): chọn đủ váy/màu/size, nhắn lo "M sợ to ý", bot trấn an rồi khách im lặng; tin bồi chỉ xin lại SĐT.
// Chủ shop muốn bồi: "Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!" (1 lần, sau đó xin SĐT bình thường).
import test from "node:test";
import assert from "node:assert/strict";
import { customerDoubtedAfterContactAsk, doubtNudgeText } from "../lib/doubtNudge.js";
import { composeNudge } from "../lib/nudge.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });

// Đoạn chat thật của khách Nguyễn Hiên
const hien = [
  B("Bên trên em có gửi ảnh màu và bảng chọn size - chiều dài váy, chị ưng màu nào nhắn em nha!"),
  C("Váy 75cm màu đen"),
  B("Em xin cân nặng để chọn size váy ạ?"),
  C("Size 48kg 1.50"),
  B("dạ chị nặng 48kg thì mình mặc size M ạ."),
  B("chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ"),
  C("M sợ to ý"),
  B("dạ size M phù hợp cho cân nặng từ 47kg đến 53kg nên chị yên tâm mặc vừa vặn ạ"),
  B("Chị gửi em số điện thoại và địa chỉ nhận hàng nhé?"),
];

test("khách lo ngại sau khi shop xin SĐT/địa chỉ → cần bồi câu 'còn băn khoăn gì không'", () => {
  assert.equal(customerDoubtedAfterContactAsk(hien), true);
});

test("không lo ngại / shop chưa xin SĐT / đã bồi câu băn khoăn rồi → không", () => {
  assert.equal(customerDoubtedAfterContactAsk([B("Chị cho em xin SĐT nha?"), C("Ok chị gửi sau"), B("Dạ vâng ạ")]), false);
  assert.equal(customerDoubtedAfterContactAsk([C("M sợ to ý"), B("Dạ chị yên tâm ạ")]), false); // shop chưa xin gì
  const done = [...hien, B("Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!")];
  assert.equal(customerDoubtedAfterContactAsk(done), false);
});

test("câu bồi: đúng lời chủ shop, đổi cách nói nếu vừa dùng", () => {
  assert.equal(doubtNudgeText({ kh: "chị", tu: "em" }), "Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!");
  const second = doubtNudgeText({ kh: "chị", tu: "em", avoid: ["Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!"] });
  assert.match(second, /luôn nhé/);
  assert.match(doubtNudgeText({ neutral: true }), /^Mình còn băn khoăn gì không ạ, shop lên đơn cho mình nhé!/);
});

const product = {
  id: "1", name: "Chân váy 3 tầng", description: "", notes: "", openingScript: "",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg", ask: "Em xin cân nặng để chọn size váy a?" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên.", ask: "Em xin chiều cao để chọn chiều dài váy nha chị?" },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "Khách tự chọn hoặc khách bảo tư vấn", ask: "Chị đã chọn được màu chân váy nào bên em chưa ạ?" },
  ],
  attributeGroups: [{ name: "Bộ kích thước", members: ["Size", "Chiều dài váy"], ask: "Chị cho em xin chiều cao cân nặng để em chọn váy nha?" }],
};

async function nudge(msgs) {
  let aiCalled = false;
  const io = {
    getRecentMessages: async () => msgs,
    getCustomerInfo: async () => ({}),
    getRecentOutgoingWithAge: async () => msgs.filter((m) => m.from === "bot").map((m) => ({ text: m.text, ageMs: 200000 })).reverse(),
    getCustomerName: async () => "Hien",
    askGeminiJson: async () => { aiCalled = true; return ""; },
  };
  const r = await composeNudge({ id: "c", name: "Hien", pageId: "p", productId: "1", hasPhone: false }, [], ["k"], [product], "", 5000, io);
  return { message: r.message || "", aiCalled };
}

test("LỖI THẬT (tin bồi thật): khách Nguyễn Hiên chọn đủ, từng lo, im lặng → 'Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!'", async () => {
  const r = await nudge(hien);
  assert.equal(r.message, "Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!");
  assert.equal(r.aiCalled, false);
});

test("khách chọn đủ, KHÔNG lo ngại gì → vẫn bồi xin SĐT + địa chỉ như cũ", async () => {
  const calm = hien.filter((m) => m.text !== "M sợ to ý" && !/yên tâm mặc vừa vặn/.test(m.text));
  const r = await nudge(calm);
  assert.match(r.message, /số điện thoại/);
  assert.doesNotMatch(r.message, /băn khoăn/);
});

test("đã bồi câu băn khoăn rồi mà khách vẫn im → lần bồi sau quay lại xin SĐT/địa chỉ", async () => {
  const r = await nudge([...hien, B("Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!")]);
  assert.match(r.message, /số điện thoại/);
  assert.doesNotMatch(r.message, /băn khoăn/);
});
