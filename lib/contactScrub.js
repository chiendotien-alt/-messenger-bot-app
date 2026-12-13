// lib/contactScrub.js — "cổng số trong tin có SĐT / địa chỉ" (13/12/2026).
//
// Lỗi lặp lại nhiều lần: số trong địa chỉ bị đọc nhầm thành số lượng / chiều cao / giá
// ("sn 294" → giá 294k; "190/11" → cao 1m90; "7/2c" → 2 cái). Trước đây vá riêng từng chỗ đọc số.
// File này gom về MỘT cổng cho mọi chỗ đọc số lượng:
//
//  LỚP 1 — luật chữ (`numberTextOf`, chạy mọi nơi, không tốn AI):
//    tin có SĐT / địa chỉ → bỏ SĐT + phần địa chỉ (contactResidual) + số nhà còn sót ("7/2c", "sn 12", "hẻm 2c")
//    rồi mới đọc số. Tin KHÔNG có dấu hiệu SĐT/địa chỉ → trả nguyên văn (không đổi hành vi cũ).
//
//  LỚP 2 — AI soát (`otherInfoOf`, chỉ cho tin có SĐT/địa chỉ mà sau lớp 1 vẫn còn chữ số):
//    hỏi AI "ngoài SĐT + địa chỉ, tin còn thông tin đơn hàng nào không?". AI phải TRÍCH NGUYÊN VĂN từ tin khách;
//    hệ thống kiểm từng đoạn có thật trong tin (bịa → bỏ). Số lượng / chiều cao / giá chỉ được đọc từ các đoạn đó.
//    AI lỗi / hết giờ / hết quota / trả lạ → quay về lớp 1. Tắt hẳn bằng CONTACT_SCRUB_AI=off.
//
// Cố ý KHÔNG import gemini ở đầu file (chỉ nạp khi thật sự gọi AI) để test được bằng `npm test`.

import { contactResidual } from "./attributes";
import { looksLikeAddressStrict } from "./replyDedupe";
import { stripHouseNumbers } from "./houseNumber";

const PHONE_RE = /(?<![\d])(?:\+?84|0)(?:[\s.\-]?\d){9}(?!\d)/;
// Chữ chỉ ĐỊA CHỈ rõ ràng. Cố ý không có "xa", "nha", "pho", "quan"... không dấu vì trùng nghĩa khác ("ở xa", "nha", "quần").
const ADDR_CUE_RE = /(?<![\p{L}\p{N}])(?:đường|duong|phố|phường|phuong|ngõ|ngo|ngách|ngach|hẻm|hem|kiệt|khóm|khom|ấp|thôn|thon|xóm|xom|sn|số\s*nhà|so\s*nha|địa\s*chỉ|dia\s*chi|quận|huyện|huyen|xã|tp|tphcm|thành\s*phố)(?![\p{L}\p{N}])/iu;

/** Tin có SĐT hoặc dấu hiệu địa chỉ rõ ràng. */
export function hasContactSignal(text) {
  const t = String(text || "");
  if (!t.trim()) return false;
  return PHONE_RE.test(t) || ADDR_CUE_RE.test(t) || looksLikeAddressStrict(t);
}

/**
 * Chữ dùng để ĐỌC SỐ (số lượng / giá / chiều cao) từ một tin của khách.
 * Tin không có SĐT/địa chỉ → nguyên văn. Có → đã bỏ SĐT, địa chỉ, số nhà.
 */
export function numberTextOf(text) {
  const t = String(text ?? "");
  if (!hasContactSignal(t)) return t;
  let r = "";
  try {
    r = contactResidual(t, { dropHouseNo: true });
  } catch {
    r = t.replace(PHONE_RE, " ");
  }
  return stripHouseNumbers(r);
}

// ----------------------------------------------------------------------------------------------
// LỚP 2: AI soát
// ----------------------------------------------------------------------------------------------

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"];
const BUDGET_MS = Number(process.env.CONTACT_SCRUB_BUDGET_MS) || 3500;
const MAX_AI_PER_TURN = 3;

export function scrubAiEnabled() {
  return String(process.env.CONTACT_SCRUB_AI || "").toLowerCase() !== "off";
}

export const OTHER_PROMPT = `Bạn đọc MỘT tin nhắn của khách trong cuộc chat bán hàng trên Messenger. Tin này có số điện thoại và/hoặc địa chỉ nhận hàng. Việc của bạn: tìm xem NGOÀI số điện thoại và địa chỉ, tin còn nói gì về ĐƠN HÀNG không: số lượng (vd "2 váy", "lấy 1 cái"), màu, size, chiều dài váy, chiều cao / cân nặng, giá khách đề nghị.
Quy tắc:
- Số nhà, số ngõ / hẻm / tổ / khu, số phường / quận, số điện thoại KHÔNG phải số lượng, size, chiều dài, chiều cao hay giá. Ví dụ "7/2c đường Hòa Bình" là địa chỉ, chữ "2c" ở đó không phải 2 cái.
- Chỉ TRÍCH NGUYÊN VĂN từng đoạn có thông tin đơn hàng từ tin của khách (giữ đúng từng chữ, không sửa, không thêm, không dịch). Không trích phần địa chỉ / số điện thoại.
- Tin không có thông tin đơn hàng nào ngoài địa chỉ / SĐT thì trả danh sách rỗng.
Chỉ trả JSON: {"thong_tin_khac": ["đoạn 1", "đoạn 2"]}`;

const keyOf = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Đọc JSON AI trả về → danh sách đoạn trích HỢP LỆ (có thật trong tin khách). Hợp lệ rỗng → [].
 * null = không dùng được (JSON hỏng / thiếu trường / AI liệt kê toàn đoạn không có trong tin → coi như AI không đáng tin).
 */
export function parseOtherInfo(raw, text) {
  const cleaned = String(raw || "").replace(/```json|```/g, "").trim();
  if (!cleaned) return null;
  let obj = null;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        obj = JSON.parse(m[0]);
      } catch {}
    }
  }
  if (!obj || typeof obj !== "object") return null;
  let v = obj.thong_tin_khac ?? obj.other ?? obj.khac;
  if (typeof v === "string") v = v.trim() ? [v] : [];
  if (!Array.isArray(v)) return null;
  const quotes = v.map((x) => String(x ?? "").trim()).filter(Boolean);
  if (!quotes.length) return [];
  const hay = ` ${keyOf(text)} `;
  const ok = quotes.filter((q) => {
    const k = keyOf(q);
    return !!k && hay.includes(` ${k} `);
  });
  return ok.length ? ok : null;
}

/** Tin này có cần nhờ AI soát không: có SĐT/địa chỉ VÀ sau lớp 1 vẫn còn chữ số (chỗ có thể đọc nhầm). */
export function needsAiScrub(text) {
  if (!hasContactSignal(text)) return false;
  return /\d/.test(numberTextOf(text));
}

async function defaultAskGeminiJson({ system, text, keys, budgetMs }) {
  const { callGeminiOnly } = await import("./gemini.js");
  const r = await callGeminiOnly(
    system,
    [{ role: "user", parts: [{ text }] }],
    { temperature: 0.1, maxOutputTokens: 200, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } },
    Date.now() + budgetMs,
    keys,
    { models: MODELS, maxKeys: 2, timeoutMs: 3000, minRemainingMs: 1000 }
  );
  return r?.text || "";
}

/**
 * Nhờ AI nhặt thông tin đơn hàng nằm cạnh SĐT/địa chỉ trong một tin.
 * @returns {Promise<string[]|null>} đoạn trích nguyên văn (có thể rỗng) hoặc null khi không dùng được AI.
 */
export async function otherInfoOf({ text, keys = [], io } = {}) {
  const ask = io?.askGeminiJson || defaultAskGeminiJson;
  if (!io && !(keys || []).length) return null;
  const msg = String(text || "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!msg) return null;
  try {
    const raw = await ask({ system: OTHER_PROMPT, text: `Tin của khách:\n${msg}`, keys, budgetMs: BUDGET_MS });
    return parseOtherInfo(raw, msg);
  } catch {
    return null;
  }
}

/** Chữ để đọc số từ một tin, có tính kết quả AI (ai = mảng đoạn trích, hoặc null = không có AI). */
export function numberTextFor(text, ai) {
  if (!Array.isArray(ai)) return numberTextOf(text);
  return numberTextOf(ai.join(" \n "));
}

/**
 * Cho cả các tin khách của lượt này: trả mảng chữ-để-đọc-số, cùng thứ tự.
 * Tin thường (không SĐT/địa chỉ) → nguyên văn, không gọi AI. Tối đa MAX_AI_PER_TURN lần gọi AI mỗi lượt.
 */
export async function numberTextsOf(texts, { keys = [], io, log } = {}) {
  const list = (texts || []).map((t) => String(t ?? ""));
  const useAi = scrubAiEnabled() && (!!io || (keys || []).length > 0);
  let budget = MAX_AI_PER_TURN;
  const aiFor = list.map((t) => (useAi && budget > 0 && needsAiScrub(t) ? (budget--, true) : false));
  const results = await Promise.all(
    list.map(async (t, i) => {
      if (!aiFor[i]) return null;
      try {
        return await otherInfoOf({ text: t, keys, io });
      } catch {
        return null;
      }
    })
  );
  return list.map((t, i) => {
    if (aiFor[i] && typeof log === "function") {
      log("---- AI soát tin có SĐT/địa chỉ:", t.replace(/\s+/g, " ").slice(0, 120), "→", results[i] ? "thông tin khác: " + JSON.stringify(results[i]) : "(AI không dùng được → dùng luật chữ)");
    }
    return numberTextFor(t, results[i]);
  });
}
