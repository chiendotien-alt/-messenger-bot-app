import { conditionalFit, normalized as plain, postponesDecision } from "./customerDecision";
import { dropLaterBuy } from "./laterBuy";
import { looksLikeAddress } from "./replyDedupe";
import { analyzeHesitation } from "./hesitate";

const preview = /\b(?:gui|cho|ship) (?:cho )?(?:chi|minh|em|anh|toi)?\s*(?:xem|hoi|xin (?:anh|hinh)|(?:cai )?(?:anh|hinh|bang size|bang mau))/;
export const shoppingQuestion = t => /\?|\b(?:bao nhieu|may tien|gia sao|gia the nao|co (?:duoc )?(?:freeship|mien ship)|con hang|duoc (?:ko|khong)|(?:khong|ko|ha) (?:shop|sop))\b/.test(plain(t));
// Return the actual order question so its quantity can also be reused by billing.
export function acceptedOffer(shopText, reply) {
  if (!/^(?:ok|oke|da|vang|duoc|dong y|u|uh|um|duoc roi)(?:\s+(?:a|em|shop|nhe|chi))*[.! ]*$/.test(plain(reply).trim())) return "";
  const clause = String(shopText || "").trim().split(/[.!?？\n]+/).filter(s => s.trim()).at(-1) || "";
  const t = plain(clause);
  if (!/len don|dat hang|chot don|gui hang/.test(t) || /(?:xin|cho .*biet|gui .*(?:so dien thoai|dia chi)|(?:mau|size) nao|hay la)/.test(t)) return "";
  return /[?？]\s*$/.test(shopText) || /\b(?:nhe|nha|duoc khong|dong y|xac nhan)\b/.test(t) ? clause : "";
}

export function purchaseIntent(messages) {
  let ordered = false;
  let shop = "";
  for (const m of messages) {
    if (m.from !== "customer") { shop = m.text; continue; }
    const original = m.rawText || m.text;
    const text = plain(dropLaterBuy(original));
    if (postponesDecision(original) || (conditionalFit(original) && !text.trim())) {
      ordered = false;
      shop = "";
      continue;
    }
    if (/\b(?:huy don|chua (?:mua|chot|dat)|khong (?:mua|lay) nua|de .*xem da)\b/.test(text)) { ordered = false; continue; }
    if (analyzeHesitation([m.text]).hesitating) continue;
    const clauses = text.split(/[,;\n]|\s+nhung\s+|\s+ma\s+(?=(?:vai|chat|mac|co|ship|giao|size)\b)/);
    if (clauses.some(c => !preview.test(c) && !shoppingQuestion(c) && !/\b(?:neu|khong|chua|ko|dung)\s+(?:muon\s+)?(?:lay|dat|chot|mua)/.test(c) &&
      /\b(?:(?:lay|dat|mua|chot|gui|ship) (?:cho |giup )?(?:chi|em|minh|toi|anh|luon|\d+|mot|hai|mau|cai|chiec|vay)|cho (?:mau \w+|(?:chi|minh|em) (?:mau|\d+|mot|hai|den|trang|vang|xanh))|len don)\b/.test(c))) ordered = true;
    const shippingRequest = /(?:xin|gui|cho|bo sung).*(?:dia chi|so dien thoai|sdt)/.test(plain(shop));
    const contact = /(?:\+84|0)(?:[ .-]?\d){9}/.test(text) || looksLikeAddress(m.text);
    if (shippingRequest && contact && !shoppingQuestion(text)) ordered = true;
    if (acceptedOffer(shop, text)) ordered = true;
    shop = "";
  }
  return ordered;
}
