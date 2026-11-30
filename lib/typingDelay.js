// Giả gõ trước khi gửi từng tin của bot (cố định, không lệch ngẫu nhiên):
//  - tin đầu tiên: 0,75s (tính từ lúc bắt đầu "đang gõ"; AI soạn lâu hơn thì gửi ngay khi soạn xong)
//  - tin thứ 2 trở đi: 1,25s
//  - tin lên đơn (bảng "SĐT: ...") : 2s, dù là tin thứ mấy
// Đổi bằng biến môi trường (ms): TYPING_FIRST_MS, TYPING_NEXT_MS, TYPING_ORDER_MS.
import { looksLikeOrderBlock } from "./priceLadder.js";

const num = (v, d) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : d);

export function typingDelayMs(index, text, env = process.env) {
  const first = num(env.TYPING_FIRST_MS, 750);
  const next = num(env.TYPING_NEXT_MS, 1250);
  const order = num(env.TYPING_ORDER_MS, 2000);
  if (looksLikeOrderBlock(text)) return order;
  return index > 0 ? next : first;
}
