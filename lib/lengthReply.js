// lib/lengthReply.js — 2 lỗi 17/12/2026:
//  1) Khách hỏi "váy dài bao nhiêu" mà bot chỉ xin lại chiều cao cân nặng (AI quên trả lời số đo)
//     → hệ thống lấy số đo từ thuộc tính để trả lời, CHƯA xin lại chiều cao / cân nặng (câu bồi lo sau).
//  2) Khách báo cao + nặng mà bot trả 2 tin (1 tin size, 1 tin chiều dài) → gộp thành 1 tin.
// Chỉ chứa luật thuần (không gọi mạng/CSDL).
import { normalizeBodyText, infoTopicsOf } from "./replyDedupe";
import { heightsIn } from "./bodyRules";
import { splitBubbles } from "./bubbles";

const plain = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const Q = "(?:bao nhieu|bao nhiu|nhieu|nhiu|bn|bnhieu|bao cm|may cm|may phan|may met)(?! qua| hon| lam)";
const ASK_LENGTH = [
  new RegExp(`\\bdai (?:(?:vay|la|tam|khoang|thi|no|duoc) )*${Q}\\b`),
  new RegExp(`\\bchieu dai (?:(?:vay|cua vay|no|thi|la) )*(?:${Q}|the nao|sao|ntn)\\b`),
  /\bdai may(?: (?:vay|a|shop|em|vay shop|vay em))?$/,
  /\bmay (?:chieu dai|do dai|loai dai)\b/,
  /\b(?:nhung |cac )?(?:chieu dai|do dai) nao\b/,
  /\bvay (?:nay )?(?:bao nhieu|nhieu) (?:cm|phan)\b/,
];

/** Khách đang hỏi váy có chiều dài bao nhiêu? */
export function asksLength(text) {
  const p = plain(text);
  return ASK_LENGTH.some((re) => re.test(p));
}

/** Thuộc tính chiều dài (tên có chữ "dài", giá trị là số cm) → ["75","85","92"]. */
export function lengthNumbers(attrs) {
  for (const a of attrs || []) {
    if (!/\bdai\b/.test(plain(a?.name))) continue;
    const nums = (a.values || []).map((v) => String(v).match(/^\s*(\d{2,3})\s*(?:cm)?\s*$/i)?.[1]);
    if (nums.length && nums.every(Boolean)) return nums;
  }
  return [];
}

const mentioned = (text, nums) => nums.filter((n) => new RegExp(`(?<![\\d])${n}(?!\\d)\\s*(?:cm|phân)|dài\\s*(?:là\\s*)?${n}(?!\\d)`, "iu").test(String(text)));
const BODY_WORDS = /chieu cao|can nang|cao bao|nang bao|so do/;
const isBodyAsk = (s) => BODY_WORDS.test(plain(s)) && infoTopicsOf(s).includes("size");

/** Bỏ câu / vế câu xin chiều cao cân nặng. */
function dropBodyAsk(message) {
  const text = String(message).replace(/(chiều cao|cao)\s*,\s*(cân|nặng)/giu, "$1 $2");
  let removed = false;
  const kept = text
    .split(/\n+|(?<=[.!?…])\s+/)
    .map((s) => {
      if (!isBodyAsk(s)) return s;
      removed = true;
      if (!/\d\s*(?:cm|phân)/i.test(s)) return "";
      const rest = s.split(/,\s+/).filter((c) => !isBodyAsk(c)).join(", ").replace(/[,\s?]+$/, "");
      return rest ? `${rest}.` : "";
    })
    .filter(Boolean);
  return removed ? kept.join(" ") : message;
}

/**
 * Khách hỏi chiều dài mà lượt này chưa đưa chiều cao → bảo đảm trả lời đủ các chiều dài, không xin lại số đo.
 * heightKnown: khách đã cho chiều cao ở tin trước (thì giữ lời tư vấn riêng của AI).
 */
export function answerLength(messages, { attrs, texts = [], heightKnown = false, neutral = false } = {}) {
  const nums = lengthNumbers(attrs);
  const asked = texts.find((t) => asksLength(t));
  if (!nums.length || !asked || texts.some((t) => heightsIn(normalizeBodyText(String(t || ""), "")).length)) return messages;
  let out = (messages || []).map(dropBodyAsk).filter((m) => String(m).trim());
  if (out.some((m) => mentioned(m, nums).length === nums.length)) return out;
  // AI ghép bừa 1 chiều dài (vd "size XL tương ứng 92cm") khi chưa biết chiều cao → bỏ tin đó
  if (!heightKnown) out = out.filter((m) => !mentioned(m, nums).length);
  const withSize = /\b(?:size|sz|co) (?:\d?x*l|xs|s|m)\b/.test(plain(asked));
  const who = neutral ? "shop" : "em";
  const head = withSize ? `Dạ các size bên ${who} đều có` : `Dạ váy bên ${who} có`;
  return [`${head} ${nums.length} chiều dài ${nums.join(", ")}cm ạ.`, ...out];
}

const SIZE_RE = /(?<![\p{L}\p{N}])(?:size|sai|sz|cỡ)\s*(?:\d?x{0,3}l|xs|s|m)(?![\p{L}\p{N}])/iu;

function isAdvice(m) {
  if (m.includes("?") || m.length > 200 || infoTopicsOf(m).some((t) => t !== "size")) return false;
  return !/\b(len don|xin|cho em|cho shop|sdt|dia chi|chon size nao)\b/.test(plain(m));
}

function join(a, b) {
  const head = a.trim().replace(/[\s.!…]+$/u, "").replace(/(?:\s+chị)?\s+(?:ạ|nha|nhé)(?:\s+chị)?$/iu, "");
  let tail = b.trim().replace(/^(?:(?:dạ|vâng)(?![\p{L}])[\s,]*)+/iu, "");
  // Bỏ đoạn nhắc lại chiều cao / cân nặng mà tin đầu đã nói
  const lead = tail.match(/^(?:còn\s+)?(?:với\s+)?(?:(?:chị|mình)\s+)?(?:chiều cao|cao)\s*(\d(?:[.,m]?\d)+|\dm)(?:\s*cm)?(?:\s*(?:,|và)?\s*nặng\s*\d{2,3}\s*kg)?(?:\s+này)?(?:\s+(?:thì|nên))?[\s,]*/iu);
  if (lead && head.toLowerCase().includes(lead[1].toLowerCase())) tail = tail.slice(lead[0].length);
  tail = tail.replace(/^(?:(?:mình|chị)\s+)(?=(?:chọn|mặc|lấy)(?![\p{L}]))/iu, "");
  return `${head}, ${tail.charAt(0).toLowerCase()}${tail.slice(1)}`;
}

/** 2 tin liền nhau: một tin tư vấn size, một tin tư vấn chiều dài → gộp 1 tin. Không gộp được thì trả nguyên. */
export function mergeSizeLength(messages, attrs) {
  const nums = lengthNumbers(attrs);
  if (!nums.length) return messages;
  const list = (messages || []).flatMap((m) => splitBubbles(m));
  const kind = (m) => {
    if (!isAdvice(m)) return "";
    const size = SIZE_RE.test(m);
    const len = mentioned(m, nums).length === 1;
    return size && !len ? "size" : len && !size ? "len" : "";
  };
  for (let i = 0; i + 1 < list.length; i++) {
    const a = kind(list[i]);
    const b = kind(list[i + 1]);
    if (a && b && a !== b) return [...list.slice(0, i), join(list[i], list[i + 1]), ...list.slice(i + 2)];
  }
  return messages;
}
