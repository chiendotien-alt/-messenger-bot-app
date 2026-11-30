import test from "node:test";
import assert from "node:assert/strict";
import { purchaseIntent } from "../lib/purchaseIntent.js";
import { consultationQuestion } from "../lib/customerDecision.js";
import { latestOrderQty } from "../lib/orderFacts.js";
import { dropLaterBuy } from "../lib/laterBuy.js";
import { customerWantsLaterRecently } from "../lib/laterStop.js";
import { attributeStatus, productAttributes } from "../lib/attributes.js";
const C = text => ({from:"customer",text});
const B = text => ({from:"bot",text});

test("Điều kiện độ vừa chưa chốt số lượng, màu hay đơn", () => {
  const attrs = productAttributes({attributes:[{name:"Màu", values:"Đen, Trắng"}]});
  for (const t of ["Nếu vừa thì chị lấy hai cái", "Nếu vừa, chị lấy hai cái màu đen"]) {
    assert.equal(dropLaterBuy(t),"");
    assert.equal(purchaseIntent([C(t)]),false);
    assert.equal(latestOrderQty([C(t)]),null);
    assert.notEqual(attributeStatus(attrs,[C(t)]).list[0].state,"chosen");
  }
  assert.equal(purchaseIntent([C("Chị lấy một váy trắng, nếu vừa thì chị lấy thêm hai cái")]), true);
});
test("Hẹn đo hoặc tính lại: tạm dừng và cho phép khách chủ động quay lại", () => {
  for (const pause of ["À thôi, để mai chị tính","Khoan gửi em nhé, chị xem thêm đã","Để chị đo cái váy ở nhà rồi nhắn lại nha"]) {
    const history=[C("Chị lấy 1 cái"),C(pause),B("Dạ chị")];
    assert.equal(purchaseIntent(history),false);
    assert.equal(customerWantsLaterRecently(history),true);
    assert.equal(customerWantsLaterRecently([...history,C("Vải có nóng không em?")]),true);
    assert.equal(customerWantsLaterRecently([...history,C("Chị lấy luôn màu đen")]),false);
  }
  assert.equal(purchaseIntent([C("Chị lấy 1 cái, giao ngày mai nhé")]),true);
});
test("Ừ em trả lời đúng câu shop vừa hỏi", () => {
  assert.equal(purchaseIntent([B("Em lên đơn 2 váy cho chị nha?"),C("Ừ em")]),true);
  assert.equal(latestOrderQty([B("Em lên đơn 2 váy cho chị nha?"),C("Ừ em")]),2);
  for (const t of ["2 váy 360k ạ", "Cho em xin số điện thoại để lên đơn nhé?", "Em đã lên đơn rồi. Chị muốn xem ảnh không?"]) {
    assert.equal(purchaseIntent([B(t),C("Ừ em")]),false);
  }
});
test("Vừa chọn vừa hỏi: giữ riêng lựa chọn và câu cần trả lời", () => {
  const attrs=productAttributes({attributes:[{name:"Màu",values:"Đen, Trắng"}]});
  for(const t of ["Chị lấy 1 đen nha, mà vải có nóng không em?", "Chị lấy 1 đen nha mà vải có nóng không em?"]) {
    assert.equal(purchaseIntent([C(t)]),true);
    assert.equal(consultationQuestion(t),true);
    assert.deepEqual(attributeStatus(attrs,[C(t)]).list[0].picked,["Đen"]);
  }
});
