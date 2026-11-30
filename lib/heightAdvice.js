import { normalizeBodyText } from "./replyDedupe";

const heightPattern = /(?<![\d\p{L}])(?:([12])\s*m\s*(\d{1,2})|([12])[.,](\d{1,2})\s*m?|(?:cao\s*)?(1[3-9]\d)\s*cm|cao\s*(1[3-9]\d))(?![\d\p{L}])/giu;

function heights(text) {
  return [...String(text).matchAll(heightPattern)].map(m => m[5] || m[6]
    ? Number(m[5] || m[6])
    : Number(m[1] || m[3]) * 100 + Number((m[2] || m[4]).padEnd(2, "0")));
}

export function heightFromMessages(messages) {
  let previous = "";
  let last = null;
  for (const m of messages) {
    if (m.from !== "customer") { previous = m.text; continue; }
    const values = [...new Set(heights(normalizeBodyText(m.text, previous)))];
    if (values.length) last = values.length === 1 ? values[0] : null;
  }
  return last;
}

export function lengthForHeight(attr, cm) {
  if (!cm || !attr || !/dài|dai/i.test(attr.name)) return null;
  const how = (attr.how || "").normalize("NFC").toLowerCase();
  const entries = [...how.matchAll(/(?<!\d)(\d{2,3})\s*cm\s*[:=]/g)];
  const matches = [];
  entries.forEach((entry, i) => {
    const label = attr.values.find(v => v.toLowerCase().replace(/\s/g, "") === entry[1] + "cm");
    if (!label) return;
    const row = how.slice(entry.index + entry[0].length, entries[i + 1]?.index);
    const [min, max] = heights(row);
    let fits = false;
    if (max) fits = cm >= min && cm <= max;
    else if (min && row.includes("trở lên")) fits = cm >= min;
    else if (min && row.includes("trở xuống")) fits = cm <= min;
    else if (min && row.includes("dưới")) fits = cm < min;
    else if (min && row.includes("trên")) fits = cm > min;
    if (fits) matches.push(label);
  });
  return matches.length === 1 ? matches[0] : null;
}
