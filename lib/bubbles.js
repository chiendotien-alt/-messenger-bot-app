// lib/bubbles.js — TÁCH 1 tin có DÒNG TRỐNG thành nhiều tin Messenger (yêu cầu chủ shop 15/12/2026).
// Chỉ đổi CÁCH GỬI cho khách; lịch sử chat vẫn lưu nguyên 1 tin như cũ nên phần đọc đơn / nhắn bồi không đổi.
import { looksLikeOrderBlock } from "./priceLadder.js";

export const MAX_BUBBLES = 3;

export function splitBubbles(text, max = MAX_BUBBLES) {
  const whole = String(text || "").trim();
  if (!whole) return [];
  if (looksLikeOrderBlock(whole)) return [whole]; // bảng đơn luôn đi 1 tin
  const out = [];
  for (const part of whole.split(/\n[ \t\r]*\n+/).map((p) => p.trim()).filter(Boolean)) {
    const last = out.length - 1;
    // "Bên em có giá:" + bảng giá, hoặc các gạch đầu dòng → giữ chung 1 tin
    if (last >= 0 && (/:$/.test(out[last]) || /^[-•+*]\s/.test(part))) out[last] += "\n" + part;
    else out.push(part);
  }
  if (out.length > max) {
    const rest = out.splice(max - 1);
    out.push(rest.join("\n\n"));
  }
  return out;
}
