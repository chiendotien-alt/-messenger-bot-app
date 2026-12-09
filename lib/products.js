// lib/products.js
// Nguồn dữ liệu sản phẩm cho chatbot — lưu trong Vercel Blob (file JSON)
// để trang /admin có thể thêm/sửa/xóa mà không cần đụng vào code.

import { list } from "@vercel/blob";
import { getSql } from "./db";
import { productAttributes, attributeTableForPrompt } from "./attributes";
import { productShipFee } from "./priceLadder";
import { hasPhotoNoun } from "./imageAsk";

const BLOB_PATH = "products.json";

// Sản phẩm giờ lưu trong Neon Postgres (nhanh, ghi xong là đọc thấy ngay).
// Dữ liệu cũ trong Vercel Blob được tự chuyển sang 1 lần duy nhất.
let tableReady = null;

async function ensureReady() {
  if (!tableReady) {
    tableReady = prepare().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

async function readOldBlob() {
  const { blobs } = await list({ prefix: BLOB_PATH });
  const file = blobs.find((b) => b.pathname === BLOB_PATH);
  if (!file) return [];
  const res = await fetch(`${file.url}?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Không đọc được products.json cũ");
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function prepare() {
  const sql = await getSql();
  await sql`CREATE TABLE IF NOT EXISTS products (
    seq BIGSERIAL,
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;
  const flag = await sql`SELECT 1 FROM settings WHERE key = 'products_migrated'`;
  if (flag.length) return sql;
  try {
    const old = await readOldBlob();
    for (const p of old) {
      if (!p?.id) continue;
      await sql`INSERT INTO products (id, data) VALUES (${String(p.id)}, ${JSON.stringify(p)}::jsonb)
                ON CONFLICT (id) DO NOTHING`;
    }
    await sql`INSERT INTO settings (key, value) VALUES ('products_migrated', 'true'::jsonb)
              ON CONFLICT (key) DO NOTHING`;
  } catch (err) {
    console.error("Chưa chuyển được sản phẩm cũ từ Blob (sẽ thử lại lần sau):", err);
  }
  return sql;
}

/** Lấy danh sách sản phẩm hiện tại. */
export async function getProducts() {
  try {
    await ensureReady();
    const sql = await getSql();
    const rows = await sql`SELECT data FROM products ORDER BY seq`;
    return rows.map((r) => r.data);
  } catch (err) {
    console.error("Lỗi đọc sản phẩm:", err);
    return [];
  }
}

/** Thêm sản phẩm mới, trả về id. Lỗi thì throw để giao diện báo cho người dùng. */
export async function addProduct(product) {
  await ensureReady();
  const sql = await getSql();
  const id = Date.now().toString() + Math.floor(Math.random() * 100).toString();
  const data = { ...product, id };
  await sql`INSERT INTO products (id, data) VALUES (${id}, ${JSON.stringify(data)}::jsonb)`;
  return id;
}

/** Sửa 1 sản phẩm. Trả về false nếu không tìm thấy. */
export async function updateProduct(product) {
  await ensureReady();
  const sql = await getSql();
  const rows = await sql`UPDATE products SET data = ${JSON.stringify(product)}::jsonb, updated_at = now()
                         WHERE id = ${String(product.id)} RETURNING id`;
  return rows.length > 0;
}

/** Xóa 1 sản phẩm. */
export async function deleteProduct(id) {
  await ensureReady();
  const sql = await getSql();
  await sql`DELETE FROM products WHERE id = ${String(id)}`;
}

/**
 * Ảnh gửi kèm câu mở đầu = những ảnh chủ shop đã TICK trong cài đặt sản phẩm (theo thứ tự tick).
 * Sản phẩm cũ chưa từng tick (chưa có openingImages) → giữ cách cũ: gửi các ảnh mẫu.
 */
export function openingImageList(p, max = 10) {
  const all = [...(p?.sampleImages || []), ...(p?.realImages || [])];
  const list = Array.isArray(p?.openingImages)
    ? p.openingImages.filter((u) => all.includes(u))
    : p?.sampleImages || [];
  return list.slice(0, max);
}

/** Ảnh TỔNG HỢP tất cả mẫu mã/màu (chủ shop chọn trong cài đặt sản phẩm) — gửi khi khách hỏi "có mấy màu", "có mẫu nào"... */
export function catalogImageList(p, max = 5) {
  return (Array.isArray(p?.catalogImages) ? p.catalogImages : []).filter(Boolean).slice(0, max);
}

/** Khách đang hỏi CHUNG về các màu/mẫu (không phải hỏi 1 màu cụ thể): "có mấy màu", "màu nào", "có những mẫu nào", "xin mẫu"... */
// Tên màu thường gặp (đã bỏ dấu) — dùng để phân biệt "gửi màu kem" (chọn 1 màu) với "gửi màu" (xin bảng màu)
const SPECIFIC_COLOR_RE = "(?:trang|den|kem|vang|xanh|hong|do|cam|tim|nau|ghi|xam|bac|nude|reu)\\b";
export function isCatalogQuestion(text) {
  const t = normKey(text);
  if (!t) return false;
  // Khách xin TƯ VẤN màu hợp với bản thân ("53 tuổi mặc màu nào", "màu nào hợp với da ngăm") → chỉ tư vấn bằng chữ, KHÔNG phải xin xem ảnh các màu
  const adviceAsk = /\b(mac|hop|phu hop|tuoi|nen mac|nen lay|nen chon)\b/.test(t);
  return (
    /\b(may|bao nhieu|nhung|cac|tat ca|toan bo) (mau|kieu|loai|mau ma|mau sac)\b/.test(t) ||
    (!adviceAsk && /\b(mau|kieu|loai) (nao|gi|ma|sac)\b/.test(t)) ||
    // Lỗi 08/12/2026: khách trả lời "chọn được màu nào chưa" bằng "Gửi màu kem ạ" (= chốt kem) mà bot gửi ảnh tổng hợp tất cả màu.
    // "gửi / xem / xin màu" + TÊN 1 MÀU CỤ THỂ không phải xin bảng màu; "gửi màu" trơn, "gửi màu cho mình xem" vẫn là xin bảng màu.
    /\b(bang mau|mau ma|mau sac|catalog|catalogue)\b/.test(t) ||
    new RegExp(`\\b(?:xem|xin|gui) mau\\b(?!\\s+${SPECIFIC_COLOR_RE})`).test(t) ||
    // khách gõ thiếu/ngược chữ: "bản màu", "bảng mầu"... (lỗi 25/11/2026: "Gửi bản màu" bị chặn ảnh)
    /\b(ban|bnag|bagn) (mau|mau sac|mau ma)\b/.test(t)
  );
}

/** Các Page mà sản phẩm áp dụng. Rỗng = dùng chung cho mọi Page. (Vẫn đọc được dữ liệu cũ chỉ có pageId.) */
export function productPageIds(p) {
  if (Array.isArray(p?.pageIds)) return p.pageIds.map(String).filter(Boolean);
  return p?.pageId ? [String(p.pageId)] : [];
}

/**
 * Lọc sản phẩm theo Fanpage.
 *  - Sản phẩm có chọn Page (1 hoặc nhiều) → chỉ dùng cho đúng các Page đó.
 *  - Sản phẩm không chọn Page nào (dữ liệu cũ / "Tất cả Page") → dùng chung cho mọi Page.
 */
export function filterProductsForPage(products, pageId) {
  const pid = pageId ? String(pageId) : "";
  return (products || []).filter((p) => {
    const ids = productPageIds(p);
    return ids.length === 0 || ids.includes(pid);
  });
}

/** Bỏ dấu, chữ thường, gọn khoảng trắng — để so khớp tiếng Việt không phân biệt dấu. */
export const norm = (t) =>
  String(t || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();

/** Như norm nhưng bỏ luôn dấu câu/emoji — để so câu hỏi sẵn không bị lệch vì "?" hay emoji. */
export const normKey = (t) => norm(t).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Các câu hỏi quảng cáo soạn sẵn của 1 sản phẩm (mỗi dòng 1 câu). */
function triggerList(p) {
  return String(p.triggerQuestions || "")
    .split(/\n+/)
    .map(normKey)
    .filter((x) => x.length >= 4);
}

/**
 * Đoán khách đang hỏi sản phẩm nào từ nội dung tin nhắn.
 *  - exact=true : tin khớp đúng 1 câu hỏi quảng cáo soạn sẵn của sản phẩm (khách bấm câu hỏi có sẵn)
 *  - exact=false: tin có nhắc tên sản phẩm (hoặc chứa nguyên câu hỏi soạn sẵn)
 * Không khớp sản phẩm nào → null.
 */
export function matchProduct(text, products) {
  const t = normKey(text);
  if (!t || !products?.length) return null;

  for (const p of products) {
    if (triggerList(p).includes(t)) return { product: p, exact: true };
  }

  let best = null;
  for (const p of products) {
    const names = [normKey(p.name), ...triggerList(p).filter((x) => x.length >= 8 && t.includes(x))];
    for (const n of names) {
      if (n.length < 3) continue;
      if (` ${t} `.includes(` ${n} `) && (!best || n.length > best.len)) best = { product: p, len: n.length };
    }
  }
  return best ? { product: best.product, exact: false } : null;
}

function describeImages(urls, prefix, labels) {
  if (!urls?.length) return "không có";
  return urls
    .map((u, i) => `${prefix}${i + 1} ${labels[u] ? `"${labels[u]}"` : "(chưa đặt tên)"}`)
    .join("; ");
}

/**
 * Gói danh sách sản phẩm thành đoạn text để nhét vào system prompt.
 * Mỗi sản phẩm có id; mỗi ảnh có mã (S = ảnh mẫu, R = ảnh thực tế) và tên do chủ shop đặt,
 * để bot chọn đúng ảnh khi khách hỏi một mẫu/màu cụ thể.
 */
export function formatProductsForPrompt(products) {
  if (!products.length) {
    return "Hiện shop chưa cập nhật sản phẩm nào trong hệ thống.";
  }
  return products
    .map((p, i) => {
      const labels = p.imageLabels || {};
      return (
        `${i + 1}. [id: ${p.id}] ${p.name} — Tình trạng: ${p.stock || "Còn hàng"}\n` +
        `   Nội dung: ${p.description || "(chưa có)"}\n` +
        ((p.notes || "").trim() ? `   LƯU Ý CỦA CHỦ SHOP về sản phẩm này (bắt buộc tuân theo): ${p.notes.trim()}\n` : "") +
        (productShipFee(p) > 0
          ? `   PHÍ SHIP: ${productShipFee(p).toLocaleString("vi-VN")}đ mỗi đơn (KHÔNG miễn phí ship). Khi báo tổng tiền cho khách phải cộng phí ship này vào và nói rõ "đã gồm ship".\n`
          : "") +
        attributeTableForPrompt(p) +
        `   Ảnh mẫu: ${describeImages(p.sampleImages, "S", labels)}\n` +
        `   Ảnh thực tế: ${describeImages(p.realImages, "R", labels)}\n` +
        ((p.modelInfo || "").trim() ? `   NGƯỜI MẪU trong ảnh thực tế (dữ liệu thật của shop): ${p.modelInfo.trim()}\n` : "") +
        `   Ảnh tổng hợp tất cả mẫu mã/màu: ${catalogImageList(p).length ? "CÓ" : "không"}\n` +
        `   Câu mở đầu quảng cáo soạn sẵn: ${(p.openingScript || "").trim() ? "CÓ" : "không"}`
      );
    })
    .join("\n\n");
}

/**
 * Sản phẩm này có tính SIZE THEO NGƯỜI (cần chiều cao + cân nặng) không? Quần áo/giày... → có. Đồ vật (chậu, vòi nước...) → không: "size" là kích thước/loại/ren.
 * Nhận biết bằng TÊN sản phẩm (váy, áo, quần...) hoặc nội dung có bảng size ghi cả "chiều cao" lẫn "cân nặng". KHÔNG dựa vào chữ "kg"/"cao" lẻ (vòi nước cũng có "chịu 5kg", "cao 30cm").
 */
const APPAREL_NAME_RE = /(?<![\p{L}])(váy|đầm|áo|quần|giày|dép|sandal|bikini|monokini|jumpsuit|bodysuit|legging|khoác|yếm|pijama|pyjama|vest|sơ mi|đồ ngủ|đồ bộ|đồ lót|nội y|set đồ)(?![\p{L}])/iu;
export function isBodySizedProduct(p) {
  if (!p) return false;
  // Sản phẩm đã cài BẢNG THUỘC TÍNH → theo bảng, không đoán theo tên: chỉ khi có mục "cách chọn" ghi cả chiều cao lẫn cân nặng mới hỏi cặp này
  const attrs = productAttributes(p);
  if (attrs.length) return attrs.some((a) => a.kind === "pair");
  if (APPAREL_NAME_RE.test(String(p.name || ""))) return true;
  const text = norm([p.description, p.notes, p.openingScript].filter(Boolean).join("\n"));
  // Bảng size theo người: có chữ "chiều cao" + "cân nặng" VÀ số đo cỡ người (1m55, 150cm... và 40-60kg), không nhầm "cân nặng 1.2kg", "chiều cao vòi 35cm"
  const humanHeight = /\b1\s?m\s?[3-9]\d?\b|\b1[3-9]\d\s?cm\b/.test(text);
  const humanWeight = /(?<![\d.,])(3\d|[4-9]\d|1[0-2]\d)\s?(?:-|den|toi)?\s?(?:\d{2,3}\s?)?(?:kg|ky|can)\b/.test(text);
  return /chieu cao/.test(text) && /can nang/.test(text) && humanHeight && humanWeight;
}

/** Sản phẩm mặc lên người (váy, áo, quần...): khách nói "ảnh mẫu" thường là ảnh NGƯỜI MẪU MẶC, không phải ảnh màu sản phẩm. */
export function isApparelProduct(p) {
  if (!p) return false;
  return APPAREL_NAME_RE.test(String(p.name || "")) || isBodySizedProduct(p);
}

/**
 * Khách xin xem ảnh NGƯỜI MẪU MẶC. Trả về:
 *  - "explicit": nói rõ ("ảnh người mẫu", "bạn mẫu mặc", "ảnh mặc thử", "ảnh lên người"...)
 *  - "bare": chỉ nói "ảnh mẫu" / "hình mẫu" (nhập nhằng: có khách muốn xem ảnh sản phẩm) → nơi gọi tự xét thêm ngữ cảnh
 *  - false: không phải.
 * Xét trên chữ CÓ DẤU vì "mẫu" (người mẫu) và "màu" (màu sắc) bỏ dấu giống hệt nhau. Không tính "mẫu mã" (hỏi chung các mẫu).
 */
export function isModelPhotoQuestion(text) {
  const t = String(text || "").toLowerCase().normalize("NFC");
  if (!t) return false;
  if (/mẫu\s+mã/u.test(t)) return false;
  if (
    /(ảnh|hình)\s+(người|bạn)\s+mẫu/u.test(t) ||
    /(người|bạn)\s+mẫu\s+(mặc|mang|diện)/u.test(t) ||
    /(ảnh|hình)\s+(mặc|mang|lên người)/u.test(t) ||
    /(mặc thử|lên người)\s+(ảnh|hình)/u.test(t) ||
    // Khách xin "hình thật / ảnh thật / ảnh thực tế / ảnh khách mặc / ảnh feedback" = xin ảnh THỰC TẾ (không phải ảnh mẫu các màu)
    /(?<![\p{L}])(ảnh|hình)\s+(thật|thực tế|thực|feedback|review)(?![\p{L}])/u.test(t) ||
    /(?<![\p{L}])(ảnh|hình)\s+khách\s+(mặc|hàng|chụp|gửi)(?![\p{L}])/u.test(t) ||
    /(?<![\p{L}])(hinh|anh)\s+(that|thuc te)(?![\p{L}])/u.test(t)
  )
    return "explicit";
  if (/(ảnh|hình)\s+mẫu(?![\p{L}])/u.test(t)) return "bare";
  return false;
}

/**
 * Khách xin xem ẢNH của 1 độ dài/kích thước cụ thể: "Ảnh 75cm", "ảnh váy dài 75cm", "75cm có ảnh không".
 * Trả về chuỗi như "75cm" (rỗng nếu không phải). Khách nói chiều cao của mình ("ảnh em cao 145cm") thì không tính.
 */
export function lengthPhotoAsk(text) {
  const raw = String(text || "").toLowerCase().normalize("NFC");
  if (!hasPhotoNoun(raw)) return ""; // "hình như dài 75cm" (= có vẻ) không phải xin ảnh — lib/imageAsk.js
  if (/(chiều cao|(?<![\p{L}])cao(?![\p{L}])|nặng|(?<![\p{L}])kg(?![\p{L}]))/u.test(raw)) return "";
  const m = raw.match(/(?<![\d.,m])(\d{2,3})\s?cm(?![\p{L}\d])/u);
  return m ? `${m[1]}cm` : "";
}

const COLOR_WORD_RE = /(?:màu|mầu)\s*\p{L}+|(?<![\p{L}])(?:trắng|kem|đen|hồng|xanh|vàng|đỏ|cam|tím|nâu|xám)(?![\p{L}])/iu;
/** Khách đang nhắc 1 màu / 1 mẫu cụ thể (vd "ảnh mẫu màu đen", "ảnh mẫu váy kem") → xin ảnh theo màu, không phải ảnh người mẫu. */
export function mentionsSpecificColor(text, p) {
  const raw = String(text || "").toLowerCase().normalize("NFC");
  if (COLOR_WORD_RE.test(raw)) return true;
  const key = " " + normKey(text) + " ";
  return Object.values(p?.imageLabels || {}).some((label) => {
    const k = normKey(label);
    return k.length >= 2 && !/size|bang/.test(k) && key.includes(" " + k + " ");
  });
}
