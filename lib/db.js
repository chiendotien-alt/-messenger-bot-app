// lib/db.js — kết nối Neon Postgres, tự tạo bảng nếu chưa có
import { neon } from "@neondatabase/serverless";

let sqlInstance = null;
let readyPromise = null;

export function getSql() {
  if (!readyPromise) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) {
      throw new Error("Chưa có DATABASE_URL — hãy kết nối Neon trong Vercel → Storage.");
    }
    sqlInstance = neon(url);
    readyPromise = init(sqlInstance).catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise.then(() => sqlInstance);
}

async function init(sql) {
  await sql`CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    name TEXT,
    avatar TEXT,
    profile_updated_at TIMESTAMPTZ,
    last_message TEXT,
    last_from TEXT,
    last_time TIMESTAMPTZ DEFAULT now()
  )`;
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS profile_error TEXT`;
  // Sản phẩm khách đang hỏi (suy ra từ câu hỏi quảng cáo họ bấm) — để các câu sau không nêu tên vẫn hiểu
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS current_product_id TEXT`;
  // Nhãn ý khách do AI ghi ở lượt trả lời gần nhất ({label, at}) — để bồi biết khách vừa từ chối (lib/intentLabel.js)
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_intent JSONB`;
  await sql`CREATE TABLE IF NOT EXISTS messages (
    id BIGSERIAL PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    sender TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await sql`ALTER TABLE messages ADD COLUMN IF NOT EXISTS images JSONB`;
  // Bản ĐÚNG CHÍNH TẢ của tin khách do AI dịch lại ("M61" → "cao 1m61", "5ok" → "nặng 50kg") — mọi luật của hệ thống đọc cột này; cột text giữ nguyên chữ khách gõ (xem lib/customerRewrite.js)
  await sql`ALTER TABLE messages ADD COLUMN IF NOT EXISTS text_norm TEXT`;
  await sql`CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages (conversation_id, id)`;
  // Mỗi sự kiện Facebook (mid) chỉ xử lý 1 lần — Facebook có thể gửi lại (retry) cùng 1 tin
  await sql`CREATE TABLE IF NOT EXISTS processed_events (
    mid TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  // Khóa trả lời: mỗi khách (mỗi cuộc chat) chỉ có 1 lượt bot soạn/gửi tại 1 thời điểm
  await sql`CREATE TABLE IF NOT EXISTS reply_locks (
    conversation_id TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
  )`;
  // Câu mở đầu quảng cáo của mỗi sản phẩm chỉ gửi 1 lần cho mỗi khách
  await sql`CREATE TABLE IF NOT EXISTS opening_sent (
    conversation_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    sent_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (conversation_id, product_id)
  )`;
  // Mã ảnh đã tải lên Facebook (attachment_id) — mỗi Page mỗi ảnh chỉ tải lên 1 lần (xem lib/fbImage.js)
  await sql`CREATE TABLE IF NOT EXISTS fb_attachments (
    page_id TEXT NOT NULL,
    url TEXT NOT NULL,
    attachment_id TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (page_id, url)
  )`;
  // Nhiều Fanpage: mỗi Page có token riêng; mỗi cuộc trò chuyện thuộc về 1 Page
  await sql`CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY,
    name TEXT,
    token TEXT NOT NULL,
    source TEXT DEFAULT 'manual',
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  await sql`ALTER TABLE pages ADD COLUMN IF NOT EXISTS bot_enabled BOOLEAN DEFAULT TRUE`;
  // Lần bot nhắn "bồi" 1 câu lấy thông tin khi khách im (mỗi lần khách nhắn chỉ bồi 1 lần)
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS nudge_sent_at TIMESTAMPTZ`;
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS page_id TEXT`;
  // Tắt bot riêng cho từng khách (chủ shop tự nhắn khách này)
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS bot_off BOOLEAN DEFAULT FALSE`;
  // Lần cuối bot báo chủ shop (Telegram) "khách đang chờ trả lời" — mỗi tin khách chỉ báo 1 lần (xem lib/unanswered.js)
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS unanswered_alert_at TIMESTAMPTZ`;
  // Danh sách món AI+hệ thống đã chốt cho khách này (xem lib/orderReading.js)
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS order_items JSONB`;
  // Nhật ký "AI đọc đơn" so với "hệ thống đọc đơn" — để chủ shop xem tỉ lệ hai bên giống nhau (trang /admin/doc-don)
  await sql`CREATE TABLE IF NOT EXISTS order_reading_log (
    id SERIAL PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    product TEXT,
    verdict TEXT NOT NULL,
    notes TEXT,
    customer_text TEXT,
    ai_reading TEXT,
    system_reading TEXT,
    final_reading TEXT,
    row_key TEXT NOT NULL,
    UNIQUE (conversation_id, row_key)
  )`;
  await sql`CREATE INDEX IF NOT EXISTS order_reading_log_created_idx ON order_reading_log (created_at DESC)`;
  // Ghi chú riêng của chủ shop về từng khách (ô dưới nút Tạo đơn)
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS owner_note TEXT`;
  await sql`CREATE INDEX IF NOT EXISTS idx_conversations_page ON conversations (page_id, last_time DESC)`;
  // Đơn hàng nháp tạo từ khung chat (trang giao hàng sau này đọc bảng này)
  await sql`CREATE TABLE IF NOT EXISTS orders (
    id BIGSERIAL PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    page_id TEXT,
    data JSONB NOT NULL,
    status TEXT DEFAULT 'draft',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS idx_orders_conv ON orders (conversation_id, id DESC)`;
  // Thông tin khách bot đã ghi nhớ (tên nhận hàng, SĐT, địa chỉ, màu/size) — bot không hỏi lại
  await sql`ALTER TABLE conversations ADD COLUMN IF NOT EXISTS info JSONB`;
  await sql`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL
  )`;
  // Câu trả lời chuẩn do chủ shop dạy bot (trang Quản lý sản phẩm → Dạy bot)
  await sql`CREATE TABLE IF NOT EXISTS bot_training (
    id SERIAL PRIMARY KEY,
    product_id TEXT,
    context TEXT DEFAULT '',
    customer_text TEXT NOT NULL,
    reply_text TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  // Cả đoạn chat chuẩn do chủ shop dạy bot (nút "Dạy bot" ở trang chat chính)
  // Member cấp dưới: chỉ thấy các Page / sản phẩm được chủ shop cấp quyền
  await sql`CREATE TABLE IF NOT EXISTS members (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    name TEXT DEFAULT '',
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    page_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now()
  )`;
  // Web Quản lý bán hàng (/admin/ban-hang): toàn bộ dữ liệu bán hàng lưu thành 1 bản JSON, rev tăng mỗi lần lưu (chống ghi đè nhầm giữa 2 máy)
  await sql`CREATE TABLE IF NOT EXISTS sales_state (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    rev INTEGER NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;
  // Mỗi khách chỉ được TỰ TẠO 1 đơn trong 72 giờ (giữ chỗ nguyên tử, tránh 2 tin đến cùng lúc tạo trùng đơn)
  await sql`CREATE TABLE IF NOT EXISTS auto_order_claims (
    conversation_id TEXT PRIMARY KEY,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS bot_training_chats (
    id SERIAL PRIMARY KEY,
    title TEXT DEFAULT '',
    product_id TEXT,
    messages JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
  )`;
}
