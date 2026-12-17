import test from "node:test";
import assert from "node:assert/strict";
import { asksLength, answerLength, mergeSizeLength } from "../lib/lengthReply.js";

const attrs = [
  { name: "Size", values: ["XS", "S", "M", "L", "XL", "2XL", "3XL"] },
  { name: "Chiều dài váy", values: ["75cm", "85cm", "92cm"] },
];
const list = "Dạ váy bên em có 3 chiều dài 75, 85, 92cm ạ.";

test("nhận ra câu hỏi chiều dài", () => {
  for (const t of ["Dai vay nhieu cm shop", "Cỡ xl dài bao nhiêu", "váy dài mấy vậy shop", "có mấy chiều dài", "chiều dài váy thế nào"]) assert.ok(asksLength(t), t);
  for (const t of ["váy dài nhiều quá", "dài đến đâu", "giá bao nhiêu", "bao lâu thì nhận", "lấy dài 85", "vải dai không"]) assert.ok(!asksLength(t), t);
});

test("AI chỉ xin lại số đo → thay bằng câu trả lời số đo", () => {
  const out = answerLength(["chị cho em xin chiều cao cân nặng để em chọn size với chiều dài váy nha ạ"], { attrs, texts: ["Dai vay nhieu cm shop"] });
  assert.deepEqual(out, [list]);
});

test("AI đã trả lời đủ nhưng kèm câu hỏi lại → chỉ bỏ câu hỏi", () => {
  const out = answerLength(["Dạ váy có 75, 85, 92cm, chị cho em xin chiều cao, cân nặng nha."], { attrs, texts: ["váy dài bao nhiêu"] });
  assert.equal(out.length, 1);
  assert.ok(out[0].includes("75, 85, 92cm") && !out[0].includes("cân nặng"), out[0]);
});

test("size XL dài bao nhiêu → không ghép XL với 92cm", () => {
  const out = answerLength(["dạ size xl tương ứng với chiều dài 92cm chị nhé"], { attrs, texts: ["Cỡ xl dài bao nhiêu"] });
  assert.deepEqual(out, ["Dạ các size bên em đều có 3 chiều dài 75, 85, 92cm ạ."]);
});

test("khách kèm chiều cao → để AI tư vấn", () => {
  const msgs = ["dạ chị cao 1m55 mặc dài 85cm ạ"];
  assert.equal(answerLength(msgs, { attrs, texts: ["cao 1m55 thì váy dài bao nhiêu"] }), msgs);
});

test("gộp tin size và tin chiều dài", () => {
  const out = mergeSizeLength(["dạ chị cao 1m61 nặng 53kg thì mình mặc size m rất vừa vặn ạ", "dạ với chiều cao 1m61 này thì mình chọn chân váy dài 92cm là phù hợp nhất ạ", "Chị lấy màu nào ạ?"], attrs);
  assert.deepEqual(out, ["dạ chị cao 1m61 nặng 53kg thì mình mặc size m rất vừa vặn, chọn chân váy dài 92cm là phù hợp nhất ạ", "Chị lấy màu nào ạ?"]);
});

test("không gộp câu trả lời rồi hỏi", () => {
  const msgs = ["Dạ size lớn nhất là 3XL ạ", "Em xin chiều cao để chọn chiều dài váy nha chị?"];
  assert.equal(mergeSizeLength(msgs, attrs), msgs);
});
