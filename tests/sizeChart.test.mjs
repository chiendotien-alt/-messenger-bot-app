import test from "node:test";
import assert from "node:assert/strict";
import { asksSizeChart, sizeChartImage, dropSizeChartPromise } from "../lib/sizeChart.js";

test("nhận ra lời xin bảng size", () => {
  for (const t of ["Shop có bảng size không ạ?", "gửi chị bảng size", "bảng size shop ơi", "cho c xin bang size", "bảng size đâu em", "Cho xem bảng size", "shop có bảng số đo ko", "gửi bảng size theo cân nặng"])
    assert.equal(asksSizeChart(t), true, t);
});

test("không nhầm với câu khác", () => {
  for (const t of ["chị mặc bằng size M", "theo bảng size thì chị mặc size L đúng không em", "chị xem bảng size rồi", "không cần gửi bảng size đâu", "Shop có bảng màu không ạ?", "size M còn không"])
    assert.equal(asksSizeChart(t), false, t);
});

test("chọn đúng ảnh đặt tên bảng size; không có thì null và bỏ câu hứa", () => {
  const p = { sampleImages: ["a", "b", "c", "d"], imageLabels: { a: "Đen", b: "nâu", d: "bảng size" } };
  assert.equal(sizeChartImage(p).url, "d");
  assert.equal(sizeChartImage({ sampleImages: ["a"], imageLabels: { a: "Đen" } }), null);
  assert.deepEqual(dropSizeChartPromise(["dạ em gửi bảng size váy mình tham khảo ạ"]), []);
});
