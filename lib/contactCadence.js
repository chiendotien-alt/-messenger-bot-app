// lib/contactCadence.js — XIN SĐT / ĐỊA CHỈ CÒN THIẾU THEO NHỊP, không spam và không để khách bị bỏ quên.
//
// Chủ shop muốn (28/11/2026):
//  - Khách đã đưa địa chỉ (chưa có SĐT) hoặc ngược lại: bot xin phần còn thiếu ĐÚNG 1 LẦN. Sau đó khách hỏi tiếp / lo lắng / phân vân / đổi size
//    thì bot CHỈ tư vấn, không kèm câu xin lại (việc xin lại do tin nhắn bồi lo khi khách im lặng).
//  - Nhưng khách cứ nhắn qua lại mà không bao giờ đưa nốt thì cũng không để mãi: sau khoảng 4 lần bot trả lời kể từ lần xin gần nhất,
//    bot thêm đúng 1 câu xin phần còn thiếu (không chờ tin bồi), viết ngắn và đổi cách nói, rồi đếm lại từ đầu.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.
import { askedTopics } from "./replyDedupe";

/** Sau bao nhiêu lần bot trả lời (kể từ lần xin gần nhất) thì tự xin lại phần còn thiếu. 0 = tắt. Đặt biến môi trường CONTACT_ASK_EVERY để đổi. */
export function contactAskEvery() {
  const n = parseInt(process.env.CONTACT_ASK_EVERY ?? "4", 10);
  return Number.isFinite(n) && n >= 0 ? n : 4;
}

const isContactAsk = (text) => {
  const t = askedTopics(String(text || ""));
  return t.has("so dien thoai") || t.has("dia chi");
};

/**
 * Bot đã trả lời bao nhiêu lượt kể từ lần xin SĐT/địa chỉ gần nhất?
 * rows: [{ from, text }] cũ → mới, KHÔNG gồm tin khách của lượt đang xử lý. Mỗi cụm tin khách liên tiếp có bot đáp lại = 1 lượt.
 * Trả -1 nếu bot chưa từng xin SĐT/địa chỉ (khi đó luật bình thường lo việc hỏi lần đầu).
 */
export function repliesSinceContactAsk(rows) {
  const list = (rows || []).filter((m) => m && String(m.text || "").trim());
  let lastAsk = -1;
  list.forEach((m, i) => {
    if (m.from !== "customer" && isContactAsk(m.text)) lastAsk = i;
  });
  if (lastAsk < 0) return -1;
  let turns = 0;
  let inCustomer = false;
  let answered = false;
  for (const m of list.slice(lastAsk + 1)) {
    if (m.from === "customer") {
      if (!inCustomer) {
        inCustomer = true;
        answered = false;
      }
    } else {
      if (inCustomer && !answered) {
        turns++;
        answered = true;
      }
      inCustomer = false;
    }
  }
  return turns;
}

/** Đến lượt bot tự xin lại chưa? (lượt đang xử lý là lượt thứ repliesSince + 1) */
export function contactAskDue(rows, every = contactAskEvery()) {
  if (!(every > 0)) return false;
  const n = repliesSinceContactAsk(rows);
  return n >= 0 && n + 1 >= every;
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Câu xin phần còn thiếu, ngắn, đổi cách nói so với các tin bot gần đây (avoid).
 * @returns {string} "" nếu không thiếu gì
 */
export function cadenceContactAsk({ havePhone, haveAddress, kh = "mình", tu = "em", neutral = false, avoid = [] } = {}) {
  if (havePhone && haveAddress) return "";
  const what = !havePhone && !haveAddress ? "both" : !havePhone ? "phone" : "address";
  const label = what === "both" ? "số điện thoại và địa chỉ nhận hàng" : what === "phone" ? "số điện thoại" : "địa chỉ nhận hàng";
  const variants = neutral
    ? [`Mình cho shop xin ${label} để lên đơn nha?`, `Shop xin ${label} của mình để lên đơn luôn nhé?`, `Mình gửi shop ${label} để shop lên đơn giúp mình nha?`]
    : [
        `${cap(kh)} cho ${tu} xin ${label} để ${tu} lên đơn nha?`,
        `${cap(tu)} xin ${label} của ${kh} để lên đơn luôn nhé?`,
        `${cap(kh)} gửi ${tu} ${label} để ${tu} lên đơn giúp ${kh} nha?`,
      ];
  const recent = (avoid || []).map((t) => String(t || "").toLowerCase());
  const fresh = variants.find((v) => !recent.some((r) => r.includes(v.toLowerCase().replace(/[?.!]+$/, ""))));
  return fresh || variants[0];
}
