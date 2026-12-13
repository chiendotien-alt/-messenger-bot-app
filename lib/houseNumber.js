// lib/houseNumber.js — nhận diện SỐ NHÀ trong tin địa chỉ của khách ("7/2c", "sn 85", "hẻm 2c", "92 đường Hòa Bình").
// Không import gì → dùng chung được cho lib/attributes.js (đọc màu/size/chiều dài) và lib/contactScrub.js (đọc số lượng/giá/chiều cao).
// Số nhà KHÔNG BAO GIỜ là số lượng, chiều dài, size hay giá.

const WORDS = "sn|số\\s*nhà|so\\s*nha|số|hẻm|hem|ngõ|ngo|ngách|ngach|lô|tổ|khu|khóm|khom|ấp|thôn|thon|xóm|xom|kp|tdp";
const NUM = "\\d+[\\p{L}]?(?:\\s?[\\/\\-]\\s?\\d+[\\p{L}]?)*"; // 85, 12a, 7/2c, 190/11, 45-3c

// "sn 85", "hẻm 2c", "số 5/3" — chữ chỉ số nhà + số
export const HOUSE_WORD_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WORDS})\\s*\\.?\\s*${NUM}(?![\\p{N}])`, "giu");
// "7/2c", "190/11", "12/3c", "45-3c" — số nối bằng / hoặc -
export const SLASH_CHAIN_RE = /(?<![\p{L}\p{N}])\d+[\p{L}]?(?:\s?[\/\-]\s?\d+[\p{L}]?)+(?![\p{N}])/gu;
// số nhà đứng cuối đoạn, sát chữ mở đầu địa chỉ ("... 92" trong "92 đường Hòa Bình")
export const HOUSE_TAIL_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${WORDS})\\s*\\.?\\s*)?${NUM}\\s*$`, "iu");

/** Bỏ số nhà ghi kèm chữ / dấu gạch chéo ở bất kỳ chỗ nào. */
export function stripHouseNumbers(text) {
  return String(text ?? "").replace(HOUSE_WORD_RE, " ").replace(SLASH_CHAIN_RE, " ").replace(/[ \t]{2,}/g, " ").trim();
}

/** Bỏ số nhà đứng ngay cuối đoạn (đoạn này vừa bị cắt trước chữ "đường/phường/thôn..."). */
export function stripTrailingHouseNo(text) {
  return String(text ?? "").replace(HOUSE_TAIL_RE, " ");
}
