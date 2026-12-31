// Lỗi 31/12/2026 (lưới dự phòng khi AI soát đơn lỗi): "con gái lấy cho chị 1 màu nâu dồi" là váy ĐÃ MUA, không tính vào đơn;
// "Ok chị gửi sđt địa chỉ dồi" là câu báo đã gửi, KHÔNG phải địa chỉ.
const END = "(?:rồi|dồi|roi|r)(?!\\p{L})";
const WORD = "(?:\\s+(?!lấy|mua|đặt)[^\\s,.;!?]+)";
const PAST = "(?:hôm(?:\\s+(?:trước|qua|nọ|bữa))?|(?:lần|đợt|tuần)\\s+trước)";
const OTHERS = new RegExp(`(?<!\\p{L})(?:${PAST}\\s+)?(?:con gái|con|cháu|em gái|chị gái|mẹ|chồng)(?:\\s+(?:chị|mình|c))?\\s+(?:đã\\s+)?(?:lấy|mua|đặt)${WORD}{0,10}?\\s+${END}`, "giu");
const BEFORE = new RegExp(`(?<!\\p{L})${PAST}\\s+(?:(?:chị|mình|c)\\s+)?(?:đã\\s+)?(?:lấy|mua|đặt)${WORD}{0,8}?\\s+${END}`, "giu");

export function dropAlreadyBought(text) {
  const s = String(text ?? "").normalize("NFC");
  const out = s.replace(OTHERS, " ").replace(BEFORE, " ");
  return out === s ? String(text ?? "") : out.replace(/\s+/g, " ").trim();
}

const SENT_REF = /(?:gửi|đưa|nhắn|ghi|cho)[^.!?]*(?:sđt|sdt|số|địa chỉ|đc|thông tin)[^.!?]*(?:(?<!\p{L})(?:rồi|dồi|r)(?!\p{L})|ở trên|phía trên|bên trên)|(?:địa chỉ|sđt|sdt)[^.!?]*(?:ở trên|phía trên|bên trên|như trên|như cũ|gửi rồi|gửi dồi)/iu;
const REAL_PLACE = /\d|(?<!\p{L})(?:xã|phường|thôn|huyện|quận|tỉnh|đường|ngõ|ngách|hẻm|khu|ấp|xóm|thị trấn|thành phố|tp)(?!\p{L})/iu;

/** "chị gửi địa chỉ rồi", "ở trên đó em"... (không có số nhà / tên xã phường) → chỉ là câu nhắc, không phải địa chỉ. */
export function isSentAlreadyRef(text) {
  const s = String(text || "").normalize("NFC");
  return SENT_REF.test(s) && !REAL_PLACE.test(s.replace(/sđt|sdt|số điện thoại/giu, " "));
}
