import { lengthForHeight } from "./heightAdvice";
import { weightFromMessages, weightRanges } from "./sizeByWeight";

// Apply only a unique chart result. A customer's explicit choice or objection takes precedence.
export function resolveOrderedFit(status, messages) {
  if (!status || status.items || status.refusals?.length) return;
  const weight = weightFromMessages(messages);
  for (const item of status.list) {
    if (item.state !== "measured" && item.state !== "proposed") continue;
    const sizes = weightRanges(item.attr).filter(r => weight >= r.min && weight <= r.max);
    const label = sizes.length === 1 ? sizes[0].label : lengthForHeight(item.attr, status.height);
    if (label) Object.assign(item, { state: "chosen", picked: [label] });
  }
}
