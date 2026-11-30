// lib/doubtNudge.js — TIN BỒI cho khách đã chọn đủ sản phẩm nhưng từng lo ngại rồi im lặng.
//
// Lỗi 29/11/2026 (khách Nguyễn Hiên): khách chọn xong váy/màu/size, nhắn lo "M sợ to ý", bot trấn an, rồi khách im lặng. Tin bồi chỉ biết
// xin lại SĐT + địa chỉ như chưa có chuyện gì; chủ shop phải nhắn tay "Chị cần em tư vấn tí về chân váy không ạ".
// Chủ shop muốn tin bồi kiểu: "Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!"
//
// Chỉ bồi câu này MỘT lần; sau đó (khách vẫn im) quay lại câu xin SĐT/địa chỉ bình thường.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.
import { askedTopics, isWorryText } from "./replyDedupe";

const plain = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const DOUBT_LINE = /ban khoan gi khong|con (?:dieu gi )?ban khoan/;
const DOUBT_WORDS = /\b(?:so|lo|ngai|ban khoan|phan van|chua chac|chua yen tam|khong chac|suy nghi|nghi them|xem da|de minh|hoi (?:chong|vo|me|ban))\b/;

const isContactAsk = (t) => {
  const s = askedTopics(String(t || ""));
  return s.has("so dien thoai") || s.has("dia chi");
};

/**
 * Khách có lo ngại / băn khoăn SAU KHI shop bắt đầu xin SĐT/địa chỉ không, và shop CHƯA bồi câu "còn băn khoăn gì không" sau đó?
 * msgs: [{ from, text }] cũ → mới.
 */
export function customerDoubtedAfterContactAsk(msgs) {
  const list = (msgs || []).filter((m) => m && String(m.text || "").trim());
  const firstAsk = list.findIndex((m) => m.from !== "customer" && isContactAsk(m.text));
  if (firstAsk < 0) return false;
  const after = list.slice(firstAsk + 1);
  const doubtIdx = after.findIndex((m) => m.from === "customer" && (isWorryText(m.text) || DOUBT_WORDS.test(plain(m.text))));
  if (doubtIdx < 0) return false;
  // đã bồi câu "còn băn khoăn gì không" sau lúc khách lo rồi thì thôi (bồi lần sau về xin SĐT bình thường)
  return !after.slice(doubtIdx).some((m) => m.from !== "customer" && DOUBT_LINE.test(plain(m.text)));
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "Chị còn băn khoăn gì không ạ, em lên đơn cho chị nhé!" (đổi cách nói so với tin gần đây). */
export function doubtNudgeText({ kh = "chị", tu = "em", neutral = false, avoid = [] } = {}) {
  const variants = neutral
    ? ["Mình còn băn khoăn gì không ạ, shop lên đơn cho mình nhé!", "Mình còn điều gì cần shop tư vấn thêm không ạ? Nếu ổn rồi thì shop lên đơn cho mình luôn nhé!"]
    : [
        `${cap(kh)} còn băn khoăn gì không ạ, ${tu} lên đơn cho ${kh} nhé!`,
        `${cap(kh)} còn điều gì băn khoăn không ạ? Nếu ổn rồi thì ${tu} lên đơn cho ${kh} luôn nhé!`,
      ];
  const recent = (avoid || []).map((t) => plain(t));
  return variants.find((v) => !recent.some((r) => r.includes(plain(v).slice(0, 25)))) || variants[0];
}
