// Lỗi 29/11/2026: khách đưa địa chỉ rồi SĐT, còn thiếu MÀU. Bot chỉ nói "dạ em nhận được số điện thoại rồi ạ" và dừng; chủ shop phải nhắn tay
// "Chị lấy chân váy màu nào ạ". Nay khi khách vừa đủ SĐT + địa chỉ mà còn thiếu màu/size/chiều dài, bot hỏi luôn phần còn thiếu (route.js dùng
// nextAttrToAsk + buildAttrAsk — test này kiểm tra đúng câu hỏi được dựng ra từ đoạn chat thật).
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, attributesComplete, nextAttrToAsk, buildAttrAsk } from "../lib/attributes.js";

const B = (text) => ({ from: "bot", text });
const C = (text) => ({ from: "customer", text });
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Size", values: "S, M, L, XL, 2XL", how: "Theo cân nặng S: 37-46kg M:47–53kg L: 54–60kg XL: 61–67kg 2XL: 68–75kg" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "Theo chiều cao 75cm:phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên." },
    { name: "màu", values: "Trắng, Đen, Kem, Vàng, Xanh, Hồng, Đỏ đô, Cam Đất", how: "Khách tự chọn hoặc khách bảo tư vấn", ask: "Chị đã chọn được màu chân váy nào bên em chưa ạ?" },
  ],
};
const attrs = productAttributes(product);

// Đoạn chat thật (29/11/2026): đã có size S + dài 85cm, màu chưa chọn, khách đưa địa chỉ rồi SĐT
const chat = [
  C("Cao 1m58 nặng 38kg"),
  B("Dạ chị cao 1m58 nặng 38kg thì mình mặc size S và lấy chân váy dài 85cm là vừa đẹp ạ."),
  B("Chị đã chọn được màu chân váy nào bên em chưa ạ?"),
  C("Mình kiểm tra hàng trước khi nhận nhé shop"),
  B("Dạ mình được kiểm tra hàng trước khi nhận nên chị yên tâm ạ."),
  C("29-31 KBT galaria, 18A nguyễn hữu thọ, Phước kiển, nhà bè, TP HCM"),
  B("Dạ em nhận được địa chỉ rồi ạ."),
  B("Em xin thêm số điện thoại nữa nha chị."),
];

test("sau khi khách đưa SĐT: size + chiều dài đã có, còn thiếu MÀU → nextAttrToAsk là màu", () => {
  const st = attributeStatus(attrs, chat, ["0397793926"], "");
  assert.equal(attributesComplete(st), false);
  assert.equal(nextAttrToAsk(st).attr.name, "màu");
});

test("câu hỏi dựng ra là câu hỏi màu chủ shop đã cài, gọi khách 'chị'", () => {
  const st = attributeStatus(attrs, chat, ["0397793926"], "");
  const ask = buildAttrAsk(nextAttrToAsk(st), st, { pronounText: "chị em", avoid: [] });
  assert.match(ask, /màu/);
  assert.match(ask, /\?$/);
  assert.doesNotMatch(ask, /số điện thoại|địa chỉ/);
});

test("khách chọn màu rồi thì đủ: không còn gì để hỏi thêm (bot gửi tin báo đơn như cũ)", () => {
  const st = attributeStatus(attrs, chat, ["Màu trắng shop"], "");
  assert.equal(attributesComplete(st), true);
  assert.equal(nextAttrToAsk(st), null);
});
