// Lỗi 04/12/2026: khách gửi SĐT chỉ 9 số ("... DT 096526378") mà bot vẫn nhận, ghi vào hồ sơ và gửi bảng "Em lên đơn ạ".
// Luật mới (lib/phoneCheck.js): SĐT phải đúng dạng; số thiếu/dư số → bot xin lại; chữ o/O gõ nhầm thay số 0 vẫn tính là số 0.
import test from "node:test";
import assert from "node:assert/strict";
import { fixPhoneO, extractVnPhone, cleanVnPhone, phoneProblem, invalidPhoneAsk, isBadPhoneAsk } from "../lib/phoneCheck.js";
import { phoneInTexts } from "../lib/contactGiven.js";
import { buildSummaryText } from "../lib/priceLadder.js";

const REAL_MSG = "Bùi Thị tuân CT giày a ma ra thị trấn nông cống Thanh Hóa DT 096526378";

test("LỖI THẬT: SĐT 9 số không được coi là số điện thoại", () => {
  assert.equal(extractVnPhone(REAL_MSG), null);
  assert.equal(cleanVnPhone("096526378"), "");
  assert.equal(phoneInTexts([REAL_MSG]), false);
});

test("SĐT đúng vẫn nhận: 10 số, có dấu cách/chấm/gạch, +84, 84, số bàn 11 số", () => {
  for (const [t, want] of [
    ["dt 0965263789", "0965263789"],
    ["sđt 0965 263 789", "0965263789"],
    ["0965.263.789", "0965263789"],
    ["0965-263-789", "0965263789"],
    ["+84 965 263 789", "0965263789"],
    ["84965263789", "0965263789"],
    ["0965263789ok em", "0965263789"],
    ["số bàn 02438686370", "02438686370"],
  ]) assert.equal(extractVnPhone(t), want, t);
});

test("SĐT dư số hoặc sai đầu số không được nhận", () => {
  for (const t of ["08186863701", "sdt 09652637890", "0165263789 1", "0265263789"]) {
    assert.equal(extractVnPhone(t), null, t);
  }
});

test("Khách gõ nhầm chữ o/O thay số 0 vẫn tính là số 0", () => {
  for (const [t, want] of [
    ["sdt o965263789", "0965263789"],
    ["SĐT: O965 263 789", "0965263789"],
    ["09652o3789", "0965203789"],
    ["o9652o3789", "0965203789"],
    ["+84 965 26o 789", "0965260789"],
  ]) assert.equal(extractVnPhone(t), want, t);
  assert.equal(phoneInTexts(["dt o965 263 789"]), true);
  assert.equal(cleanVnPhone("O965263789"), "0965263789");
});

test("Chữ o trong câu bình thường KHÔNG bị đổi thành số 0", () => {
  for (const t of ["Không cho o", "too 1234567", "Hà Nội, cho mình màu đen", "cao 1m50 nặng 55 ok", "170 o 55"]) {
    assert.equal(fixPhoneO(t), t, t);
  }
});

test("Bảng đơn: SĐT thiếu số không ghép được, SĐT gõ chữ O vẫn ghép được (số 0 đã sửa)", () => {
  const base = { product: { name: "Chân váy 3 tầng" }, ctx: null, noPrice: true, kh: "chị", tu: "em" };
  const addr = "thị trấn Nông Cống, Thanh Hóa";
  assert.equal(buildSummaryText({ ...base, info: { phone: "096526378", address: addr } }), "");
  assert.ok(buildSummaryText({ ...base, info: { phone: "0965263789", address: addr } }).includes("SĐT 0965263789"));
  assert.ok(buildSummaryText({ ...base, info: { phone: "O965263789", address: addr } }).includes("SĐT 0965263789"));
});

test("phoneProblem: tin thật của khách → báo thiếu đúng 1 số", () => {
  assert.deepEqual(phoneProblem([REAL_MSG]), { kind: "thieu1", digits: "096526378" });
});

test("phoneProblem: các kiểu số sai khác", () => {
  assert.equal(phoneProblem(["sdt 09652637890"]).kind, "du");
  assert.equal(phoneProblem(["dt 0965 263 78"]).kind, "thieu1");
  assert.equal(phoneProblem(["sđt 12345"]).kind, "thieu");
  assert.equal(phoneProblem(["số điện thoại 0265263789"]).kind, "sai");
  assert.equal(phoneProblem(["o96526378"], { botAskedContact: true }).kind, "thieu1"); // gõ chữ o + thiếu số
  // 9 số không có số 0 đầu: chỉ coi là SĐT thiếu khi shop vừa xin SĐT
  assert.equal(phoneProblem(["965263789"]), null);
  assert.equal(phoneProblem(["965263789"], { botAskedContact: true }).kind, "thieu1");
});

test("phoneProblem: tin bình thường KHÔNG bị báo nhầm", () => {
  for (const t of [
    "Cho mình màu kem",
    "Cao 1.50 nag 55",
    "Nhầm nặng 48",
    "ship 195.000 được không",
    "ngày 05-12-2026 giao nhé",
    "sdt: không có",
    "Tôi muốn mua 1 váy !",
    "Giá sản phẩm?",
    "ooo",
  ]) assert.equal(phoneProblem([t], { botAskedContact: true }), null, t);
});

test("phoneProblem: đã có SĐT đúng trong các tin vừa nhắn thì không xin lại", () => {
  assert.equal(phoneProblem(["dt 096526378", "sdt đúng là 0965263789"]), null);
  assert.equal(phoneProblem(["0965263789 và 096526378"]), null);
});

test("Câu xin lại SĐT: đúng lời, đúng xưng hô, có bản đổi cách nói khi xin lần 2", () => {
  const a = invalidPhoneAsk({ kind: "thieu1", kh: "chị", tu: "em" });
  assert.match(a, /thiếu mất 1 số/);
  assert.match(a, /xin lại số điện thoại đúng/);
  assert.match(invalidPhoneAsk({ kind: "du", kh: "chị", tu: "em" }), /dư mất 1 số/);
  assert.match(invalidPhoneAsk({ kind: "sai", kh: "anh", tu: "em" }), /chưa đúng/);
  assert.doesNotMatch(invalidPhoneAsk({ kind: "thieu1", neutral: true }), /anh|chị/);
  const again = invalidPhoneAsk({ kind: "thieu1", kh: "chị", tu: "em", repeat: true });
  assert.notEqual(again, a);
  assert.equal(isBadPhoneAsk(a), true);
  assert.equal(isBadPhoneAsk(again), true);
  assert.equal(isBadPhoneAsk("Dạ chị cho em xin số điện thoại và địa chỉ nhận hàng nha"), false);
});
