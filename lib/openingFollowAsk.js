// Yêu cầu chủ shop 30/12/2026: CHỈ ở tin đầu tiên khách nhắn sau câu + ảnh mở đầu, nếu khách hỏi kiểu đang lo lắng
// (kiểm tra hàng, đổi trả, mất ship, hàng giống hình không...) thì trả lời rồi HỎI LUÔN 1 câu, không chờ tin bồi.
import { isWorryText } from "./replyDedupe";
import { analyzeHesitation } from "./hesitate";

// "Có đc ktra ko" → "Có được kiểm tra ko"
const expand = (t) =>
  String(t || "").normalize("NFC").replace(/(?<!\p{L})(?:đc|dc)(?!\p{L})/giu, "được").replace(/(?<!\p{L})(?:ktra|k\/tra|kt)(?!\p{L})/giu, "kiểm tra");
const CHECK_RE = /được\s+(?:\S+\s+){0,2}(?:kiểm tra|xem hàng|thử)|(?:kiểm tra|xem hàng)\s+(?:\S+\s+){0,3}(?:được\s+)?(?:không|ko|k|hong)(?!\p{L})/iu;

export function isOpeningWorry(texts) {
  const list = (texts || []).map(expand);
  const h = analyzeHesitation(list);
  if (h.hesitating && h.kind !== "doubt") return false; // "để chị xem đã", từ chối → không hỏi
  const joined = list.join(". ");
  return h.kind === "doubt" || isWorryText(joined) || CHECK_RE.test(joined);
}

/** Tin này có phải tin đầu tiên của khách sau câu mở đầu không. opening = danh sách tin mở đầu của sản phẩm. */
export function isFirstTurnAfterOpening(history, opening, currentTexts, normalize = (s) => String(s || "")) {
  const list = history || [];
  const start = list.findIndex((m) => m.from !== "customer" && opening.length && m.text === opening[0]);
  if (start < 0) return false;
  const now = new Set((currentTexts || []).map((t) => normalize(t).trim()));
  return !list.slice(start + 1).some((m) => m.from === "customer" && !now.has(normalize(m.text || "").trim()));
}
