// Lỗi 04/12/2026 (chat "Chân váy 3 tầng"): khách đã được chủ shop nhắn tay trước đó, sau đó chỉ nhắn
// "Tôi muốn mua 1 váy !" / "Giá sản phẩm?" → bot gửi 4 ảnh (2 ảnh mẫu + 2 ảnh thật) dù khách không xin ảnh.
// Nguyên nhân: chốt chặn ảnh có thêm điều kiện "chủ shop chưa từng nhắn tay" nên tắt hẳn với khách đã được chủ shop nhắn.
// Luật mới: chốt chặn chỉ phụ thuộc chữ khách nhắn, KHÔNG phụ thuộc chủ shop đã nhắn tay hay chưa.
import test from "node:test";
import assert from "node:assert/strict";
import { photoAskLevel, imagesUnasked } from "../lib/imageAsk.js";
import { photoGate } from "../lib/intentLabel.js";

// Giống cách route.js tính: photoWord từ photoGate (level từ chữ khách + nhãn AI), rồi imagesUnasked
const unasked = (text, { aiIntent = null, catalogQuestion = false, catalogByAi = false, hasCustomerImages = false, customerAsksAboutImage = false } = {}) => {
  const photoWord = photoGate({ level: photoAskLevel(text), aiIntent }).allow;
  return imagesUnasked({ photoWord, catalogQuestion, catalogByAi, hasCustomerImages, customerAsksAboutImage });
};

test("LỖI THẬT: khách chỉ nói muốn mua / hỏi giá → coi là KHÔNG xin ảnh (chặn gửi ảnh)", () => {
  for (const t of [
    "Tôi muốn mua 1 váy !",
    "Giá sản phẩm?",
    "Tôi muốn mua 1 váy ! Giá sản phẩm?",
    "Giá bao nhiêu vậy shop",
    "Váy này còn không",
    "Ship về Hà Nội bao lâu",
  ]) assert.equal(unasked(t), true, t);
});

test("Khách xin ảnh rõ ràng thì KHÔNG chặn", () => {
  for (const t of [
    "Gửi ảnh váy cho chị xem",
    "Cho chị xem hình thật",
    "Có video không em",
    "Xem hàng thực tế được không",
  ]) assert.equal(unasked(t), false, t);
});

test("Khách hỏi chung các màu / AI nhận ra xin bảng màu thì KHÔNG chặn", () => {
  assert.equal(unasked("Có mấy màu vậy shop", { catalogQuestion: true }), false);
  assert.equal(unasked("Gửi bản màu", { catalogByAi: true }), false);
});

test("Khách tự gửi ảnh và có hỏi về ảnh đó thì KHÔNG chặn; gửi ảnh trơn không hỏi thì chặn", () => {
  assert.equal(unasked("Có mẫu giống cái này không", { hasCustomerImages: true, customerAsksAboutImage: true }), false);
  assert.equal(unasked("Lấy màu này", { hasCustomerImages: true, customerAsksAboutImage: false }), true);
});

test("imagesUnasked không còn nhận tham số 'chủ shop đã nhắn tay' — truyền vào cũng không đổi kết quả", () => {
  const base = { photoWord: false, catalogQuestion: false, catalogByAi: false, hasCustomerImages: false, customerAsksAboutImage: false };
  assert.equal(imagesUnasked({ ...base, adminHandled: true }), true);
  assert.equal(imagesUnasked({ ...base, adminHandled: false }), true);
  assert.equal(imagesUnasked({ ...base, photoWord: true, adminHandled: true }), false);
});
