// lib/mNumber.js — chữ "M" khách gõ có thể là "MÌNH" chứ không phải SIZE M.
//
// Lỗi 29/11/2026: khách nhắn "M 40" (= "mình 40kg"). Hệ thống đọc "M" là size M (Size=chosen(M)) và không nhận số 40 là cân nặng
// → bot không báo size S (40kg theo bảng) mà nhảy sang hỏi chiều dài; khách phải tự sửa "Sai s dài 75".
//
// Cách làm:
//  1) maskPronounM: chữ "m" đứng trước một con số, hoặc trước cao / nặng / eo / bụng / sợ / lo... là "mình" → che đi, không tính là size M.
//     (Có chữ size/sz đứng trước thì vẫn là size M.)
//  2) ambiguousMNumber: tin của khách CHỈ là "M 40" / "m40" (không có đơn vị) — 40 có thể là 40kg hoặc 1m40 → bot hỏi lại cho chắc,
//     không tự đoán (mNumberClarifyAsk).
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.

const plain = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// "m" + số, hoặc "m" + từ nói về người / nỗi lo (đã bỏ dấu để so)
const PRONOUN_M = /(?<![\p{L}\p{N}])m(?=\s*\d|\s+(?:cao|nang|eo|bung|mong|so|lo|hoi|rat|muon|dang)(?![\p{L}\p{N}]))/giu;

/** Che chữ "m" là "mình" (đổi thành "_") để không bị đọc thành size M. Có chữ size/sz/cỡ đứng ngay trước thì giữ nguyên. */
export function maskPronounM(text) {
  const src = String(text || "").normalize("NFC");
  // Bản không dấu GIỮ NGUYÊN số ký tự (mỗi ký tự có dấu → 1 chữ cái không dấu) để vị trí khớp với chuỗi gốc
  let flat = "";
  for (const ch of src) {
    const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d");
    flat += base.length === 1 ? base : ch;
  }
  let out = "";
  let last = 0;
  for (const m of flat.matchAll(PRONOUN_M)) {
    const before = flat.slice(0, m.index);
    if (/(?:^|[^a-z0-9])(?:size|siz|sai|sz|co)\s*$/i.test(before)) continue; // "size m 40kg" → vẫn là size M
    out += src.slice(last, m.index) + "_";
    last = m.index + 1;
  }
  return out + src.slice(last);
}

/**
 * Tin khách chỉ có "M" + 1 con số KHÔNG đơn vị (vd "M 40", "m40", "M 48 ạ") — 30..99 vừa có thể là 30–99kg vừa có thể là 1m30–1m99.
 * @returns {{ raw: string, n: number } | null}
 */
export function ambiguousMNumber(text) {
  const p = plain(text);
  const m = /^m ?(\d{2,3})(?: (?:a|ak|ah|nha|nhe|ne|shop|chi|em))*$/.exec(p);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (!(n >= 30 && n <= 99)) return null; // 100+ là chiều cao cm, dưới 30 không phải số đo
  const spaced = /^\s*m\s+\d/i.test(String(text || ""));
  return { raw: spaced ? `M ${n}` : `M${n}`, n };
}

/** Câu hỏi lại: "M40 là mình cao 1m40 hay nặng 40kg vậy ạ?" */
export function mNumberClarifyAsk({ raw, n, kh = "chị", tu = "em", neutral = false } = {}) {
  const r = raw || `M${n}`;
  return neutral
    ? `Cho shop hỏi ${r} là mình cao 1m${n} hay nặng ${n}kg vậy ạ?`
    : `Dạ ${kh} cho ${tu} hỏi ${r} là ${kh} cao 1m${n} hay nặng ${n}kg vậy ạ?`;
}
