// Lỗi 26/12/2026: bot vá câu trả lời (bỏ câu xin cân nặng khách đã đưa) xong thì không còn câu hỏi màu.
// Vừa tư vấn theo số đo mà khách chưa chọn màu, tin chưa hỏi gì → trả về câu hỏi màu; ngược lại trả về "".
import { askedTopics } from "./replyDedupe";

export function missingColorAsk({ status, messages, kh = "chị", neutral = false }) {
  const list = status?.list || [];
  const colorMissing = list.some((x) => /(^| )mau( |$)/.test(x.attr.key) && x.state === "missing" && !x.undecided?.length);
  const justMeasured = list.some((x) => x.state === "measured");
  if (!colorMissing || !justMeasured || !(messages || []).length) return "";
  if (messages.some((m) => /\?/.test(m) || askedTopics(m).size)) return "";
  if (neutral) return "Đã chọn được màu nào chưa ạ?";
  return `${kh.charAt(0).toUpperCase()}${kh.slice(1)} chọn được màu nào chưa ạ?`;
}
