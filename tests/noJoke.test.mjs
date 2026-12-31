import test from "node:test";
import assert from "node:assert/strict";
import { removeJokes } from "../lib/noJoke.js";
import { removeInfoAsks } from "../lib/replyDedupe.js";

test("câu trả lời có 'mẫu', 'hoa nhí' không bị xóa như câu hỏi màu", () => {
  const s = "Dạ hiện tại mẫu chân váy này bên em chỉ có họa tiết hoa nhí trắng như hình thôi ạ.";
  assert.equal(removeInfoAsks(s, new Set(["mau", "size"])), s);
  for (const q of ["chị lấy chân váy màu đen hay nâu ạ?", "chị thích mẫu nào ạ?"]) assert.equal(removeInfoAsks(q, new Set(["mau"])), "", q);
});

test("cắt câu tự nhận đùa", () => {
  assert.deepEqual(removeJokes(["dạ dạ em đùa vui vậy thôi chứ 2 váy là 440k và miễn phí ship chị nha"]), ["dạ 2 váy là 440k và miễn phí ship chị nha"]);
  assert.match(removeJokes(["dạ em đùa vui thôi ạ"])[0], /nói rõ giúp em/);
  const ok = ["bên em không nói đùa đâu chị", "dạ vâng ạ"];
  assert.equal(removeJokes(ok), ok);
});
