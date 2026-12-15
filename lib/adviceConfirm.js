// lib/adviceConfirm.js — khách ĐÃ gửi đủ SĐT + địa chỉ, chỉ còn chờ bot tư vấn nốt chiều dài/size theo số đo (trạng thái "measured").
// AI tư vấn xong ("chị cao 1m52 mặc dài 85cm là vừa đẹp ạ") nhưng câu xin SĐT/địa chỉ bị bỏ (đã có) → tin trả lời không còn câu hỏi nào
// → khách không biết phải trả lời gì, tin nhắn bồi cũng không có gì để nhắc → ĐƠN ĐỨNG YÊN (chủ shop phải nhắn tay).
// Hàm này thêm đúng 1 câu xin chốt giá trị vừa tư vấn; khách đáp "ok" là đơn được hệ thống ghép và báo như bình thường.
import { matchValues } from "./attributes.js";

const plain = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const unitsOf = (t) => String(t || "").split(/\n+|(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
// Câu chỉ nói chuyện giao hàng ("giao trong 3-4 ngày", "chị để ý điện thoại") — ngày giao đã báo trong tin chốt đơn của hệ thống
const isDelivery = (s) =>
  (/ngày(?!\p{L})/iu.test(s) && /giao|ship|nhận|gửi|tới|đến/iu.test(s) && !/đổi|trả|hoàn/iu.test(s)) || /để ý (điện thoại|đt|máy)/iu.test(s);
const CLOSE_RE = /(?:(?:dạ|vậy|thế)[ ,]+(?:vâng[ ,]+)?)?(?<!\p{L})(?:bên em|em|shop|mình)\s+(?:xin\s+)?lên\s+đơn(?!\p{L})/iu;
const DONE_RE = /len don [a-z0-9 ]{0,30}?(roi|xong)\b|\bda len don|\b(sdt|dia chi|so dien thoai)\b|\d{9,}/;

function stripDelivery(tail) {
  return tail
    .split(/(?<=[,;])\s*/)
    .map((c) => {
      if (!isDelivery(c)) return c;
      if (!/lên\s+đơn/iu.test(c)) return "";
      return c.replace(/[\s,]*(?:(?:và|rồi)\s+)?(?:(?:đơn hàng|đơn|hàng)\s+)?(?:(?:sẽ|được)\s+)?(?:giao|ship)(?:\s+hàng)?[^,;.!?]*?ngày/iu, "");
    })
    .filter(Boolean)
    .join(" ")
    .replace(/[\s,;:.!–-]+$/u, "");
}

const asQuestion = (s) => {
  if (s.endsWith("?")) return s;
  const x = s.replace(/\s+ạ$/iu, "");
  return /(?<!\p{L})(nha|nhé|nhe)(\s+(chị|anh|mình))?$/iu.test(x) ? `${x}?` : `${x} nha?`;
};

/**
 * AI đã viết sẵn câu "em lên đơn ... cho chị nha, giao trong 3-4 ngày" (câu khẳng định) trong khi khách CHƯA đồng ý giá trị vừa tư vấn
 * → biến chính câu đó thành câu hỏi, tách xuống đoạn riêng, KHÔNG chèn thêm câu "Vậy em lên đơn..." thứ hai (lỗi 15/12/2026).
 * @returns {string[]|null} danh sách tin mới, hoặc null nếu AI không viết câu lên đơn (dùng câu xin chốt như cũ)
 */
export function askWithinMessages(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    // vị trí chẵn = câu, vị trí lẻ = dấu cách/xuống dòng gốc (giữ nguyên để không làm dính các đoạn khác)
    const pieces = String(messages[i] || "").trim().split(/(\s*\n+\s*|(?<=[.!?…])\s+)/);
    for (let k = pieces.length - 1; k >= 0; k -= 2) {
      const m = CLOSE_RE.exec(pieces[k]);
      if (!m) continue;
      const tail = pieces[k].slice(m.index);
      if (DONE_RE.test(plain(tail))) return null;
      const head = pieces[k].slice(0, m.index).replace(/[\s,;:–-]+$/u, "");
      // "cho em xin địa chỉ để em lên đơn", "khi nào ... em lên đơn" → không phải câu chốt, giữ nguyên
      if (/(?<!\p{L})(để|khi|nếu)$/iu.test(head) || /\bxin (?!len don)|\b(sdt|dia chi|so dien thoai)\b/.test(plain(pieces[k]))) return null;
      const core = stripDelivery(tail);
      if (!/lên\s+đơn/iu.test(core)) return null;
      let out = "";
      for (let j = 0; j < pieces.length; j += 2) {
        if (j !== k && isDelivery(pieces[j])) continue;
        const unit = j !== k ? pieces[j] : [head, asQuestion(core)].filter(Boolean).join("\n\n");
        const sep = j === k || j - 2 === k ? "\n\n" : pieces[j - 1];
        out += out ? sep + unit : unit;
      }
      return messages
        .map((x, j) => (j === i ? out : unitsOf(x).every(isDelivery) ? "" : x))
        .filter(Boolean);
    }
  }
  return null;
}

/**
 * @returns {string|null} câu xin chốt, hoặc null nếu không cần thêm
 */
export function buildAdviceConfirm({ status, messages = [], haveContact = false, kh = "chị", tu = "em", neutral = false, recentBotTexts = [] } = {}) {
  if (!haveContact) return null; // chưa đủ SĐT/địa chỉ → AI vẫn xin bình thường
  const list = status?.list || [];
  const open = list.filter((x) => x.state !== "chosen");
  if (!open.length) return null; // đã chọn đủ → đường ghép đơn bình thường lo
  if (open.some((x) => x.state !== "measured")) return null; // còn thiếu màu/size... → để AI hỏi, không chen vào
  if ((messages || []).some((m) => /\?/.test(String(m)))) return null; // AI đã có câu hỏi rồi
  const text = (messages || []).join(" ");
  const parts = [];
  const picked = [];
  for (const x of open) {
    const vals = matchValues(x.attr, text);
    if (vals.length !== 1) return null; // AI chưa nói rõ đúng 1 giá trị → không đoán
    picked.push(plain(vals[0]));
    const nm = String(x.attr.name || "").toLowerCase();
    parts.push(/^size$/i.test(nm) ? `size ${vals[0]}` : `${nm} ${vals[0]}`);
  }
  const what = parts.join(" và ");
  const pw = plain(what);
  // Đã hỏi chốt đúng giá trị này gần đây rồi → không lặp
  if ((recentBotTexts || []).some((t) => /len don/.test(plain(t)) && plain(t).includes(pw))) return null;
  const askedAlready = (t) =>
    unitsOf(t).some((s) => s.endsWith("?") && /len don/.test(plain(s)) && picked.every((v) => ` ${plain(s)} `.includes(` ${v} `)));
  if ((recentBotTexts || []).some(askedAlready)) return null;
  return neutral ? `Shop lên đơn ${what} luôn nhé?` : `Vậy ${tu} lên đơn ${what} cho ${kh} nha?`;
}
