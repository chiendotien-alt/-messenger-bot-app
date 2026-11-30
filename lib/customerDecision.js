// Distinguish delaying a decision from buying now with a requested delivery date.
export const normalized = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

export function postponesDecision(raw) {
  const t = normalized(raw);
  return /\b(?:khoan|tu tu|chua voi|dung voi)\s+(?:(?:em|shop)\s+)?(?:gui|giao|ship|chot|dat|len don)\b/.test(t) ||
    /\b(?:de\s+)?(?:mai|lat nua|toi nay|hom khac)\s+(?:(?:chi|em|minh|anh|toi)\s+)?(?:tinh|quyet|can nhac|bao lai|nhan lai)\b/.test(t) ||
    /\bde (?:chi |em |minh |anh |toi )?(?:do|thu|kiem tra)\b[^.!?]{0,65}\b(?:roi|xong) (?:se )?(?:nhan|bao|tra loi|quyet)\b/.test(t);
}

export function conditionalFit(raw) {
  const t = normalized(raw);
  return /\b(?:neu|mien)\b[^.!?;]{0,32}\b(?:vua|hop|ung|dep|thoai mai)\b[^.!?;]{0,30}\b(?:lay|mua|dat|chot)\b/.test(t) ||
    /\b(?:vua|hop)\s+(?:thi|moi)\s+(?:(?:chi|em|minh|anh|toi|se)\s+){0,2}(?:lay|mua|dat|chot)\b/.test(t);
}

export function consultationQuestion(raw) {
  const t = normalized(raw);
  return /\b(?:vai|chat lieu|lot|co gian|size|form|mac|ship|giao|doi tra|kiem hang|phi ship)\b[^.!?]{0,65}(?:[?？]|\b(?:khong|ko|bao lau|the nao|bao nhieu|may ngay)\b)/.test(t) ||
    /\b(?:vai gi|chat gi|chat lieu gi|co nong|co mong|co lot|co gian khong|co xuyen thau)\b/.test(t);
}

// Remove checkout boilerplate from the draft while retaining the substantive answer.
export function adviceOnly(messages, { paused = false } = {}) {
  const result = [];
  for (const draft of messages) {
    if (/\bSL\s*:|Tổng tiền\s*:|SĐT\s*:\s*\d/i.test(draft)) continue;
    const parts = String(draft).split(/(?<=[.!?…])\s+|\n+|,\s*(?=(?:chị|anh|mình|cho|em|shop)\s+(?:gửi|cho|xin|chốt|lên đơn))/iu);
    const kept = parts.filter(part => {
      const text = normalized(part);
      if (/\b(?:len don|chot don|xin (?:them )?(?:sdt|so dien thoai|dia chi)|(?:gui|cho) .{0,18}(?:so dien thoai|sdt|dia chi))\b/.test(text)) return false;
      if (paused && /[?？]|\b(?:xin|chon giup|cho biet)\b/.test(text)) return false;
      return true;
    });
    if (kept.length) result.push(kept.join(" ").trim());
  }
  return result.filter(Boolean);
}
