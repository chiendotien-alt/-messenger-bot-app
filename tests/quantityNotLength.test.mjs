import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, offeredOutOfList } from "../lib/attributes.js";

// Lỗi 05/12/2026: khách viết "Chọn 01 chân váy màu đen" → "01" bị đọc là chiều dài 1cm → bot hỏi lại "1cm bên em chưa có, lấy 75cm nha?"
const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Đen, Kem, Trắng, Hồng", how: "" },
    { name: "Size", values: "S, M, L, XL", how: "theo chiều cao cân nặng" },
    { name: "Chiều dài", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
};
const attrs = productAttributes(product);
const lenAttr = attrs[2];
const C = (text) => ({ from: "customer", text });
const B = (text) => ({ from: "bot", text });
const by = (st, n) => st.list.find((x) => x.attr.name === n);

test("Số lượng 01/02/03 sau chữ chọn/lấy/cho KHÔNG bị đọc là chiều dài", () => {
  for (const t of ["Chọn 01 chân váy màu đen.", "Lấy 01 váy đen", "Cho 02 cái", "Chọn 03 chân váy", "Lấy 05 cái đen", "chọn 01", "Mua 01 váy"]) {
    assert.equal(offeredOutOfList(lenAttr, t), null, t);
  }
});
test("Số đứng ngay trước cái/chiếc/váy/bộ/đôi là số lượng", () => {
  for (const t of ["Lấy 10 cái", "Chọn 20 chiếc váy", "Cho chị 12 váy đen"]) {
    assert.equal(offeredOutOfList(lenAttr, t), null, t);
  }
});
test("Khách nói chiều dài thật ngoài danh sách vẫn được hỏi lại như cũ", () => {
  assert.deepEqual(offeredOutOfList(lenAttr, "dài 70cm"), { raw: "70cm", suggested: "75cm" });
  assert.deepEqual(offeredOutOfList(lenAttr, "lấy dài 100cm"), { raw: "100cm", suggested: "92cm" });
  assert.deepEqual(offeredOutOfList(lenAttr, "lấy 70cm"), { raw: "70cm", suggested: "75cm" });
  assert.deepEqual(offeredOutOfList(lenAttr, "chọn 88"), { raw: "88cm", suggested: "85cm" });
});
test("Đúng cuộc chat lỗi: đã chọn dài 85cm, khách 'Chọn 01 chân váy màu đen' → chỉ ghi màu Đen, không hỏi lại chiều dài", () => {
  const hist = [
    C("Cao 1,54m, nặng 54kg, size ?"),
    B("Dạ chị cao 1m54 thì mặc chân váy dài 85cm và size L là vừa đẹp ạ."),
    B("Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha."),
    C("Giảm giá xuống 170k nhé?"),
    B("Dạ vâng ạ, em đồng ý để giá 170k cho chị nha."),
    C("Nếu ko đen đậm, ko mềm mại và ko vừa trả lại ko mất síp nhé."),
    B("Dạ vâng, bên em miễn phí hoàn toàn, chị không mất tiền ship gì hết ạ."),
  ];
  for (const t of ["Chọn 01 chân váy màu đen.", "Chọn 02 chân váy màu đen."]) {
    const s = attributeStatus(attrs, hist, [t], "");
    assert.deepEqual(by(s, "Màu").picked, ["Đen"], t);
    assert.notEqual(by(s, "Chiều dài").state, "confirm", t);
  }
});
