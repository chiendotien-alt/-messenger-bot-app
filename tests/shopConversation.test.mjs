import test from "node:test";
import assert from "node:assert/strict";
import { attributeStatus, attributesComplete, productAttributes, summaryDetail, lengthAdviceReply, nextAttrToAsk, buildAttrAsk } from "../lib/attributes.js";
import { detectQty, buildSummaryText, computePriceContext } from "../lib/priceLadder.js";
import { deriveOrderFacts, latestOrderQty } from "../lib/orderFacts.js";
import { resolveOrderedFit } from "../lib/orderFit.js";
import { purchaseIntent } from "../lib/purchaseIntent.js";
import { analyzeHesitation } from "../lib/hesitate.js";
import { composeNudge } from "../lib/nudge.js";

const C = text => ({from:"customer",text});
const B = text => ({from:"bot",text});
const product = { id:1, name:"Chân váy", priceLadder:[{qty:1,list:"195k",floor:"195k"}, {qty:2,list:"360k",floor:"360k"}], attributes:[
  {name:"Màu",values:"Trắng, Đen, Vàng"},
  {name:"Size",values:"S, M, L",how:"Theo cân nặng S:37-46kg M:47-53kg L:54-60kg"},
  {name:"Chiều dài váy",values:"75cm, 85cm, 92cm",how:"Theo chiều cao 75cm: 1m40 đến 1m50. 85cm: 1m51 đến 1m64. 92cm: 1m65 trở lên."}
]};
const attrs = productAttributes(product);
const info = {phone:"0900000000",address:"207 C Nguyễn Xí, phường 26 quận Bình Thạnh"};
const state = msgs => attributeStatus(attrs, msgs, [], "");

test("Địa chỉ và lời đặt có thể nằm chung tin, theo cả hai thứ tự", () => {
  assert.equal(detectQty(info.address),null);
  assert.equal(detectQty("Lấy 2 váy, giao ở phường 26 quận Bình Thạnh"),2);
  assert.equal(detectQty("Phường 26 quận Bình Thạnh, lấy 2 váy"),2);
  assert.equal(detectQty("2 quần"),2);
});

function assertSummary(msgs, size, length) {
  assert.ok(purchaseIntent(msgs));
  const status = state(msgs);
  resolveOrderedFit(status,msgs);
  assert.ok(attributesComplete(status), JSON.stringify(status.list));
  const qty = latestOrderQty(msgs, product);
  const ctx = computePriceContext({product,orderQty:qty});
  const block = buildSummaryText({product,ctx,info,detail:summaryDetail(status,qty || 1)});
  const facts = deriveOrderFacts({product,messages:msgs});
  assert.equal(facts.quantity,1);
  assert.equal(facts.dealTotal,195000);
  assert.equal(facts.lines[0].qty,1);
  for (const token of [size,length]) {
    assert.ok(facts.variant.includes(token),facts.variant);
    assert.ok(block.includes(token),block);
  }
  assert.match(block,/SL:1\b/);
  assert.match(block,/195k/);
}
test("Yen Le: bảng gửi khách và đơn lưu cùng 1 váy, có tổng tiền", () => {
  assertSummary([C("Cho màu trắng"), B("Chị cho em xin địa chỉ để em lên đơn nhé"), C("Màu trắng dài 8/5 cm xai L"), C(info.phone), C(info.address)],"L","85cm");
});
test("Thu Tran: khách đổi 2 sang 1, tự xác định size và độ dài trong cùng lượt", () => {
  assertSummary([C("Mình lấy 2 chiếc để được giá 360k nha sốp"),C("Mua 1 miễn ship hả shop"),C("Mình lấy 1 chiếc màu trắng nha sốp"),B("Chị cao và nặng bao nhiêu?"),C("Cho chị mẫu trắng 60kg cao 162 xã Ba Tơ Quảng Ngãi 0900000000")],"L","85cm");
});
test("Số lượng tham khảo, số lượng đã mua, câu xác nhận", () => {
  const quote=[C("3 váy bao nhiêu tiền shop?"),B("3 váy là 525k ạ"),C("1 đen 1 vàng")];
  assert.equal(purchaseIntent(quote),false);
  assert.equal(latestOrderQty(quote,product),null);
  assert.equal(purchaseIntent([...quote,B("Em lên đơn 2 váy này cho chị nhé?"),C("ok em")]),true);
  assert.equal(purchaseIntent([B("2 váy giá 360k nha chị"),C("ok")]),false);
});
test("M 40 và M40 nghĩa là cao 140cm, chờ khách đồng ý chiều dài thay thế", () => {
  for (const raw of ["M 40","M40"]) {
    const first=[C("Chị chỉ lấy đúng 80 cm thôi")];
    const initial=state(first);
    const missing=initial.list[2];
    assert.equal(missing.state,"confirm");
    const question=lengthAdviceReply(missing,initial);
    assert.match(question,/cao bao nhiêu/);
    assert.equal(state([...first,B(question),C("ok")]).list[2].state,"confirm");
    const asked=[...first,B(question),C(raw)];
    const st=state(asked);
    assert.equal(st.height,140);
    assert.notEqual(st.list[1].state,"chosen");
    const offer=lengthAdviceReply(st.list[2],st);
    assert.match(offer,/75cm/);
    assert.doesNotMatch(offer,/cao bao nhiêu/);
    const result=state([...asked,B(offer),C("ok")]);
    assert.deepEqual(result.list[2].picked,["75cm"]);
    assert.equal(result.list[2].state,"chosen");
  }
});
test("Chiều cao dẫn đến 85cm dù số gần nhất với 80cm là 75cm", () => {
  const msgs=[C("cao 1m62"),C("Có váy dài 80 cm không em?")];
  const st=state(msgs);
  const offer=lengthAdviceReply(st.list[2],st);
  assert.match(offer,/85cm/);
  assert.deepEqual(state([...msgs,B(offer),C("dạ đúng")]).list[2].picked,["85cm"]);
});
test("Đủ liên hệ nhưng thiếu màu thì hỏi màu", () => {
  const st=state([C("Lấy cho chị size L dài 85cm"),C(info.address),C(info.phone)]);
  assert.match(buildAttrAsk(nextAttrToAsk(st),st),/màu/);
});
test("Khách lo size M quá to rồi im: giữ size mở, nhắn bồi một lần", async () => {
  const msgs=[C("váy 75cm màu đen"),B("Chị nặng bao nhiêu?"),C("48kg"),B("Chị mặc size M là hợp ạ."),C("M sợ to ý"),B("48kg nằm trong khoảng cân nặng của size M chị ạ.")];
  assert.ok(analyzeHesitation(["M sợ to ý"]).hesitating);
  assert.notEqual(state(msgs).list[1].state,"chosen");
  const io={getProducts:async()=>[product],getCurrentProduct:async()=>1,getCustomerInfo:async()=>({}),getRecentOutgoingWithAge:async()=>[],getRecentMessages:async()=>msgs};
  const result=await composeNudge({id:1,pageId:1,hasPhone:false},[],[],[product],"",3000,io);
  assert.match(result.message,/băn khoăn/);
});

test("Khách đồng ý với lời tư vấn viết tự nhiên thì lấy đúng độ dài vừa gợi ý", () => {
  const msgs=[C("Muốn 80cm"),B("Chị cao bao nhiêu?"),C("1m62"),B("Em gợi ý 85cm. Chị thấy sao ạ?"),C("vâng ạ")];
  assert.equal(state(msgs).list[2].state,"chosen");
  assert.deepEqual(state(msgs).list[2].picked,["85cm"]);
});
