import test from "node:test";
import assert from "node:assert/strict";
import { numberTextOf, hasContactSignal, parseOtherInfo, needsAiScrub, numberTextsOf, numberTextFor } from "../lib/contactScrub.js";
import { detectQty, computePriceContext } from "../lib/priceLadder.js";

const REAL = "7/2c đường Hòa Bình khóm 9 phường Bạc Liêu tỉnh Cà Mau 0823958670"; // tin thật 13/12/2026 (khách Hồng Vân)
const product = { priceLadder: [{ qty: 1, list: "195k", steps: "", floor: "195k" }, { qty: 2, list: "360k", steps: "", floor: "360k" }] };

// ---------- LỚP 1: luật chữ ----------
test("tin thường (không SĐT/địa chỉ) giữ nguyên văn, không đổi hành vi cũ", () => {
  for (const t of ["kem 2c", "1c trắng 1c cam", "1 váy màu kem size L", "1,55m", "lấy 2 váy 195k nha", "mình cao 1m65 nặng 55kg", "ở xa shop ship bao lâu"]) {
    assert.equal(hasContactSignal(t), false, t);
    assert.equal(numberTextOf(t), t, t);
  }
});

test("tin địa chỉ thật: số nhà 7/2c không còn thành 2 cái", () => {
  assert.equal(hasContactSignal(REAL), true);
  assert.equal(detectQty(REAL), null);
  assert.doesNotMatch(numberTextOf(REAL), /2c/);
});

test("các kiểu số nhà khác không thành số lượng", () => {
  for (const t of ["12/3c Lê Lợi phường 5 quận 3", "hẻm 2c Nguyễn Trãi phường 4", "số 5c ngõ 7 Láng Hạ Hà Nội", "45-3c Trần Phú phường 1 0912345678", "sn 294 đường Lê Lợi", "190/11 Phan Văn Trị P 12 Q Bình Thạnh TpHCM 0909982494"]) {
    assert.equal(detectQty(t), null, t);
  }
});

test("tin trộn đơn + địa chỉ: số lượng của đơn vẫn đọc đúng", () => {
  assert.equal(detectQty("1 váy kem size L 7/2c đường Hòa Bình Bạc Liêu 0823958670"), 1);
  assert.equal(detectQty("1 váy kem size L. 7/2c đường Hòa Bình Bạc Liêu 0823958670"), 1);
  assert.equal(detectQty("Nguyễn Văn Cừ 294 Hà Nội 0912345678 lấy 2 váy"), 2);
  assert.equal(detectQty("2 váy kem 0912345678 sn 12 ngõ 5 Trần Phú Hà Nội"), 2);
  // Đúng ca #58: địa chỉ trước, đơn sau
  const t = "190/11 Phan Văn Trị P 12 Q Bình Thạnh TpHCM 0909982494 Sz 2XL :1 váy xanh 1 váy đen";
  assert.match(numberTextOf(t), /1 váy xanh 1 váy đen/);
  assert.equal(detectQty(t), 1);
});

// ---------- LỚP 2: AI soát ----------
test("parseOtherInfo: chỉ nhận đoạn trích nguyên văn có thật trong tin", () => {
  const msg = "1 váy kem size L 7/2c đường Hòa Bình 0823958670";
  assert.deepEqual(parseOtherInfo('{"thong_tin_khac": ["1 váy kem size L"]}', msg), ["1 váy kem size L"]);
  assert.deepEqual(parseOtherInfo('```json\n{"thong_tin_khac": ["1 vay kem size l"]}\n```', msg), ["1 vay kem size l"]); // không dấu / hoa thường vẫn khớp
  assert.deepEqual(parseOtherInfo('{"thong_tin_khac": []}', msg), []);
  assert.deepEqual(parseOtherInfo('{"thong_tin_khac": ["1 váy kem size L", "3 váy đen"]}', msg), ["1 váy kem size L"]); // đoạn bịa bị bỏ
  assert.equal(parseOtherInfo('{"thong_tin_khac": ["5 váy đỏ"]}', msg), null); // toàn bịa → không tin AI
  assert.equal(parseOtherInfo("không phải json", msg), null);
  assert.equal(parseOtherInfo('{"loai": "sdt"}', msg), null);
  assert.equal(parseOtherInfo("", msg), null);
});

test("needsAiScrub: chỉ tin có SĐT/địa chỉ mà còn chữ số mới gọi AI", () => {
  assert.equal(needsAiScrub(REAL), false); // 7/2c, khóm 9 đã bị luật chữ dọn hết → không tốn AI
  assert.equal(needsAiScrub("Lê Lợi 5c Q1 HCM 0909123456"), true);
  assert.equal(needsAiScrub("1 váy kem size L 7/2c đường Hòa Bình 0823958670"), true);
  assert.equal(needsAiScrub("kem 2c"), false);
  assert.equal(needsAiScrub("Hòa Bình Bạc Liêu 0823958670"), false);
});

const fakeIo = (reply, calls = []) => ({ askGeminiJson: async ({ text }) => { calls.push(text); if (reply instanceof Error) throw reply; return typeof reply === "function" ? reply(text) : reply; } });

test("AI nói không còn thông tin khác → không đọc số nào từ tin địa chỉ", async () => {
  const msg = "Lê Lợi 5c Q1 HCM 0909123456";
  const [out] = await numberTextsOf([msg], { io: fakeIo('{"thong_tin_khac": []}') });
  assert.equal(out, "");
  assert.equal(detectQty(out), null);
  assert.equal(detectQty(msg), 5); // chứng minh luật chữ một mình chưa bắt được ca này → lớp AI có ích
});

test("AI trích đúng phần đơn → số lượng đọc từ phần đó", async () => {
  const msg = "Lê Lợi 12 lấy 2c 0909123456";
  const [out] = await numberTextsOf([msg], { io: fakeIo('{"thong_tin_khac": ["lấy 2c"]}') });
  assert.equal(out, "lấy 2c");
  assert.equal(detectQty(out), 2);
});

test("AI lỗi / bịa → quay về luật chữ (không mất an toàn)", async () => {
  const msg = "1 váy kem size L 7/2c đường Hòa Bình 0823958670";
  const base = numberTextOf(msg);
  const [a] = await numberTextsOf([msg], { io: fakeIo(new Error("503")) });
  assert.equal(a, base);
  const [b] = await numberTextsOf([msg], { io: fakeIo('{"thong_tin_khac": ["9 váy đỏ"]}') });
  assert.equal(b, base);
  assert.equal(detectQty(b), 1);
});

test("tin thường không gọi AI; có công tắc tắt; không key thì không gọi", async () => {
  const calls = [];
  const out = await numberTextsOf(["1 váy màu kem size L", "kem 2c"], { io: fakeIo('{"thong_tin_khac": []}', calls) });
  assert.deepEqual(out, ["1 váy màu kem size L", "kem 2c"]);
  assert.equal(calls.length, 0);

  const prev = process.env.CONTACT_SCRUB_AI;
  process.env.CONTACT_SCRUB_AI = "off";
  try {
    const o2 = await numberTextsOf(["Lê Lợi 5c Q1 HCM 0909123456"], { io: fakeIo('{"thong_tin_khac": []}', calls) });
    assert.equal(calls.length, 0);
    assert.equal(o2[0], numberTextOf("Lê Lợi 5c Q1 HCM 0909123456"));
  } finally {
    if (prev === undefined) delete process.env.CONTACT_SCRUB_AI; else process.env.CONTACT_SCRUB_AI = prev;
  }
  const o3 = await numberTextsOf(["Lê Lợi 5c Q1 HCM 0909123456"], { keys: [] });
  assert.equal(o3[0], numberTextOf("Lê Lợi 5c Q1 HCM 0909123456"));
});

test("mỗi lượt gọi AI tối đa 3 lần", async () => {
  const calls = [];
  const msgs = Array.from({ length: 5 }, (_, i) => `Lê Lợi ${i + 1}c Q1 HCM 090912345${i}`);
  await numberTextsOf(msgs, { io: fakeIo('{"thong_tin_khac": []}', calls) });
  assert.equal(calls.length, 3);
});

test("numberTextFor: không có AI thì dùng luật chữ", () => {
  assert.equal(numberTextFor(REAL, null), numberTextOf(REAL));
  assert.equal(numberTextFor("abc", []), "");
});

// ---------- Toàn tuyến: đúng cuộc chat của khách Hồng Vân ----------
test("cuộc chat thật: 1 váy kem size L → gửi địa chỉ 7/2c → đơn vẫn 1 váy 195k", async () => {
  const customerRecent = ["1,55m", "1 vây màu kem size L"]; // mới nhất trước
  const customerNow = await numberTextsOf([REAL], { io: fakeIo('{"thong_tin_khac": []}') });
  const ctx = computePriceContext({
    product,
    outgoing: [{ from: "bot", text: "1 váy: 195K + Miễn phí Ship\n2 váy: 360K + Miễn phí Ship" }],
    customerNow,
    customerRecent,
    lastShopText: "Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha.",
    minQty: 0,
  });
  assert.equal(ctx.qty, 1);
  assert.equal(ctx.dealTotal, 195000);

  // cả khi AI không dùng được, luật chữ cũng giữ đúng
  const ctx2 = computePriceContext({ product, outgoing: [], customerNow: [REAL], customerRecent, lastShopText: "", minQty: 0 });
  assert.equal(ctx2.qty, 1);
});
