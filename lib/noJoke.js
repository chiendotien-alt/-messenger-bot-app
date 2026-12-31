// Lỗi 31/12/2026: bot tự viết "dạ em đùa vui vậy thôi chứ 2 váy là 440k" vì hiểu sai ý khách. Shop không được tự nhận là đùa.
const JOKE_RE = /(?<!(?:không|ko|chẳng)\s(?:\p{L}+\s)?)(?<!\p{L})(?:(?:em|shop|mình)\s+)?(?:chỉ\s+)?(?:nói\s+)?đùa(?!\p{L})(?:\s+(?:cho\s+vui|một\s+chút|vui|chút|tí|xíu|vậy|thế|đó|thôi|chứ|ạ)(?!\p{L}))*[,.!]?\s*/giu;

export const NO_JOKE_NOTE = "\n\nKHÔNG BAO GIỜ nói shop/em đang đùa. Không hiểu khách muốn nói gì thì hỏi lại lễ phép, đừng đoán.";

/** Cắt câu "em đùa vui vậy thôi" khỏi tin sắp gửi; không còn gì để gửi thì hỏi lại khách. */
export function removeJokes(messages, kh = "chị", tu = "em") {
  let changed = false;
  const out = (messages || [])
    .map((m) => {
      const s = String(m).normalize("NFC");
      const t = s.replace(JOKE_RE, "");
      if (t === s) return m;
      changed = true;
      const clean = t.replace(/(?<!\p{L})(dạ)(?:\s+dạ)+(?!\p{L})/giu, "$1").replace(/\s+/g, " ").replace(/^[,.\s]+|[,\s]+$/g, "");
      return /^(?:dạ|vâng|ạ|nha|nhé|[\s,.!])*$/iu.test(clean) ? "" : clean;
    })
    .filter(Boolean);
  if (!changed) return messages;
  return out.length ? out : [`${kh.charAt(0).toUpperCase() + kh.slice(1)} nói rõ giúp ${tu} thêm chút được không ạ?`];
}
