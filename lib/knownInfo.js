// lib/knownInfo.js — khách có đang NÓI VỀ / ĐỔI thông tin liên hệ (SĐT, địa chỉ) không?
//
// Lỗi cũ: tin khách có chữ "sđt" / "địa chỉ" là coi như khách đang đổi thông tin → TẮT bộ lọc "bỏ câu xin lại thông tin đã có".
// Nhưng khách gõ "…sđt 0919944458 tỉnh Vĩnh Long…" là đang ĐƯA thông tin chứ không phải đổi → bot xin lại SĐT/địa chỉ thừa.
//
// Quy tắc mới:
//  - Có từ chỉ việc đổi/sửa (đổi, mới, khác, sai, nhầm, sửa, thay) → vẫn coi là đang nói về thông tin (giữ như cũ).
//  - Chỉ nhắc chữ "sđt/địa chỉ" mà tin đó KHÔNG có SĐT hay địa chỉ thật (vd "địa chỉ mình ở đâu?") → vẫn coi là đang nói về thông tin.
//  - Nhắc chữ "sđt/địa chỉ" KÈM đúng SĐT/địa chỉ thật (đang đưa thông tin) → KHÔNG coi là đang đổi.
const CHANGE_RE = /(đổi|mới|khác|sai|nhầm|sửa|thay)/i;
const INFO_WORD_RE = /(địa chỉ|dia chi|sđt|sdt|số điện thoại|so dien thoai)/i;

/**
 * @param {string[]} texts tin khách vừa nhắn (lượt này)
 * @param {{ givingContact?: boolean }} opts givingContact = trong tin có SĐT hoặc địa chỉ thật
 * @returns {boolean} true nếu khách đang nói về / đổi thông tin liên hệ (bộ lọc xin-lại phải tắt)
 */
export function customerTouchesInfo(texts, { givingContact = false } = {}) {
  const all = (texts || []).join(" ");
  if (CHANGE_RE.test(all)) return true;
  if (INFO_WORD_RE.test(all) && !givingContact) return true;
  return false;
}

// =====================================================================================================================
// LỖI 01/12/2026: khách đưa SĐT + địa chỉ TRƯỚC, sau đó mới chốt size/màu → đến lượt chốt đơn AI vẫn viết "Chị cho em xin số điện thoại và địa chỉ
// nhận hàng để em lên đơn ạ" rồi hệ thống gửi luôn bảng đơn (có đủ SĐT, địa chỉ) → khách thấy bot xin lại cái đã đưa.
// Nguyên nhân: lượt có bảng đơn của hệ thống (systemOrder) bị BỎ QUA hết bộ lọc "bỏ câu xin lại thông tin đã có", kể cả câu AI viết ở TRƯỚC bảng đơn.
// Sửa: chỉ bảo vệ chính bảng đơn và các tin hệ thống đi SAU nó (vd "Đơn hàng giao trong khoảng 3-4 ngày chị để ý điện thoại giúp em nha"),
// còn tin AI viết TRƯỚC bảng đơn vẫn bị lọc câu xin lại thông tin đã có.
// =====================================================================================================================
const ORDER_BLOCK_RE = /SĐT:?\s*[\d .]{9,}/;

/**
 * Tin thứ i của lượt trả lời có được bảo vệ khỏi bộ lọc "bỏ câu xin lại thông tin đã có" không?
 * - Lượt không phải tin chốt đơn của hệ thống → không bảo vệ (lọc bình thường).
 * - Lượt chốt đơn có bảng đơn (dòng "SĐT 09xxxxxxxx"): bảo vệ bảng đơn và mọi tin SAU nó; tin TRƯỚC bảng đơn (do AI viết) vẫn được lọc.
 * - Lượt chốt đơn nhưng không thấy bảng đơn (tin cập nhật đơn...) → bảo vệ cả lượt như cũ.
 */
export function protectFromKnownAskCleaner(messages, i, systemOrder) {
  if (!systemOrder) return false;
  const first = (messages || []).findIndex((m) => ORDER_BLOCK_RE.test(String(m || "")));
  if (first < 0) return true;
  return i >= first;
}
