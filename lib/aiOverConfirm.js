// Lỗi 05/12/2026 (lớp bảo vệ thứ 2): khách viết "Chọn 01 chân váy màu đen" → luật đọc chữ thấy một con số lạ ("01") ngoài danh sách chiều dài
// và HỎI LẠI khách "1cm bên em chưa có...", trong khi AI đã hiểu đúng (khách chốt mua 1 váy màu đen) và ghi đúng order_items.
// Quy tắc: AI đã ghi MỘT giá trị hợp lệ cho mục đó (đã được hệ thống kiểm: có trong danh sách, khách/shop từng nhắc) và con số luật thấy
// KHÔNG giống chiều dài thật (nhỏ hơn nửa giá trị nhỏ nhất, vd 1cm khi ngắn nhất 75cm) và khách KHÔNG ghi "cm" / chữ "dài" → tin AI, không hỏi lại.
// Khách ghi rõ "70cm", "dài 70", hoặc số trông giống chiều dài thật (70, 80, 100...) → vẫn hỏi lại như cũ (không tự chọn số gần nhất thay khách).

const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

/**
 * item: một phần tử của confirmItems(status) ({ attr, pending })
 * attrs: danh sách thuộc tính sản phẩm; reading: kết quả readOrder (có reading.ai.items)
 * customerText: các tin khách của lượt này gộp lại
 * Trả về giá trị AI đã ghi (nhãn trong danh sách) nếu được tin AI, ngược lại null.
 */
export function aiOverridesConfirm({ item, attrs, reading, customerText }) {
  if (!item || !item.attr || item.pending?.kind === "bodyChange") return null;
  const idx = (attrs || []).findIndex((a) => a.name === item.attr.name);
  if (idx < 0) return null;
  const ai = reading?.ai;
  if (!ai || !ai.ok || !Array.isArray(ai.items) || !ai.items.length) return null;
  const vals = [...new Set(ai.items.map((it) => it.values?.[idx]).filter(Boolean))];
  if (vals.length !== 1 || !item.attr.values.includes(vals[0])) return null;
  const t = norm(customerText);
  if (/\d\s?(?:cm|cn)(?![a-z])/.test(t) || /(?<![a-z])dai(?![a-z])/.test(t)) return null; // khách nói rõ là chiều dài → luôn hỏi lại
  const raw = parseInt(String(item.pending?.raw || "").replace(/\D/g, ""), 10);
  const nums = item.attr.values.map((v) => parseInt(v, 10)).filter(Number.isFinite);
  if (!Number.isFinite(raw) || !nums.length) return null;
  if (raw >= Math.min(...nums) * 0.5) return null; // số trông giống chiều dài thật → vẫn hỏi lại
  return vals[0];
}
