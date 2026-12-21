// lib/habitSize.js — khách nói THÓI QUEN mặc size ("chị hay mặc 2 xl") thì bot HỎI LẠI "vậy em đổi sang size 2XL cho chị nhé?" rồi mới đổi.
//
// Lỗi/yêu cầu 21/12/2026: khách đang ghi size XL, nhắn "Xl đang lo chật" + "Chị hay mặc 2 xl" ngay sau khi bot xin SĐT → đơn vẫn XL.
// "Hay mặc" chưa phải là bảo đổi → hỏi lại. Nói thẳng "đổi 2xl" / "lấy 2xl" thì vẫn đổi luôn như cũ.
// File chỉ chứa luật thuần (không import gì) nên test riêng được.

const plain = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const squash = (t) => plain(t).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

export const isSizeName = (name) => /(^|\s)(size|sz|co|kich co|kich thuoc)(\s|$)/.test(plain(name));

/** "2 xl" → "2xl" khi bảng size có 2XL. "2 cái XL", "1 L 2 XL", "lấy 2 xl 2 màu" là SỐ LƯỢNG → giữ nguyên. */
export function joinSpacedSize(values, text) {
  const sizes = new Set((values || []).map((v) => squash(v)));
  let out = String(text || "");
  const p = squash(out);
  if (/(^| )(ca )?\d (cai|chiec|vay|chan|mau|bo|ao|quan)( |$)|(^| )ca \d( |$)|(^| )1 ?(x{0,3}[sml])( |$)/.test(p)) return out;
  return out.replace(/(?<![\p{L}\p{N}.,])([2-5])\s+(x{1,2}l)(?![\p{L}\p{N}])/giu, (m, d, s) =>
    sizes.has(`${d}${s}`.toLowerCase()) ? d + s : m
  );
}

/** Chữ số được phép dính trước 1 size khi đọc "1M", "2L" (số lượng). "2XL" là một size trong bảng → "2" không được coi là số lượng của "XL". */
export function qtyDigits(values, label) {
  const v = squash(label);
  const sizes = new Set((values || []).map((x) => squash(x)));
  const d = "123456789".split("").filter((n) => !sizes.has(n + v)).join("");
  return d ? `[${d}]?` : "";
}

const HABIT_RE = /(^| )((hay|thuong|toan|quen|binh thuong|moi khi)( [a-z]+){0,2} mac|mac quen)( |$)|(^| )(chi|em|minh|c|m) (toan |van )?mac (size |sz )?[2-5]?x{0,3}[sml]( |$)/;
const ORDER_RE = /(^| )(lay|doi|chon|chot|mua|dat)( |$)|(^| )cho (chi|em|minh|c|anh) (size|sz)( |$)/;
const NOT_RE = /(^| )(khong|ko|k|hok|chua|chang)( [a-z]+){0,2} mac( |$)/;
const ASKING_RE = /\?|(^| )(khong|ko|k|hok|chua)( (a|ak|nhi|nhe|shop|em|chi|vay|ha))*$|(^| )(nao|sao|bao nhieu)( |$)/;

/** Các vế trong tin là lời kể thói quen mặc (không phải lệnh đặt, không phải câu hỏi). */
export function habitClauses(text) {
  return String(text || "")
    .split(/[.,;!\n]+|(?<=\?)/)
    .filter((c) => {
      const q = squash(c);
      return HABIT_RE.test(q) && !ORDER_RE.test(q) && !NOT_RE.test(q) && !ASKING_RE.test(plain(c).trim());
    });
}

/** Tin lo size đang ghi bị chật/rộng ("Xl đang lo chật") — KHÔNG phải chọn size đó. */
export const isFitWorry = (text) =>
  /(^| )(chat|kich|rong|so|lo|ngai|be qua|nho qua)( |$)/.test(squash(text)) && !ORDER_RE.test(squash(text));

/** Câu hỏi lại khi khách kể thói quen. */
export const habitAskText = (size, kh = "chị") => `Dạ vậy em đổi sang size ${size} cho ${kh} nhé?`;

/**
 * Size khách VỪA đổi trong lượt này (để bot báo lại). before / now = attributeStatus(...).list trước và sau tin của lượt này.
 * @returns {string} size mới, "" nếu không đổi.
 */
export function switchedSize(before, now) {
  for (let i = 0; i < (now || []).length; i++) {
    const a = before?.[i];
    const b = now[i];
    if (!a || !b || !isSizeName(b.attr?.name) || b.state !== "chosen" || b.picked?.length !== 1) continue;
    const old = a.state === "confirm" ? a.pending?.raw : a.picked?.length === 1 ? a.picked[0] : "";
    if (old && old !== b.picked[0]) return b.picked[0];
  }
  return "";
}
