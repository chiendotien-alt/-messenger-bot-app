import test from "node:test";
import assert from "node:assert/strict";
import { dropAlreadyBought, isSentAlreadyRef } from "../lib/alreadyBought.js";
import { dropLaterBuy } from "../lib/laterBuy.js";
import { looksLikeAddressStrict } from "../lib/replyDedupe.js";
import { checkOrder, applyOrderCheck, gateReply, isClosingReply } from "../lib/orderCheck.js";
import { productAttributes, attributeStatus, applyItemsToStatus, colorCount } from "../lib/attributes.js";

const attrs = productAttributes({
  name: "Váy Dạ Hoa",
  attributes: [
    { name: "Màu", values: "Đen, Nâu", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
});
const first = "chị lấy 1 váy dạ nhung màu đen 200k miễn Síp sđt 0976402793 khu 11 xã tam nông  phú thọ giờ là thôn 10 xã tam nông em nhé";
const a = "Chị lấy màu đen hôm con gái lấy của em màu nâu cho chị dồi 200k thôi mặc đẹp";
const b = "Chị lấy 1 màu đen thôi con gái lấy cho chị 1 màu nâu dồi";

test("váy đã mua và câu 'gửi rồi' (không cần AI)", () => {
  assert.doesNotMatch(dropAlreadyBought(a), /nâu/);
  assert.doesNotMatch(dropLaterBuy(b), /nâu/);
  assert.equal(dropAlreadyBought("chị lấy màu đen rồi nhé"), "chị lấy màu đen rồi nhé");
  assert.equal(isSentAlreadyRef("Ok chị gửi sđt địa chỉ dồi"), true);
  assert.equal(looksLikeAddressStrict("Ok chị gửi sđt địa chỉ dồi"), false);
  assert.equal(isSentAlreadyRef("chị gửi địa chỉ rồi: thôn 10 xã tam nông"), false);
  assert.equal(colorCount(attributeStatus(attrs, [], [b])), 1);
});

const ai = (o) => async () => JSON.stringify(o);
const messages = [{ from: "customer", text: first }, { from: "customer", text: b }, { from: "customer", text: "Ok chị gửi sđt địa chỉ dồi" }];

test("AI quyết định số lượng, địa chỉ; code kiểm chứng", async () => {
  const c = await checkOrder({ attrs, messages, ask: ai({ mon: [{ thuoc_tinh: { "Màu": "Đen", Size: "L" }, so_luong: 1 }], bo_qua: ["con gái lấy cho chị 1 màu nâu dồi"], dia_chi: "khu 11 xã tam nông phú thọ giờ là thôn 10 xã tam nông em nhé", chua_ro: [] }) });
  assert.equal(c.total, 1);
  assert.equal(c.address, "khu 11 xã tam nông phú thọ giờ là thôn 10 xã tam nông");
  const status = attributeStatus(attrs, [{ from: "customer", text: "lấy đen và nâu" }], []);
  assert.equal(applyOrderCheck(attrs, status, c, applyItemsToStatus), true);
  assert.equal(colorCount(status), 1);
  const bia = await checkOrder({ attrs, messages, ask: ai({ mon: [], dia_chi: "số 5 đường Láng Hà Nội" }) });
  assert.equal(bia.address, "");
});

test("không chắc hoặc AI lỗi thì hỏi lại, không lên đơn; không hỏi vòng", async () => {
  const closing = isClosingReply(["dạ vâng ạ, em chốt cho mình 2 cái giá 400k nhé"]);
  assert.equal(closing, true);
  assert.equal(isClosingReply(["dạ váy giá 229k ạ"]), false);
  const c = await checkOrder({ attrs, messages, ask: ai({ mon: [], chua_ro: ["so_luong"], cau_hoi: "Chị lấy thêm 1 váy đen thôi đúng không ạ?" }) });
  assert.deepEqual(gateReply({ check: c, closing }).messages, ["Chị lấy thêm 1 váy đen thôi đúng không ạ?"]);
  const down = await checkOrder({ attrs, messages, ask: async () => { throw new Error("503"); } });
  assert.match(gateReply({ check: down, closing, fallbackSummary: "màu Đen" }).messages[0], /xác nhận giúp/);
  assert.deepEqual(gateReply({ check: down, closing, lastShopTexts: ["Chị xác nhận giúp em đơn gồm màu Đen đúng không ạ?"] }), { repeat: true });
});
