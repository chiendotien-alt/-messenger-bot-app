// Lỗi 29/12/2026: khách hỏi "Shop có bảng size không ạ?" → bộ chặn ảnh không thấy chữ "ảnh/hình/xem" nên chặn,
// bot vẫn nhắn "em gửi bảng size" mà không kèm ảnh. File này nhận ra lời xin bảng size và chọn đúng ảnh đặt tên "bảng size".
const plain = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

const TABLE = "bang (?:chon )?(?:size|sai|sz|so do|kich thuoc|kich co)";

export function asksSizeChart(text) {
  // "mặc BẰNG size M" không phải "bảng size"
  const p = plain(String(text || "").normalize("NFC").replace(/(?<!\p{L})bằng(?!\p{L})/giu, " "));
  if (!new RegExp(`\\b${TABLE}\\b`).test(p)) return false;
  if (/\b(?:khong can|khoi|dung) (?:phai )?(?:gui )?(?:cai )?bang\b/.test(p)) return false;
  if (new RegExp(`\\b(?:gui|xin|show|send)\\b.*\\b${TABLE}\\b`).test(p)) return true;
  // "theo bảng size thì...", "xem bảng size rồi" = đang nói về bảng đã có, không phải xin
  if (new RegExp(`\\b(?:theo|nhu|trong|tren) (?:cai )?${TABLE}\\b|\\b${TABLE}(?: [a-z]+){0,2} (?:roi|r)\\b`).test(p)) return false;
  if (new RegExp(`\\b(?:xem|co|cho|can|dua)\\b.*\\b${TABLE}\\b`).test(p)) return true;
  if (new RegExp(`\\b${TABLE}\\b.*\\b(?:khong|ko|k|hong|dau|di|nhe|nha|voi|shop|nao)\\b`).test(p)) return true;
  return p.split(" ").length <= 4; // nhắn cụt "bảng size"
}

/** Ảnh bảng size của sản phẩm (theo TÊN ảnh chủ shop đặt). Không có → null. */
export function sizeChartImage(product) {
  const labels = product?.imageLabels || {};
  const urls = [...(product?.sampleImages || []), ...(product?.realImages || [])];
  const url = urls.find((u) => /\bbang (?:chon )?(?:size|so do|kich thuoc|kich co)\b|\bsize chart\b|^size$/.test(plain(labels[u])));
  return url ? { url, label: labels[url] } : null;
}

/** Không có ảnh bảng size → bỏ câu hứa "em gửi bảng size". */
export function dropSizeChartPromise(messages) {
  const PROMISE = /(gửi|gui|xem)[^,.!?\n]{0,40}(bảng size|bang size|bảng số đo)/i;
  return (messages || [])
    .map((m) => {
      if (!PROMISE.test(String(m))) return m;
      return String(m).split(/(?<=[,;.!?])\s*/).filter((c) => !PROMISE.test(c)).join(" ").trim().replace(/[,;]\s*$/, "");
    })
    .filter(Boolean);
}
