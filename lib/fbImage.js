// lib/fbImage.js — gửi ảnh cho khách mà không bắt Facebook tự đi tải link ảnh.
//
// Lỗi 14/12/2026: gửi ảnh bằng URL bị Facebook từ chối (#100 / 2018007, 2018047), mỗi ảnh chờ 5-15s rồi mới báo lỗi
// → 3 ảnh ngốn hơn 30s, hàm Vercel bị cắt ở giây 60, câu mở đầu gửi dở.
// Cách mới: server tự tải ảnh → đẩy THẲNG file lên Facebook (Attachment Upload API) → nhận attachment_id
// → nhớ lại mã này (mỗi Page mỗi ảnh) → gửi bằng mã. Mọi lượt gọi đều có giới hạn thời gian.

const UPLOAD_TRIES = 3; // Facebook thỉnh thoảng từ chối file tốt (#100/2018047) → đẩy lại
const GRAPH = "https://graph.facebook.com/v21.0/me";
const CALL_TIMEOUT_MS = 10000; // gửi bằng mã: rất nhẹ
const UPLOAD_TIMEOUT_MS = 30000; // tải ảnh về / đẩy file lên: chỉ tốn lần đầu, sau đó dùng mã đã nhớ

const signalFor = (deadline, limit = CALL_TIMEOUT_MS) => AbortSignal.timeout(Math.max(1, Math.min(limit, deadline - Date.now())));

/** Chạy 1 khâu, ghi rõ khâu nào lỗi và mất bao lâu. */
async function step(name, fn) {
  const t = Date.now();
  try {
    return await fn();
  } catch (e) {
    throw new Error(`${name} (sau ${((Date.now() - t) / 1000).toFixed(1)}s): ${e.message}`);
  }
}

/** Tải ảnh về rồi đẩy file lên Facebook, trả về attachment_id. Lỗi thì throw kèm lý do. */
async function uploadImage(url, token, deadline, fetchFn) {
  if (deadline <= Date.now()) throw new Error("hết thời gian gửi ảnh");
  const t0 = Date.now();
  const { bytes, type } = await step("TẢI ẢNH TỪ KHO", async () => {
    const file = await fetchFn(url, { signal: signalFor(deadline, UPLOAD_TIMEOUT_MS) });
    if (!file.ok) throw new Error(`HTTP ${file.status}`);
    const type = file.headers.get("content-type") || "image/jpeg";
    if (!type.startsWith("image/")) throw new Error(`link không trả về ảnh (${type})`);
    return { type, bytes: await file.arrayBuffer() };
  });
  const t1 = Date.now();
  const size = `${Math.round(bytes.byteLength / 1024)}KB`;
  console.log(`Ảnh: tải từ kho xong ${size} trong ${((t1 - t0) / 1000).toFixed(1)}s`);
  const id = await step(`ĐẨY ẢNH LÊN FACEBOOK ${size}`, async () => {
    const form = new FormData();
    form.append("message", JSON.stringify({ attachment: { type: "image", payload: { is_reusable: true } } }));
    form.append("filedata", new Blob([bytes], { type }), `image.${type.split("/")[1].split(";")[0]}`);
    const res = await fetchFn(`${GRAPH}/message_attachments?access_token=${token}`, { method: "POST", body: form, signal: signalFor(deadline, UPLOAD_TIMEOUT_MS) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.attachment_id) throw new Error(`Facebook không nhận file: ${JSON.stringify(data.error || data)}`);
    return String(data.attachment_id);
  });
  console.log(`Ảnh: đẩy lên Facebook xong trong ${((Date.now() - t1) / 1000).toFixed(1)}s`);
  return id;
}

async function sendById(recipientId, attachmentId, token, deadline, fetchFn) {
  const res = await fetchFn(`${GRAPH}/messages?access_token=${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { attachment: { type: "image", payload: { attachment_id: attachmentId } } },
      messaging_type: "RESPONSE",
    }),
    signal: signalFor(deadline),
  });
  if (res.ok) return { ok: true };
  const data = await res.json().catch(() => ({}));
  return { ok: false, error: data.error || { code: res.status } };
}

/**
 * Gửi lần lượt các ảnh. Trả về { sent: [url đã gửi được], errors: [lý do] }.
 * Ảnh chưa có mã thì tải lên SONG SONG trước, sau đó gửi đúng thứ tự.
 * cache: { get(url), set(url, id), delete(url) }
 */
export async function sendImages({ recipientId, urls, token, cache, deadline = Date.now() + 25000, fetchFn = fetch }) {
  const sent = [];
  const errors = [];
  const prepare = async (url) => {
    const saved = await cache.get(url).catch(() => null);
    if (saved) return { id: saved, fromCache: true };
    let id;
    for (let attempt = 1; !id; attempt++) {
      try {
        id = await uploadImage(url, token, deadline, fetchFn);
      } catch (e) {
        // Còn dưới 5s thì thử nữa cũng không kịp
        if (attempt >= UPLOAD_TRIES || deadline - Date.now() < 5000) throw e;
        console.log(`Ảnh lỗi lần ${attempt}, đẩy lại: ${e.message}`);
      }
    }
    await cache.set(url, id).catch(() => {});
    return { id, fromCache: false };
  };
  const ready = urls.map((url) => prepare(url).catch((error) => ({ error })));

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    try {
      let item = await ready[i];
      if (item.error) throw item.error;
      if (deadline <= Date.now()) throw new Error("hết thời gian gửi ảnh");
      let result = await sendById(recipientId, item.id, token, deadline, fetchFn);
      // Mã cũ bị Facebook xóa/hết hạn → tải lên lại đúng 1 lần
      if (!result.ok && item.fromCache && result.error.code === 100) {
        await cache.delete(url).catch(() => {});
        item = await prepare(url);
        result = await sendById(recipientId, item.id, token, deadline, fetchFn);
      }
      if (!result.ok) throw new Error(JSON.stringify(result.error));
      sent.push(url);
    } catch (e) {
      errors.push(`Ảnh ${i + 1}: ${e.message}`);
    }
  }
  return { sent, errors };
}
