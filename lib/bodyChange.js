// lib/bodyChange.js — khách ĐÃ chọn size + chiều dài, sau đó NÓI LẠI chiều cao / cân nặng → bot tính lại theo số đo và báo cho khách.
//
// Lỗi/yêu cầu 04/12/2026: khách đã chọn size + chiều dài, tư vấn một lúc rồi khách nhắn lại số đo → bot coi hai mục là "đã chọn" nên bỏ qua,
// xin luôn số điện thoại + địa chỉ. Chủ shop muốn: bot đọc lại số đo, tính lại size và chiều dài theo bảng của shop rồi
//   - BÁO LẠI cho khách dù trùng hay không trùng với lựa chọn của khách;
//   - nếu KHÔNG trùng: hỏi khách có muốn đổi phần khác đó không (chỉ phần khác), chờ khách trả lời rồi mới xin số điện thoại/địa chỉ.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được. Chỗ ghép vào luồng: lib/attributes.js (attributeStatus → status.bodyChange)
// và app/api/webhook/route.js.

import { heightsIn, weightsIn, bodyRec, cmToText } from "./bodyRules.js";
import { habitAskText } from "./habitSize.js";

const plain = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const squash = (t) => plain(t).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Loại thuộc tính: "size" | "length" | "other" (theo tên). */
export function kindOf(attr) {
  const n = plain(attr?.name);
  if (/(^|\s)(size|sz|co|kich co|kich thuoc)(\s|$)/.test(n)) return "size";
  if (/dai/.test(n)) return "length";
  return "other";
}

const valuePhrase = (attr, label) => {
  const k = kindOf(attr);
  if (k === "size") return `size ${label}`;
  if (k === "length") return `dài ${label}`;
  return `${String(attr?.name || "").toLowerCase()} ${label}`;
};
const nameWord = (attr) => {
  const k = kindOf(attr);
  if (k === "size") return "size";
  if (k === "length") return "chiều dài";
  return String(attr?.name || "").toLowerCase();
};
const joinAnd = (arr) => (arr.length <= 1 ? arr.join("") : arr.slice(0, -1).join(", ") + " và " + arr[arr.length - 1]);

/**
 * Số đo khách nói trong các tin LƯỢT NÀY (tin mới nhất có số đo nào thì lấy số đó). Tin nói 2 số khác nhau (vd "mình 59kg, bạn mình 68kg") → không đoán.
 * texts: mảng chữ, cũ → mới (đã chuẩn hóa "1m50", "53kg").
 * @returns {{ cm: number, kg: number }}  0 = chưa có / không chắc
 */
export function bodyRestated(texts) {
  let cm = 0;
  let kg = 0;
  for (const t of texts || []) {
    const hs = [...new Set(heightsIn(t))];
    const ws = [...new Set(weightsIn(t))];
    if (hs.length) cm = hs.length === 1 ? hs[0] : 0;
    if (ws.length) kg = ws.length === 1 ? ws[0] : 0;
  }
  return { cm, kg };
}

/**
 * So lựa chọn đã có của khách với giá trị đúng theo số đo vừa nói.
 *  attrs: bảng thuộc tính | list: status.list (state/picked từng mục) | restated: số đo vừa nói (bodyRestated)
 *  skip: chỉ số mục bỏ qua (khách vừa tự nói giá trị mới / đổi ý trong lượt này) | rejected: mỗi mục 1 Set giá trị khách đã từ chối
 * @returns {null | { mode: "report" | "ask", body: {cm, kg}, items: {index, attrName, kind, basis, chosen, rec, same}[] }}
 */
export function evalBodyChange({ attrs = [], list = [], restated = { cm: 0, kg: 0 }, skip = new Set(), rejected = [] } = {}) {
  if (!restated || (!restated.cm && !restated.kg)) return null;
  const items = [];
  attrs.forEach((a, i) => {
    const cur = list[i];
    if (!cur || cur.state !== "chosen" || skip.has(i) || (cur.picked || []).length !== 1) return;
    const rec = bodyRec(a, restated);
    if (!rec) return; // bảng của chủ shop không đọc được / số đo vượt bảng → không đoán
    if (rejected[i]?.has(rec.label)) return; // khách đã từ chối đổi sang giá trị này rồi → không hỏi / báo lại nữa
    const chosen = cur.picked[0];
    items.push({
      index: i,
      attrName: a.name,
      kind: kindOf(a),
      basis: rec.basis,
      chosen,
      rec: rec.label,
      same: plain(rec.label).trim() === plain(chosen).trim(),
    });
  });
  if (!items.length) return null;
  return { mode: items.some((x) => !x.same) ? "ask" : "report", body: { cm: restated.cm || 0, kg: restated.kg || 0 }, items };
}

/**
 * Câu báo số đo (mode "report") có THỪA không: các tin khác của lượt này đã nói đúng giá trị tính theo số đo (vd AI đã viết
 * "chị cao 1m55 nặng 45kg mặc size S dài 85cm là vừa đẹp") thì thôi, không ghép thêm câu báo nữa — khách khỏi đọc 2 tin nói y hệt nhau.
 *  attrs: bảng thuộc tính | messages: các tin bot sắp gửi | matchValues: hàm nhận diện giá trị trong chữ (truyền vào để file này không phụ thuộc attributes.js)
 */
export function bodyReportRedundant(bc, { attrs = [], messages = [], matchValues } = {}) {
  if (!bc?.items?.length || typeof matchValues !== "function") return false;
  const said = (messages || []).map((m) => String(m || "")).join("\n");
  if (!said.trim()) return false;
  return bc.items.every((x) => {
    const attr = attrs[x.index];
    if (!attr) return false;
    let vals = [];
    try { vals = matchValues(attr, said) || []; } catch { return false; }
    const want = plain(x.rec).trim();
    return vals.some((v) => plain(v).trim() === want);
  });
}

/** "cao 1m55 nặng 52kg" — chỉ nói số đo mà các mục thật sự dùng. */
function bodyPhrase(bc) {
  const parts = [];
  if (bc.items.some((x) => x.basis === "height") && bc.body.cm) parts.push(`cao ${cmToText(bc.body.cm)}`);
  if (bc.items.some((x) => x.basis === "weight") && bc.body.kg) parts.push(`nặng ${bc.body.kg}kg`);
  return parts.join(" ");
}

/**
 * Câu hệ thống ghép để báo lại cho khách (đúng số theo bảng, không để AI tự nói số).
 *  mode "report" (trùng): "Dạ chị cao 1m55 nặng 52kg thì size M, dài 85cm là vừa đẹp ạ, đúng với size và chiều dài chị đã chọn rồi nha."
 *  mode "ask" (có phần khác): báo lại + hỏi chị có muốn đổi từ ... sang ... không (chỉ phần khác)
 *  neutral: sản phẩm cấm xưng hô anh/chị → dùng "mình", bỏ "chị" trong câu
 */
export function buildBodyChangeText(bc, { kh = "mình", neutral = false } = {}) {
  if (!bc?.items?.length) return "";
  const K = neutral ? "mình" : kh;
  if (bc.habit) return habitAskText(bc.items[0].rec, K);
  const body = bodyPhrase(bc);
  const subj = neutral ? `Dạ với số đo ${body}` : `Dạ ${K} ${body}`;
  const recList = joinAnd(bc.items.map((x) => valuePhrase({ name: x.attrName }, x.rec)));
  if (bc.mode === "report") {
    const names = joinAnd(bc.items.map((x) => nameWord({ name: x.attrName })));
    return `${subj} thì ${recList} là vừa đẹp ạ, đúng với ${names} ${K} đã chọn rồi nha.`;
  }
  const same = bc.items.filter((x) => x.same);
  const diff = bc.items.filter((x) => !x.same);
  const head = `${subj} thì ${recList} hợp với ${K} ạ.`;
  const pairs = diff
    .map((x) => `từ ${valuePhrase({ name: x.attrName }, x.chosen)} sang ${valuePhrase({ name: x.attrName }, x.rec)}`)
    .join(", ");
  const askPart = `${cap(K)} có muốn đổi ${pairs} không ạ?`;
  if (same.length) {
    const sameTxt = joinAnd(same.map((x) => valuePhrase({ name: x.attrName }, x.chosen)));
    const diffNames = joinAnd(diff.map((x) => nameWord({ name: x.attrName })));
    const diffNow = joinAnd(diff.map((x) => x.chosen));
    return `${head} ${cap(sameTxt)} đúng như ${K} chọn, còn ${diffNames} ${K} đang chọn là ${diffNow}, ${K} có muốn đổi ${pairs} không ạ?`;
  }
  const nowTxt = joinAnd(diff.map((x) => valuePhrase({ name: x.attrName }, x.chosen)));
  return `${head} ${cap(K)} đang chọn ${nowTxt}. ${askPart}`;
}

// "từ size L sang size M" · "từ dài 75cm sang dài 85cm" — nhận lại câu hỏi đổi đã gửi (lần sau đọc lại cuộc chat vẫn biết đang chờ khách trả lời)
const PAIR_RE = /từ\s+(.+?)\s+sang\s+(.+?)(?=\s*(?:,|\?|\.|$)|\s+không)/giu;
/** Trong tin của shop/bot có câu hỏi "có muốn đổi từ X sang Y không" không → [{ from, to }] (chữ gốc). Không phải câu hỏi đổi → []. */
export function parseChangePairs(text) {
  const t = String(text || "");
  if (!/muốn đổi/iu.test(t)) return [];
  const out = [];
  for (const m of t.matchAll(PAIR_RE)) out.push({ from: m[1].trim(), to: m[2].trim() });
  return out;
}

/** Khách TỪ CHỐI đổi ("không đổi", "giữ nguyên", "thôi giữ như cũ"). Tin hỏi lại ("đổi không?") không tính. */
export function declinesChange(text) {
  const p = squash(text);
  if (!p) return false;
  if (/(^| )(khong|ko|k|hok|chua)( (can|muon|phai))? doi( |$)/.test(p)) return true;
  if (/(^| )giu( nguyen| nhu cu| y| lai| size| chieu dai| cai cu)/.test(p)) return true;
  if (/(^| )(y|nhu) (cu|ban dau|da chon)( |$)/.test(p)) return true;
  if (/(^| )(van|cu) (lay|giu|chon|nhu)( |$)/.test(p)) return true; // "không, vẫn lấy ạ", "cứ lấy như cũ" (lỗi 06/12/2026)
  if (/(^| )thoi( (a|ak|nha|nhe|ne|chi|em|shop|anh))*$/.test(p)) return true;
  return false;
}

const YES_TOKENS = new Set("da vang u uh um ok oke okie okay duoc roi dong y nha nhe a ak ah chi em anh shop minh".split(" "));
const POLITE_TOKENS = new Set("nha nhe a ak ah chi em anh shop minh".split(" "));

/** Khách ĐỒNG Ý đổi ("đổi đi", "ok đổi", "đổi nha chị", "vâng", "dạ", "ok", "được"). Có chữ phủ định hoặc là câu hỏi thì không tính. */
export function acceptsChange(text) {
  const p = squash(text);
  if (!p || p.split(" ").length > 7) return false;
  if (/(^| )(khong|ko|k|hok|chua|thoi)( |$)/.test(p)) return false;
  if (/(^| )doi( |$)/.test(p)) return true;
  // Trả lời thẳng câu hỏi "có muốn đổi ... không ạ?" bằng "dạ / vâng / ok / được" = đồng ý
  const toks = p.split(" ");
  return toks.every((t) => YES_TOKENS.has(t)) && toks.some((t) => !POLITE_TOKENS.has(t));
}


/**
 * Lỗi 06/12/2026: shop hỏi "Chị có muốn đổi từ dài 92cm sang dài 85cm không ạ?", khách trả "Không, vẫn lấy dài 92cm ạ"
 * → AI viết nhầm "Dạ em ĐỔI chân váy dài 92cm cho chị nha" (khách giữ nguyên chứ không đổi).
 * Sửa bằng code: câu (không phải câu hỏi) có chữ "đổi" + nhắc đúng giá trị CŨ khách giữ (và không nhắc giá trị mới) → "đổi" thành "giữ".
 * pairs = parseChangePairs() của câu hỏi đổi shop vừa gửi; keptNow = các giá trị khách đang chọn sau lượt này ("92cm").
 * @returns {{messages: string[], fixed: string[]}}
 */
export function fixKeepWording(messages, pairs, keptNow) {
  const list = Array.isArray(messages) ? messages : [];
  const kept = (keptNow || []).map(squash).filter(Boolean);
  const ps = (pairs || []).filter((x) => x && x.from && x.to);
  if (!list.length || !ps.length || !kept.length) return { messages: list, fixed: [] };
  const fixed = [];
  const out = list.map((msg) => {
    const sentences = String(msg || "").split(/(?<=[.!?…])\s+/);
    const res = sentences.map((s) => {
      if (/[?？]/.test(s)) return s;
      const q = squash(s);
      if (!/(^| )doi( |$)/.test(q) || /(^| )sang( |$)/.test(q)) return s;
      const hit = ps.find((x) => {
        const f = squash(x.from);
        const t = squash(x.to);
        return q.includes(f) && !q.includes(t) && kept.some((k) => f.includes(k));
      });
      if (!hit) return s;
      const s2 = s.replace(/(?<![\p{L}])đổi(?![\p{L}])/giu, (w) => (w[0] === "Đ" ? "Giữ" : "giữ"));
      if (s2 !== s) fixed.push(s);
      return s2;
    });
    return res.join(" ");
  });
  return { messages: out, fixed };
}
