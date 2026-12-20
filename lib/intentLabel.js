// lib/intentLabel.js — NHÃN Ý KHÁCH do AI ghi (trường "y_khach") + cách ghép với luật của hệ thống.
//
// Vì sao có file này (30/11/2026): các lỗi "gửi ảnh khi khách chỉ hỏi màu", "khách từ chối mà vẫn hỏi thêm / nhắn bồi" đều do luật so chữ
// (thấy chữ "hình" → tưởng xin ảnh; không có "không còn quan tâm" trong danh sách → tưởng khách im lặng). Mỗi lần khách gõ kiểu mới là luật sai.
// AI thì hiểu câu chữ tự nhiên ("hình như ngả vàng" = hỏi về màu). Nên AI phải ghi 1 NHÃN cố định cho ý của tin khách mới nhất
// và hệ thống dùng nhãn đó để ĐỐI CHIẾU với luật. Nguyên tắc: hai bên không đồng ý với nhau → chọn cách IM LẶNG / AN TOÀN hơn
// (trả lời bằng chữ, không gửi ảnh, không hỏi thêm, không nhắn bồi). Không có nhãn (AI lỗi / model dự phòng quên ghi) → chạy như cũ, chỉ theo luật.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.

const plain = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Nhãn hợp lệ: xin_anh | tu_choi | do_du | doi_tu_van | khac. Giá trị lạ / không có → null (coi như AI không ghi nhãn). */
export function normalizeIntent(v) {
  const t = plain(v);
  if (!t) return null;
  if (t === "xin anh" || t === "xem anh") return "xin_anh";
  if (t === "tu choi" || t === "khong mua") return "tu_choi";
  if (t === "do du" || t === "can nhac" || t === "phan van") return "do_du";
  if (t === "doi tu van" || t === "doi size") return "doi_tu_van";
  if (t === "khac") return "khac";
  return null;
}

/**
 * Nhãn của AI cho thấy khách KHÔNG phản đối lời tư vấn size / chiều dài / màu của shop (hỏi chuyện khác, nói chuyện kiểm hàng, trả hàng, xin xem ảnh...).
 * Khi đó, lời từ chối "mềm" mà luật so chữ thấy (vd "nếu ko đúng là mình gửi lại") phải NHƯỜNG cho AI — không làm mất size / chiều dài đã tư vấn
 * (lỗi 20/12/2026). Nhãn "doi_tu_van" / "tu_choi" / "do_du" hoặc không có nhãn (AI lỗi, model dự phòng quên ghi) → giữ cách cũ, chỉ theo luật.
 */
export function aiKeepsAdvice(label) {
  return label === "khac" || label === "xin_anh";
}

/**
 * Cổng gửi ảnh. level = mức dấu hiệu xin ảnh trong chữ khách (photoAskLevel ở lib/imageAsk.js: "none" | "weak" | "strong").
 *  - none  → không gửi.
 *  - strong (khách nói rõ "gửi ảnh", "cho xem", video, feedback...) → gửi (nhãn AI không chặn: khách đã nói rõ).
 *  - weak  (chỉ có chữ ảnh/hình trơ trọi, không kèm lời xin) → chỉ gửi khi AI KHÔNG ghi nhãn, hoặc AI ghi "xin_anh". AI ghi nhãn khác → không gửi.
 * @returns {{ allow: boolean, vetoedByAi: boolean }}
 */
export function photoGate({ level, aiIntent } = {}) {
  if (level === "strong") return { allow: true, vetoedByAi: false };
  if (level === "weak") {
    const vetoed = !!aiIntent && aiIntent !== "xin_anh";
    return { allow: !vetoed, vetoedByAi: vetoed };
  }
  return { allow: false, vetoedByAi: false };
}

/**
 * Ghép nhãn AI với kết quả luật (analyzeHesitation).
 *  - AI ghi "tu_choi" mà luật chưa thấy → coi là từ chối (không hỏi thêm, không bồi). Đây là hướng IM LẶNG.
 *  - AI ghi "do_du" mà luật chưa thấy khách đang cân nhắc → coi là cân nhắc (không xin SĐT/địa chỉ, không ép chốt).
 *  - Còn lại giữ nguyên kết quả của luật.
 * @returns {{ hesitating: boolean, kind: string|null, quote: string, by?: "ai" }}
 */
export function mergeIntent(aiIntent, ruleH) {
  const rule = ruleH || { hesitating: false, kind: null, quote: "" };
  if (aiIntent === "tu_choi" && rule.kind !== "decline") {
    return { hesitating: true, kind: "decline", quote: rule.quote || "(AI nhận ra khách không còn quan tâm)", by: "ai" };
  }
  if (aiIntent === "do_du" && !rule.hesitating) {
    return { hesitating: true, kind: "defer", quote: "(AI nhận ra khách đang cân nhắc)", by: "ai" };
  }
  return rule;
}

// Câu có tính chất XIN / HỎI thêm thông tin — không được nằm trong lời đáp cho khách đã từ chối
const ASK_RE = /[?？]|(?:^|[^\p{L}])(?:xin|cho em|cho shop|cho mình|gửi em|gửi shop|cung cấp|chiều cao|cân nặng|số điện thoại|sđt|địa chỉ|màu nào|size nào|chọn)(?![\p{L}])/iu;

/**
 * Khách đã từ chối và CHỈ AI nhận ra (luật chưa thấy): giữ lại đúng 1 tin AI đã viết nếu tin đó không hỏi / xin gì thêm; không có tin nào như vậy → "".
 */
export function goodbyeFromAi(messages) {
  for (const m of messages || []) {
    const t = String(m || "").trim();
    if (t && !ASK_RE.test(t)) return t;
  }
  return "";
}

/** Nhãn đã lưu ({ label, at }) còn hiệu lực không: chỉ khi nó được ghi SAU tin khách cuối cùng (khách nhắn thêm thì nhãn cũ bỏ). */
export function intentIfFresh(saved, lastCustomerAtMs) {
  const label = normalizeIntent(saved?.label);
  const at = Number(saved?.at) || 0;
  if (!label || !at) return null;
  if (Number(lastCustomerAtMs) > at) return null;
  return label;
}
