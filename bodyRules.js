// lib/bodyRules.js — SIZE theo cân nặng và CHIỀU DÀI theo chiều cao do HỆ THỐNG tính từ bảng "Cách chọn" của chủ shop (luật thuần, không gọi mạng/CSDL).
//
// Trước đây: size theo cân nặng nằm trong lib/sizeByWeight.js (vẫn còn, giờ lấy hàm từ file này). Thêm mới 04/12/2026: chiều dài theo chiều cao,
// để khi khách ĐÃ chọn size + chiều dài rồi mà sau đó nói lại số đo, bot tính lại được và so với lựa chọn của khách (lib/bodyChange.js).
//
// Bảng chiều cao đọc được khi chủ shop viết kiểu (mỗi giá trị 1 câu, câu ngăn cách bằng dấu chấm / xuống dòng / chấm phẩy):
//   "75cm: phù hợp khách cao từ 1m40 đến 1m50. 85cm: phù hợp khách cao từ 1m51 đến 1m64. 92cm: phù hợp khách cao từ 1m65 trở lên."
//   "1m40-1m50: 75cm" · "dưới 1m50: 75cm" · "75cm cho khách 140-150cm" (số trần 3 chữ số 130–199 trong câu có chữ cm/cao)
// Đọc không ra bảng → trả mảng rỗng, KHÔNG đoán.

import { HEIGHT_TEXT_RE } from "./replyDedupe";

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const plainText = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

// ------------------------------------------------------------------------------------------------------------------
// CÂN NẶNG → SIZE (chuyển từ lib/sizeByWeight.js, giữ nguyên cách làm)
// ------------------------------------------------------------------------------------------------------------------

/** Các khoảng cân nặng đọc từ ô "Cách chọn" của 1 thuộc tính: [{ label, min, max }] (sắp theo min). Không đọc được → []. */
export function weightRanges(attr) {
  const how = String(attr?.how || "");
  if (!how || !Array.isArray(attr?.values) || attr.values.length < 2) return [];
  const out = [];
  for (const label of attr.values) {
    const lab = String(label || "").trim();
    if (!lab) continue;
    // "L: 54–60kg" / "L 54-60" / "L = 54 ~ 60kg". Nhãn không được dính vào chữ/số khác (để "XL" không khớp trong "2XL")
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(lab)}\\s*[:=]?\\s*(\\d{2,3})\\s*[-–—~]\\s*(\\d{2,3})(?![\\d])`, "iu");
    const m = re.exec(how);
    if (!m) continue;
    const min = parseInt(m[1], 10);
    const max = parseInt(m[2], 10);
    if (!(min >= 20 && max <= 250 && min <= max)) continue;
    out.push({ label: lab, min, max });
  }
  out.sort((a, b) => a.min - b.min);
  return out.length >= 2 ? out : [];
}

/** Size hợp với cân nặng kg theo bảng. { label, min, max } hoặc null nếu cân nặng vượt quá bảng (không đoán). */
export function sizeForWeight(ranges, kg) {
  if (!ranges?.length || !(kg > 0)) return null;
  const hit = ranges.find((r) => kg >= r.min && kg <= r.max);
  if (hit) return hit;
  if (kg < ranges[0].min) return ranges[0]; // nhẹ hơn mốc nhỏ nhất → size nhỏ nhất
  if (kg > ranges[ranges.length - 1].max) return null; // nặng hơn mốc lớn nhất → không có số trong bảng, để AI/chủ shop tự nói
  // rơi vào khoảng hở giữa 2 mốc (vd 46,5kg giữa 37–46 và 47–53) → lấy size lớn hơn
  return ranges.find((r) => r.min > kg) || null;
}

// Cân nặng khách viết: "59kg", "59 kg", "59 ký", "59 cân", "nặng 59", "nặng tới 60"
const KG_RE = /(?:(?<![\d.,])|(?<=\d\s?m\s?\d{1,2}\s{0,2},))(\d{2,3})(?:[.,]\d)?\s?(?:kg|ky|kí|ký|kilo|cân|can)(?![\p{L}\p{N}])|(?:nặng|nang)\s*(?:tới\s*|toi\s*|khoảng\s*|khoang\s*|tầm\s*|tam\s*)?(\d{2,3})(?![\d])/giu;

/** Số cân nặng (kg) trong 1 đoạn chữ; mọi số tìm được (25–160). */
export function weightsIn(text) {
  const out = [];
  for (const m of String(text || "").matchAll(KG_RE)) {
    const kg = parseInt(m[1] || m[2], 10);
    if (kg >= 25 && kg <= 160) out.push(kg);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// CHIỀU CAO → CHIỀU DÀI
// ------------------------------------------------------------------------------------------------------------------

const HEIGHT_G = new RegExp(HEIGHT_TEXT_RE.source, "giu");

const fromTail = (digits) => (digits.length === 1 ? parseInt(digits, 10) * 10 : parseInt(digits, 10)); // "1m5" = 1m50

/** Một đoạn chữ chỉ chiều cao ("1m55", "1,55m", "155cm", "cao 155", "m155", "1m rưỡi") → cm (130–199) hoặc null. */
export function cmOf(token) {
  let t = plainText(token).trim();
  t = t.replace(/^(?:chieu cao|cao)\s*(?:khoang\s*|tam\s*)?/, "").trim();
  let m;
  let cm = null;
  if (/ruoi/.test(t)) cm = 150;
  else if ((m = t.match(/^(?:1|mot)\s?(?:m|met)\s?(\d{1,2})$/))) cm = 100 + fromTail(m[1]);
  else if ((m = t.match(/^([12])\s?m\s?(\d{1,2})(?:\s?cm)?$/))) cm = parseInt(m[1], 10) * 100 + fromTail(m[2]);
  else if ((m = t.match(/^([12])[,.](\d{1,2})\s?m?$/))) cm = parseInt(m[1], 10) * 100 + fromTail(m[2]);
  else if ((m = t.match(/^m\s?(1[3-9]\d)$/))) cm = parseInt(m[1], 10);
  else if ((m = t.match(/^(?:m|met)\s?(\d{2})$/))) cm = 100 + parseInt(m[1], 10);
  else if ((m = t.match(/^(?:m|met)\s?(1[3-9]\d)$/))) cm = parseInt(m[1], 10);
  else if ((m = t.match(/^(1[3-9]\d)\s?(?:cm)?$/))) cm = parseInt(m[1], 10);
  return cm && cm >= 130 && cm <= 199 ? cm : null;
}

/** Mọi chiều cao (cm) trong 1 đoạn chữ, theo thứ tự xuất hiện. */
// Tin có dấu hiệu địa chỉ / số điện thoại (đường, phường, quận, ngõ, tp, tỉnh, SĐT 10 số...) → số trần kiểu "190/11" là số nhà, không phải cao/nặng.
const ADDRESS_HINT_RE = /(?:\b(?:duong|pho|phuong|quan|huyen|xa|thi tran|ngo|ngach|hem|kiet|khu pho|to dan pho|tp|tphcm|hcm|hn|thanh pho|tinh|dia chi|dc|sdt|dt)\b|\b[pq]\.?\s?\d{1,2}\b|(?<!\d)0\d{9}(?!\d))/;
// "190/11", "165-55": số trần 3 chữ số, liền sau là / hoặc - rồi số khác (không có chữ cm/m/kg)
const isBarePair = (t, m) => /^1[3-9]\d$/.test(m[0]) && /^\s*[\/\-]\s*\d/.test(t.slice(m.index + m[0].length));

export function heightsIn(text) {
  const t = plainText(text);
  const addressy = ADDRESS_HINT_RE.test(t);
  const out = [];
  for (const m of t.matchAll(HEIGHT_G)) {
    if (addressy && isBarePair(t, m)) continue; // số nhà trong tin địa chỉ
    const cm = cmOf(m[0]);
    if (cm) out.push(cm);
  }
  return out;
}

/** 155 → "1m55" (cách khách và bot hay nói). */
export function cmToText(cm) {
  const n = Math.round(cm);
  return `1m${String(n - 100).padStart(2, "0")}`;
}

const SENTENCE_SPLIT = /[.;]+(?!\d)|\n+/; // chấm cuối câu thì tách; chấm giữa 2 chữ số ("1.50m") thì không

/**
 * Các khoảng chiều cao đọc từ ô "Cách chọn" của 1 thuộc tính (chiều dài...): [{ label, min, max }] (sắp theo min, max có thể là Infinity).
 * Mỗi CÂU của ô phải nhắc đúng 1 giá trị của thuộc tính và có chiều cao; "trở lên/trên/từ…lên" → max vô hạn, "dưới/trở xuống" → min 130.
 * Không đọc được ít nhất 2 khoảng → [].
 */
export function heightRanges(attr) {
  const how = String(attr?.how || "");
  if (!how || !Array.isArray(attr?.values) || attr.values.length < 2) return [];
  const labels = attr.values.map((v) => String(v || "").trim()).filter(Boolean);
  const labelRe = (lab) => new RegExp(`(?<![\\p{L}\\p{N}.,])${esc(lab).replace(/\s+/g, "\\s*")}(?![\\p{L}\\p{N}])`, "iu");
  const out = [];
  for (const sentence of how.split(SENTENCE_SPLIT)) {
    const s = sentence.trim();
    if (!s) continue;
    const hit = labels.filter((lab) => labelRe(lab).test(s));
    if (hit.length !== 1) continue;
    // bỏ chính nhãn (vd "75cm") ra khỏi câu trước khi đọc chiều cao, kẻo "75cm" bị đọc nhầm
    const rest = s.replace(labelRe(hit[0]), " ");
    const hs = heightsIn(rest);
    if (!hs.length) continue;
    const p = plainText(rest);
    const up = /tro len|tu .* len\b|\btren\b|\bhon\b/.test(p);
    const down = /duoi|tro xuong|\bkem\b|\bnho hon\b/.test(p);
    let min;
    let max;
    if (hs.length >= 2) {
      min = Math.min(...hs);
      max = Math.max(...hs);
    } else if (up) {
      min = hs[0];
      max = Infinity;
    } else if (down) {
      min = 130;
      max = hs[0];
    } else continue; // 1 mốc không rõ lên/xuống → không đoán
    out.push({ label: hit[0], min, max });
  }
  // mỗi nhãn chỉ giữ khoảng đầu tiên đọc được
  const seen = new Set();
  const uniq = out.filter((r) => (seen.has(r.label) ? false : (seen.add(r.label), true)));
  uniq.sort((a, b) => a.min - b.min);
  return uniq.length >= 2 ? uniq : [];
}

/** Chiều dài hợp với chiều cao cm theo bảng. { label, min, max } hoặc null nếu vượt quá bảng (không đoán). */
export function lengthForHeight(ranges, cm) {
  if (!ranges?.length || !(cm > 0)) return null;
  const hit = ranges.find((r) => cm >= r.min && cm <= r.max);
  if (hit) return hit;
  if (cm < ranges[0].min) return ranges[0]; // thấp hơn mốc nhỏ nhất → chiều dài nhỏ nhất
  if (cm > ranges[ranges.length - 1].max) return null; // cao hơn mốc lớn nhất → không có số trong bảng
  return ranges.find((r) => r.min > cm) || null; // rơi vào khoảng hở giữa 2 mốc → lấy mốc lớn hơn
}

/**
 * Giá trị đúng theo số đo cho 1 thuộc tính, nếu bảng của chủ shop đọc được.
 *  body: { cm, kg } (số nào chưa có thì bỏ trống)
 * @returns {{ label: string, basis: "weight" | "height" } | null}
 */
export function bodyRec(attr, body = {}) {
  const wr = weightRanges(attr);
  const hr = heightRanges(attr);
  if (wr.length && !hr.length && body.kg) {
    const r = sizeForWeight(wr, body.kg);
    return r ? { label: r.label, basis: "weight" } : null;
  }
  if (hr.length && !wr.length && body.cm) {
    const r = lengthForHeight(hr, body.cm);
    return r ? { label: r.label, basis: "height" } : null;
  }
  return null;
}
