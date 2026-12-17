// AI soát đơn: AI đề xuất, code kiểm chứng rồi mới chốt
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, attributesComplete } from "../lib/attributes.js";
import { auditOrder } from "../lib/orderAudit.js";

const attrs = productAttributes({ name: "Váy Dạ Hoa", attributes: [
  { name: "Size", values: "XS, S, M, L, XL, 2XL, 3XL", how: "theo cân nặng: XS: 33-39kg S: 40-46kg M: 47-53kg L: 54-60kg XL: 61-67kg 2XL: 68-75kg 3XL: 76-80kg" },
  { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  { name: "Màu", values: "Đen, Nâu", how: "" },
]});
const C = (text) => ({ from: "customer", text });
const B = (text) => ({ from: "bot", text });
const contact = "Tổ 21 phường Thống nhất, Hoà bình, Phú thọ 0385170663 -1 chân váy màu đen";

async function run(shop, value, quote, after = []) {
  const history = [C("Cao1,6 m , nặng 60kg ,chân váy đen dài bn em"), B(shop), ...after];
  const status = attributeStatus(attrs, history, [contact]);
  const ask = async () => JSON.stringify({ chon: [{ muc: "Size", gia_tri: value, bang_chung: quote }] });
  const fixed = await auditOrder({ attrs, status, messages: [...history, C(contact)], ask });
  return { status, fixed };
}
const shop = "dạ 60kg em gửi size L cho mình, chiều dài 92cm là vừa đẹp ạ";

test("câu luật chưa hiểu, AI đưa đúng bằng chứng → chốt", async () => {
  const { status, fixed } = await run(shop, "L", "60kg em gửi size L cho mình");
  assert.deepEqual(fixed, [{ name: "Size", value: "L" }]);
  assert.ok(attributesComplete(status));
});
test("AI bịa câu không có trong chat → bỏ", async () => {
  assert.equal((await run(shop, "L", "chị lấy size L nha")).fixed.length, 0);
});
test("size không khớp bảng cân nặng → bỏ", async () => {
  assert.equal((await run("dạ em gửi size M cho mình ạ", "M", "em gửi size M cho mình")).fixed.length, 0);
});
test("khách đổi sang size khác sau đó → bỏ", async () => {
  assert.equal((await run(shop, "L", "60kg em gửi size L cho mình", [C("thôi lấy size XL")])).fixed.length, 0);
});
test("AI lỗi → giữ nguyên, không sập", async () => {
  const status = attributeStatus(attrs, [C("nặng 60kg cao 1m6")], [contact]);
  const fixed = await auditOrder({ attrs, status, messages: [C(contact)], ask: async () => { throw new Error("503"); } });
  assert.deepEqual(fixed, []);
});
