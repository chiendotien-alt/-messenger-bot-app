// lib/lengthByHeight.js — CHIỀU DÀI THEO CHIỀU CAO do HỆ THỐNG tính từ bảng của chủ shop, không để AI tự so số (giống lib/sizeByWeight.js).
//
// Lỗi 08/12/2026: bảng ghi "75cm: khách cao từ 1m40 đến 1m50. 85cm: từ 1m51 đến 1m64. 92cm: từ 1m65 trở lên", khách nhắn "Cao 1m49 nặng 48k"
// mà bot tư vấn "dài 85cm" (đúng phải 75cm). Bước sửa size theo cân nặng đã có từ 25/11 nhưng chiều dài thì chưa có bước nào đổi chiều cao thành chiều dài,
// AI (chạy nhanh, không suy nghĩ) tự đọc cả đoạn chữ rồi so → nhầm khi gần mốc 1m50.
//
// Cách làm (giống size):
//  1) Đọc các khoảng chiều cao trong ô "Cách chọn" của thuộc tính (lib/bodyRules.js heightRanges).
//  2) Lấy chiều cao khách nói gần nhất → ra ĐÚNG chiều dài theo bảng.
//  3) Trước khi gọi AI: dặn thẳng "khách cao 1m49 → Chiều dài váy = 75cm" (lengthAdviceNote).
//  4) Sau khi AI trả lời: câu nào nói ĐÚNG MỘT chiều dài mà khác bảng → tự sửa lại (fixLengthInMessages).
// Khách TỰ chọn / tự nhắc một chiều dài trong lượt (vd "lấy 85", "85 có dài quá không") thì theo khách, hệ thống KHÔNG sửa.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.

import { normalizeBodyText } from "./replyDedupe";
import { matchValues } from "./attributes";
import { heightsIn, heightRanges, lengthForHeight, cmToText } from "./bodyRules";

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const plainOf = (t) => " " + String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
const TALKS_LENGTH_RE = / (?:dai|ngan|doi|khac|chieu dai) /;

/**
 * Chiều cao (cm) khách nói GẦN NHẤT trong cuộc chat. msgs: [{ from, text }] cũ → mới (tin khách có from === "customer").
 * Tin gần nhất có chiều cao mà nói 2 con số khác nhau → null (không đoán).
 */
export function heightFromMessages(msgs) {
  let prevShop = "";
  let last = null;
  for (const m of msgs || []) {
    const text = String(m?.text || "");
    if (!text.trim()) continue;
    if (m.from !== "customer") {
      prevShop = text;
      continue;
    }
    const hs = heightsIn(normalizeBodyText(text, prevShop));
    if (hs.length) last = [...new Set(hs)];
  }
  if (!last || last.length !== 1) return null;
  return last[0];
}

/**
 * Với từng thuộc tính có bảng chiều cao: chiều dài đúng theo chiều cao khách đã nói.
 * Bỏ qua thuộc tính khách đã tự chọn, hoặc khách tự nhắc tới một giá trị của nó trong lượt này (khách quyết).
 * @returns {{ index: number, attr: object, cm: number, label: string, min: number, max: number }[]}
 */
export function lengthAdviceFor(attrs, status, msgs, currentTexts = []) {
  const cm = heightFromMessages(msgs);
  if (!cm) return [];
  const out = [];
  (attrs || []).forEach((a, i) => {
    const ranges = heightRanges(a);
    if (!ranges.length) return;
    const st = status?.list?.[i]?.state;
    if (st === "chosen" || st === "confirm") return;
    // Khách tự nhắc một giá trị (kể cả nhắn trơn "85 có dài quá kg") hoặc đang nói về chuyện dài/ngắn/đổi ("dài hơn có không") → theo khách, không ép về bảng
    if ((currentTexts || []).some((t) => matchValues(a, String(t || ""), { bare: true }).length || TALKS_LENGTH_RE.test(plainOf(t)))) return;
    const r = lengthForHeight(ranges, cm);
    if (!r) return;
    out.push({ index: i, attr: a, cm, label: r.label, min: r.min, max: r.max });
  });
  return out;
}

const rangeText = (x) => (x.max === Infinity ? `từ ${cmToText(x.min)} trở lên` : `khoảng ${cmToText(x.min)}–${cmToText(x.max)}`);

/** Dặn AI (nối vào câu lệnh của lượt): chiều dài đúng theo bảng chiều cao. Rỗng nếu không có. */
export function lengthAdviceNote(advice) {
  if (!advice?.length) return "";
  return (
    "\n\nCHIỀU DÀI THEO BẢNG CHIỀU CAO (hệ thống đã tính, ĐÚNG hơn bạn tự so số): " +
    advice.map((x) => `khách cao ${cmToText(x.cm)} → ${x.attr.name} = ${x.label} (${rangeText(x)})`).join("; ") +
    ". Khi tư vấn PHẢI nói đúng giá trị này, KHÔNG tự đổi sang chiều dài khác (kể cả dài hơn cho an toàn). Chỉ khi khách tự nói muốn chiều dài khác thì mới theo khách."
  );
}

/**
 * Sửa tin trả lời: câu nói ĐÚNG MỘT chiều dài KHÁC bảng (vd khách cao 1m49 mà nói dài 85cm) → đổi thành chiều dài đúng.
 * Không đụng câu hỏi (có dấu ?), câu liệt kê nhiều chiều dài ("75cm, 85cm, 92cm"), hay câu nói số khác không có đơn vị cm.
 * @returns {{ messages: string[], changes: { from: string, to: string }[] }}
 */
export function fixLengthInMessages(messages, advice) {
  const list = Array.isArray(messages) ? messages : [];
  const changes = [];
  if (!advice?.length) return { messages: list, changes };
  let out = list.map((m) => String(m ?? ""));
  for (const adv of advice) {
    // chỉ xử lý giá trị dạng số + cm (75cm, 85cm...) để không đụng nhầm chữ khác
    const labels = (adv.attr.values || []).map((v) => String(v).trim()).filter((v) => /^\d{1,3}\s?cm$/i.test(v));
    if (labels.length < 2 || !labels.some((l) => l.replace(/\s/g, "").toLowerCase() === String(adv.label).replace(/\s/g, "").toLowerCase())) continue;
    const alt = labels.map((l) => esc(l.replace(/\s?cm$/i, "")) ).join("|");
    const re = new RegExp(`(?<![\\p{L}\\p{N}.,])(${alt})\\s?cm(?![\\p{L}\\p{N}])`, "giu");
    const want = String(adv.label).replace(/\s/g, "").toLowerCase();
    out = out.map((msg) => {
      const sentences = msg.split(/(?<=[.!?…])\s+/);
      const fixedSentences = sentences.map((s) => {
        if (/[?？]/.test(s)) return s;
        // câu liệt kê "75 -85 -92cm" (số trần + số có cm) → không phải 1 chiều dài duy nhất
        const nums = new Set((s.match(/(?<![\p{L}\p{N}.,])\d{2,3}(?![\p{L}\p{N}])|(?<![\p{L}\p{N}.,])\d{2,3}(?=\s?cm)/gu) || []).filter((n) => labels.some((l) => parseInt(l, 10) === parseInt(n, 10))));
        if (nums.size >= 2) return s;
        const hits = [...new Set([...s.matchAll(re)].map((m) => `${m[1]}cm`.toLowerCase()))];
        if (hits.length !== 1 || hits[0] === want) return s;
        const was = hits[0];
        const fixed = s.replace(re, (all, num) => (`${num}cm`.toLowerCase() === was ? String(adv.label) : all));
        if (fixed !== s) changes.push({ from: was, to: adv.label });
        return fixed;
      });
      return fixedSentences.join(" ");
    });
  }
  return { messages: out, changes };
}
