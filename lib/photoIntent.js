// Lỗi 30/12/2026: "Xin mẫu em ơi", "Chụp cả váy xen dáng", "Xem lại dáng váy" → không có chữ ảnh/hình nên bộ lọc chặn, bot chỉ "Dạ vâng ạ".
// Cách xử lý: AI hiểu ý (nhãn y_khach = "xin_anh") thì tin AI, gửi ĐÚNG 1 ảnh. Danh sách cụm từ dưới đây chỉ là dự phòng khi AI lỗi / gắn nhầm nhãn.
const W = "(?<!\\p{L})";
const E = "(?!\\p{L})";
const re = (s) => new RegExp(s, "iu");
const norm = (t) => String(t || "").normalize("NFC").toLowerCase();

const NOT_ASK_RE = re(`${W}(?:không|ko|khỏi|đừng)\\s+(?:cần\\s+)?(?:phải\\s+)?(?:gửi|chụp|xem)${E}|${W}để\\s+(?:\\S+\\s+){0,2}(?:xem|coi)${E}|${W}(?:nhận|giao)${E}[^.!?]*${W}(?:xem|coi)${E}`);
const ASK_RES = [
  re(`${W}(?:xin|xem|coi)\\s+(?:(?:thêm|lại|cái|các|chị|chi|mình|em|e|c)\\s+)*mẫu${E}`), // "xin mẫu em ơi"
  re(`${W}xin\\s+mau\\s+(?:em|e|shop|nhé|nha|với|đi|ạ)${E}|${W}xin\\s+mau$`), // gõ không dấu
  re(`${W}gửi\\s+(?:\\S+\\s+){0,2}mẫu\\s+(?:\\S+\\s+){0,3}(?:xem|coi)${E}`), // "gửi mẫu chị xem" (không phải "gửi mẫu đen về cho chị" = đặt hàng)
  re(`${W}(?:xem|xen|coi|chụp|chup|xin)\\s+(?:\\S+\\s+){0,3}(?:dáng|dang\\s+(?:vay|váy))${E}`), // "xem lại dáng váy", "chụp cả váy xen dáng"
  re(`${W}(?:chụp|chup|xem|coi|xin)\\s+(?:\\S+\\s+){0,2}(?:cả|toàn bộ|nguyên)\\s+(?:cái\\s+|chiếc\\s+)?(?:váy|áo|bộ|người|thân|set)${E}|${W}(?:chụp|xem|coi)\\s+(?:\\S+\\s+){0,2}toàn thân${E}`),
];

/** Khách xin xem mẫu / dáng / cả váy (không cần có chữ "ảnh"). */
export function asksModelShot(text) {
  const t = norm(text);
  if (!t || NOT_ASK_RE.test(t)) return false;
  return ASK_RES.some((r) => r.test(t));
}

/** Tin đang đặt hàng / không muốn xem → không tin nhãn xin_anh của AI. */
export function blocksAiPhoto(text) {
  const t = norm(text);
  return NOT_ASK_RE.test(t) || (re(`${W}(?:lấy|chốt|đặt)${E}`).test(t) && !re(`${W}(?:xem|coi|chụp)${E}`).test(t));
}
