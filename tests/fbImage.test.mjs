import test from "node:test";
import assert from "node:assert/strict";
import { sendImages } from "../lib/fbImage.js";

const memCache = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: async (u) => m.get(u), set: async (u, i) => m.set(u, i), delete: async (u) => m.delete(u) };
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fakeFetch({ broken = [], staleIds = [] } = {}) {
  const log = { uploads: 0, sentIds: [] };
  const fn = async (url, opts = {}) => {
    if (url.includes("/message_attachments")) { log.uploads++; return json({ attachment_id: `new${log.uploads}` }); }
    if (url.includes("/messages")) {
      const id = JSON.parse(opts.body).message.attachment.payload.attachment_id;
      if (staleIds.includes(id)) return json({ error: { code: 100 } }, 400);
      log.sentIds.push(id);
      return json({});
    }
    if (broken.includes(url)) return new Response("", { status: 403 });
    return new Response("img", { headers: { "content-type": "image/jpeg" } });
  };
  return { fn, log };
}
const base = { recipientId: "1", token: "t" };

test("tải file lên rồi gửi bằng attachment_id, đúng thứ tự; lần sau dùng mã đã nhớ", async () => {
  const cache = memCache(), f = fakeFetch();
  const r = await sendImages({ ...base, urls: ["a", "b"], cache, fetchFn: f.fn });
  assert.deepEqual(r.sent, ["a", "b"]);
  assert.deepEqual(f.log.sentIds, ["new1", "new2"]);
  await sendImages({ ...base, urls: ["a", "b"], cache, fetchFn: f.fn });
  assert.equal(f.log.uploads, 2);
});

test("1 ảnh hỏng: báo rõ lý do, ảnh khác vẫn gửi", async () => {
  const f = fakeFetch({ broken: ["a"] });
  const r = await sendImages({ ...base, urls: ["a", "b"], cache: memCache(), fetchFn: f.fn });
  assert.deepEqual(r.sent, ["b"]);
  assert.match(r.errors[0], /TẢI ẢNH TỪ KHO.*HTTP 403/);
});

test("mã cũ bị Facebook từ chối → tải lên lại", async () => {
  const cache = memCache({ a: "old" }), f = fakeFetch({ staleIds: ["old"] });
  const r = await sendImages({ ...base, urls: ["a"], cache, fetchFn: f.fn });
  assert.deepEqual(r.sent, ["a"]);
  assert.equal(cache.m.get("a"), "new1");
});

test("Facebook treo thì dừng đúng hạn, không kéo dài", async () => {
  const hang = (url, { signal }) => new Promise((_, rej) => {
    const keep = setTimeout(() => {}, 5000);
    signal.addEventListener("abort", () => { clearTimeout(keep); rej(signal.reason); });
  });
  const t = Date.now();
  const r = await sendImages({ ...base, urls: ["a", "b", "c"], cache: memCache(), deadline: Date.now() + 200, fetchFn: hang });
  assert.equal(r.sent.length, 0);
  assert.equal(r.errors.length, 3);
  assert.ok(Date.now() - t < 1500);
});

test("Facebook từ chối 2 lần rồi mới nhận → tự đẩy lại, ảnh vẫn tới khách", async () => {
  const f = fakeFetch();
  let fails = 2;
  const flaky = (url, opts) =>
    url.includes("/message_attachments") && fails-- > 0 ? Promise.resolve(json({ error: { code: 100, error_subcode: 2018047 } }, 400)) : f.fn(url, opts);
  const r = await sendImages({ ...base, urls: ["a"], cache: memCache(), fetchFn: flaky });
  assert.deepEqual(r.sent, ["a"]);
  assert.equal(r.errors.length, 0);
});
