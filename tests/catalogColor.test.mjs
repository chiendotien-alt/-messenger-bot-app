// Lỗi 08/12/2026 (ca thật): shop hỏi "chọn được màu nào chưa", khách trả "Gửi màu kem ạ" (= chốt màu kem) mà bot gửi ảnh tổng hợp tất cả màu.
import test from "node:test";
import assert from "node:assert/strict";
import { isCatalogQuestion } from "../lib/products.js";

test("'gửi / xem / xin màu' + tên 1 màu cụ thể KHÔNG phải xin bảng màu", () => {
  for (const t of ["Gửi màu kem ạ", "gửi màu cam", "Gửi màu đỏ đô nha", "xem màu đen", "xin màu trắng", "gửi mình màu xanh nhé"]) {
    assert.equal(isCatalogQuestion(t), false, t);
  }
});

test("xin bảng màu / hỏi có mấy màu vẫn là xin ảnh tổng hợp", () => {
  for (const t of ["Gửi màu ạ", "gửi màu cho mình xem", "Gửi bảng màu", "xem màu với shop", "xin màu đi shop", "có mấy màu vậy", "màu nào hả shop", "Gửi bản màu", "gửi mẫu mã", "gửi màu sắc"]) {
    assert.equal(isCatalogQuestion(t), true, t);
  }
});

test("câu vừa chọn màu vừa xin bảng màu vẫn tính là xin bảng màu", () => {
  assert.equal(isCatalogQuestion("Mình thích màu kem, gửi bảng màu mình xem thêm"), true);
});
