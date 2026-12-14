// lib/fbAttachmentCache.js — nhớ attachment_id của ảnh theo từng Page (mã của Page này không dùng được cho Page khác).
import { getSql } from "./db";

export function attachmentCache(pageId) {
  const page = String(pageId || "");
  return {
    async get(url) {
      const sql = await getSql();
      // Facebook giữ mã 90 ngày → tải lại sau 80 ngày
      const rows = await sql`SELECT attachment_id FROM fb_attachments WHERE page_id = ${page} AND url = ${url} AND created_at > now() - interval '80 days'`;
      return rows[0]?.attachment_id || null;
    },
    async set(url, id) {
      const sql = await getSql();
      await sql`INSERT INTO fb_attachments (page_id, url, attachment_id) VALUES (${page}, ${url}, ${id})
                ON CONFLICT (page_id, url) DO UPDATE SET attachment_id = EXCLUDED.attachment_id, created_at = now()`;
    },
    async delete(url) {
      const sql = await getSql();
      await sql`DELETE FROM fb_attachments WHERE page_id = ${page} AND url = ${url}`;
    },
  };
}
