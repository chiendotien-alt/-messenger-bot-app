// Lỗi 30/12/2026: shop đã báo "1m72 ... chiều dài 92cm", khách hỏi chuyện vừa không / tiền ship thì hệ thống lại chèn
// "Dạ chị cao 1m72 thì chiều dài váy 92cm là vừa ạ" vì bước kiểm tra cuối chỉ nhìn tin đang soạn.
import { advisedIn, matchValues } from "./attributes";
import { HEIGHT_TEXT_RE, WEIGHT_TEXT_RE, normalizeBodyText } from "./replyDedupe";

const ASK_AGAIN_RE =
  /chiều dài|chiều cao|cân nặng|(?<!\p{L})(?:cao|nặng)\s*m?\s*\d|dài\s+(?:bao|mấy|nào|tới|đến|quá)|(?:size|sz|cỡ)\s+(?:nào|gì|mấy|bao)|bao nhiêu\s*(?:cm|phân)|(?<!\p{L})ngắn(?!\p{L})/iu;

/** Lượt này khách đưa số đo (mới hoặc nhắc lại) hay hỏi về size / chiều dài → được báo lại. */
export function asksOrGivesMeasure(texts) {
  return (texts || []).some((t) => {
    const s = String(t || "").normalize("NFC");
    const n = normalizeBodyText(s);
    return ASK_AGAIN_RE.test(s) || HEIGHT_TEXT_RE.test(n) || WEIGHT_TEXT_RE.test(n);
  });
}

/** Bỏ khỏi danh sách "chưa tư vấn" những mục shop (bot hoặc chủ shop) ĐÃ báo đúng giá trị đó ở tin trước. */
export function withoutAlreadyAdvised(lacking, { history = [], currentTexts = [], table = [] } = {}) {
  if (!lacking.length || asksOrGivesMeasure(currentTexts)) return lacking;
  const shop = history.filter((m) => m.from !== "customer").map((m) => String(m.text || ""));
  return lacking.filter((x) => {
    const want = table.find((t) => t.attr.name === x.attr.name)?.label;
    return !shop.some((m) => advisedIn(x.attr, m) && (!want || matchValues(x.attr, m).includes(want)));
  });
}
