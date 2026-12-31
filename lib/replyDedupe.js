import { isSentAlreadyRef } from "./alreadyBought.js";
import { splitGluedBody } from "./gluedBody.js";
// lib/replyDedupe.js — chặn bot hỏi/xin lại 1 thông tin mà bot/shop vừa hỏi (mặc định so với 3 tin gần nhất).
//
// So từng CÂU (không phải cả tin), vì AI hay gộp nhiều câu trong 1 tin và hay đổi cách nói
// ("Chị cho em xin cân nặng...?" → "Dạ chị cho em xin cân nặng để em chọn size... nha chị.").
// Chỉ xét câu HỎI/XIN (có dấu ? hoặc có cụm "cho em xin/biết/hỏi", "xin thêm"...).
// Câu thường (giá, số tài khoản, địa chỉ...) không bao giờ bị chặn, vì khách xin lại thì bot phải gửi lại được.

const MIN_CONTENT = 3; // câu phải có ít nhất ngần này từ khóa (đã bỏ chữ đệm như dạ/chị/em/nha...)
const MIN_SHARED = 3; // và trùng ít nhất ngần này từ khóa với câu cũ
const SIMILAR = 0.6; // tỉ lệ từ khóa trùng (so với câu ngắn hơn) từ 60% trở lên → coi là hỏi lặp

// Chữ đệm/xưng hô (viết không dấu) — bỏ đi để chỉ so phần nội dung (cân nặng, size, màu, địa chỉ...)
const FILLER = new Set(
  "da vang uh a ah oi nha nhe nhi nghen ne chi anh em shop minh cho xin la de va thi cua cung voi rat lam nhat qua nua them the nay kia do duoc co khong ko k ma ban to bo cai nhung vay roi luon dang se giup".split(" ")
);

// Cụm cho biết câu đang xin/hỏi khách điều gì (không dấu, chữ thường)
const ASK_CUE = /\b(cho (em|shop|minh) (xin|biet|hoi)|cho (em|shop) (nhe|nha|voi)|cho (em|shop|minh) (so|sdt|dia|ten|zalo)|xin them|xin (chi|anh|ban|minh) (cung cap|cho)|cung cap|bo sung|nhan (cho )?(em|shop)|gui (cho )?(em|shop)|bao (em|shop))\b/;

function plain(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function contentWords(t) {
  return plain(t)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w));
}

// Câu hỏi kết thúc bằng "chưa" (vd "chị đã chọn được màu ưng ý chưa ạ", "chọn màu chưa chị ơi!") — không có dấu ? vẫn là câu hỏi
const ASK_END_CHUA = /\bchua(?:\s+(?:a|ak|nhi|nha|nhe|oi|chi|anh|em|ban|minh)){0,3}\s*[!?.…]*\s*$/;

function isAsk(sentence) {
  const p = plain(sentence);
  return sentence.includes("?") || ASK_CUE.test(p) || ASK_END_CHUA.test(p);
}

// ---- Câu hỏi LẤY THÔNG TIN theo chủ đề (màu, size, số lượng, SĐT, địa chỉ, tên) — dùng cho luật "giãn cách thời gian hỏi lại" ----
const TOPIC_RULES = [
  ["mau", /\b(mau|mau sac|mau nao|mau gi)\b/],
  ["size", /\b(size|sz|kich co|kich thuoc|so do|can nang|chieu cao|cao bao nhieu|nang bao nhieu|bao nhieu kg|bao nhieu can|tam bao can)\b/],
  ["so luong", /\b(so luong|lay may|may cai|may bo|may chiec|may mon)\b/],
  ["so dien thoai", /\b(sdt|so dien thoai|so dt|dien thoai|zalo)\b/],
  ["dia chi", /\b(dia chi|giao (ve|toi|den) dau|ship (ve|toi|den) dau|nhan hang (o|tai|ve)|(xa|huyen|tinh|quan|phuong) nao|so nha|duong pho|ten duong|chi tiet dia chi)\b/],
  ["ten nguoi nhan", /\b(ten nguoi nhan|ten nhan hang|nguoi nhan|ten (cua )?(minh|chi|anh|ban))\b/],
];
// Dấu hiệu câu đang HỎI (không phải chỉ nêu thông tin như "shop có 3 màu đen trắng xanh")
const QUESTION_CUE = /\?|\b(nao|nhi|bao nhieu|may cai|may bo|hay)\b|\bha\b/;

/** Câu (hoặc vế câu) này đang hỏi/xin khách thông tin gì? Trả về mảng chủ đề, rỗng nếu không phải câu hỏi lấy thông tin. */
export function infoTopicsOf(sentence) {
  // Bỏ dấu thì "mẫu" thành "màu", "hoa nhí" thành "nhỉ" → câu trả lời bị tưởng là câu hỏi màu rồi bị xóa. "mẫu nào / mẫu gì" vẫn là hỏi.
  const p = plain(String(sentence || "").normalize("NFC").replace(/(?<!\p{L})(?:mẫu(?!\s+(?:nào|gì))|nhí)(?!\p{L})/giu, " "));
  if (!(QUESTION_CUE.test(p) || ASK_CUE.test(p) || ASK_END_CHUA.test(p))) return [];
  return TOPIC_RULES.filter(([, re]) => re.test(p)).map(([name]) => name);
}

/** Cả đoạn tin này đã hỏi khách những chủ đề nào? (xét từng câu và từng vế cách nhau dấu phẩy) */
export function askedTopics(text) {
  const out = new Set();
  for (const parts of splitSentences(text)) {
    for (const s of parts) {
      for (const t of infoTopicsOf(s)) out.add(t);
      for (const clause of s.split(/,\s+/)) for (const t of infoTopicsOf(clause)) out.add(t);
    }
  }
  return out;
}

/**
 * rows = tin bot/shop gần nhất, MỚI NHẤT TRƯỚC: [{ text, ageMs }].
 * Trả { topics: Set chủ đề đã hỏi trong vòng gapMs, ageMs: lần hỏi gần nhất cách đây bao lâu }.
 */
export function recentAskedTopics(rows, gapMs) {
  const topics = new Set();
  let ageMs = null;
  for (const r of rows || []) {
    if (!(Number(r.ageMs) < gapMs)) continue;
    const t = askedTopics(r.text);
    if (!t.size) continue;
    for (const x of t) topics.add(x);
    if (ageMs === null || r.ageMs < ageMs) ageMs = Number(r.ageMs);
  }
  return { topics, ageMs };
}

/**
 * Bỏ khỏi `candidate` những câu hỏi lấy thông tin thuộc các chủ đề trong `blocked` (vừa hỏi chưa lâu).
 * Câu trả lời đi kèm vẫn giữ: "Dạ vải cotton mát lắm chị, chị lấy màu nào ạ?" → "Dạ vải cotton mát lắm chị".
 * Không có gì phải bỏ → trả đúng nguyên văn.
 */
export function removeInfoAsks(candidate, blocked) {
  if (!blocked || !blocked.size) return candidate;
  const hit = (s) => infoTopicsOf(s).some((t) => blocked.has(t));
  let removed = false;
  const lines = splitSentences(candidate)
    .map((parts) =>
      parts
        .map((s) => {
          if (!hit(s)) return s;
          removed = true;
          const clauses = s.split(/,\s+/);
          if (clauses.length < 2) return "";
          const kept = clauses.filter((c) => !hit(c));
          if (!kept.length) return "";
          const text = kept.join(", ").replace(/[,\s]+$/, "");
          return /[.!?…]$/.test(text) ? text : text + ".";
        })
        .filter(Boolean)
    )
    .filter((parts) => parts.length)
    .map((parts) => parts.join(" "));
  return removed ? lines.join("\n") : candidate;
}

function splitSentences(text) {
  // [{ line, parts: [câu, câu...] }, ...]
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/(?<=[.!?…])\s+/).filter(Boolean));
}

function sameAsk(a, b) {
  const A = new Set(contentWords(a));
  const B = new Set(contentWords(b));
  if (A.size < MIN_CONTENT || B.size < MIN_CONTENT) return false;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared >= MIN_SHARED && shared / Math.min(A.size, B.size) >= SIMILAR;
}

/**
 * Bỏ khỏi `candidate` những câu hỏi/xin đã hỏi trong `recentTexts`. Trả về phần còn lại ("" nếu bỏ hết).
 * Không có câu nào lặp → trả đúng nguyên văn `candidate`.
 */
export function removeRepeatedAsks(candidate, recentTexts, { skipInfo = false } = {}) {
  // skipInfo = true: câu hỏi LẤY THÔNG TIN (màu, size, SĐT...) do luật thời gian lo, không so trùng ở đây
  const oldAsks = [];
  for (const t of recentTexts || [])
    for (const line of splitSentences(t))
      for (const s of line) if (isAsk(s) && !(skipInfo && infoTopicsOf(s).length)) oldAsks.push(s);
  if (!oldAsks.length) return candidate;

  const lines = splitSentences(candidate);
  let removed = false;
  const kept = lines
    .map((parts) =>
      parts.filter((s) => {
        if (isAsk(s) && !(skipInfo && infoTopicsOf(s).length) && oldAsks.some((o) => sameAsk(s, o))) {
          removed = true;
          return false;
        }
        return true;
      })
    )
    .filter((parts) => parts.length)
    .map((parts) => parts.join(" "));
  return removed ? kept.join("\n") : candidate;
}

// ---------------------------------------------------------------------------------------------
// HỎI LẠI NGẮN GỌN / ĐỔI CÁCH NÓI
// Lần đầu hỏi xin thông tin → hỏi nguyên văn, không chờ. Từ lần thứ 2 (đã hết "thời gian hỏi lại"),
// nếu AI lại viết câu y như câu cũ → tự đổi sang câu NGẮN hơn và KHÁC cách diễn đạt.
// ---------------------------------------------------------------------------------------------

// ---- Khách đang LO LẮNG / NGHI NGỜ (đổi trả, hoàn hàng, mất ship, kiểm tra hàng, hàng thật không, uy tín...) ----
// Lúc này bot chỉ trấn an, KHÔNG hỏi thêm thông tin (màu, size, SĐT, địa chỉ...). Hỏi lại là việc của tin nhắn bồi.
const WORRY_RE = new RegExp(
  "(?:^|[^a-z0-9])(?:" +
    [
      "doi tra", "doi hang", "tra hang", "hoan hang", "hoan tien", "hoan ship", "ung hoan",
      "mat (?:phi )?ship", "mat (?:phi|tien)", "phi (?:ship|hoan|doi)", "ship hoan",
      "lua dao", "bi lua", "so lua", "uy tin", "co that", "that khong", "co chac", "chac khong", "cam ket", "bao dam",
      "xem hang", "kiem tra hang", "kiem hang", "dong kiem", "nhan hang (?:dc|duoc)? ?(?:xem|kiem|thu)", "thu hang", "mac thu",
      "(?:ko|k|khong|chua) ung", "neu (?:ko |k |khong )?ung", "lo (?:ko|k|khong) (?:ung|vua|dep)", "so (?:ko|k|khong)? ?(?:vua|ung|dep|giong)", "so (?:mac|mua) (?:ko|k|khong) (?:vua|ung|dep|hop|giong)", "(?:ko|k|khong) (?:biet )?(?:co )?(?:vua|giong anh)",
      // Lo "mặc có hợp không": tuổi, dáng người, kiểu váy (vd "mình lớn tuổi rồi mặc kiểu này được ko", "em hơi mập mặc có đẹp không")
      "(?:lon|gia|nhieu|cao) tuoi", "tuoi (?:roi|cao|trung)", "co tuoi", "[3-9][0-9] tuoi",
      "mac (?:(?!size|sz)[a-z]+ ){0,4}(?:duoc|dc|hop|dep|on|xau) (?:ko|k|khong|chua|ha)",
      "(?:co )?hop (?:ko|k|khong|chua)", "(?:ko|k|khong) hop",
      "(?:map|beo|mum|bung (?:to|bu)|to con|to ngang|thap|lun|gay|bap chan|dui to)(?: [a-z]+){0,4} (?:mac|dung|hop|dep|duoc)", "(?:mac|hop|dep)(?: [a-z]+){0,4} (?:map|beo|mum|bung (?:to|bu)|to con|thap|lun|gay|bap chan|dui to)",
      // Lo dáng/độ xoè/chiều cao (vd "1m50 hơi thấp, nếu váy xoè quá mặc là ko ok", "sợ dài quá")
      "(?:xoe|dai|ngan|rong|chat|phong|day|mong) qua", "(?:hoi|bi|em|minh|toi) thap(?: [a-z]+){0,8} (?:ko|k|khong) (?:ok|on|dep|hop)", "(?:ko|k|khong) (?:ok|on)",
      // Lo size có vừa người / hợp cân nặng không ("Nhưng phải hợp với cân nặng nhé", "mặc có chật không")
      "(?:phai|can|nho|dam bao|de y) (?:chon )?(?:size )?(?:hop|vua)", "(?:hop|vua) (?:voi )?(?:can nang|dang|nguoi|chieu cao)", "can nang(?: [a-z]+){0,4} (?:co )?(?:mac )?(?:vua|hop|chat|rong|duoc)(?: [a-z]+){0,2} (?:khong|ko|k|chua)", "(?:chat|rong)(?: [a-z]+){0,2} (?:khong|ko|k)",
      // Sợ hàng không giống ảnh / không tốt ("hàng có giống ảnh không shop sợ lắm", "lo hàng kém chất lượng")
      "(?:giong|y chang|nhu) (?:trong )?(?:anh|hinh)(?: [a-z]+){0,3} (?:khong|ko|k|hong)", "(?:so|lo|ngai) (?:lam|qua|la|rang)", "(?:so|lo|ngai) (?:hang|vai|chat)(?: [a-z]+){0,2} (?:kem|xau|do|khong|ko|k)",
      // Khách nói thẳng dáng người (không có động từ) - ngầm lo "mặc có vừa không": "Bụng to mông to", "mình hơi mập"
      "(?:bung|mong|dui|vai) (?:to|bu|bau|lon|rong|nhieu)", "(?:hoi|kha|qua|rat) (?:map|beo|mum|thap|lun|gay|bap chan)",
      // Còn phân vân / ngại
      "phan van", "do du", "ngan ngai", "hoi ngai", "hoi lo", "lo lam", "so qua", "co nen (?:mua|lay)",
    ].join("|") +
    ")(?:$|[^a-z0-9])"
);
export function isWorryText(text) {
  return WORRY_RE.test(plain(text).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " "));
}

// Lưu ý 09/12/2026: kiểu "165/55" (cao/nặng) chỉ nhận khi số sau dấu / là cân nặng hợp lý (30–160) và không theo sau bởi chữ địa chỉ (đường, phường, quận, ngõ...) — số nhà "190/11 Phan Văn Trị" không còn bị đọc là cao 1m90.
// ---- Khách đã nói chiều cao / cân nặng chưa? (hiểu 1m47, 1,47m, 1.47m, 147cm, cao 147, 45kg, 45 ký, 45 cân, nặng 45...) ----
export const HEIGHT_TEXT_RE = /(?<![\d.,])(?:[12](?:\s?m\s?\d{1,2}(?:\s?cm)?|[,.]\d{1,2}\s?m|[,.]\d{1,2}(?=\s*[,/\-]?\s*\d{2,3}\s?(?:kg|ky|ký|kí|kilo|cân|can)(?![\p{L}\p{N}])))|1[3-9]\d\s?cm|1[3-9]\d(?=\s*[,/\-]?\s*\d{2,3}\s?(?:kg|ky|ký|kí|kilo|cân|can)(?![\p{L}\p{N}]))|cao\s*(?:khoảng\s*|tầm\s*|khoang\s*|tam\s*)?(?:1[3-9]\d(?:\s?cm)?|[12][,.]\d{1,2})|m\s?1[3-9]\d|m\s?[5-9]\d(?=\s*[,/\-]?\s*\d{2,3}\s?(?:kg|ky|ký|kí|kilo|cân|can)(?![\p{L}\p{N}]))|(?:[12]|một|mot)\s?(?:mét|met)\s?(?:\d{1,2}|rưỡi|ruoi)|(?:(?:một|mot)\s?)?(?:mét|met)\s?(?:rưỡi|ruoi)|[12]\s?m\s?(?:rưỡi|ruoi)|(?:cao|chiều cao|chieu cao)\s*(?:khoảng\s*|tầm\s*|khoang\s*|tam\s*)?(?:m|mét|met)\s?\d{1,3}|1[3-9]\d(?=\s*[/\-]\s*(?:[3-9]\d|1[0-5]\d|160)(?![\p{L}\p{N}])(?!\s*(?:duong|đường|đg|pho|phố|phuong|phường|quan|quận|ngo|ngõ|hem|hẻm|ngach|ngách|xa|xã|huyen|huyện|tp|p|q)(?![\p{L}\p{N}]))))(?![\p{L}\p{N}])/iu;
export const WEIGHT_TEXT_RE = /(?<![\d.,])\d{2,3}(?:[.,]\d)?\s?(?:kg|ky|kí|ký|kilo|cân|can)(?![\p{L}\p{N}])|(?:nặng|nang)\s*\d{2,3}/iu;

const plainNorm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const ASKS_HEIGHT_RE = /chieu cao|cao bao nhieu|cao tam|cao may|cao khoang|met may|cao nhieu/;
const ASKS_WEIGHT_RE = /can nang|nang bao nhieu|nang may|nang nhieu|nang tam|bao nhieu (?:kg|can|ky|ki)|bao (?:kg|can|ky|ki)\b|may (?:kg|can|ky|ki)/;
const heightWords = (n) => (n.length === 1 ? `1m${n}` : `1m${n}`);

/**
 * Chuẩn hóa cách khách viết SỐ ĐO thành dạng bot hiểu ("1m50", "53kg"):
 *  - trả lời trơn một con số khi shop vừa hỏi: "160" / "1.6" / "m6" → cao 1m60; "53" → 53kg
 *  - viết kèm nhau không đơn vị: "1m50 53", "1m50/53", "53 1m50", "150 53", "1m5 50k" → thêm "kg" cho số cân nặng
 * prevShopText = tin shop ngay trước (để biết shop vừa hỏi chiều cao hay cân nặng); không biết thì để rỗng.
 */
export function normalizeBodyText(raw, prevShopText = "") {
  let t = splitGluedBody(raw || "");
  if (!t.trim()) return t;
  const pp = plainNorm(prevShopText);
  const askH = ASKS_HEIGHT_RE.test(pp);
  const askW = ASKS_WEIGHT_RE.test(pp);
  // 0) "M62 58kg", "m62, 58kg" (m + 2 số 50-99 ngay trước cân nặng có đơn vị) = cao 1m62. Chỉ đổi khi có cân nặng kèm theo để không nhầm với size M / mã hàng.
  t = t.replace(/(?<![\p{L}\p{N}])m\s?([5-9]\d)(?=\s*[,/\-]?\s*\d{2,3}\s?(?:kg|ky|ký|kí|kilo|cân|can)(?![\p{L}\p{N}]))/giu, "1m$1");
  // Lỗi 17/12/2026: khách gõ "cao,1/52" = cao 1m52 (chỉ đổi khi đứng sau chữ "cao", tránh nhầm số nhà "1/52")
  t = t.replace(/(?<![\p{L}])(cao)\s*[,:]?\s*1\s?\/\s?([3-9]\d)(?![\p{N}\/])/giu, "$1 1m$2");
  const tt = t.trim().replace(/[.!\s]*(?:ạ|a|nhé|nha|nhe|ak|ah)?[.!\s]*$/iu, "");
  // 0b) cả tin chỉ có hai số không đơn vị "m62 58" → cao 1m62 58kg
  const m0b = tt.match(/^(?:cao\s*)?m\s?([5-9]\d)\s*[ \/,\-]\s*(\d{2,3})$/iu);
  if (m0b && +m0b[2] >= 25 && +m0b[2] <= 160) return `cao 1m${m0b[1]} ${m0b[2]}kg`;
  // 1) trả lời trơn một con số cho câu hỏi chiều cao
  if (askH && !askW) {
    let m;
    if ((m = tt.match(/^(?:cao\s*)?(?:là\s*)?(1[3-9]\d)\s*(?:cm)?$/iu))) return `cao 1m${m[1].slice(1)}`;
    if ((m = tt.match(/^(?:cao\s*)?(?:là\s*)?1[,.](\d{1,2})\s*m?$/iu))) return `cao 1m${m[1].length === 1 ? m[1] + "0" : m[1]}`;
    if ((m = tt.match(/^(?:cao\s*)?(?:m|mét|met)\s?(\d{1,2})$/iu))) return `cao 1m${m[1]}`;
  }
  // 2) trả lời trơn một con số cho câu hỏi cân nặng
  if (askW && !askH) {
    const m = tt.match(/^(?:nặng\s*|nang\s*|là\s*)?(\d{2,3})(?:\s*(?:k|kg|ký|kí|ky|cân|can|kilo))?$/iu);
    if (m && +m[1] >= 25 && +m[1] <= 160) return `${m[1]}kg`;
  }
  // 3) cả hai viết liền không đơn vị: "150 53", "1.5 53"
  let m3 = tt.match(/^(?:cao\s*)?(1[3-9]\d)\s*[ \/,\-]\s*(\d{2,3})$/iu);
  if (m3 && +m3[2] >= 25 && +m3[2] <= 160 && (askH || askW || true)) return `cao 1m${m3[1].slice(1)} ${m3[2]}kg`;
  m3 = tt.match(/^(?:cao\s*)?1[,.](\d{1,2})\s*m?\s*[ \/,\-]\s*(\d{2,3})$/iu);
  if (m3 && +m3[2] >= 25 && +m3[2] <= 160) return `cao 1m${m3[1].length === 1 ? m3[1] + "0" : m3[1]} ${m3[2]}kg`;
  // 4) đã có chiều cao rõ ràng + còn một số 30-160 lẻ loi (không đơn vị, hoặc chỉ "k") → đó là cân nặng
  if (HEIGHT_TEXT_RE.test(plainNorm(t)) && !WEIGHT_TEXT_RE.test(plainNorm(t))) {
    const hg = new RegExp(HEIGHT_TEXT_RE.source, "giu");
    const rest = plainNorm(t).replace(hg, " ");
    const wm = rest.match(/(?<![\d.,])(\d{2,3})(?:\s?k)?(?![\d.,]|[a-z])/);
    // số đứng ngay sau chữ số nhà / ngõ / size / dài / giá / lấy... không phải cân nặng ("cao 1m6 ngõ 85", "lấy 2 cái size 40")
    const before = wm ? rest.slice(0, wm.index).trim().split(/[^a-z0-9]+/).filter(Boolean).pop() || "" : "";
    const notWeight = /^(?:so|ngo|ngach|hem|duong|to|khu|thon|xom|nha|size|sz|dai|gia|lay|mua|cho|dt|sdt|zalo|ma|lo|ap|xa|p|q)$/.test(before);
    if (wm && !notWeight && +wm[1] >= 30 && +wm[1] <= 160 && rest.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).length <= 5) return `${t} ${wm[1]}kg`;
  }
  return t;
}

/** Từ danh sách tin của khách → { height, weight } (true nếu khách đã nói). */
export function bodyInfoGiven(customerTexts) {
  const all = (customerTexts || []).map((t) => normalizeBodyText(String(t || ""))).join(" \n ");
  return { height: HEIGHT_TEXT_RE.test(all), weight: WEIGHT_TEXT_RE.test(all) };
}

const BODY_RE = /\b(can nang|chieu cao|cao bao nhieu|nang bao nhieu|bao nhieu kg|kg)\b/;
const WEIGHT_RE = /\b(can nang|nang bao nhieu|bao nhieu kg|bao nhieu can|kg)\b/;
const HEIGHT_RE = /\b(chieu cao|cao bao nhieu|m\d+)\b/;

// Cụm ngắn cho từng chủ đề khi ghép thành câu hỏi lại
function topicPhrase(topic, refText, sizeNeed) {
  if (topic === "size") {
    if (sizeNeed === "weight") return "cân nặng"; // khách đã nói chiều cao → chỉ xin cân nặng
    if (sizeNeed === "height") return "chiều cao"; // khách đã nói cân nặng → chỉ xin chiều cao
    const p = plain(refText);
    const w = WEIGHT_RE.test(p), h = HEIGHT_RE.test(p);
    if (w && !h) return "cân nặng"; // chỉ đang xin cân nặng (khách đã cho chiều cao rồi) → hỏi đúng cân nặng thôi
    if (h && !w) return "chiều cao";
    return w && h ? "chiều cao cân nặng" : "size";
  }
  return (
    {
      mau: "màu",
      "so luong": "số lượng",
      "so dien thoai": "số điện thoại",
      "dia chi": "địa chỉ nhận hàng",
      "ten nguoi nhan": "tên người nhận",
    }[topic] || ""
  );
}

// Giữ đúng cách xưng hô shop đang dùng: khách (chị/anh/bạn...) và shop tự xưng (shop/em)
// Kiểu tự xưng mặc định khi chưa có tin nào của shop cho biết ("em" hay "shop")
const DEFAULT_SELF = "em";
// text = các tin shop đã gửi, MỚI NHẤT TRƯỚC (mỗi tin một dòng). Tự xưng: tin MỚI NHẤT có "em" hoặc "shop" quyết định → cả cuộc chat chỉ một kiểu, không lúc "em" lúc "shop".
// Cụm KHÔNG phải xưng hô nhưng chứa chữ giống xưng hô (vd "ghi chú" ≠ "chú", "bạn mẫu" ≠ gọi khách là "bạn") → bỏ đi trước khi dò
const NOT_PRONOUN_RE = /ghi chú|chú ý|chú thích|bạn (mẫu|nam|nữ|ấy|kia|trước|model)|(cô|anh|chị|bác|chú) ấy|bác sĩ|cô gái|cô giáo|chú thích/g;

/**
 * Đọc xem KHÁCH tự xưng là gì ("Chị 1 kem", "sđ của c", "A lấy size L"...) → trả "chị" hoặc "anh"; không rõ thì "".
 * customerText = các tin khách, MỚI NHẤT TRƯỚC, mỗi tin một dòng.
 * Khách hỏi lại bot gọi sai ("Chú nào thế", "chị là ai") thì KHÔNG tính là khách tự xưng.
 */
export function customerCallWord(customerText) {
  const re = /(?:^|[.,!?;:]\s*|(?:của|với)\s+)(chị|anh|chú|c|a)(?=\s|,|$)(?:[ \t]+(\S+))?/g;
  for (const raw of String(customerText || "").toLowerCase().split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(line))) {
      const next = (m[2] || "").replace(/[?!.,]+$/g, "");
      if (/^(nào|gì|đâu|ai|thế|vậy|hả)$/.test(next)) continue; // đang hỏi lại cách bot gọi, không phải tự xưng
      return m[1] === "chị" || m[1] === "c" ? "chị" : "anh";
    }
  }
  return "";
}

// text = các tin shop đã gửi, MỚI NHẤT TRƯỚC (mỗi tin một dòng). Tự xưng: tin MỚI NHẤT có "em" hoặc "shop" quyết định → cả cuộc chat chỉ một kiểu, không lúc "em" lúc "shop".
// customerText (không bắt buộc) = các tin khách, mới nhất trước: khách tự xưng gì thì ưu tiên gọi đúng như vậy.
export function pronounsFrom(text, customerText = "") {
  const cw = customerCallWord(customerText);
  const t0 = String(text || "").toLowerCase().replace(NOT_PRONOUN_RE, " ");
  const t = cw ? cw + "\n" + t0 : t0;
  const kh = (t.match(/(?:^|[\s,.!?])(chị|anh|bạn|cô|chú|bác)(?=$|[\s,.!?])/) || [])[1] || "mình";
  let tu = DEFAULT_SELF;
  for (const line of t.split(/\n+/)) {
    const l = line.replace(/\bshop\s+em\b/g, " "); // "Shop em" = tên shop, không tính là tự xưng
    const hasEm = /(?:^|[\s,.!?])em(?=$|[\s,.!?])/.test(l);
    const hasShop = /(?:^|[\s,.!?])shop(?=$|[\s,.!?])/.test(l);
    if (hasEm !== hasShop) { tu = hasEm ? "em" : "shop"; break; }
  }
  return { kh, tu };
}

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Lưu ý của chủ shop có YÊU CẦU RÕ \"nói trống không / không xưng hô\" không? Chỉ khi đó mới bỏ chị/anh/em. Có lưu ý nhưng không nói gì về xưng hô → vẫn xưng hô lễ phép như bình thường. */
export function notesForbidPronouns(notes) {
  const t = plain(notes);
  return /\b(nong khong|khong (can )?(xung ho|goi (khach|anh|chi|ban))|bo xung ho|khong dung (anh|chi|ban|em))\b/.test(t);
}


// ---- Mỗi câu hỏi (kể cả tin bồi) chỉ xin 1 NHÓM thông tin. Nhóm: size (chiều cao + cân nặng), màu, số lượng, nhận hàng (SĐT + địa chỉ + tên) ----
const TOPIC_GROUP = { "thuoc tinh": "thuoc tinh", size: "size", mau: "mau", "so luong": "so luong", "so dien thoai": "nhan hang", "dia chi": "nhan hang", "ten nguoi nhan": "nhan hang" };
const TOPIC_PRIORITY = ["thuoc tinh", "size", "mau", "so luong", "so dien thoai", "dia chi", "ten nguoi nhan"];

/** Đoạn tin này có hỏi gộp từ 2 nhóm thông tin trở lên không (vd "cân nặng và màu")? */
export function asksMultipleGroups(text) {
  // "chị lấy size 25cm màu nào ạ?" chỉ hỏi MÀU (size đã có giá trị) → không tính là hỏi gộp
  const cleaned = String(text || "")
    .replace(/\b(size|sz)\s*(\d+\s*(cm|mm|kg)?|xxs|xs|s|m|l|xl|xxl|xxxl)\b/gi, " ")
    .replace(/\bmàu\s+(?!nào|gì|sắc|nhé|nha|ạ|nhỉ)\p{L}+/giu, " ");
  const groups = new Set([...askedTopics(cleaned)].map((t) => TOPIC_GROUP[t] || t));
  return groups.size > 1;
}

/**
 * Chọn ĐÚNG 1 nhóm thông tin để hỏi lại. rows = tin bot/shop gần nhất, MỚI NHẤT TRƯỚC ({ text }).
 * Ưu tiên nhóm shop vừa hỏi gần nhất mà khách chưa trả lời; không có thì theo thứ tự size > màu > số lượng > nhận hàng.
 * Trả về Set chủ đề (SĐT + địa chỉ vẫn đi cùng nhau vì là 1 nhóm "nhận hàng").
 */
export function pickOneTopic(topics, rows = []) {
  const want = new Set(topics || []);
  if (!want.size) return new Set();
  let group = null;
  for (const r of rows) {
    const hit = [...askedTopics(r.text)].find((t) => want.has(t));
    if (hit) { group = TOPIC_GROUP[hit] || hit; break; }
  }
  if (!group) {
    const first = TOPIC_PRIORITY.find((t) => want.has(t)) || [...want][0];
    group = TOPIC_GROUP[first] || first;
  }
  return new Set([...want].filter((t) => (TOPIC_GROUP[t] || t) === group));
}


// Shop đã GỢI Ý một size cụ thể cho khách (vd khách hỏi "rửa mặt dùng size nào" → "chị dùng size 25cm là hợp nha")? rows = tin shop gần nhất, MỚI NHẤT TRƯỚC.
// Khi đã gợi ý rồi thì không hỏi lại "xin size" nữa. Câu liệt kê ("có size S, M, L") hoặc câu hỏi không tính.
export function shopRecommendedSize(rows, look = 4) {
  const SZ = "(?:\\d{1,3}\\s?(?:cm|mm|l)?|xxs|xs|s|m|l|xl|xxl|xxxl)";
  const re1 = new RegExp("\\b(?:dung|hop|vua|nen lay|nen chon|lay|chon|phu hop)\\b[^.?!]{0,25}\\bsize\\s*" + SZ + "\\b");
  const re2 = new RegExp("\\bsize\\s*" + SZ + "\\b[^.?!]{0,25}\\b(?:hop|vua|phu hop|dep)\\b");
  return (rows || []).slice(0, look).some((r) => {
    const p = plain(r.text);
    return !p.includes("?") && (re1.test(p) || re2.test(p));
  });
}

// Các lựa chọn size dạng kích thước/chữ ghi trong nội dung sản phẩm (vd "25cm", "30cm" hoặc "size S, M, L"); ít hơn 2 lựa chọn thì trả mảng rỗng.
export function sizeOptionsFrom(text) {
  const t = String(text || "");
  // Chỉ tính "25cm" là LỰA CHỌN khi đi kèm giá ("25cm : 149k") hoặc chữ "size" — tránh nhầm số đo như "dài 90cm, rộng 60cm"
  const cm = [
    ...new Set(
      [...t.matchAll(/(?<![\d.,])(\d{2,3})\s?cm\b/gi)]
        .filter((m) => /^\s*[:=\-–]?\s*\d{2,3}(?:[.,]\d{3})?\s?(?:k|đ|d|nghìn|vnđ)/i.test(t.slice(m.index + m[0].length, m.index + m[0].length + 16)) || /size\s*$/i.test(t.slice(Math.max(0, m.index - 8), m.index)))
        .map((m) => m[1] + "cm")
    ),
  ];
  if (cm.length >= 2 && cm.length <= 4) return cm;
  const m = t.match(/size\s*:?\s*((?:XXS|XS|S|M|L|XL|XXL|XXXL)(?:\s*[,\/\-–]\s*(?:XXS|XS|S|M|L|XL|XXL|XXXL))+)/i);
  if (m) {
    const l = m[1].split(/\s*[,\/\-–]\s*/).map((x) => x.toUpperCase());
    if (l.length >= 2 && l.length <= 6) return l;
  }
  // Danh sách tự do ngay sau chữ "size" / "loại" (vd "Size: phi 21, phi 27", "Size: nhỏ - vừa - lớn"): 2-5 mục, mỗi mục ngắn
  const g = t.match(/(?:size|kích thước|loại)\s*:\s*([^\n.;?!]{3,70})/i);
  if (g) {
    const l = g[1].split(/\s*(?:[,\/|–]|\s-\s|\shoặc\s|\shay\s)\s*/i).map((x) => x.trim()).filter(Boolean);
    if (l.length >= 2 && l.length <= 5 && l.every((x) => x.length <= 14)) return l;
  }
  return [];
}

/** Câu chốt dự phòng (khi AI lỗi) — dùng đúng kiểu xưng hô đang dùng trong chat. */
export function buildCloseFallback({ pronounText = "" } = {}) {
  const { kh, tu } = pronounsFrom(pronounText);
  return `${cap(kh)} chọn được mẫu ưng ý chưa ạ?`;
}

/**
 * Soạn câu HỎI LẠI ngắn cho các chủ đề `topics` (Set/mảng). `refText` = câu hỏi cũ (để lấy cách xưng hô, biết hỏi "chiều cao cân nặng" hay "size").
 * `avoid` = các tin bot đã gửi — chọn khung câu chưa dùng. Không có chủ đề hợp lệ → "".
 */
export function buildShortAsk(topics, { refText = "", avoid = [], neutral = false, sizeNeed = "", pronounText = "", bodyKind = false, sizeOptions = [] } = {}) {
  // Chỉ hỏi 1 nhóm thông tin mỗi câu (không ghép "cân nặng và màu")
  const one = pickOneTopic(topics, []);
  const list = [...one].map((t) => topicPhrase(t, refText, sizeNeed)).filter(Boolean);
  if (!list.length) return "";
  const what = list.length > 1 ? list.slice(0, -1).join(", ") + " và " + list[list.length - 1] : list[0];
  const { kh, tu } = pronounsFrom(pronounText || refText);
  // neutral = "Lưu ý của chủ shop" YÊU CẦU nói trống không (xem notesForbidPronouns) → không gắn chị/anh/bạn/em, nhưng vẫn phải đủ chủ ngữ + vị ngữ (Shop xin ...)
  const baseFrames = neutral
    ? [`Shop xin ${what} của mình nha?`, `Shop cần ${what} để tư vấn ạ?`, `Mình gửi shop ${what} giúp nhé?`]
    : [
        `${cap(kh)} cho ${tu} xin ${what} nha?`,
        `${cap(kh)} gửi ${tu} ${what} nhé?`,
        `${cap(kh)} nhắn ${tu} ${what} giúp nha?`,
        `${cap(kh)} cho ${tu} biết ${what} nha?`,
        `${cap(kh)} bổ sung giúp ${tu} ${what} nha?`,
        `${cap(kh)} báo ${tu} ${what} nhé?`,
        `${cap(kh)} cho ${tu} xin thêm ${what} nhé?`,
        `${cap(kh)} gửi giúp ${tu} ${what} luôn nha?`,
        `${cap(kh)} cho ${tu} xin ${what} ạ?`,
      ];
  // Hợp với sản phẩm: "xin size / xin cân nặng + để tư vấn cho chuẩn" chỉ hợp quần áo. Đồ vật (chậu, bình...) thì hỏi kiểu CHỌN: "lấy 25cm hay 30cm ạ?", "lấy màu nào ạ?"
  const isBody = bodyKind || list.some((w) => /chiều cao|cân nặng/.test(w));
  const single = list.length === 1 ? list[0] : "";
  const opts = (sizeOptions || []).join(" hay ");
  let frames = baseFrames.filter((f) => isBody || !/tư vấn cho chuẩn/.test(f));
  if (!neutral && single === "size" && !isBody) {
    frames = sizeOptions.length >= 2
      ? [`${cap(kh)} lấy ${opts} ạ?`, `${cap(kh)} chọn ${opts} giúp ${tu} nha?`, `${cap(kh)} lấy loại ${opts} ạ?`]
      : [`${cap(kh)} chọn size nào ạ?`, `${cap(kh)} lấy size nào ạ?`, `${cap(kh)} cho ${tu} biết size nào nha?`];
  } else if (!neutral && single === "màu") {
    frames = [`${cap(kh)} lấy màu nào ạ?`, `${cap(kh)} thích màu nào ạ?`, `${cap(kh)} cho ${tu} biết màu nào nha?`];
  }
  const used = new Set();
  for (const t of avoid || []) for (const parts of splitSentences(t)) for (const s of parts) used.add(plain(s).replace(/[^a-z0-9 ]/g, "").trim());
  const norm = (s) => plain(s).replace(/[^a-z0-9 ]/g, "").trim();
  // Đã có tin kiểu "để em tư vấn (cho) chuẩn..." rồi thì đừng dùng lại khung đó (nghe như máy)
  const stemUsed = (avoid || []).some((t) => /tư vấn[^.?!]{0,20}chuẩn/i.test(String(t || "")));
  const free = frames.filter((f) => !used.has(norm(f)) && !(stemUsed && /tư vấn cho chuẩn/.test(f)));
  const pool = free.length ? free : frames.filter((f) => !(stemUsed && /tư vấn cho chuẩn/.test(f))).length ? frames.filter((f) => !(stemUsed && /tư vấn cho chuẩn/.test(f))) : frames;
  return pool[Math.floor(Math.random() * pool.length)]; // chọn ngẫu nhiên trong các mẫu chưa dùng với khách này
}


/**
 * Câu hỏi LẤY THÔNG TIN trong `candidate` mà shop ĐÃ hỏi trước đó (trong `rows` = tin bot/shop gần nhất, mới nhất trước: [{ text }])
 * → thay bằng câu hỏi lại NGẮN và KHÁC cách nói. Phần trả lời đi kèm vẫn giữ.
 * Câu hỏi chưa từng hỏi (lần đầu) hoặc đã đủ ngắn + khác câu cũ → giữ nguyên. Không có gì đổi → trả đúng nguyên văn.
 */
export function softenRepeatedInfoAsks(candidate, rows, { neutral = false } = {}) {
  const olds = [];
  for (const r of rows || [])
    for (const parts of splitSentences(r.text))
      for (const s of parts) {
        const topics = new Set();
        for (const t of infoTopicsOf(s)) topics.add(t);
        for (const c of s.split(/,\s+/)) for (const t of infoTopicsOf(c)) topics.add(t);
        if (topics.size) olds.push({ s, topics });
      }
  if (!olds.length) return candidate;

  const avoid = (rows || []).map((r) => r.text);
  const oldPlain = new Set(olds.map((o) => plain(o.s).replace(/[^a-z0-9 ]/g, "").trim()));
  let changed = false;

  const lines = splitSentences(candidate)
    .map((parts) =>
      parts.map((s) => {
        const clauses = s.split(/,\s+/);
        const hitClauses = clauses.filter((c) => infoTopicsOf(c).length);
        if (!hitClauses.length) return s;
        const topics = new Set();
        for (const c of hitClauses) for (const t of infoTopicsOf(c)) topics.add(t);
        // Đã hỏi trước đó mới tính là hỏi lại (lần đầu thì để nguyên)
        const old = olds.find((o) => [...topics].every((t) => o.topics.has(t)));
        if (!old) return s;
        // Đã đủ ngắn và khác hẳn câu cũ → giữ
        const words = s.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).length;
        if (words <= 7 && !oldPlain.has(plain(s).replace(/[^a-z0-9 ]/g, "").trim())) return s;
        // Ưu tiên câu mới của bot để biết đang xin gì (chỉ cân nặng / chỉ chiều cao / cả hai); không có thì lấy câu cũ
        const ask = buildShortAsk(topics, { refText: BODY_RE.test(plain(s)) ? s : old.s, avoid, neutral, pronounText: avoid.join("\n") });
        if (!ask) return s;
        changed = true;
        const keep = clauses.filter((c) => !infoTopicsOf(c).length);
        if (!keep.length) return ask;
        const lead = keep.join(", ").replace(/[,\s]+$/, "");
        return (/[.!?…]$/.test(lead) ? lead : lead + ".") + " " + ask;
      })
    )
    .map((parts) => parts.join(" "));
  return changed ? lines.join("\n") : candidate;
}

/** Sửa chữ AI hay viết lệch: đơn vị viết thành chữ ("75 xăng ti mét" → "75cm", "45 ki lô gam" → "45kg") và "nha ạ" / "nhé ạ" → "nha" / "nhé". */
export function fixUnitWords(text) {
  const NB = "(?![\\p{L}\\p{N}])";
  return String(text || "")
    .replace(new RegExp("(\\d[\\d.,]*)\\s*(?:xăng|xang|xen|cen)[\\s-]*ti[\\s-]*(?:mét|met)" + NB, "giu"), "$1cm")
    .replace(new RegExp("(\\d[\\d.,]*)\\s*(?:centi|xenti|xăngti)(?:mét|met|meter|metre)s?" + NB, "giu"), "$1cm")
    .replace(new RegExp("(\\d[\\d.,]*)\\s*mi[\\s-]*li[\\s-]*(?:mét|met)" + NB, "giu"), "$1mm")
    .replace(new RegExp("(\\d[\\d.,]*)\\s*(?:ki|kí|ký)[\\s-]*(?:lô|lo)(?:[\\s-]*gam)?" + NB, "giu"), "$1kg")
    .replace(new RegExp("(\\d[\\d.,]*)\\s*kilo?gram(?:s)?" + NB, "giu"), "$1kg")
    // "nha ạ" / "nhé ạ" / "nhe ạ" là thừa (nha, nhé đã là tiếng đệm rồi) → chỉ giữ "nha" / "nhé". "dạ vâng ạ", "ạ" đứng riêng thì giữ nguyên.
    .replace(new RegExp("(^|[^\\p{L}\\p{N}])(nha|nhá|nhé|nhe)\\s+ạ" + NB, "giu"), "$1$2");
}

/** Sửa lỗi chữ dính: "size Sạ" → "size S ạ", "size XLnha" → "size XL nha" (size viết hoa dính liền chữ cuối câu). */
export function fixGluedSize(text) {
  return fixUnitWords(text).replace(/(\bsize\s+(?:XXL|XL|[SML]|\dXL))(?=(?:ạ|nha|nhé|nhe|á|ha)(?![\p{L}\p{N}]))/giu, "$1 ");
}

// ---- Nhận diện ĐỊA CHỈ nhận hàng (dùng cho: chờ khách gửi nốt SĐT/địa chỉ + không đọc nhầm "Lê Hồng Phong" thành màu hồng) ----
const NB = "(?<![\\p{L}\\p{N}])", NA = "(?![\\p{L}\\p{N}])"; // ranh giới từ cho chữ có dấu
const PHONE_LABEL_RE = new RegExp(NB + "(?:số\\s*điện\\s*thoại|số\\s*đt|sđt|sdt|đt|dt|điện\\s*thoại|dien\\s*thoai|zalo|phone|tel)" + NA, "giu");
const ADDR_KEYWORD_RE = new RegExp(
  NB +
    "(?:số(?!\\s*(?:lượng|điện|đt|tiền|đo))|ngõ|ngách|hẻm|đường(?!\\s*kính)|phố|phường|xã|quận|huyện|tỉnh|thôn|xóm|tổ|khu|thị\\s*trấn|thành\\s*phố|chung\\s*cư|ấp|làng|cụm|quốc\\s*lộ|địa\\s*chỉ|ngo|ngach|hem|duong(?!\\s*kinh)|pho|phuong|huyen|thon|xom|tp|tx|kp|dia\\s*chi|chung\\s*cu|thanh\\s*pho|thi\\s*tran)" +
    NA,
  "iu"
);
// Có cả cách khách gõ tắt/không dấu của "không" (k, kh, khong, hok, hông) và "chưa": "Mà mặc 85 dài quá k em" là CÂU HỎI, không phải địa chỉ.
// Không thêm "hong" (nằm trong Lê Hồng Phong) và "hem" (= hẻm, từ khóa địa chỉ).
const ADDR_QUESTION_RE = new RegExp(NB + "(?:không|ko|k|kh|khong|hok|hông|chưa|chua|sao|bao\\s*nhiêu|mấy|hả|nào|gì|bao\\s*lâu|giá|bn)" + NA, "iu");
const ADDR_PRODUCT_RE = new RegExp(NB + "(?:màu|size|sz|cái|chiếc|bộ|đôi|cm|kg|xanh|đen|trắng|đỏ|vàng|kem|nâu|tím|xám)" + NA, "iu"); // không có "hồng": hay nằm trong địa chỉ (Lê Hồng Phong)
// Cùng ý nghĩa nhưng cho khách gõ KHÔNG DẤU ("2 trang 1 vang", "1 den size m" là đặt hàng, không phải địa chỉ).
// Cố ý KHÔNG đưa "hong", "cam", "doi" vào đây vì hay nằm trong địa chỉ (Lê Hồng Phong, Cam Ranh, đội 5).
const ADDR_PRODUCT_PLAIN_RE = new RegExp(NB + "(?:mau|size|sz|cai|chiec|bo|cm|kg|xanh|den|trang|do|vang|kem|nau|tim|xam)" + NA, "iu");

const BODY_MEASURE_RE = new RegExp(NB + "(?:(?:chiều\\s*cao|chieu\\s*cao|cân\\s*nặng|can\\s*nang|nặng|nang|cân|kg|ký|kí)" + NA + "|cao\\s*\\d)", "iu");
const isProductish = (t) => ADDR_PRODUCT_RE.test(t) || ADDR_PRODUCT_PLAIN_RE.test(plain(t));

/** Tin này có phải (hoặc có chứa) ĐỊA CHỈ nhận hàng không? (đoán theo từ khóa đường/phường/quận..., hoặc câu dài không phải câu hỏi) */
export function looksLikeAddress(text) {
  if (isSentAlreadyRef(text)) return false;
  if (isLocationOnlyText(text)) return false; // "Tp Cần Thơ", "ở tp cần thơ ship lâu ko" = nói nơi ở, chưa phải địa chỉ
  let t = String(text || "").toLowerCase();
  t = t.replace(/(?:\+?84|0)(?:[\s.\-]?\d){9}/g, " "); // bỏ SĐT
  t = t.replace(PHONE_LABEL_RE, " ");
  const words = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length < 2) return false;
  if (ADDR_KEYWORD_RE.test(t)) return true;
  // Tin nói về SỐ ĐO ("Chiều cao 55 cân nặng 54" — không có chữ kg/cm nên 6 từ bị đọc nhầm là địa chỉ) → KHÔNG phải địa chỉ
  if (BODY_MEASURE_RE.test(t) && /\d/.test(t)) return false;
  if (/[?？]/.test(t) || ADDR_QUESTION_RE.test(t)) return false;
  if (words.length >= 4 && /^\s*\d{1,4}(?:[\/\-]\d{1,4})?[a-z]?\s+\p{L}/u.test(t) && !isProductish(t)) return true; // "12 Nguyễn Trãi Hà Nội"
  return words.length >= 6 && !isProductish(t); // "Văn phòng phẩm Văn Sinh Đông Khúc Nghĩa Trụ Hưng Yên"
}

// ---- Luật CHẶT nhận địa chỉ: dùng ở chỗ hệ thống TỰ GỬI câu xin SĐT/địa chỉ cho khách (đoán sai = gửi nhầm tin cho khách) ----
// Khác looksLikeAddress ở chỗ KHÔNG có luật "từ 6 từ trở lên là địa chỉ". Chỉ coi là địa chỉ khi:
//  (1) có từ khóa địa chỉ thật (đường, phường, xã, số nhà, tp...), hoặc dạng "12 Nguyễn Trãi Hà Nội"; hoặc
//  (2) kết thúc bằng tên 1 trong 63 tỉnh/thành (tên cũ — 34 tỉnh mới đều mang tên một tỉnh cũ), kèm ít nhất 3 từ nội dung khác,
//      không phải câu hỏi; tỉnh có tên trùng tên người (Thanh Hóa, Hải Dương, Huế...) thì đòi thêm số hoặc dấu phẩy.
// Danh sách: [tên không dấu, ...cách gọi khác]
export const PROVINCES_63 = [
  ["ha noi", "hanoi", "hn"], ["hai phong", "hp"], ["da nang", "danang", "dn"], ["ho chi minh", "hcm", "tphcm", "tp hcm", "sg", "sai gon", "saigon"], ["can tho"],
  ["an giang"], ["ba ria vung tau", "ba ria", "vung tau"], ["bac giang"], ["bac kan"], ["bac lieu"], ["bac ninh"], ["ben tre"],
  ["binh dinh"], ["binh duong"], ["binh phuoc"], ["binh thuan"], ["ca mau"], ["cao bang"], ["dak lak", "dac lac", "dak lac"],
  ["dak nong", "dac nong"], ["dien bien"], ["dong nai"], ["dong thap"], ["gia lai"], ["ha giang"], ["ha nam"], ["ha tinh"],
  ["hai duong"], ["hau giang"], ["hoa binh"], ["hung yen"], ["khanh hoa"], ["kien giang"], ["kon tum"], ["lai chau"],
  ["lam dong"], ["lang son"], ["lao cai"], ["long an"], ["nam dinh"], ["nghe an"], ["ninh binh"], ["ninh thuan"], ["phu tho"],
  ["phu yen"], ["quang binh"], ["quang nam"], ["quang ngai"], ["quang ninh"], ["quang tri"], ["soc trang"], ["son la"],
  ["tay ninh"], ["thai binh"], ["thai nguyen"], ["thanh hoa"], ["thua thien hue", "hue"], ["tien giang"], ["tra vinh"],
  ["tuyen quang"], ["vinh long"], ["vinh phuc"], ["yen bai"],
];
// Tên tỉnh trùng tên người hay gặp ("Nguyễn Thị Thanh Hoa", "Trần Thị Huế") → cần thêm số/dấu phẩy mới tin là địa chỉ
const NAME_LIKE_PROVINCE = new Set(["thanh hoa", "hai duong", "khanh hoa", "thai binh", "ha giang", "hoa binh", "quang ninh", "vinh phuc", "binh duong", "phu tho", "ha nam", "hue", "thua thien hue", "phu yen", "nam dinh"]);
const PROVINCE_ALIASES = PROVINCES_63.flatMap(([main, ...more]) => [main, ...more].map((n) => ({ main, tokens: n.split(" ") })))
  .sort((a, b) => b.tokens.length - a.tokens.length);
const TRAIL_FILLER = new Set(["a", "ak", "ah", "nha", "nhe", "nhen", "nhá", "shop", "em", "chi", "anh", "c", "e", "voi", "giup", "ok", "oke", "nghe"]);
const ADDR_STOP = new Set(["chi", "em", "anh", "minh", "toi", "to", "c", "e", "a", "o", "ve", "gui", "giao", "di", "den", "nhe", "nha", "nhen", "dang", "la", "tai", "thuoc", "cua", "va", "voi", "giup", "ship", "nhan", "hang", "xin", "cho", "gia", "dinh", "nhu"]);
const SHIP_Q_RE = /\b(phi|mat (bao|may)|may ngay|bao gio)\b/;

// Tin bắt đầu bằng SỐ nhưng là GIÁ / SỐ LƯỢNG / hỏi giá, KHÔNG phải số nhà.
// Lỗi cũ: "195k miễn ship à", "2 lớp đều tơ lụa" bị đọc là địa chỉ ("195k" ≈ số nhà) → bot tưởng khách đã đưa địa chỉ,
// lưu nhầm địa chỉ và cứ thêm câu "Em xin thêm số điện thoại nữa nha chị" sau mỗi tin.
const MONEY_START_RE = /^\s*\d[\d.,]*\s*(?:k|tr|triệu|trieu|nghìn|nghin|ngàn|ngan|đ|vnd|vnđ|củ|%)(?![\p{L}])/iu;
const CHAT_WORDS_RAW = new Set(["màu", "bộ", "lớp", "cái", "chiếc", "đôi", "mét", "váy", "áo", "quần", "đầm"]);
const CHAT_WORDS_PLAIN = new Set(["ship", "mien", "bot", "giam", "gia", "ko", "khong", "duoc", "lop", "cai", "chiec", "size", "sz", "ok", "oke", "vay", "dam"]);
const MONEY_ANYWHERE_RE = /(?<![\p{L}\p{N}])\d[\d.,]*\s*(?:k|tr|triệu|trieu|nghìn|nghin|ngàn|ngan|đ|vnd|vnđ|củ|%)(?![\p{L}])/iu; // "300k", "1tr2", "250 nghìn" ở bất kỳ chỗ nào = nói tiền
// Tin TRỘN giá/số lượng với địa chỉ ("2 váy 350k ship về 12 Nguyễn Trãi Hà Nội"): chỉ lấy phần SAU "về / ship về / giao về / gửi về / ở / địa chỉ" để xét địa chỉ.
// Tin không trộn (không có giá/số lượng) hoặc không có từ đánh dấu → trả nguyên văn.
const ADDR_MARK_RE = /(?<![\p{L}])(?:giao\s+về|ship\s+về|gửi\s+về|gởi\s+về|chuyển\s+về|địa\s*chỉ|về|ở)(?![\p{L}])[\s:,\-]*/iu;
export function addressPartOfMixed(text) {
  const t = String(text || "");
  if (!isPriceOrQtyTalk(t)) return t;
  const m = ADDR_MARK_RE.exec(t);
  if (!m) return t;
  const rest = t.slice(m.index + m[0].length).trim();
  return rest.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length >= 2 ? rest : t;
}

export function isPriceOrQtyTalk(text) {
  const t = String(text || "").toLowerCase();
  if (MONEY_START_RE.test(t) || MONEY_ANYWHERE_RE.test(t)) return true;
  const raw = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (raw.slice(1).some((w) => CHAT_WORDS_RAW.has(w))) return true;
  return plain(t).split(/[^a-z0-9]+/).filter(Boolean).slice(1).some((w) => CHAT_WORDS_PLAIN.has(w));
}

export function looksLikeAddressStrict(text) {
  if (isSentAlreadyRef(text)) return false;
  if (isLocationOnlyText(text)) return false; // "Tp Cần Thơ", "ở tp cần thơ ship lâu ko" = nói nơi ở, chưa phải địa chỉ
  let t = String(text || "").toLowerCase();
  t = t.replace(/(?:\+?84|0)(?:[\s.\-]?\d){9}/g, " "); // bỏ SĐT
  t = t.replace(PHONE_LABEL_RE, " ");
  const rawWords = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (rawWords.length < 2) return false;
  if (ADDR_KEYWORD_RE.test(t)) return true;
  if (BODY_MEASURE_RE.test(t) && /\d/.test(t)) return false;
  if (/[?？]/.test(t) || ADDR_QUESTION_RE.test(t)) return false;
  if (rawWords.length >= 4 && /^\s*\d{1,4}(?:[\/\-]\d{1,4})?[a-z]?\s+\p{L}/u.test(t) && !isProductish(t) && !isPriceOrQtyTalk(t)) return true; // "12 Nguyễn Trãi Hà Nội"
  if (isProductish(t)) return false;
  const pl = plain(t);
  if (SHIP_Q_RE.test(pl)) return false;
  let words = pl.split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length && TRAIL_FILLER.has(words[words.length - 1])) words.pop(); // "...Hưng Yên ạ/nha/nhé"
  if (words.length >= 2 && words[words.length - 2] === "viet" && words[words.length - 1] === "nam") words = words.slice(0, -2);
  for (const pv of PROVINCE_ALIASES) {
    const n = pv.tokens.length;
    if (words.length <= n) continue;
    if (words.slice(-n).join(" ") !== pv.tokens.join(" ")) continue;
    const others = words.slice(0, -n).filter((w) => !ADDR_STOP.has(w));
    if (others.length < 3) return false;
    if (NAME_LIKE_PROVINCE.has(pv.main) && !/[\d,;]/.test(t)) return false;
    return true;
  }
  return false;
}

// Lỗi 06/12/2026: khách trả lời lúc shop xin địa chỉ: "Kim Thanh Ninh Bình, sđt 0364799739" (xã/phường + tỉnh, chỉ 2 chữ trước tên tỉnh)
// → luật chặt đòi ≥3 chữ nên không nhận → bot xin lại địa chỉ dù khách đã cho. Luật này CHỈ dùng ở lưới an toàn sau khi shop đã xin địa chỉ
// (lib/pickAddress.js), không dùng ở chỗ hệ thống tự gửi tin. Nhận: 2-6 chữ nội dung + tên tỉnh/thành ở cuối; không số, không câu hỏi,
// không nói hàng/giá/số đo, không có chữ "tên". Tên tỉnh trùng tên người (Hà Nam, Nam Định...) vẫn đòi dấu phẩy.
const NAME_WORD_RE = new RegExp(NB + "(?:tên|ten|họ\\s*tên|người\\s*nhận|nguoi\\s*nhan)" + NA, "iu");
export function looksLikeAreaProvince(text) {
  if (isLocationOnlyText(text)) return false;
  let t = String(text || "").toLowerCase();
  t = t.replace(/(?:\+?84|0)(?:[\s.\-]?\d){9}/g, " ").replace(PHONE_LABEL_RE, " ");
  if (/\d/.test(t) || /[?？]/.test(t) || ADDR_QUESTION_RE.test(t) || NAME_WORD_RE.test(t)) return false;
  if (isProductish(t) || isPriceOrQtyTalk(t) || BODY_MEASURE_RE.test(t)) return false;
  let words = plain(t).split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length && TRAIL_FILLER.has(words[words.length - 1])) words.pop();
  if (words.length >= 2 && words[words.length - 2] === "viet" && words[words.length - 1] === "nam") words = words.slice(0, -2);
  for (const pv of PROVINCE_ALIASES) {
    const n = pv.tokens.length;
    if (words.length <= n) continue;
    if (words.slice(-n).join(" ") !== pv.tokens.join(" ")) continue;
    const others = words.slice(0, -n).filter((w) => !ADDR_STOP.has(w));
    if (others.length < 2 || others.length > 6) return false;
    if (NAME_LIKE_PROVINCE.has(pv.main) && !/[,;]/.test(t)) return false;
    return true;
  }
  return false;
}

// ---- Khách chỉ NÓI NƠI Ở (tỉnh/thành) để hỏi thời gian ship / phí ship — KHÔNG phải đưa địa chỉ nhận hàng ----
// Ví dụ: "Tp Cần Thơ", "Mình ở Cần Thơ ạ", "Ở tp cần thơ ship lâu ko", "giao về Đà Nẵng mất mấy ngày".
// Lỗi cũ: chữ "tp" nằm trong danh sách từ khóa địa chỉ → bot tưởng khách đã đưa địa chỉ → tự thêm câu "xin thêm số điện thoại".
// Luật: tin KHÔNG có từ khóa địa chỉ cụ thể (đường, phường, xã, ngõ, hẻm, thôn, số nhà...) và
//   (a) là câu hỏi (ship lâu không, mấy ngày, phí bao nhiêu...), hoặc
//   (b) chỉ gồm tên tỉnh/thành + vài từ đệm (tp, tỉnh, ở, mình ở, giao về, nha, ạ...)
// → là nói về NƠI Ở, không phải địa chỉ.
const STRONG_ADDR_RE = new RegExp(
  NB +
    "(?:số\\s*nhà|ngõ|ngách|hẻm|đường(?!\\s*kính)|phố|phường|xã|thôn|xóm|tổ|khu|thị\\s*trấn|chung\\s*cư|ấp|làng|cụm|quốc\\s*lộ|địa\\s*chỉ|ngo|ngach|hem|duong(?!\\s*kinh)|pho|phuong|thon|xom|kp|dia\\s*chi|chung\\s*cu|thi\\s*tran)" +
    NA,
  "iu"
);
const LOC_FILLER = new Set(["tp", "thanh", "pho", "tinh", "o", "minh", "toi", "nha", "ve", "giao", "ship", "gui", "den", "la", "dang", "tai", "thuoc", "viet", "nam", "a", "ak", "ah", "nhe", "nhen", "shop", "em", "chi", "anh", "c", "e", "voi", "giup", "ok", "oke", "nghe", "da", "vang", "duoc", "o", "qua", "ben"]);

// Tin có dấu hiệu địa chỉ RÕ RÀNG: có từ khóa địa chỉ cụ thể (đường, phường, ngõ, số nhà...) hoặc kết thúc bằng tên tỉnh/thành.
// Dùng khi AI chính (Gemini/Claude) đã để trống địa chỉ: hệ thống chỉ được tự lấy địa chỉ từ tin khách khi tin đó rõ ràng như vậy,
// không dựa vào luật đoán theo mẫu chữ (dễ nhầm câu hỏi giá / số lượng thành địa chỉ).
export function hasClearAddressSignal(text) {
  if (isSentAlreadyRef(text)) return false;
  const t = String(text || "").toLowerCase().replace(/(?:\+?84|0)(?:[\s.\-]?\d){9}/g, " ").replace(PHONE_LABEL_RE, " ");
  if (STRONG_ADDR_RE.test(t)) return true;
  let words = plain(t).split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length && TRAIL_FILLER.has(words[words.length - 1])) words.pop();
  if (words.length >= 2 && words[words.length - 2] === "viet" && words[words.length - 1] === "nam") words = words.slice(0, -2);
  for (const pv of PROVINCE_ALIASES) {
    const n = pv.tokens.length;
    if (words.length > n && words.slice(-n).join(" ") === pv.tokens.join(" ")) return true;
  }
  return false;
}

export function isLocationOnlyText(text) {
  let t = String(text || "").toLowerCase();
  t = t.replace(/(?:\+?84|0)(?:[\s.\-]?\d){9}/g, " ");
  if (!t.trim()) return false;
  if (/\d/.test(t)) return false; // có số (số nhà, SĐT...) → để luật cũ xét
  if (STRONG_ADDR_RE.test(t)) return false; // có từ khóa địa chỉ cụ thể → không phải "chỉ nói nơi ở"
  const pl = plain(t);
  const words = pl.split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return false;
  // (a) Câu hỏi về ship / thời gian / phí mà không có địa chỉ cụ thể
  if (/[?？]/.test(t) || ADDR_QUESTION_RE.test(t) || SHIP_Q_RE.test(pl)) return true;
  // (b) Chỉ là tên tỉnh/thành + từ đệm
  for (const pv of PROVINCE_ALIASES) {
    const n = pv.tokens.length;
    for (let i = 0; i + n <= words.length; i++) {
      if (words.slice(i, i + n).join(" ") !== pv.tokens.join(" ")) continue;
      const rest = [...words.slice(0, i), ...words.slice(i + n)];
      if (rest.length <= 5 && rest.every((w) => LOC_FILLER.has(w))) return true;
    }
  }
  return false;
}
