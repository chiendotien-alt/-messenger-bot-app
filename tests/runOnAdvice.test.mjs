// Lỗi 04/12/2026 — (1) bot viết liền "…dài 75cm là vừa đẹp ạ Chị cho em xin SĐT…nha?" làm mất tư vấn chiều dài → kẹt "measured", không lên đơn
//                  (2) bảng đơn thiếu màu + chiều dài vì sumDetail tính từ bản tin khách gốc (sai chính tả), trước khi AI dịch lại.
import test from "node:test";
import assert from "node:assert/strict";
import { productAttributes, attributeStatus, summaryDetail, attributesComplete } from "../lib/attributes.js";

const product = {
  name: "Chân váy 3 tầng",
  attributes: [
    { name: "Màu", values: "Đen, Trắng, Hồng, Xanh, Vàng, Đỏ, Kem", how: "" },
    { name: "Size", values: "S, M, L, XL, 2XL", how: "theo cân nặng" },
    { name: "Chiều dài váy", values: "75cm, 85cm, 92cm", how: "theo chiều cao" },
  ],
};
const attrs = productAttributes(product);
const by = (st, n) => st.list.find((x) => x.attr.name === n);

test("tư vấn chiều dài dính liền câu xin SĐT (không có dấu chấm) vẫn được ghi nhận", () => {
  const hist = [
    { from: "bot", text: "Chị chọn được chân váy màu nào chưa ạ" },
    { from: "customer", text: "cho chị 1 cái màu trắng chị 52kg mặc size gì là vừa chị cao 1m48 thôi" },
    { from: "bot", text: "dạ chị nặng 52kg thì mình mặc size M ạ" },
    { from: "bot", text: "dạ chị cao 1m48 thì chân váy dài 75cm là vừa đẹp ạ Chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha?" },
    { from: "customer", text: "hàng phải đẹp chuẩn chị mới nhận nha" },
    { from: "bot", text: "Dạ chị yên tâm, được kiểm tra hàng trước khi thanh toán ạ." },
  ];
  const st = attributeStatus(attrs, hist, ["Đội 15 xã iA Dom đức cơ gia Lai 0978861544"], "");
  assert.equal(by(st, "Chiều dài váy").state, "chosen");
  assert.deepEqual(by(st, "Chiều dài váy").picked, ["75cm"]);
  assert.equal(attributesComplete(st), true);
  assert.deepEqual(summaryDetail(st, 1).specs, ["size M", "dài 75cm"]);
});

test("câu hỏi thật (shop hỏi chiều cao) vẫn KHÔNG bị coi là tư vấn", () => {
  const hist = [
    { from: "bot", text: "Dạ chị cho em xin chiều cao để em chọn chiều dài 75cm hay 85cm nha?" },
  ];
  const st = attributeStatus(attrs, hist, ["chị 1m48"], "");
  assert.notEqual(by(st, "Chiều dài váy").state, "chosen");
});

test("bản đọc gốc (sai chính tả) thiếu màu/dài, bản đã dịch lại đủ 3 mục → summaryDetail phải lấy từ bản đủ", () => {
  const hist = [
    { from: "bot", text: "dạ vâng, bên em hoàn toàn miễn phí ship, váy size 2XL vừa với 70kg nên chị yên tâm nha" },
    { from: "bot", text: "Dạ 165k là giá thấp nhất em làm được cho chị rồi ạ." },
  ];
  const orig = "Vậy ban 1 vay 165 k màu đen dài 75 cm nặng 70 kg về 221 Nguyễn Huệ _ Phường 5 _ 0868932707";
  const norm = "Vậy bán 1 váy 165k màu đen dài 75cm nặng 70kg về 221 Nguyễn Huệ, Phường 5, 0868932707";
  const before = summaryDetail(attributeStatus(attrs, hist, [orig], ""), 1);
  const after = summaryDetail(attributeStatus(attrs, hist, [norm], ""), 1);
  assert.deepEqual(after.specs, ["size 2XL", "dài 75cm"]);
  assert.deepEqual(after.colors.map((c) => c.name), ["Đen"]);
  assert.ok(before.specs.length < after.specs.length || before.colors.length < after.colors.length); // chứng minh bản gốc thiếu → phải tính lại sau khi dịch
});
