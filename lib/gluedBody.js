// Lỗi 26/12/2026: khách gõ "1m52,53 kg" (dấu phẩy/chấm dính liền) → luật tưởng ",53" là phần lẻ nên không đọc được cân nặng.
// Tách chiều cao và cân nặng ra bằng ", " (CHỈ để luật đọc). "52,5kg" vẫn là số lẻ vì không đứng sau chiều cao.
const UNIT = "(?:kg|ky|ký|kí|kilo|cân|can)";
const AFTER_HEIGHT_RE = new RegExp(`(?<![\\p{L}\\p{N}.,])([12]\\s?m\\s?\\d{1,2}|1[3-9]\\d\\s?cm)[,.](?=(?:[2-9]\\d|1[0-5]\\d)(?:[.,]\\d)?\\s?${UNIT}?(?![\\p{L}\\p{N}]))`, "giu");
// Chiều cao viết trơn "152,53kg": bắt buộc có đơn vị cân nặng phía sau
const BARE_HEIGHT_RE = new RegExp(`(?<![\\p{L}\\p{N}.,])(1[3-9]\\d)[,.](?=(?:[2-9]\\d|1[0-5]\\d)\\s?${UNIT}(?![\\p{L}\\p{N}]))`, "giu");

export function splitGluedBody(text) {
  return String(text ?? "").replace(AFTER_HEIGHT_RE, "$1, ").replace(BARE_HEIGHT_RE, "$1, ");
}
