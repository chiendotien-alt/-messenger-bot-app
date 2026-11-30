// Lỗi 30/11/2026 (3 lỗi cùng chat "Chân váy 3 tầng"):
//  1) Khách nhắn "Màu kem hình như ngả vàng hả bạn" → "hình như" bị đọc là xin xem hình → bot gửi cả loạt ảnh.
//  2) Khách hỏi 1 màu mà AI chỉ ghi product_id → gửi mặc định 4 ảnh đầu (ra cả màu trắng).
//  3) Khách nói "Tôi không còn quan tâm" → bot vẫn hỏi chiều cao cân nặng / nhắn bồi.
import test from "node:test";
import assert from "node:assert/strict";
import { customerAsksPhoto, hasPhotoNoun, pickImagesByColorName } from "../lib/imageAsk.js";
import { analyzeHesitation, hesitateNote } from "../lib/hesitate.js";
import { customerDeclined, saidLater } from "../lib/laterStop.js";
import { lengthPhotoAsk } from "../lib/products.js";

test("LỖI THẬT: 'hình như' (= có vẻ) KHÔNG phải xin xem hình", () => {
  for (const t of [
    "Màu kem hình như ngả vàng hả bạn",
    "Hình như váy hơi mỏng",
    "hinh nhu vay hoi ngan",
    "hình thức thanh toán thế nào",
    "hình dáng váy sao ạ",
    "Chị xem lại rồi báo em",
    "để chị xem thêm",
    "Xem lại nha",
    "anh chị nhà shop ở đâu",
    "Anh ơi cho em hỏi",
    "Màu kem có ngả vàng không",
  ]) assert.equal(customerAsksPhoto(t), false, t);
});

test("khách xin ảnh thật sự vẫn được nhận", () => {
  for (const t of [
    "Gửi ảnh", "cho xem hình", "ảnh thật", "Xem hàng", "xem màu", "xem thử được ko", "có video không", "feedback",
    "gửi ảnh màu kem", "gui anh di shop", "hình ảnh thật không", "Cho chị xem", "có ảnh khách mặc không",
    "gửi hình váy trắng", "anh mẫu", "Hình váy dài 75", "xem thêm mẫu", "gui anh", "xem đi shop", "hình thật", "xin ảnh nhé",
  ]) assert.equal(customerAsksPhoto(t), true, t);
});

test("'hình như' + độ dài không bị hiểu là xin ảnh người mẫu theo độ dài", () => {
  assert.equal(lengthPhotoAsk("Hình như váy dài 75cm hơi ngắn"), "");
  assert.equal(lengthPhotoAsk("Ảnh 75cm"), "75cm");
  assert.equal(lengthPhotoAsk("75cm có ảnh không"), "75cm");
  assert.equal(lengthPhotoAsk("anh 75cm"), "75cm");
  assert.equal(lengthPhotoAsk("ảnh em cao 145cm"), "");
});

test("chọn ảnh theo tên màu: khách hỏi 'kem' → chỉ ảnh Kem, không có Trắng", () => {
  const items = [{ label: "Trắng" }, { label: "Kem" }, { label: "Trắng + Kem" }, { label: "Bảng size" }, { label: "Đỏ đô" }, { label: "" }];
  assert.deepEqual(pickImagesByColorName(items, "Màu kem hình như ngả vàng").map((x) => x.label), ["Kem"]);
  assert.deepEqual(pickImagesByColorName(items, "cho xem váy trắng và kem").map((x) => x.label), ["Trắng", "Kem"]);
  assert.deepEqual(pickImagesByColorName(items, "đỏ đô có không").map((x) => x.label), ["Đỏ đô"]);
  assert.deepEqual(pickImagesByColorName(items, "cho xem váy xanh"), []); // không ảnh nào tên khớp → nơi gọi giữ cách chọn cũ
  assert.deepEqual(pickImagesByColorName(items, "bảng size đâu"), []);
  assert.deepEqual(pickImagesByColorName([], "kem"), []);
});

test("LỖI THẬT: 'Tôi không còn quan tâm' được nhận là khách từ chối", () => {
  for (const t of [
    "Tôi không còn quan tâm", "không còn nhu cầu", "mình hết nhu cầu rồi", "Chị không còn quan tâm nữa", "thôi không cần nha",
    "Thôi không mua nữa", "Không cần nữa nhé", "ko con quan tam", "không có nhu cầu", "em không mua đâu", "thôi chị không lấy nữa",
  ]) {
    const h = analyzeHesitation([t]);
    assert.equal(h.kind, "decline", t);
    assert.equal(h.hesitating, true, t);
  }
});

test("không nhầm khách còn đang mua: không quan tâm màu, không cần size M, hỏi 'còn quan tâm không'", () => {
  for (const t of [
    "Mình không quan tâm màu gì cũng được", "không cần size M đâu, lấy L", "Lấy màu kem nha", "cho chị hỏi giá",
    "Mình cao 1m6 nặng 55kg", "để chị tham khảo thêm", "chưa chốt đâu nha", "Chị còn quan tâm váy này",
  ]) assert.notEqual(analyzeHesitation([t]).kind, "decline", t);
});

test("khách hẹn 'để tham khảo thêm' vẫn là defer (không đổi)", () => {
  assert.equal(analyzeHesitation(["để chị tham khảo thêm"]).kind, "defer");
  assert.equal(analyzeHesitation(["để mình hỏi chồng đã"]).kind, "defer");
});

test("lời dặn AI khi khách từ chối: 1 câu, không hỏi thêm, không gửi ảnh", () => {
  const note = hesitateNote(analyzeHesitation(["Tôi không còn quan tâm"]));
  assert.match(note, /KHÔNG CÒN QUAN TÂM/);
  assert.match(note, /ĐÚNG 1 câu/);
  assert.match(note, /KHÔNG hỏi thêm/);
  assert.match(note, /KHÔNG gửi ảnh/);
});

test("bồi: khách vừa từ chối thì không nhắn bồi; khách nhắn chuyện khác sau đó thì tính lại", () => {
  const chat = [
    { from: "bot", text: "Không biết chị còn quan tâm váy 3 tầng bên em không ạ?" },
    { from: "customer", text: "Tôi không còn quan tâm" },
    { from: "bot", text: "Dạ vâng ạ, khi nào cần chị cứ nhắn em nha." },
  ];
  assert.equal(customerDeclined(chat), true);
  const again = [...chat, { from: "customer", text: "Mà váy này có size lớn không shop" }, { from: "bot", text: "Dạ có size 2XL ạ." }];
  assert.equal(customerDeclined(again), false);
  assert.equal(customerDeclined([{ from: "bot", text: "Chị cho em xin chiều cao cân nặng nha" }]), false);
  assert.equal(customerDeclined([]), false);
});

test("saidLater cũ không đổi", () => {
  assert.equal(saidLater("để chị tham khảo thêm"), true);
  assert.equal(saidLater("Màu kem hình như ngả vàng hả bạn"), false);
});
