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
      const parts = (it.parts || []).map((p) => lowerFirst(String(p).trim())).filter(Boolean);
      if (!parts.length) return null;
      items.push({ qty: Math.max(1, Number(it.qty) || 1), parts });
    }
    const values = [...new Set(items.flatMap((it) => it.parts.map(valueOfPiece)).filter(Boolean))];
    return { kind: "items", items, values, total: items.reduce((n, it) => n + it.qty, 0) };
  }

  const list = (status?.list || []).filter((x) => x.attr?.values?.length);
  if (!list.length) return null;
  const text = (messages || []).join(" ");
  const pieces = [];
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
      pieces.push(`màu ${joinVi(cs.map((c) => (same ? c.name.toLowerCase() : `${c.name.toLowerCase()} x${c.qty}`)))}`);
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
    pieces.push(phrase(x.attr.name, v));
    values.push(String(v));
  }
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
