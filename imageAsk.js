// lib/imageAsk.js — khách xin xem BẢNG MÀU / ẢNH mà bot lỡ chặn, và câu "em gửi ảnh..." hứa suông.
//
// Lỗi 25/11/2026: khách nhắn "Gửi bản màu" (gõ thiếu chữ g của "bảng màu"). AI hiểu đúng và đặt send_catalog = true, nhưng bộ chặn
// ảnh của hệ thống không nhận "bản màu" là xin xem ảnh nên CHẶN, và vẫn để nguyên câu "Dạ em gửi chị xem bảng màu..." → khách thấy
// bot hứa mà không có ảnh, chủ shop phải gửi tay.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.

const plainKey = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Lỗi 22/12/2026: khách hỏi "Shop có bảng size không?" → bot nhắn "có bảng size chị nha, shop gửi chị xem trước ạ" nhưng KHÔNG gửi ảnh
// (luật chặn ảnh chỉ nhận "xem bảng size", "xin ảnh bảng size"), chủ shop phải gửi tay.
// Lưu ý của chủ shop: "Khách hỏi có những size nào hoặc hỏi xem bảng size thì gửi ảnh bảng size".
const SIZE_CHART_ASK = /\b(?:bang|bnag|ban)\s*(?:size|sz|sai|siz|szie|kich\s*(?:co|thuoc)|so\s*do|chon\s*size)\b|\bsize\s*chart\b|\b(?:co|gom|chia)\s*(?:nhung|may|cac|nhieu)\s*(?:size|sz|co)\b|\b(?:co|gom)\s*size\s*(?:nao|gi)\b|\bcho\s*(?:minh|chi|em|toi)?\s*xem\s*(?:cac\s*)?size\b/;
// Lỗi 26/12/2026: "lấy size XL theo như bảng size e cho phía trên" là NHẮC LẠI để đặt hàng, không phải xin ảnh.
const SIZE_CHART_REF = /\b(?:theo|nhu|dua vao|can cu)\b(?: [a-z0-9]+){0,3} (?:bang|bnag|ban) (?:size|sz|siz|szie|so do)\b|\b(?:bang|bnag|ban) (?:size|sz|siz|szie|so do)\b(?: [a-z0-9]+){0,5} (?:o tren|phia tren|ben tren|luc nay|hoi nay|roi)\b/;
// Nhắc lại nhưng vẫn xin gửi ("gửi lại bảng size ở trên", "cho c xem...") thì vẫn gửi.
const SIZE_CHART_AGAIN = /\bgui lai\b|\bxin\b|\bcho (?:(?:c|chi|minh|toi|em|e) )?xem\b|^(?:(?:e|em|shop) )?gui\b|\b(?:chua|khong) (?:thay|co|nhan)\b/;
export const asksSizeChart = (text) => {
  const p = plainKey(text);
  return SIZE_CHART_ASK.test(p) && (!SIZE_CHART_REF.test(p) || SIZE_CHART_AGAIN.test(p));
};

/** Mã ảnh (S1, R2...) mà chủ shop đặt tên là bảng size trong kho ảnh sản phẩm. */
export function sizeChartCodes(product) {
  const labels = product?.imageLabels || {};
  const all = [
    ...(product?.sampleImages || []).map((url, i) => ({ code: `S${i + 1}`, url })),
    ...(product?.realImages || []).map((url, i) => ({ code: `R${i + 1}`, url })),
  ];
  return all
    .filter((x) => /\b(?:bang\s*(?:size|sz|sai|kich\s*(?:co|thuoc)|so\s*do|chon\s*size)|size\s*chart)\b/.test(plainKey(labels[x.url] || "")))
    .map((x) => x.code);
}

/**
 * AI đã nhận ra khách xin xem ảnh các màu/mẫu (send_catalog = true) VÀ chính tin khách có nhắc màu/mẫu kèm chữ gửi/xem/xin/cho
 * → tin AI quyết định, đừng chặn chỉ vì khách gõ sai chính tả. Tin đang đưa SĐT/địa chỉ (chốt đơn) thì không áp dụng.
 */
export function catalogAskByAi({ sendCatalog, text, hasPhone = false } = {}) {
  if (sendCatalog !== true || hasPhone) return false;
  const t = plainKey(text);
  if (!t) return false;
  return /\b(mau|mau sac|mau ma|ban mau|bang mau)\b/.test(t) && /\b(gui|xem|xin|cho|show|dua)\b/.test(t);
}

// Câu hứa gửi ảnh / bảng màu: "em gửi chị xem bảng màu", "em gửi ảnh nha", "xem hình bên dưới"
const IMAGE_PROMISE = /(gửi|gui)[^,.!?\n]{0,40}(ảnh|hình|anh|hinh|bảng màu|bang mau|bản màu|ban mau|mẫu màu|mau mau)|xem (ảnh|hình|anh|hinh|bảng màu|bang mau|bản màu|ban mau)/i;

/**
 * Bot KHÔNG gửi ảnh lượt này (bị chặn) mà tin trả lời có câu hứa gửi ảnh → bỏ các câu hứa đó, giữ phần còn lại.
 * @returns {{ messages: string[], dropped: string[] }} dropped rỗng = không có câu hứa nào
 */
export function dropImagePromises(messages) {
  const dropped = [];
  const out = (messages || [])
    .map((m) => {
      const kept = String(m || "")
        .split(/(?<=[,;.!?])\s*/)
        .filter((c) => {
          if (!c.trim()) return false;
          if (IMAGE_PROMISE.test(c)) {
            dropped.push(c.trim());
            return false;
          }
          return true;
        });
      let s = kept.join(" ").trim().replace(/[,;]\s*$/, "");
      if (s && !/[.!?]$/.test(s)) s += /ạ$/i.test(s) ? "." : " ạ.";
      return s;
    })
    .filter(Boolean);
  return { messages: out, dropped };
}


// =====================================================================================================================
// KHÁCH CÓ THẬT SỰ XIN XEM ẢNH KHÔNG?  (lỗi 30/11/2026)
// Khách nhắn "Màu kem HÌNH NHƯ ngả vàng hả bạn" (= có vẻ ngả vàng, hỏi về MÀU) → bộ chặn cũ bỏ dấu rồi thấy chữ "hinh" / "xem" / "anh"
// → tưởng khách xin xem hình → mở chốt, bot gửi cả loạt ảnh dù khách không xin.
// Luật mới: chỉ tính là xin ảnh khi có chữ ẢNH / HÌNH thật sự (không phải "hình như", "hình thức"...), video/clip/feedback,
// "cho xem", "xem hàng/màu/mẫu/thử...". Chữ "xem" trơn ("để chị xem lại") và "anh" = anh/chị thì KHÔNG tính.
// =====================================================================================================================

// Sau chữ "hình" mà là các từ này thì KHÔNG phải ảnh: hình như (= có vẻ), hình thức, hình dáng, hình tròn...
// "thuc" chỉ bị loại khi KHÔNG phải "thuc te": "hình thức thanh toán" không phải ảnh, còn "hình thực tế" = ảnh thật (bỏ dấu thì thức/thực giống nhau)
const NOT_PHOTO_AFTER_HINH = "(?:nhu|dang|dong|tron|vuong|tam giac|tuong|hop|thai|thuc(?! te))";

/** Tin có nhắc tới "ảnh / hình" theo nghĩa bức ảnh (không tính "hình như", "hình thức"...; "anh chị" không tính). */
export function hasPhotoNoun(text) {
  const raw = String(text || "").toLowerCase().normalize("NFC");
  if (!raw.trim()) return false;
  // "ảnh" có dấu hỏi → chắc chắn là ảnh (khác với "anh" = anh/chị)
  if (/(?<![\p{L}])ảnh(?![\p{L}])/u.test(raw)) return true;
  const p = plainKey(raw);
  // "hình" / "hinh": ảnh, trừ "hình như / hình thức / hình dáng..."
  if (new RegExp(`\\bhinh\\b(?! ${NOT_PHOTO_AFTER_HINH}\\b)`).test(p)) return true;
  // Gõ không dấu "anh": chỉ tính khi đi kèm chữ rõ ràng là xin ảnh (gui anh di, anh mau, anh that...), còn "anh chi", "anh em" thì không
  if (/(?<![\p{L}])anh(?![\p{L}])/u.test(raw)) {
    if (/\banh \d{2,3} ?cm\b/.test(p)) return true; // "anh 75cm" (xin ảnh váy dài 75cm)
    if (/\banh (?:mau|that|thuc te|thuc|khach|feedback|nguoi mau|mac|chup|san pham|nay|do|cua|len|chi tiet|dep|goc|video|clip)\b/.test(p)) return true;
    if (/\b(?:gui|xin|xem|them|co|chup|cho xem) (?:(?:lai|them|nua|vai) )*anh(?= (?:di|nhe|nha|voi|dau|nua|luon|duoc|dc|ko|khong|k|thu|xem)\b|$)/.test(p)) return true;
  }
  return false;
}

/**
 * Khách có XIN XEM ảnh / video / hàng thật không (chữ trong tin khách).
 * true: "gửi ảnh", "cho xem hình", "ảnh thật", "xem hàng", "xem màu", "xem thử", "có video không", "feedback"
 * false: "màu kem hình như ngả vàng", "hình như váy mỏng", "để chị xem lại", "anh chị ơi", "hình thức thanh toán"
 */
export function customerAsksPhoto(text) {
  const p = plainKey(text);
  if (!p) return false;
  if (hasPhotoNoun(text)) return true;
  if (/\b(video|clip|feedback|review)\b/.test(p)) return true;
  // "cho xem", "cho chị xem", "cho mình xem thử"
  if (/\bcho (?:[a-z]+ ){0,2}xem\b/.test(p)) return true;
  // "xem hàng / xem màu / xem mẫu / xem thử / xem thực tế..." (có đối tượng đi kèm)
  if (/\bxem (?:(?:them|lai|qua|nhung|cac|het|tat ca|cai|chiec) )*(?:hang|mau|do|vay|ao|quan|san pham|chi tiet|kieu|thuc te|vai|chat lieu|bang|thu|mac (?:len|thu|that|thuc te))\b/.test(p)) return true;
  // "xem đi shop", "xem được không", "xem với"
  if (/\bxem (?:di|voi|nao|phat|duoc|dc)\b/.test(p)) return true;
  return false;
}

// =====================================================================================================================
// CHỌN ẢNH THEO MÀU (lỗi 30/11/2026)
// Khách hỏi về MỘT màu (vd "kem") mà AI chỉ ghi "gửi ảnh sản phẩm" không nói mã ảnh → code cũ gửi mặc định 2 ảnh mẫu đầu + 2 ảnh thực tế đầu
// (ra cả ảnh màu trắng). Luật mới: tên ảnh (do chủ shop đặt trong cài đặt sản phẩm) khớp màu khách nhắc → chỉ gửi đúng những ảnh đó.
// =====================================================================================================================

/**
 * items: [{ label }] (label = tên ảnh chủ shop đặt, vd "Kem", "Trắng", "Đỏ đô"). text: chữ khách vừa nhắn.
 * Trả về các item có tên khớp nguyên cụm trong tin khách. Không có tên nào khớp → mảng rỗng (nơi gọi giữ cách chọn cũ).
 * Không tính ảnh tên "size / bảng ..." (bảng size, bảng màu...). Tên ảnh gồm nhiều màu ("Trắng + Kem") chỉ khớp khi khách nhắc đủ các màu đó.
 */
export function pickImagesByColorName(items, text) {
  const key = ` ${plainKey(text)} `;
  if (key.trim() === "") return [];
  return (items || []).filter((x) => {
    const k = plainKey(x?.label);
    if (k.length < 2 || /size|bang|tong hop|catalog/.test(k)) return false;
    return key.includes(` ${k} `);
  });
}


// =====================================================================================================================
// NHỚ MÀU KHÁCH ĐANG HỎI + PHÂN BIỆT "XEM 1 MÀU" / "XEM TẤT CẢ"   — lỗi 05/12/2026
// (1) Khách hỏi chung "Xem màu?" mà bot gửi 1 ảnh mặc định (ảnh mẫu đầu tiên, ra màu Kem) thay vì ảnh TỔNG HỢP các màu.
// (2) Khách đang hỏi riêng một màu ("màu đen có không") rồi nhắn "xem màu / cho xem" → hiểu là xem màu đó, lấy ảnh đúng màu trong kho ảnh sản phẩm.
// =====================================================================================================================

// Khách đòi xem NHIỀU / TẤT CẢ màu (các màu, những màu, mấy màu, tất cả, gửi hết, bảng màu, màu nào, màu khác, còn màu...)
const ALL_COLORS_RE = /\b(?:cac|nhung|may|bao nhieu|moi|tat ca|toan bo|het) (?:mau|kieu|loai|mau ma|mau sac)\b|\b(?:mau|kieu|loai) (?:nao|gi|khac|con lai|nua)\b|\b(?:bang|ban) mau\b|\b(?:tat ca|toan bo|het)\b|\bcon (?:mau|kieu)\b/;

/** Tin khách đòi xem TẤT CẢ / nhiều màu (→ gửi ảnh tổng hợp), không phải xem riêng 1 màu đang nói. */
export function asksAllColors(text) {
  return ALL_COLORS_RE.test(plainKey(text));
}

/**
 * Màu khách ĐANG HỎI RIÊNG gần đây: duyệt các tin khách trước đó (mới nhất trước, tối đa `limit` tin).
 * Gặp tin đòi xem tất cả màu → dừng (đang nói chung, không nhớ màu nào). Gặp tin nhắc tên màu trùng tên ảnh trong kho → trả các ảnh đó.
 * items: [{ label, ... }] (ảnh trong kho ảnh sản phẩm). recentCustomerTexts: tin khách CŨ (không gồm tin lượt này), mới nhất trước.
 */
export function rememberedColorItems(items, recentCustomerTexts, { limit = 5 } = {}) {
  for (const t of (recentCustomerTexts || []).slice(0, limit)) {
    if (asksAllColors(t)) return [];
    const hit = pickImagesByColorName(items, t);
    if (hit.length) return hit;
  }
  return [];
}

/**
 * Mức dấu hiệu khách XIN ẢNH trong tin: "none" | "weak" | "strong".
 *  - strong: có lời xin rõ ràng ("gửi ảnh", "cho xem hình", "ảnh thật", "xem hàng", "xem màu", "có video không", "feedback"...)
 *  - weak: chỉ có chữ ảnh/hình đứng trơ trọi, không kèm lời xin (vd "màu kem hình ngả vàng") → cần AI đồng ý (lib/intentLabel.js photoGate)
 *  - none: không có dấu hiệu
 */
export function photoAskLevel(text) {
  // Khách nhờ gửi riêng/gửi lại một màu/mẫu mà không viết chữ ảnh ("e gửi riêng 2 váy trắng đen chị xem lại nhé") → dấu hiệu YẾU: cần AI ghi nhãn xin_anh
  if (!customerAsksPhoto(text)) return impliedPhotoRequest(text) ? "weak" : "none";
  const p = plainKey(text);
  if (/\b(video|clip|feedback|review)\b/.test(p)) return "strong";
  if (/\bcho (?:[a-z]+ ){0,2}xem\b/.test(p)) return "strong";
  if (/\bxem (?:(?:them|lai|qua|nhung|cac|het|tat ca|cai|chiec) )*(?:hang|mau|do|vay|ao|quan|san pham|chi tiet|kieu|thuc te|vai|chat lieu|bang|thu)\b/.test(p)) return "strong";
  if (/\bxem (?:di|voi|nao|phat|duoc|dc)\b/.test(p)) return "strong";
  // động từ xin/gửi/xem + (ảnh|hình): "gửi ảnh", "có hình không", "xin thêm ảnh", "chụp hình"
  if (/\b(?:gui|xin|cho|co|xem|them|chup|show|send|can|muon|doi)\b(?: [a-z0-9]+){0,2} (?:anh|hinh)\b/.test(p)) return "strong";
  // (ảnh|hình) + thật / thực tế / khách mặc / mẫu...
  if (/\b(?:anh|hinh)(?: [a-z0-9]+){0,2} (?:that|thuc te|khach|mau|feedback|mac|len nguoi)\b/.test(p)) return "strong";
  // (ảnh|hình) + đi / nhé / với / đâu / không...
  if (/\b(?:anh|hinh) (?:di|nhe|nha|voi|dau|luon|duoc|dc|ko|khong|k|nua)\b/.test(p)) return "strong";
  return "weak";
}

// =====================================================================================================================
// KHÁCH NHỜ SHOP "GỬI RIÊNG / GỬI LẠI" MỘT MÀU, MẪU (không viết chữ ảnh)   — lỗi 01/12/2026
// Khách: "E gửi riêng 2 váy trắng đen chị xem lại nhé" = nhờ shop gửi (ảnh) váy trắng và váy đen để chị xem lại.
// Bộ nhận "hẹn để sau" cũ thấy "xem lại nhé" → coi là khách hẹn xem sau → bot đáp "chị cứ thong thả xem" và KHÔNG gửi ảnh.
// ---------------------------------------------------------------------------------------------------------------------

/** Khách đang NHỜ shop gửi / cho xem cái gì đó ("e gửi riêng...", "gửi lại mẫu đen", "cho chị xem..."), không phải khách tự hẹn. */
export function asksShopToSend(text) {
  const p = plainKey(text);
  if (!p) return false;
  if (/(?:^| )gui (?:rieng|lai|them|giup|ho|mau|vay|ao|quan|do|anh|hinh|\d+|hai|ba|bon|cac|may|nhung|tat ca|het|cho (?:chi|anh|minh|toi|em|e))(?: |$)/.test(p)) return true;
  if (/(?:^| )cho (?:[a-z]+ ){0,2}xem(?: |$)/.test(p)) return true;
  if (/(?:^| )gui (?:cho )?(?:chi|anh|minh|toi) (?:xem|coi)(?: |$)/.test(p)) return true; // "gửi chị xem", "gửi mình xem"
  return false;
}

// Có nhắc tới sản phẩm / màu cụ thể (để biết "gửi riêng 2 váy trắng đen" là gửi ảnh sản phẩm chứ không phải gửi hàng/đơn)
const PRODUCT_OR_COLOR_RE = /(?:^| )(?:vay|ao|quan|do|set|bo|mau|kieu|cai|chiec|trang|den|do do|xanh|vang|kem|hong|tim|nau|xam|be|cam|nau|ghi|bat|chen|dia)(?: |$)/;

/** Khách nhờ shop gửi một sản phẩm/màu cụ thể (ngầm hiểu là gửi ảnh) — không tính "gửi hàng / gửi đơn / gửi SĐT". */
export function impliedPhotoRequest(text) {
  const p = plainKey(text);
  if (!p || !asksShopToSend(text)) return false;
  if (/\b(hang|don|sdt|so dien thoai|dia chi|tien|ship|thanh toan|chuyen khoan|ma don)\b/.test(p)) return false;
  return PRODUCT_OR_COLOR_RE.test(p);
}


// =====================================================================================================================
// CHỐT CHẶN "KHÁCH KHÔNG XIN ẢNH"  — lỗi 04/12/2026
// Khách đã được chủ shop nhắn tay trước đó chỉ hỏi "Tôi muốn mua 1 váy !" / "Giá sản phẩm?" → bot vẫn gửi 4 ảnh (2 ảnh mẫu + 2 ảnh thật).
// Nguyên nhân: điều kiện cũ có thêm "!adminHandled" (chủ shop từng nhắn tay) nên chốt chặn tắt hẳn cho mọi khách đã được chủ shop nhắn.
// Luật mới KHÔNG phụ thuộc chủ shop đã nhắn tay hay chưa.
// =====================================================================================================================

/**
 * Tin lượt này có phải KHÔNG xin ảnh (→ chặn gửi ảnh) không.
 *  - photoWord: khách xin ảnh rõ ràng (photoGate đã cho phép)
 *  - catalogQuestion: khách hỏi chung "có mấy màu / mẫu nào"
 *  - catalogByAi: AI nhận ra khách xin bảng màu
 *  - hasCustomerImages / customerAsksAboutImage: khách tự gửi ảnh cho bot VÀ có hỏi về ảnh đó
 * Chủ shop đã nhắn tay hay chưa KHÔNG được tính ở đây.
 */
export function imagesUnasked({ photoWord = false, catalogQuestion = false, catalogByAi = false, hasCustomerImages = false, customerAsksAboutImage = false } = {}) {
  return !photoWord && !catalogQuestion && !catalogByAi && (!hasCustomerImages || !customerAsksAboutImage);
}
