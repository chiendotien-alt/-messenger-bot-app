// Lỗi 14/12/2026: khách xin bảng màu ("Gui mau qua em") mà bot gửi ảnh "bảng size"
import test from "node:test";
import assert from "node:assert/strict";
import { isSizeChartLabel, asksSizeChart, asksColorChart } from "../lib/imageAsk.js";

test("Nhận ra ảnh bảng size theo tên, không nhầm ảnh màu / bảng màu", () => {
  for (const l of ["bảng size", "Bảng size váy", "bảng kích thước", "size"]) assert.equal(isSizeChartLabel(l), true, l);
  for (const l of ["bảng màu", "Kem", "Trắng", "bạn mẫu mặc size M", ""]) assert.equal(isSizeChartLabel(l), false, l);
});

test("Xin bảng màu thì KHÔNG tính là hỏi size", () => {
  for (const t of ["Gui mau qua em", "gửi mẫu qua em", "cho xem bảng màu", "có mấy màu vậy em"]) assert.equal(asksSizeChart(t), false, t);
});

test("Hỏi size / số đo / chiều dài thì được gửi bảng size", () => {
  for (const t of ["cho chị xem bảng size", "có size XL không", "1m55 50kg mặc được không", "chị nặng 60", "chiều dài bao nhiêu", "mặc có vừa không em"])
    assert.equal(asksSizeChart(t), true, t);
  assert.equal(asksSizeChart("ok gửi chị xem đi", "Chị xem bảng size nhé ạ"), true);
  assert.equal(asksSizeChart("gửi màu chị xem", "Chị xem bảng size nhé ạ"), false);
});

test("Xin màu chung → ảnh tổng hợp; xin 1 màu / ảnh thật / vải → không", () => {
  assert.equal(asksColorChart({ text: "Gui mau qua em", catalogQuestion: true }), true);
  assert.equal(asksColorChart({ text: "xem màu đen", sendCatalog: true, namesColor: true }), false);
  assert.equal(asksColorChart({ text: "gửi mẫu thực tế", catalogQuestion: true }), false);
  assert.equal(asksColorChart({ text: "xem mẫu vải", catalogQuestion: true }), false);
  assert.equal(asksColorChart({ text: "gửi từng màu cho chị", catalogQuestion: true }), false);
  assert.equal(asksColorChart({ text: "giá sao em" }), false);
});
