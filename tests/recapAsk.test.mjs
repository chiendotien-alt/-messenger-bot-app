import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus } from "../lib/attributes.js";
import { removeInfoAsks, askedTopics, isRecapAsk, softenRepeatedInfoAsks } from "../lib/replyDedupe.js";
import { recapParts, buildRecapMessages, alreadyRecapped, pruneOrphanRecap, productNounOf, applyRecapPlan, stripAiRecap, hasSoftRecap } from "../lib/recapAsk.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const product = {
  name: "Chân váy 3 tầng", description: "x",
  priceLadder: [{ qty: 1, list: "195k", steps: "", floor: "195k" }, { qty: 2, list: "360k", steps: "", floor: "360k" }],
  attributes: [
    { name: "Màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "" },
    { name: "Size", values: "S, M, L, XL, 2XL", how: "theo cân nặng: S 37-46, M 47-53, L 54-60, XL 61-67, 2XL 68-75" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao: 1m40 75cm, 1m47-1m50 85cm, 1m57-1m60 92cm" },
  ],
};
const attrs = productAttributes(product);
const bang = B("Bên em có 8 màu, chị chọn được màu nào chưa ạ?");
const askBody = B("Dạ em lấy cho chị nha. Chị cho em xin chiều cao cân nặng để em chọn size ạ!");
const burst = ["1m45", "60kg"];
const advice = "Dạ chị cao 1m45 nặng 60kg thì mình mặc size L và lấy chân váy dài 75cm là vừa đẹp ạ.";
const ASK = "Chị cho em xin số điện thoại và địa chỉ nhận hàng ạ.";

// Cuộc chat 02/12: khách chọn màu đen, rồi đưa 1m45 + 60kg → bot tư vấn size L, dài 75cm
const chatDen = [C("Cho xem bảng màu"), bang, C("Màu đen"), askBody];
const statusOf = (hist, cur) => attributeStatus(attrs, hist, cur, "");
const msgsOf = (st, o = {}) => buildRecapMessages({ parts: recapParts({ status: st, messages: [advice], qty: o.qty }), productName: product.name, ...o });

test("tên gọi ngắn của sản phẩm", () => {
  assert.equal(productNounOf("Chân váy 3 tầng"), "chân váy");
  assert.equal(productNounOf("Chân váy xếp ly cạp chun cao cấp"), ""); // quá dài → bỏ
  assert.equal(productNounOf(""), "");
});

test("MẪU 1 — 1 váy: tin 1 đọc lại đơn, tin 2 xin thông tin (2 tin RIÊNG)", () => {
  const [recap, ask] = msgsOf(statusOf(chatDen, burst));
  assert.equal(recap, "Em lên đơn cho chị chân váy màu đen size L dài 75cm nha chị.");
  assert.equal(ask, ASK);
});

test("MẪU 2 — 2 váy giống nhau: nói rõ số lượng", () => {
  const st = statusOf([C("Cho xem bảng màu"), bang, C("Lấy 2 cái màu đen"), askBody], burst);
  const [recap] = msgsOf(st, { qty: 2 });
  assert.equal(recap, "Em lên đơn cho chị 2 chân váy màu đen size L dài 75cm nha chị.");
});

test("MẪU 3 — 2 váy 2 màu khác nhau, cùng size: 'màu kem và hồng'", () => {
  const st = statusOf([C("Cho xem bảng màu"), bang, C("Lấy e 2 cái màu kem vs màu hồng Ak"), askBody], burst);
  const [recap, ask] = msgsOf(st);
  assert.equal(recap, "Em lên đơn cho chị 2 chân váy màu kem và hồng size L dài 75cm nha chị.");
  assert.equal(ask, ASK);
});

test("MẪU 4 — 2 váy khác hẳn nhau: mỗi váy 1 dòng", () => {
  const st = statusOf([C("Cho xem bảng màu"), bang], ["Cho 1 chân váy màu kem dài 75cm size M, 1 váy màu trắng dài 92cm size XL"]);
  const [recap, ask] = msgsOf(st);
  assert.equal(
    recap,
    "Em lên đơn cho chị 2 chân váy nha chị:\n- 1 chân váy màu kem size M dài 75cm\n- 1 chân váy màu trắng size XL dài 92cm"
  );
  assert.equal(ask, ASK);
});

test("khách tự chọn đủ cả 3 mục → vẫn đọc lại đơn", () => {
  const st = statusOf([...chatDen], ["size M dài 85cm"]);
  const parts = recapParts({ status: st, messages: ["Dạ em ghi nhận rồi ạ."] });
  assert.ok(parts, "phải ghép được");
  assert.deepEqual(parts.pieces, ["màu đen", "size M", "dài 85cm"]);
});

test("AI chưa nói rõ giá trị / còn thiếu màu → không đoán, trả null", () => {
  const st = statusOf(chatDen, burst);
  assert.equal(recapParts({ status: st, messages: ["Dạ em xin lỗi chị chờ em chút ạ."] }), null);
  const thieuMau = statusOf([C("Cho xem bảng màu"), bang], burst);
  assert.equal(recapParts({ status: thieuMau, messages: [advice] }), null);
});

test("xưng hô trung tính (shop) và khách xưng anh", () => {
  const st = statusOf(chatDen, burst);
  const parts = recapParts({ status: st, messages: [advice] });
  assert.deepEqual(buildRecapMessages({ parts, productName: product.name, neutral: true }), [
    "Shop lên đơn chân váy màu đen size L dài 75cm nha.",
    "Shop xin số điện thoại và địa chỉ nhận hàng ạ.",
  ]);
  assert.deepEqual(buildRecapMessages({ parts, productName: product.name, kh: "anh", tu: "em" }), [
    "Em lên đơn cho anh chân váy màu đen size L dài 75cm nha anh.",
    "Anh cho em xin số điện thoại và địa chỉ nhận hàng ạ.",
  ]);
});

test("tên sản phẩm quá dài → bỏ tên, câu vẫn tự nhiên; nhiều cái thì nói 'cái'", () => {
  const st = statusOf([C("Cho xem bảng màu"), bang, C("Lấy 2 cái màu đen"), askBody], burst);
  const parts = recapParts({ status: st, messages: [advice], qty: 2 });
  const [recap] = buildRecapMessages({ parts, productName: "Chân váy xếp ly cạp chun cao cấp" });
  assert.equal(recap, "Em lên đơn cho chị 2 cái màu đen size L dài 75cm nha chị.");
});

test("alreadyRecapped: câu xin cũ KHÔNG có đọc lại đơn → false (dù tin tư vấn có nói size/dài)", () => {
  const parts = recapParts({ status: statusOf(chatDen, burst), messages: [advice] });
  assert.equal(alreadyRecapped([advice, "Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ"], parts), false);
  assert.equal(alreadyRecapped([advice], parts), false);
});

test("alreadyRecapped: AI tự đọc lại đủ (1 câu, 2 câu liền nhau, hoặc 2 tin) → true", () => {
  const parts = recapParts({ status: statusOf(chatDen, burst), messages: [advice] });
  const [recap, ask] = msgsOf(statusOf(chatDen, burst));
  assert.equal(alreadyRecapped([advice, recap, ask], parts), true);
  assert.equal(alreadyRecapped(["Dạ em lấy chân váy màu đen size L dài 75cm cho chị nha.", "Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ"], parts), true);
});

test("alreadyRecapped: đơn nhiều váy — AI tự ghi lại 2 váy rồi mới xin → true; chỉ nói '2 váy' chung chung → false", () => {
  const st = statusOf([C("Cho xem bảng màu"), bang], ["Cho 1 chân váy màu kem dài 75cm size M, 1 váy màu trắng dài 92cm size XL"]);
  const parts = recapParts({ status: st, messages: [] });
  assert.equal(
    alreadyRecapped(["Dạ em ghi nhận chị lấy 2 váy: 1 váy màu kem size M dài 75cm và 1 váy màu trắng size XL dài 92cm ạ.", "Chị cho em xin số điện thoại và địa chỉ nhận hàng ạ"], parts),
    true
  );
  assert.equal(alreadyRecapped(["Dạ em ghi nhận đơn 2 váy của chị ạ.", "Chị cho em xin số điện thoại và địa chỉ nhận hàng ạ"], parts), false);
});

test("pruneOrphanRecap: tin xin thông tin còn → giữ cả 2; tin xin bị bỏ → bỏ luôn tin đọc lại đơn; không đụng câu AI tự viết", () => {
  const [recap, ask] = msgsOf(statusOf(chatDen, burst));
  assert.deepEqual(pruneOrphanRecap([advice, recap, ask], recap), [advice, recap, ask]);
  assert.deepEqual(pruneOrphanRecap([advice, recap], recap), [advice]);
  assert.deepEqual(pruneOrphanRecap([advice, recap, "Dạ vải mềm mát lắm ạ."], recap), [advice, "Dạ vải mềm mát lắm ạ."]);
  assert.deepEqual(pruneOrphanRecap([advice, recap], ""), [advice, recap]); // không có recap hệ thống → không đụng gì
  assert.deepEqual(pruneOrphanRecap([advice, "Dạ em lên đơn cho chị rồi ạ."], recap), [advice, "Dạ em lên đơn cho chị rồi ạ."]);
});

// ---- Bộ lọc chống hỏi lặp: câu AI tự viết GỘP đọc lại đơn + xin trong 1 câu vẫn phải được coi là một khối ----
const combined = "Em lên đơn cho chị chân váy màu đen size L dài 75cm nha chị, chị cho em xin số điện thoại và địa chỉ nhận hàng ạ.";

test("bộ lọc nhận ra câu gộp (AI tự viết) và chỉ tính vế xin SĐT/địa chỉ", () => {
  assert.equal(isRecapAsk(combined), true);
  assert.equal(isRecapAsk("Dạ chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ"), false);
  assert.equal(isRecapAsk("Dạ em lên đơn cho chị rồi ạ, chị cho em xin địa chỉ nhé"), false);
  assert.deepEqual([...askedTopics(combined)].sort(), ["dia chi", "so dien thoai"]);
});

test("câu gộp: lần đầu / chỉ bị chặn màu-size → giữ nguyên; SĐT vừa hỏi hoặc khách lo lắng → bỏ CẢ câu (không để cụt)", () => {
  assert.equal(removeInfoAsks(combined, new Set()), combined);
  assert.equal(removeInfoAsks(combined, new Set(["mau", "size"])), combined);
  assert.equal(removeInfoAsks(combined, new Set(["so dien thoai", "dia chi"])), "");
  assert.equal(removeInfoAsks(advice + "\n" + combined, new Set(["so dien thoai", "dia chi"])), advice);
});

test("tin xin thông tin riêng (kiểu mới): bị chặn thì bỏ, không bị chặn thì giữ", () => {
  assert.equal(removeInfoAsks(ASK, new Set(["so dien thoai", "dia chi"])), "");
  assert.equal(removeInfoAsks(ASK, new Set()), ASK);
  // tin đọc lại đơn không phải câu hỏi → bộ lọc không đụng tới
  const [recap] = msgsOf(statusOf(chatDen, burst));
  assert.equal(removeInfoAsks(recap, new Set(["mau", "size", "so dien thoai", "dia chi"])), recap);
});

test("hỏi lại SĐT lần sau (hết thời gian chờ) → câu xin NGẮN, vẫn giữ vế đọc lại đơn của câu gộp", () => {
  const rows = [{ text: combined, ageMs: 600000 }];
  const out = softenRepeatedInfoAsks(combined, rows, { neutral: false });
  assert.ok(/lên đơn cho chị chân váy màu đen size L dài 75cm nha chị/.test(out), out);
  assert.ok(/số điện thoại|địa chỉ|SĐT/i.test(out), out);
});

// ---- Lỗi chụp màn hình 03/12: AI tự viết sẵn "Em lên đơn cho chị ..." trong tin tư vấn → hệ thống thêm nữa → lặp 2 lần ----
// Sản phẩm thật xếp bảng thuộc tính: Size, Chiều dài váy, Màu (màu ở CUỐI)
const productSizeFirst = {
  ...product,
  attributes: [product.attributes[1], product.attributes[2], product.attributes[0]],
};
const attrs2 = productAttributes(productSizeFirst);
const chatMai = [
  C("Chị 44kg mặc sz gì"), B("Dạ chị nặng 44kg thì mình mặc size S ạ."), B("Em xin chiều cao để chọn chiều dài váy nha chị?"),
  C("Vây trắng"), B("Dạ em lấy chân váy màu trắng nha chị"), B("Váy em có 3 chiều dài 75 - 85 - 92cm chị cho em xin chiều cao để chọn chân váy phù hợp ạ"),
];
const adviceMai = "Dạ chị cao 1m48 thì chân váy dài 75cm là vừa đẹp ạ.";
const aiRecapMai = "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.";
const planOf = (draft, { asked = false, hasDue = true, hist = chatMai, cur = ["Chị 1m48"] } = {}) => {
  const st = attributeStatus(attrs2, hist, cur, "");
  const parts = recapParts({ status: st, messages: draft });
  const pair = buildRecapMessages({ parts, productName: product.name });
  return { parts, pair, plan: applyRecapPlan({ messages: draft, parts, pair, askedContactAlready: asked, hasDue }) };
};

test("bảng xếp Size, Dài rồi mới tới Màu → câu đọc lại vẫn để MÀU lên đầu", () => {
  const { pair } = planOf([adviceMai + " " + aiRecapMai]);
  assert.equal(pair[0], "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.");
});

test("LỖI LẶP: AI tự viết 'em lên đơn cho chị...' trong tin tư vấn, chưa xin → chỉ còn ĐÚNG 1 tin đọc lại đơn + 1 tin xin", () => {
  const { plan } = planOf([adviceMai + " " + aiRecapMai]);
  assert.deepEqual(plan.messages, [adviceMai, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.", ASK]);
  assert.equal(plan.messages.filter((m) => /lên đơn/.test(m)).length, 1);
  assert.equal(plan.recapBubble, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.");
});

test("AI viết câu đọc lại ở tin riêng (thứ tự màu-size-dài khác) → thay bằng câu chuẩn, không lặp", () => {
  const { plan } = planOf([adviceMai, "Em lên đơn cho chị chân váy size S dài 75cm màu trắng nha chị."]);
  assert.deepEqual(plan.messages, [adviceMai, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.", ASK]);
});

test("AI xin SĐT kiểu cũ + tự đọc lại đơn → bỏ cả hai, chỉ còn 2 tin chuẩn", () => {
  const { plan } = planOf([adviceMai + " " + aiRecapMai, "Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn ạ"], { asked: true });
  assert.equal(plan.mode, "replace");
  assert.deepEqual(plan.messages, [adviceMai, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.", ASK]);
});

test("AI viết GỘP 1 câu 'em lên đơn..., chị cho em xin SĐT...' → bỏ cả câu, chỉ còn 2 tin chuẩn", () => {
  const { plan } = planOf([adviceMai, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị, chị cho em xin số điện thoại và địa chỉ nhận hàng ạ."], { asked: true });
  assert.deepEqual(plan.messages, [adviceMai, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.", ASK]);
});

test("AI đã nêu đủ lựa chọn kiểu 'em lấy ... cho chị nha' nhưng quên xin → chỉ thêm tin xin thông tin", () => {
  const draft = [adviceMai, "Dạ em lấy chân váy màu trắng size S dài 75cm cho chị nha."];
  const { plan } = planOf(draft);
  assert.equal(plan.mode, "ask-only");
  assert.deepEqual(plan.messages, [...draft, ASK]);
  assert.equal(plan.recapBubble, "");
});

test("AI không viết gì thêm (chỉ tư vấn) → thêm đủ 2 tin; không có mục vừa tư vấn → không đụng gì", () => {
  assert.deepEqual(planOf([adviceMai]).plan.messages, [adviceMai, "Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.", ASK]);
  assert.equal(planOf([adviceMai], { hasDue: false }).plan, null);
});

test("AI xin kiểu cũ nhưng đã tự đọc lại đủ ngay trước câu xin → giữ nguyên tin của AI", () => {
  const draft = ["Dạ em lấy chân váy màu trắng size S dài 75cm cho chị nha.", "Chị cho em xin số điện thoại và địa chỉ nhận hàng ạ"];
  assert.equal(planOf(draft, { asked: true }).plan, null);
});

test("stripAiRecap / hasSoftRecap: câu tư vấn chỉ nói size, dài (thiếu màu) KHÔNG bị bỏ và không tính là đã đọc lại", () => {
  const { parts } = planOf([adviceMai]);
  assert.deepEqual(stripAiRecap([adviceMai], parts), { messages: [adviceMai], stripped: false });
  assert.equal(hasSoftRecap(["Dạ chị cao 1m48 thì mình lấy chân váy dài 75cm là vừa đẹp ạ."], parts), false);
});

test("đơn nhiều váy khác nhau: dòng nào cũng để màu lên đầu dù bảng xếp màu ở cuối", () => {
  const st = attributeStatus(attrs2, [C("Cho xem bảng màu"), bang], ["Cho 1 chân váy màu kem dài 75cm size M, 1 váy màu trắng dài 92cm size XL"], "");
  const parts = recapParts({ status: st, messages: [] });
  const [recap] = buildRecapMessages({ parts, productName: product.name });
  assert.equal(recap, "Em lên đơn cho chị 2 chân váy nha chị:\n- 1 chân váy màu kem size M dài 75cm\n- 1 chân váy màu trắng size XL dài 92cm");
});
