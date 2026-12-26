import test from "node:test";
import assert from "node:assert/strict";
import { asksSizeChart } from "../lib/imageAsk.js";

test("khách xin bảng size thì gửi ảnh", () => {
  for (const t of [
    "Shop có bảng size chi tiết không e?",
    "cho c xin bảng size",
    "Shop có những size nào",
    "gửi bảng size cho chị",
    "gửi lại bảng size ở trên cho c",
    "c chưa thấy bảng size",
  ]) assert.equal(asksSizeChart(t), true, t);
});

test("khách chỉ nhắc lại bảng size thì không gửi ảnh", () => {
  for (const t of [
    "C lấy 1 cái nâu size XL và dài 85cm theo như bảng size e cho phía trên",
    "theo bảng size thì c mặc L",
    "chị xem bảng size rồi, lấy XL",
    "bảng size em gửi ở trên đó",
  ]) assert.equal(asksSizeChart(t), false, t);
});
