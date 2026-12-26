import test from "node:test";
import assert from "node:assert/strict";
import { bodyInfoGiven } from "../lib/replyDedupe.js";
import { missingColorAsk } from "../lib/colorAsk.js";

test("đọc được cân nặng khi viết dính dấu phẩy", () => {
  for (const t of ["1m52,53 kg", "1m52 ,53kg", "1m52 , 53kg", "1m52, 53kg"]) assert.deepEqual(bodyInfoGiven([t]), { height: true, weight: true }, t);
});

const status = (color) => ({ list: [
  { attr: { key: "size" }, state: "measured" },
  { attr: { key: "mau" }, state: color },
] });

test("chưa chọn màu và tin không có câu hỏi thì hỏi màu", () => {
  const messages = ["dạ chị nặng 53kg thì size M là vừa ạ."];
  assert.equal(missingColorAsk({ status: status("missing"), messages }), "Chị chọn được màu nào chưa ạ?");
  assert.equal(missingColorAsk({ status: status("chosen"), messages }), "");
  assert.equal(missingColorAsk({ status: status("missing"), messages: ["Chị lấy màu nào ạ?"] }), "");
});
