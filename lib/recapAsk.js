// lib/recapAsk.js — khi BẢNG THUỘC TÍNH đã đủ (màu, size, chiều dài...) mà khách chưa đưa SĐT/địa chỉ,
// bot gửi 2 TIN RIÊNG:
//   tin 1 — ĐỌC LẠI ĐƠN:   "Em lên đơn cho chị chân váy màu đen size L dài 75cm nha chị."
//   tin 2 — XIN THÔNG TIN: "Chị cho em xin số điện thoại và địa chỉ nhận hàng ạ."
// Đơn nhiều váy:
//   2 váy giống nhau    → "Em lên đơn cho chị 2 chân váy màu đen size L dài 75cm nha chị."
//   2 váy khác màu      → "Em lên đơn cho chị 2 chân váy màu kem và hồng size L dài 75cm nha chị."
//   2 váy khác hẳn nhau → "Em lên đơn cho chị 2 chân váy nha chị:" + mỗi váy 1 dòng "- 1 chân váy màu kem size M dài 75cm"
// File này chỉ GHÉP CÂU và dọn tin lẻ; việc gọi nó ở đúng lúc nằm trong app/api/webhook/route.js.
import { matchValues } from "./attributes.js";
import { dropAsksForDeferred } from "./laterStop.js";

const plain = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const isColorAttr = (a) => /(^| )mau( |$)/.test(a?.key || "");

/** Tên gọi ngắn của sản phẩm để đưa vào câu ("Chân váy 3 tầng" → "chân váy"). Quá dài thì bỏ, câu vẫn tự nhiên. */
export function productNounOf(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  const cut = [];
  for (const w of words) {
    if (/\d/.test(w)) break;
    cut.push(w);
  }
  if (!cut.length || cut.length > 4) return "";
  return cut.join(" ").toLowerCase();
}

/** Cách nói từng thuộc tính: màu đen / size L / dài 75cm / <tên thuộc tính> <giá trị> */
function phrase(attrName, value) {
  const nm = String(attrName || "").trim();
  const p = plain(nm);
  if (p === "mau" || p === "mau sac") return `màu ${String(value).toLowerCase()}`;
  if (p === "size") return `size ${value}`;
  if (/^chieu dai\b/.test(p)) return `dài ${value}`;
  return `${nm.toLowerCase()} ${value}`;
}

/** "kem" / "kem và hồng" / "kem, hồng và xanh" */
const joinVi = (arr) => (arr.length <= 1 ? arr.join("") : `${arr.slice(0, -1).join(", ")} và ${arr[arr.length - 1]}`);

/** Bỏ chữ đầu "màu/size/dài" của một mảnh để còn đúng giá trị ("màu kem" → "kem"). */
const valueOfPiece = (p) => String(p).replace(/^(màu|size|dài)\s+/i, "").trim();

/**
 * Lấy giá trị đã chốt của MỌI dòng bảng thuộc tính.
 * - chosen / proposed: giá trị khách chọn hoặc shop đã gợi ý mà khách chưa phản đối
 * - measured: khách đưa số đo, giá trị là cái AI vừa nói trong tin trả lời (phải nói rõ đúng 1 giá trị)
 * - nhiều MÀU (mục khác chỉ 1 giá trị): kind "multi" — số lượng từng màu lấy từ x.qtys như bảng tóm tắt đơn
 * - nhiều MÓN khác nhau (status.items >= 2): kind "items" — mỗi món 1 dòng
 * @returns null nếu còn thiếu / chưa rõ → không đoán, để luồng cũ lo
 */
export function recapParts({ status, messages = [], qty = 1 } = {}) {
  // ---- nhiều váy KHÁC HẲN nhau: mỗi món 1 dòng ----
  if ((status?.items?.length || 0) >= 2) {
    const items = [];
    for (const it of status.items) {
      const raw = (it.parts || []).map((p) => lowerFirst(String(p).trim())).filter(Boolean);
      const parts = [...raw.filter((p) => /^màu\b/i.test(p)), ...raw.filter((p) => !/^màu\b/i.test(p))];
      if (!parts.length) return null;
      items.push({ qty: Math.max(1, Number(it.qty) || 1), parts });
    }
    const values = [...new Set(items.flatMap((it) => it.parts.map(valueOfPiece)).filter(Boolean))];
    return { kind: "items", items, values, total: items.reduce((n, it) => n + it.qty, 0) };
  }

  const list = (status?.list || []).filter((x) => x.attr?.values?.length);
  if (!list.length) return null;
  const text = (messages || []).join(" ");
  const entries = []; // { color, piece } — cuối cùng đặt MÀU lên đầu câu dù bảng thuộc tính xếp màu ở đâu
  const values = [];
  let multiTotal = 0;
  for (const x of list) {
    const settled = x.state === "chosen" || x.state === "proposed";
    // nhiều màu (2 cái khác màu): "màu kem và hồng" (có số lượng riêng thì "màu kem x2 và hồng x1")
    if (settled && isColorAttr(x.attr) && x.picked?.length >= 2) {
      // xếp các màu theo thứ tự trong bảng thuộc tính (hệ thống không giữ thứ tự khách nhắn) → câu đọc lại luôn ổn định
      const rank = (v) => { const i = x.attr.values.findIndex((l) => plain(l) === plain(v)); return i < 0 ? 999 : i; };
      const cs = x.picked.map((v) => ({ name: String(v), qty: Math.max(1, Number(x.qtys?.[v]) || 1) })).sort((a, b) => rank(a.name) - rank(b.name));
      const same = cs.every((c) => c.qty === 1);
      entries.push({ color: true, piece: `màu ${joinVi(cs.map((c) => (same ? c.name.toLowerCase() : `${c.name.toLowerCase()} x${c.qty}`)))}` });
      values.push(...cs.map((c) => c.name));
      multiTotal = cs.reduce((n, c) => n + c.qty, 0);
      continue;
    }
    let v = "";
    if (settled && x.picked?.length === 1) v = x.picked[0];
    else if (x.state === "measured") {
      const m = matchValues(x.attr, text);
      if (m.length === 1) v = m[0];
    }
    if (!v) return null;
    entries.push({ color: isColorAttr(x.attr), piece: phrase(x.attr.name, v) });
    values.push(String(v));
  }
  const pieces = [...entries.filter((e) => e.color), ...entries.filter((e) => !e.color)].map((e) => e.piece);
  return multiTotal ? { kind: "multi", pieces, values, total: multiTotal } : { kind: "single", pieces, values, total: Math.max(1, Number(qty) || 1) };
}

/**
 * 2 tin RIÊNG: [đọc lại đơn, xin SĐT + địa chỉ].
 * @returns {[string, string] | null}
 */
export function buildRecapMessages({ parts, productName = "", kh = "chị", tu = "em", neutral = false } = {}) {
  if (!parts) return null;
  const noun = productNounOf(productName);
  const unit = noun || "cái";
  const total = Math.max(1, Number(parts.total) || 1);
  const ask = neutral ? "Shop xin số điện thoại và địa chỉ nhận hàng ạ." : `${cap(kh)} cho ${tu} xin số điện thoại và địa chỉ nhận hàng ạ.`;
  let recap;
  if (parts.kind === "items") {
    const lines = parts.items.map((it) => `- ${it.qty} ${unit} ${it.parts.join(" ")}`).join("\n");
    recap = neutral
      ? `Shop lên đơn ${total} ${unit} nha:\n${lines}`
      : `${cap(tu)} lên đơn cho ${kh} ${total} ${unit} nha ${kh}:\n${lines}`;
  } else {
    if (!parts.pieces?.length) return null;
    const head = total > 1 ? `${total} ${unit} ` : noun ? `${noun} ` : "";
    const what = `${head}${parts.pieces.join(" ")}`;
    recap = neutral ? `Shop lên đơn ${what} nha.` : `${cap(tu)} lên đơn cho ${kh} ${what} nha ${kh}.`;
  }
  return [recap, ask];
}

const sentencesOf = (messages) =>
  (messages || []).flatMap((m) => String(m || "").split(/(?<=[.!?…])\s+/).filter(Boolean));

const ASK_CONTACT_RE = /(so dien thoai|\bsdt\b|dia chi)/;

/**
 * Tin trả lời ĐÃ đọc lại đơn ngay trước/trong câu xin SĐT/địa chỉ chưa?
 * Tính là đã đọc lại khi chính câu xin, hoặc 1 câu liền trước nó (đơn nhiều váy: 2 câu liền trước), nói đủ MỌI giá trị đã chốt.
 * (AI hay tự viết "Dạ em lấy váy màu kem size L dài 75cm cho chị nha." rồi mới xin SĐT → giữ nguyên, không đọc thêm lần nữa.)
 * Câu tư vấn "size L dài 75cm là vừa đẹp ạ" thiếu màu thì KHÔNG tính → vẫn thêm tin đọc lại đơn đủ.
 */
export function alreadyRecapped(messages, parts) {
  if (!parts?.values?.length) return false;
  const back = parts.kind === "items" ? 2 : 1;
  const ss = sentencesOf(messages);
  const hasAll = (txt) => {
    const w = ` ${plain(txt)} `;
    return parts.values.every((v) => w.includes(` ${plain(v)} `));
  };
  for (let i = 0; i < ss.length; i++) {
    if (!ASK_CONTACT_RE.test(plain(ss[i]))) continue;
    if (hasAll(ss.slice(Math.max(0, i - back), i + 1).join(" "))) return true;
  }
  return false;
}

const hasAllValues = (txt, parts) => {
  const w = ` ${plain(txt)} `;
  return parts.values.every((v) => w.includes(` ${plain(v)} `));
};
const STRONG_RECAP_RE = /\b(len don|chot don)\b/; // "em lên đơn cho chị ...", "em chốt đơn ..."
const SOFT_RECAP_RE = /\b(len don|chot don|chot|lay|ghi nhan|dat)\b/; // + "em lấy ... cho chị nha", "em ghi nhận ..."

/**
 * Câu đọc lại đơn do AI TỰ viết ("Em lên đơn cho chị chân váy màu trắng size S dài 75cm nha chị.") — nói đủ MỌI giá trị + có chữ lên đơn/chốt đơn,
 * và KHÔNG phải câu xin SĐT. Bỏ nó đi để hệ thống thêm đúng 1 tin đọc lại đơn (không bị lặp 2 lần, không lệch thứ tự màu-size-dài).
 * @returns {{ messages: string[], stripped: boolean }}
 */
export function stripAiRecap(messages, parts) {
  if (!parts?.values?.length) return { messages, stripped: false };
  let stripped = false;
  const out = [];
  for (const m of messages || []) {
    const keep = String(m || "").split(/(?<=[.!?…])\s+/).filter((sen) => {
      const pl = plain(sen);
      const isRecap = !ASK_CONTACT_RE.test(pl) && STRONG_RECAP_RE.test(pl) && hasAllValues(sen, parts);
      if (isRecap) stripped = true;
      return !isRecap;
    });
    const t = keep.join(" ").trim();
    if (t) out.push(t);
  }
  return { messages: out, stripped };
}

/** Có câu nào AI tự viết kiểu "em lên đơn / chốt đơn ..." nói đủ MỌI giá trị (kể cả câu gộp có xin SĐT)? → hệ thống thay bằng 2 tin chuẩn cho đồng nhất. */
export function hasStrongRecap(messages, parts) {
  if (!parts?.values?.length) return false;
  return sentencesOf(messages).some((sen) => STRONG_RECAP_RE.test(plain(sen)) && hasAllValues(sen, parts));
}

/**
 * AI đã nêu đủ MỌI lựa chọn đã chốt trong một câu kiểu chốt đơn ("em lấy ... cho chị nha", "em ghi nhận ...") dù chưa xin SĐT?
 * Có → chỉ cần thêm tin xin thông tin, không đọc lại đơn lần nữa.
 */
export function hasSoftRecap(messages, parts) {
  if (!parts?.values?.length) return false;
  return sentencesOf(messages).some((sen) => {
    const pl = plain(sen);
    return !ASK_CONTACT_RE.test(pl) && SOFT_RECAP_RE.test(pl) && hasAllValues(sen, parts);
  });
}

/**
 * Quyết định tin trả lời cuối cùng khi bảng thuộc tính đã ĐỦ mà khách chưa đưa SĐT/địa chỉ.
 * @param {{ messages: string[], parts: object, pair: [string,string], askedContactAlready: boolean, hasDue: boolean }} a
 *   hasDue = có mục khách đưa số đo mà vừa được AI tư vấn giá trị trong lượt này (lúc đó mới tự thêm câu xin)
 * @returns {{ messages: string[], recapBubble: string, mode: "replace"|"ask-only"|"add" } | null}  null = giữ nguyên tin của AI
 */
export function applyRecapPlan({ messages, parts, pair, askedContactAlready, hasDue } = {}) {
  if (!pair || !parts) return null;
  // tối đa 3 tin: tư vấn + đọc lại đơn + xin thông tin (AI viết 2 tin tư vấn thì gộp lại thành 1)
  const withPair = (kept) => [...(kept.length >= 2 ? [kept.join(" ")] : kept), pair[0], pair[1]];
  if (askedContactAlready) {
    // AI đã tự đọc lại đơn ngay trước câu xin bằng lời nhẹ nhàng ("em lấy ... cho chị nha") → giữ nguyên.
    // Câu kiểu "em lên đơn / chốt đơn ..." (kể cả gộp với câu xin) thì thay bằng 2 tin chuẩn cho đồng nhất.
    if (!hasStrongRecap(messages, parts) && alreadyRecapped(messages, parts)) return null;
    // AI xin SĐT kiểu cũ → bỏ câu xin + câu "em lên đơn..." AI tự viết (nếu có), thay bằng đúng 2 tin của hệ thống
    const kept = stripAiRecap(dropAsksForDeferred(messages, new Set(["so dien thoai", "dia chi"])), parts).messages;
    return { messages: withPair(kept), recapBubble: pair[0], mode: "replace" };
  }
  if (!hasDue) return null;
  // AI tự viết câu "em lên đơn cho chị ..." trong tin tư vấn → bỏ câu đó (không để lặp 2 lần, không lệch thứ tự màu-size-dài)
  const { messages: stripped } = stripAiRecap(messages, parts);
  // AI đã nêu đủ lựa chọn kiểu "em lấy ... cho chị nha" nhưng quên xin → chỉ thêm tin xin thông tin
  if (hasSoftRecap(stripped, parts)) return { messages: [...stripped, pair[1]], recapBubble: "", mode: "ask-only" };
  return { messages: withPair(stripped), recapBubble: pair[0], mode: "add" };
}

/**
 * Tin "đọc lại đơn" do hệ thống ghép mà tin xin thông tin đi liền sau nó đã bị bỏ (khách đang lo lắng, bot vừa xin rồi, khách hẹn gửi sau...)
 * → bỏ luôn tin đọc lại đơn, không gửi trơ một tin "Em lên đơn cho chị ... nha chị." nghe như đã lên đơn xong.
 * Chỉ động tới đúng chuỗi recap mà hệ thống vừa ghép (recapText), không đụng câu AI tự viết.
 */
export function pruneOrphanRecap(messages, recapText) {
  if (!recapText || !Array.isArray(messages)) return messages;
  const out = [];
  for (let i = 0; i < messages.length; i++) {
    if (messages[i] === recapText) {
      const next = plain(messages[i + 1] || "");
      if (!(ASK_CONTACT_RE.test(next) && /\bxin\b/.test(next))) continue; // tin kế không còn xin SĐT/địa chỉ → bỏ tin đọc lại đơn
    }
    out.push(messages[i]);
  }
  return out;
}
