// lib/phoneCheck.js — MỘT bộ kiểm tra số điện thoại dùng chung cho cả bot.
//
// Lỗi 04/12/2026: khách gửi SĐT chỉ có 9 số ("DT 096526378") mà bot vẫn nhận, ghi vào hồ sơ và gửi bảng
// "Em lên đơn ạ: ... SĐT 096526378". Nguyên nhân: nhiều chỗ đọc SĐT, mỗi chỗ kiểm tra một kiểu; chỗ lọt là hàm kiểm tra thông tin
// AI tự ghi (verifyCustomerInfo) chỉ đòi "từ 9 số trở lên".
//
// Luật chung ở đây:
//  - SĐT hợp lệ = 10 số bắt đầu 03/05/07/08/09 (nhận cả +84xxxxxxxxx / 84xxxxxxxxx), hoặc số bàn 02x đủ 11 số.
//  - Khách gõ nhầm chữ o/O thay số 0 ("o965 263 789") vẫn tính là số 0 (chỉ đổi trong đoạn trông như SĐT, KHÔNG đổi chữ thường trong câu).
//  - Khách gửi SĐT thiếu số / dư số / sai → phoneProblem() báo để bot xin lại, không ghi nhận, không báo đơn.
//
// File chỉ chứa luật thuần (không gọi mạng/CSDL) nên test riêng được.

const PHONE_JS = /(?<![0-9])(?:0|\+?84)[\s.-]?(?:[35789](?:[\s.-]?[0-9]){8}|2(?:[\s.-]?[0-9]){9})(?![0-9])/;

// Đoạn trông như số: chữ số hoặc chữ o/O, có thể cách nhau 1 dấu cách / chấm / gạch ngang
const O_TOKEN_RE = /(?<![0-9])\+?[0-9oO](?:[ .\-]?[0-9oO])+/g;

/**
 * Đổi chữ o/O khách gõ nhầm thành số 0, CHỈ trong đoạn trông như số điện thoại:
 * có ít nhất 6 chữ số thật, đọc ra bắt đầu bằng 0 hoặc 84, và chữ o không dính liền với chữ cái khác.
 * Chữ o trong câu bình thường ("không", "cho", "Hà Nội") không bị đụng tới.
 */
export function fixPhoneO(text) {
  const s = String(text ?? "");
  return s.replace(O_TOKEN_RE, (match, offset) => {
    let core = match;
    let tail = "";
    // "0965263789ok": chữ o cuối dính với chữ cái sau nó là chữ trong từ, không phải số
    while (/[oO]$/.test(core) && /\p{L}/u.test(s[offset + core.length] || "")) {
      tail = core.slice(-1) + tail;
      core = core.slice(0, -1);
    }
    if (!/[oO]/.test(core)) return match;
    const first = core.replace(/^\+/, "")[0];
    if (/[oO]/.test(first) && /\p{L}/u.test(s[offset - 1] || "")) return match; // "too", "foo" — o đứng đầu nhưng dính chữ cái trước
    if ((core.match(/[0-9]/g) || []).length < 6) return match;
    const canon = core.replace(/[oO]/g, "0");
    const digits = canon.replace(/\D/g, "");
    if (!(digits.startsWith("0") || digits.startsWith("84"))) return match;
    return canon + tail;
  });
}

/** Tìm SĐT hợp lệ trong đoạn chữ. Trả về dạng 0xxxxxxxxx (số bàn: 02xxxxxxxxx) hoặc null. */
export function extractVnPhone(text) {
  const m = fixPhoneO(text).match(PHONE_JS);
  if (!m) return null;
  const raw = m[0].replace(/[\s.-]/g, "");
  if (raw.startsWith("+84")) return "0" + raw.slice(3);
  if (raw.startsWith("84")) return "0" + raw.slice(2);
  return raw;
}

/** SĐT (chuỗi AI/người ghi) có đúng dạng không? Trả về dạng chuẩn 0xxxxxxxxx hoặc "" nếu sai. */
export function cleanVnPhone(value) {
  const v = String(value ?? "").trim();
  if (!v) return "";
  return extractVnPhone(v) || "";
}

// Chữ báo "đây là số điện thoại" đứng ngay trước dãy số
const LABEL_RE = /(?<![\p{L}])(?:sđt|sdt|đt|dt|điện thoại|dien thoai|số đt|so dt|số máy|so may|zalo|phone|tel|lh|liên hệ|lien he)\s*[:\-–]?\s*$/iu;
const DIGIT_TOKEN_RE = /(?<![0-9])\+?[0-9](?:[ .\-]?[0-9]){4,}(?![0-9])/g;

/**
 * Khách vừa gửi thứ GIỐNG số điện thoại nhưng sai (thiếu / dư số) mà không có SĐT hợp lệ nào trong các tin vừa nhắn?
 *  texts: các tin khách vừa nhắn (lượt này)
 *  botAskedContact: tin shop gần nhất vừa xin SĐT/địa chỉ (chỉ khi đó mới đoán dãy 9 số không có số 0 đầu là SĐT thiếu)
 * @returns {{kind: "thieu1"|"thieu"|"du"|"sai", digits: string} | null}
 *   thieu1 = thiếu đúng 1 số (9 số) · thieu = thiếu nhiều số · du = dư 1 số (11 số) · sai = dãy số có chữ "SĐT/DT" đứng trước nhưng sai dạng
 */
export function phoneProblem(texts, { botAskedContact = false } = {}) {
  const list = (texts || []).map((t) => String(t ?? "")).filter((t) => t.trim());
  if (!list.length) return null;
  if (list.some((t) => extractVnPhone(t))) return null; // có SĐT đúng rồi thì không phải xin lại
  for (const t of list) {
    const fixed = fixPhoneO(t);
    for (const m of fixed.matchAll(DIGIT_TOKEN_RE)) {
      const digits = m[0].replace(/\D/g, "");
      const before = fixed.slice(Math.max(0, m.index - 30), m.index);
      const labeled = LABEL_RE.test(before);
      const n = digits.length;
      const mobileHead = /^0[35789]/.test(digits);
      if (labeled) {
        if (n === 9 && digits[0] === "0") return { kind: "thieu1", digits };
        if (n < 9) return { kind: "thieu", digits };
        if (n === 11 && mobileHead) return { kind: "du", digits };
        return { kind: "sai", digits };
      }
      if (n === 9 && mobileHead) return { kind: "thieu1", digits };
      if (n === 11 && mobileHead) return { kind: "du", digits };
      if (botAskedContact) {
        if (n === 9 && /^[35789]/.test(digits)) return { kind: "thieu1", digits }; // thiếu số 0 đầu
        // (không đoán dãy 8 số không có chữ "SĐT" đứng trước: dễ nhầm với ngày tháng như 05-12-2026)
      }
    }
  }
  return null;
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const WHAT = {
  thieu1: "đang thiếu mất 1 số",
  thieu: "đang bị thiếu số",
  du: "đang dư mất 1 số",
  sai: "đang chưa đúng",
};

/** Câu xin khách gửi lại SĐT đúng. repeat = bot đã xin lại 1 lần rồi (đổi cách nói). neutral = sản phẩm cấm xưng hô anh/chị. */
export function invalidPhoneAsk({ kind = "sai", kh = "mình", tu = "em", neutral = false, repeat = false } = {}) {
  const what = WHAT[kind] || WHAT.sai;
  if (neutral) {
    return repeat
      ? "Số điện thoại vừa gửi vẫn chưa đúng ạ. Shop xin kiểm tra lại rồi gửi số đúng giúp shop nha."
      : `Số điện thoại vừa gửi ${what} ạ. Shop xin lại số điện thoại đúng nha.`;
  }
  if (repeat) {
    return `Dạ số điện thoại ${kh} vừa gửi vẫn chưa đúng ạ. ${cap(kh)} kiểm tra lại giúp ${tu} rồi gửi lại số đúng nha.`;
  }
  if (kh === "mình") return `Dạ số điện thoại mình gửi ${what} ạ. Mình cho ${tu} xin lại số điện thoại đúng nha.`;
  return `${cap(kh)} ơi, số điện thoại ${kh} gửi ${what} ạ. ${cap(kh)} cho ${tu} xin lại số điện thoại đúng nha.`;
}

/** Tin của bot có phải câu xin lại SĐT sai/thiếu số (do hàm trên tạo) không — để lần sau đổi cách nói. */
export function isBadPhoneAsk(text) {
  return /số điện thoại[^.!?\n]{0,30}(thiếu|dư|chưa đúng|vẫn chưa đúng)/i.test(String(text ?? ""));
}
