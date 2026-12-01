// Cách 1 (30/11/2026): AI ghi NHÃN Ý KHÁCH (y_khach), hệ thống đối chiếu với luật; lệch nhau → chọn hướng im lặng.
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeIntent, photoGate, mergeIntent, goodbyeFromAi, intentIfFresh } from "../lib/intentLabel.js";
import { photoAskLevel } from "../lib/imageAsk.js";
import { analyzeHesitation } from "../lib/hesitate.js";
import { buildSystemPrompt, buildCompactSystemPrompt } from "../lib/botPrompt.js";

test("chuẩn hóa nhãn AI: nhận đúng 4 nhãn, lạ/thiếu → null (chạy như cũ)", () => {
  assert.equal(normalizeIntent("xin_anh"), "xin_anh");
  assert.equal(normalizeIntent("Tu_Choi"), "tu_choi");
  assert.equal(normalizeIntent("do_du"), "do_du");
  assert.equal(normalizeIntent(" khac "), "khac");
  assert.equal(normalizeIntent("từ chối"), "tu_choi");
  assert.equal(normalizeIntent("hỏi giá"), null);
  assert.equal(normalizeIntent(""), null);
  assert.equal(normalizeIntent(undefined), null);
  assert.equal(normalizeIntent(42), null);
});

test("mức dấu hiệu xin ảnh: none / weak / strong", () => {
  assert.equal(photoAskLevel("Màu kem hình như ngả vàng hả bạn"), "none");
  assert.equal(photoAskLevel("để chị xem lại"), "none");
  assert.equal(photoAskLevel("Màu kem hình ngả vàng"), "weak");
  for (const t of ["Gửi ảnh", "cho xem hình", "ảnh thật", "Xem hàng", "có video không", "gửi ảnh màu kem", "gui anh di shop", "Cho chị xem", "có hình không shop", "xin thêm ảnh"])
    assert.equal(photoAskLevel(t), "strong", t);
});

test("cổng gửi ảnh: mạnh → gửi; yếu → cần AI đồng ý; không có dấu hiệu → không gửi", () => {
  assert.deepEqual(photoGate({ level: "strong", aiIntent: "khac" }), { allow: true, vetoedByAi: false }); // khách đã nói rõ, AI ghi nhầm cũng không chặn
  assert.deepEqual(photoGate({ level: "strong", aiIntent: null }), { allow: true, vetoedByAi: false });
  assert.deepEqual(photoGate({ level: "weak", aiIntent: null }), { allow: true, vetoedByAi: false }); // AI không ghi nhãn → như cũ
  assert.deepEqual(photoGate({ level: "weak", aiIntent: "xin_anh" }), { allow: true, vetoedByAi: false });
  assert.deepEqual(photoGate({ level: "weak", aiIntent: "khac" }), { allow: false, vetoedByAi: true });
  assert.deepEqual(photoGate({ level: "weak", aiIntent: "tu_choi" }), { allow: false, vetoedByAi: true });
  assert.deepEqual(photoGate({ level: "none", aiIntent: "xin_anh" }), { allow: false, vetoedByAi: false });
  assert.deepEqual(photoGate({}), { allow: false, vetoedByAi: false });
});

test("ghép nhãn AI với luật: lệch nhau thì chọn hướng im lặng", () => {
  const none = analyzeHesitation(["Màu kem có ngả vàng không"]);
  // AI thấy từ chối mà luật không thấy (câu lạ, luật chưa biết) → từ chối
  const a = mergeIntent("tu_choi", none);
  assert.equal(a.kind, "decline"); assert.equal(a.hesitating, true); assert.equal(a.by, "ai");
  // AI thấy cân nhắc mà luật không thấy → cân nhắc
  const b = mergeIntent("do_du", none);
  assert.equal(b.kind, "defer"); assert.equal(b.hesitating, true);
  // AI bảo "khac", luật thấy từ chối → giữ kết quả luật (hướng im lặng)
  const rule = analyzeHesitation(["Tôi không còn quan tâm"]);
  assert.equal(mergeIntent("khac", rule), rule);
  // AI "tu_choi" + luật "defer" → nâng lên từ chối
  const defer = analyzeHesitation(["để chị tham khảo thêm"]);
  assert.equal(mergeIntent("tu_choi", defer).kind, "decline");
  // AI không ghi nhãn → giữ nguyên luật
  assert.equal(mergeIntent(null, none), none);
  assert.equal(mergeIntent("khac", none), none);
  // luật đã thấy cân nhắc, AI cũng "do_du" → giữ luật
  assert.equal(mergeIntent("do_du", defer), defer);
});

test("khách từ chối mà chỉ AI nhận ra: giữ tin AI không hỏi thêm, bỏ tin xin thông tin", () => {
  assert.equal(goodbyeFromAi(["Dạ vâng ạ, khi nào cần chị cứ nhắn em nha.", "Em xin chiều cao với cân nặng nha chị"]), "Dạ vâng ạ, khi nào cần chị cứ nhắn em nha.");
  assert.equal(goodbyeFromAi(["Em xin chiều cao với cân nặng nha chị", "Chị cho em xin số điện thoại nha"]), "");
  assert.equal(goodbyeFromAi(["Chị còn quan tâm không ạ?"]), "");
  assert.equal(goodbyeFromAi([]), "");
});

test("nhãn đã lưu chỉ có hiệu lực khi khách chưa nhắn thêm sau đó", () => {
  const saved = { label: "tu_choi", at: 1000 };
  assert.equal(intentIfFresh(saved, 900), "tu_choi");
  assert.equal(intentIfFresh(saved, 1000), "tu_choi");
  assert.equal(intentIfFresh(saved, 1500), null); // khách nhắn lại sau đó → nhãn cũ bỏ
  assert.equal(intentIfFresh(null, 0), null);
  assert.equal(intentIfFresh({ label: "lạ", at: 1000 }, 0), null);
  assert.equal(intentIfFresh({ label: "tu_choi" }, 0), null);
});

test("prompt (đầy đủ và bản rút gọn cho Groq) đều bắt AI ghi y_khach", () => {
  for (const p of [buildSystemPrompt("CAT", "shop", null, "", {}, "", ""), buildCompactSystemPrompt("CAT", "shop", null, "", {}, "", "")]) {
    assert.match(p, /"y_khach": "khac"/);
    assert.match(p, /xin_anh/);
    assert.match(p, /tu_choi/);
    assert.match(p, /do_du/);
    assert.match(p, /hình như/);
  }
});
