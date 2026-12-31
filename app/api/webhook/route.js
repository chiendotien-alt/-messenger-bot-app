// app/api/webhook/route.js
// Next.js App Router API route — endpoint webhook cho Facebook Messenger.
// Deploy lên Vercel cùng project Next.js hiện tại, URL webhook sẽ là:
//   https://your-domain.com/api/webhook

import { isShortMessage, burstWaitApplies } from "@/lib/shortMessage";
import { crossCheckBody, applyCrossBody, dropKnownBodyAsks, dropUnneededHeightAsks } from "@/lib/bodyCross";
import { dropLaterBuy, laterBuyTurnNote } from "@/lib/laterBuy";
import { catalogAskByAi, dropImagePromises, customerAsksPhoto, pickImagesByColorName, photoAskLevel, imagesUnasked, asksAllColors, rememberedColorItems } from "@/lib/imageAsk";
import { asksSizeChart, sizeChartImage, dropSizeChartPromise } from "@/lib/sizeChart";
import { asksModelShot, blocksAiPhoto } from "@/lib/photoIntent";
import { isOpeningWorry, isFirstTurnAfterOpening } from "@/lib/openingFollowAsk";
import { withoutAlreadyAdvised } from "@/lib/alreadyAdvised";
import { normalizeIntent, photoGate, mergeIntent, goodbyeFromAi, aiKeepsAdvice } from "@/lib/intentLabel";
import { acceptImageContact } from "@/lib/imageContact";
import { repeatedConcerns, repeatConcernNote } from "@/lib/repeatConcern";
import { contactAskEvery, contactAskDue, cadenceContactAsk } from "@/lib/contactCadence";
import { ambiguousMNumber, mNumberClarifyAsk } from "@/lib/mNumber";
import { sizeAdviceFor, sizeAdviceNote, fixSizeInMessages } from "@/lib/sizeByWeight";
import { ruleRows, pickRewrites, applyRewritesToTexts, rewriteTurnNote, dotsToSpaces } from "@/lib/customerRewrite";
import { orderByCustomerSequence } from "@/lib/replyOrder";
import { classifyContactMessage, shouldReleaseHold, contactAiEnabled } from "@/lib/contactKind";
import { numberTextsOf } from "@/lib/contactScrub";
import { createHmac, timingSafeEqual } from "crypto";
import { waitUntil } from "@vercel/functions";
import { sendImages as deliverImages } from "@/lib/fbImage";
import { attachmentCache } from "@/lib/fbAttachmentCache";
import { put } from "@vercel/blob";
import { getProducts, filterProductsForPage, formatProductsForPrompt, norm, normKey, matchProduct, openingImageList, catalogImageList, isCatalogQuestion, isBodySizedProduct, isApparelProduct, isModelPhotoQuestion, mentionsSpecificColor, lengthPhotoAsk } from "@/lib/products";
import { getSentImageUrls,
  addMessage,
  ensureProfile,
  getRecentMessages,
  claimEvent,
  isRepeatedMessage,
  claimOpening,
  releaseOpening,
  getCurrentProduct,
  setCurrentProduct,
  getCustomerName,
  isRecentOutgoingDuplicate,
  hasOutgoingMessage,
  getLatestCustomerMessageId,
  getMaxOutgoingId,
  getPendingCustomerMessages,
  setMessageNorm,
  getLastOpeningAgeMs,
  getRecentOutgoingWithAge,
  isInOpeningWindow,
  getFirstPendingCustomerAgeMs,
  hasAdminMessage,
  hasNewerDifferentCustomerMessage,
  getCustomerInfo,
  getLastOutgoingAgeMs,
  getRecentOutgoingTexts,
  mergeCustomerInfo,
  extractPhone,
  isConversationBotOff,
  setConversationBotOff,
  getOwnerPriceTexts,
  getOutgoingTexts,
  saveIntent,
} from "@/lib/conversations";
import { ownerPriceNote } from "@/lib/dealPrice";
import { typingDelayMs } from "@/lib/typingDelay";
import { splitBubbles } from "@/lib/bubbles";
import { answerLength, mergeSizeLength } from "@/lib/lengthReply";
import { hasLadder, computePriceContext, priceTurnNote, finalizePriceReply, buildSummaryText, buildOrderMessages, summarySentBefore, productNeedsVariant, isOrderClosingMessage, looksLikeOrderBlock } from "@/lib/priceLadder";

// Chỉ coi là "kiểm tra đơn / xem lại đơn" khi nói về ĐƠN hoặc THÔNG TIN đặt hàng. "Kiểm tra hàng thoải mái", "ưng thì trả" (chính sách đổi trả) KHÔNG tính.
const ORDER_CHECK_RE = /(đơn|thông tin|địa chỉ|sđt)[^.!?\n]{0,25}(kiểm tra|xem lại)|(kiểm tra|xem lại)[^.!?\n]{0,25}(đơn|thông tin|địa chỉ|sđt)|kiểm tra (giúp|hộ|lại)\b|xem lại (giúp|hộ)\b/i;
function mentionsOrderCheck(t) {
  const x = String(t || "");
  if (/kiểm tra (hàng|sản phẩm|trước|thoải mái)/i.test(x) && !/(đơn|thông tin|địa chỉ|sđt)[^.!?\n]{0,25}(kiểm tra|xem lại)|(kiểm tra|xem lại)[^.!?\n]{0,25}(đơn|thông tin|địa chỉ|sđt)/i.test(x)) return false;
  return ORDER_CHECK_RE.test(x);
}
import { aiOverridesConfirm } from "@/lib/aiOverConfirm";
import { softenPushyChoice, messagesAskAttr, attributesComplete, applyItemsToStatus, productAttributes, attributeStatus, attributeTurnNote, composeVariant, progressedBy, topicsToUnblock, measuredItems, matchValues, reconcileWithReply, nextAttrToAsk, buildAttrAsk, colorCount, summaryDetail, confirmItems, buildConfirmAsk, sanitizeVariant, softRefusalOnly } from "@/lib/attributes";
import { pickAddressFromTexts } from "@/lib/pickAddress";
import { aiSaysNotAddress } from "@/lib/addressNet";
import { buildAdviceConfirm, askWithinMessages } from "@/lib/adviceConfirm";
import { addressInTexts, phoneInTexts } from "@/lib/contactGiven";
import { fixPhoneO, cleanVnPhone, phoneProblem, invalidPhoneAsk, isBadPhoneAsk } from "@/lib/phoneCheck";
import { buildBodyChangeText, bodyReportRedundant, parseChangePairs, fixKeepWording } from "@/lib/bodyChange";
import { switchedSize } from "@/lib/habitSize";
import { lengthAdviceFor, lengthAdviceNote, fixLengthInMessages, heightFromMessages } from "@/lib/lengthByHeight";
import { advisedIn, isListing, splitReplySentences } from "@/lib/attributes";
import { cmToText } from "@/lib/bodyRules";
import { customerTouchesInfo as touchesInfo, protectFromKnownAskCleaner } from "@/lib/knownInfo";
import { fixGluedSize, fixUnitWords, removeRepeatedAsks, removeInfoAsks, recentAskedTopics, softenRepeatedInfoAsks, askedTopics, notesForbidPronouns, pronounsFrom, isWorryText, bodyInfoGiven, looksLikeAddress, looksLikeAddressStrict, isLocationOnlyText, HEIGHT_TEXT_RE as HEIGHT_RE, WEIGHT_TEXT_RE as WEIGHT_RE } from "@/lib/replyDedupe";
import { readAskConfig, maybeRunNudge } from "@/lib/nudge";
import { cleanReplyList } from "@/lib/replyGuard";
import { acquireReplyLock, releaseReplyLock } from "@/lib/replyLock";
import { getSettings } from "@/lib/settings";
import { getPageToken, isPageBotEnabled } from "@/lib/pages";
import { getAllRawKeys } from "@/lib/apiKeys";
import { callGemini } from "@/lib/gemini";
import { reportError, errText } from "@/lib/alert";
import { missingContactAsk } from "@/lib/contactAsk";
import { analyzeDefer, dropAsksForDeferred } from "@/lib/laterStop";
import { analyzeHesitation, hesitateNote, dropPushyClose } from "@/lib/hesitate";
import { readOrder, savedItemsStillValid } from "@/lib/orderItems";
import { auditOrder } from "@/lib/orderAudit";
import { checkOrder, needsOrderCheck, stripFragments, orderCheckNote, applyOrderCheck, gateReply, isClosingReply } from "@/lib/orderCheck";
import { isSentAlreadyRef } from "@/lib/alreadyBought";
import { resolveAddress } from "@/lib/customerTurn";
import { removeJokes, NO_JOKE_NOTE } from "@/lib/noJoke";
import { getSql } from "@/lib/db";
import { notifyOwner } from "@/lib/alert";
import { logReading, alertConflict, saveItems, getSavedItems } from "@/lib/orderReading";
import { notifyBotOffMessage, markHandled, runUnansweredWatch } from "@/lib/unanswered";
import { isComplexTurn, modelsForTurn } from "@/lib/modelPick";
import { buildSystemPrompt, buildCompactSystemPrompt } from "@/lib/botPrompt";
import { tidyAddress, tidyName } from "@/lib/textTidy";
import { listOrders, isUnconfirmedAuto } from "@/lib/orders";
import { syncAutoOrder } from "@/lib/autoOrder";
import { customerQtyHint, qtyFromReplies } from "@/lib/orderFacts";
import { buildOrderContext, parseDeliveryDays } from "@/lib/orderContext";
import { getTrainingForPrompt } from "@/lib/training";
import { detectSituation, shouldClassify, classifySituation, situationNote } from "@/lib/situation";

const VERIFY_TOKEN = process.env.FB_VERIFY_TOKEN;
// GOOGLE_API_KEY (biến môi trường) + các key thêm bằng nút 🔑 trên trang quản trị — xem lib/apiKeys.js
// Vercel cho hàm chạy tối đa 60s (mặc định có thể chỉ 10-15s → dễ bị cắt giữa chừng khi AI chậm)
export const maxDuration = 120; // đủ chỗ cho: chờ gom tin + ảnh + tất cả dòng mở đầu (lỗi 14/12/2026: bị cắt ở giây 60, mất dòng thứ 3)

// Trả lời Facebook (200) NGAY khi nhận tin, việc chờ gom tin + soạn + gửi chạy NỀN (waitUntil) cho tới khi xong.
// Lý do: nếu giữ kết nối mở suốt lúc chờ 6 giây + soạn tin, Facebook chỉ chuyển tin kế tiếp của khách sau khi lượt trước xong
// → bot không bao giờ thấy tin mới trong lúc chờ nên không gom được. Đặt WEBHOOK_BACKGROUND=0 trên Vercel để quay về cách cũ.
const WEBHOOK_BACKGROUND = process.env.WEBHOOK_BACKGROUND !== "0";

// Model, key, cách nghỉ khi lỗi... nằm chung ở lib/gemini.js (đổi GEMINI_MODEL, GEMINI_FALLBACK_MODELS, GEMINI_TIMEOUT_MS ở Vercel nếu cần).
const REPLY_BUDGET_MS = Number(process.env.REPLY_BUDGET_MS) || 45000; // tổng thời gian dành cho AI trong 1 tin nhắn
// ---- Khách MỚI nhắn liền mấy tin: chỉ gửi ảnh mẫu + câu mở đầu, các tin còn lại chờ khách nhắn tiếp ----
// Khách mới (chưa ai trả lời) → chờ ngần này ms KỂ TỪ TIN ĐẦU TIÊN (12s), hết giờ mới gửi ảnh mẫu + câu mở đầu.
// Mọi tin khách gõ trong lúc chờ đều bỏ qua (AI không đọc), bot chỉ gửi mở đầu 1 lần.
const FIRST_CONTACT_WAIT_MS = process.env.FIRST_CONTACT_WAIT_MS !== undefined ? Number(process.env.FIRST_CONTACT_WAIT_MS) : 12000;
// Chốt an toàn: trong ngần này ms (5s) kể từ lúc bắt đầu gửi câu mở đầu, tin khách gõ thêm không trả lời riêng
// (tránh AI trả lời chồng lên lúc ảnh + mở đầu đang gửi). Hết thời gian này bot hoạt động bình thường.
const OPENING_BURST_MS = process.env.OPENING_BURST_MS !== undefined ? Number(process.env.OPENING_BURST_MS) : 5000;
// Khách mới mà bot chưa đoán được họ hỏi sản phẩm nào → vẫn chỉ gửi ảnh mẫu + câu mở đầu của sản phẩm đầu tiên có câu mở đầu
// (thay vì để AI trả lời dài dòng). Đặt FIRST_CONTACT_DEFAULT_OPENING=0 để tắt.
const FIRST_CONTACT_DEFAULT_OPENING = process.env.FIRST_CONTACT_DEFAULT_OPENING !== "0";
// ---- Khách ĐÃ CÓ cuộc trò chuyện nhắn liền mấy tin ngắn: chờ ngần này ms cho khách gõ xong rồi trả lời MỘT lần ----
// (tin cuối cùng của loạt sẽ trả lời chung cho cả loạt; các tin trước tự dừng). Đặt REPLY_DEBOUNCE_MS=0 để tắt.
const REPLY_DEBOUNCE_MS = process.env.REPLY_DEBOUNCE_MS !== undefined ? Number(process.env.REPLY_DEBOUNCE_MS) : 0; // 2.5 giây chờ khách gõ tiếp (mỗi tin mới của khách sẽ tính lại từ đầu)
// Bot trả lời 2 tin liên tiếp: giữ tin thứ 2 ngần này ms (hiện "đang gõ"); trong lúc giữ mà khách nhắn thêm → hủy tin thứ 2, trả lời tin mới.
// Khách nhắn dồn dập (tin thứ 2, 3... khi tin trước chưa được trả lời, hoặc nhắn tiếp ngay sau khi bot vừa trả lời):
// chờ ngần này ms cho khách gõ xong rồi trả lời MỘT lần. Tin ĐẦU của khách vẫn trả lời nhanh, không chờ. Đặt 0 để tắt.
const BURST_WAIT_MS = process.env.BURST_WAIT_MS !== undefined ? Number(process.env.BURST_WAIT_MS) : 1200;
// Khách gửi ẢNH (không kèm chữ) để hỏi: chờ ngần này ms cho khách kịp nhắn thêm câu hỏi rồi mới trả lời. Đặt 0 để tắt.
const IMAGE_WAIT_MS = process.env.IMAGE_WAIT_MS !== undefined ? Number(process.env.IMAGE_WAIT_MS) : 15000;
// Khách ĐÃ CÓ cuộc trò chuyện nhắn tin NGẮN (ít hơn SHORT_MSG_WORDS chữ, vd "sai s", "46k", "2c"): chờ ngần này ms (6s) cho khách gõ tiếp
// rồi trả lời MỘT lần cho cả loạt (mỗi tin ngắn mới của khách tính lại 6s từ đầu; chỉ tin cuối của loạt đi tiếp, các tin trước tự dừng).
// Tin dài từ SHORT_MSG_WORDS chữ trở lên, ảnh, nút bấm (postback) thì không chờ thêm. Đặt SHORT_MSG_WAIT_MS=0 để tắt.
const SHORT_MSG_WAIT_MS = process.env.SHORT_MSG_WAIT_MS !== undefined && process.env.SHORT_MSG_WAIT_MS !== "" ? Number(process.env.SHORT_MSG_WAIT_MS) : 6000;
const SHORT_MSG_WORDS = process.env.SHORT_MSG_WORDS !== undefined && process.env.SHORT_MSG_WORDS !== "" ? Number(process.env.SHORT_MSG_WORDS) : 5;
const BURST_RECENT_MS = process.env.BURST_RECENT_MS !== undefined ? Number(process.env.BURST_RECENT_MS) : 10000;
// Luật CŨ (chỉ dùng khi "Thời gian hỏi lại thông tin" = 0 giây): không hỏi/xin lại điều đã hỏi trong N tin chữ gần nhất (mặc định 3). Đặt 0 để tắt.
// Luật MỚI (mặc định): câu hỏi LẤY THÔNG TIN (màu, size, SĐT, địa chỉ...) chỉ được hỏi lại sau "Thời gian hỏi lại thông tin" giây (cài ở trang sản phẩm).
const NO_REPEAT_QUESTION_LAST = process.env.NO_REPEAT_QUESTION_LAST !== undefined ? Number(process.env.NO_REPEAT_QUESTION_LAST) : 3;
// Mỗi khách chỉ 1 lượt trả lời chạy cùng lúc; tin đến sau xếp hàng chờ tối đa ngần này ms (25s). Đặt 0 để tắt.
const REPLY_LOCK_WAIT_MS = process.env.REPLY_LOCK_WAIT_MS !== undefined ? Number(process.env.REPLY_LOCK_WAIT_MS) : 25000;

// ---- Khách đang được xin SĐT + địa chỉ mà mới đưa MỘT trong 2 (chỉ SĐT hoặc chỉ địa chỉ) ----
// Bot chờ ĐÚNG ngần này ms (tính từ lúc nhận tin) cho khách gửi nốt phần còn lại; hết giờ khách vẫn im mới hỏi phần còn thiếu.
// Khách gửi nốt trong lúc chờ → tin cuối trả lời chung cho cả 2 tin (không hỏi thừa). Không cần dịch vụ hẹn giờ (cron): bot tự chờ trong lượt trả lời.
// Đặt PAIR_WAIT_MS=0 (trên Vercel) để tắt.
const PAIR_WAIT_MS = process.env.PAIR_WAIT_MS !== undefined && process.env.PAIR_WAIT_MS !== "" ? Number(process.env.PAIR_WAIT_MS) : 30000;
/**
 * Shop vừa xin SĐT + địa chỉ, khách mới đưa MỘT trong 2 (tính cả các tin khách chưa được trả lời) → true: cần chờ khách gửi nốt.
 */
async function contactHalfOnly(senderId, text) {
  try {
    const phoneNow = !!extractPhone(text);
    // Khách đã gửi SĐT nhưng sai số (thiếu/dư) → không chờ khách gửi nốt, trả lời xin lại số ngay
    if (!phoneNow && phoneProblem([text], { botAskedContact: true })) return false;
    const addrNow = looksLikeAddress(text);
    if (phoneNow === addrNow) return false; // đưa cả 2 trong 1 tin, hoặc không phải tin thông tin liên hệ
    const [recent, info, pend] = await Promise.all([
      getRecentOutgoingTexts(senderId, 0, 3).catch(() => []),
      getCustomerInfo(senderId).catch(() => ({})),
      getPendingCustomerMessages(senderId).catch(() => []),
    ]);
    const asked = (recent || []).some((t) => {
      const a = askedTopics(t);
      return a.has("so dien thoai") || a.has("dia chi");
    });
    if (!asked) return false; // shop chưa hỏi SĐT/địa chỉ → không phải đang trả lời câu hỏi đó
    const texts = [text, ...(pend || []).map((m) => (typeof m === "string" ? m : m?.text || ""))];
    const havePhone = !!String(info?.phone || "").trim() || texts.some((t) => !!extractPhone(t));
    const haveAddr = !!String(info?.address || "").trim() || texts.some((t) => looksLikeAddress(t));
    return !(havePhone && haveAddr);
  } catch (e) {
    console.error("Lỗi kiểm tra khách mới đưa 1 nửa SĐT/địa chỉ:", e.message);
    return false;
  }
}
// Luật chữ nói "khách mới đưa 1 nửa SĐT/địa chỉ" → nhờ AI nhẹ xem lại. AI CHỈ được hủy việc chờ (tin thật ra là câu hỏi về sản phẩm,
// hoặc khách đã đưa đủ cả hai); AI lỗi / hết giờ / nói "đúng là 1 nửa" → vẫn chờ như cũ. Tắt bằng CONTACT_AI=off. Xem lib/contactKind.js.
async function contactAiReleasesHold(senderId, text) {
  try {
    if (!contactAiEnabled()) return false;
    const [keys, recent, pend] = await Promise.all([
      getAllRawKeys(),
      getRecentOutgoingTexts(senderId, 0, 3).catch(() => []),
      getPendingCustomerMessages(senderId).catch(() => []),
    ]);
    const botAsk = (recent || []).find((t) => {
      const a = askedTopics(t);
      return a.has("so dien thoai") || a.has("dia chi");
    }) || "";
    const pendingTexts = (pend || []).map((m) => (typeof m === "string" ? m : m?.text || "")).filter(Boolean);
    const kind = await classifyContactMessage({ text, pendingTexts, botAsk, keys });
    console.log("AI phân loại tin liên hệ:", text, "→", kind || "(bỏ qua / lỗi → giữ chờ như cũ)");
    return shouldReleaseHold(kind);
  } catch (e) {
    console.error("Lỗi AI phân loại tin liên hệ (giữ chờ như cũ):", e.message);
    return false;
  }
}
// Giả gõ: tin đầu 0,75s, tin thứ 2 trở đi 1,25s, tin lên đơn 2s (xem lib/typingDelay.js)
// Khách nhắn thêm trong ngần này ms sau tin bot vừa gửi → dặn AI: câu trước trả lời hơi sớm, chỉ trả lời phần mới, không hỏi lại/lặp lại.
const FOLLOWUP_AFTER_BOT_MS = process.env.FOLLOWUP_AFTER_BOT_MS !== undefined ? Number(process.env.FOLLOWUP_AFTER_BOT_MS) : 10000;
// AI lỗi (hết quota, quá tải...) → KHÔNG gửi câu xin lỗi/chờ cho khách, để chủ shop tự nhắn tay hoặc đợi khách nhắn tiếp.
// Muốn bot vẫn gửi câu "chờ shop một chút" khi lỗi thì đặt biến môi trường SILENT_ON_ERROR=0 trên Vercel.
const SILENT_ON_ERROR = process.env.SILENT_ON_ERROR !== "0";

// ---- 1. Facebook gọi GET để xác minh webhook khi bạn cấu hình trên Meta ----
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

// ---- Chỉ nhận tin THẬT từ Facebook ----
// Facebook ký mỗi tin bằng "App Secret" (header x-hub-signature-256). Trên Vercel đặt biến FB_APP_SECRET (Meta for Developers → App → Settings → Basic → App Secret)
// → bot bỏ qua mọi tin giả do người lạ gửi vào đường dẫn webhook (tránh bị spam, tốn tiền AI, gửi tin bậy cho khách).
// Chưa đặt FB_APP_SECRET thì bot chạy như cũ (không kiểm tra). Có thể đặt nhiều App Secret, cách nhau dấu phẩy.
function validFacebookSignature(rawBody, header) {
  const secrets = String(process.env.FB_APP_SECRET || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!secrets.length) return true;
  const got = String(header || "").replace(/^sha256=/i, "");
  if (!/^[0-9a-f]{64}$/i.test(got)) return false;
  const gotBuf = Buffer.from(got, "hex");
  return secrets.some((sec) => {
    const exp = createHmac("sha256", sec).update(rawBody).digest();
    return exp.length === gotBuf.length && timingSafeEqual(exp, gotBuf);
  });
}

// ---- 2. Facebook gọi POST mỗi khi có tin nhắn mới từ khách ----
export async function POST(req) {
  const startedAt = Date.now();
  const rawBuf = Buffer.from(await req.arrayBuffer()); // đúng từng byte Facebook gửi (để kiểm tra chữ ký)
  const rawBody = rawBuf.toString("utf8");
  if (!validFacebookSignature(rawBuf, req.headers.get("x-hub-signature-256"))) {
    console.error("Webhook: chữ ký Facebook không hợp lệ → bỏ qua (kiểm tra biến FB_APP_SECRET nếu tin thật cũng bị bỏ)");
    await reportError("fb_signature_invalid", "Webhook từ chối tin vì chữ ký Facebook sai", { "Gợi ý": "Nếu khách nhắn thật mà bot im lặng → kiểm tra biến FB_APP_SECRET trên Vercel. Nếu chỉ thỉnh thoảng thì có thể là người lạ dò đường, bỏ qua." }, { gapMs: 60 * 60 * 1000 });
    return new Response("Invalid signature", { status: 403 });
  }
  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  if (!body || body.object !== "page") {
    return new Response("Not a page event", { status: 404 });
  }

  const work = processWebhookBody(body, startedAt).catch((e) => console.error("Lỗi xử lý webhook:", e));
  if (WEBHOOK_BACKGROUND) waitUntil(work); // trả 200 ngay, việc xử lý chạy tiếp nền (vẫn tính trong maxDuration)
  else await work;

  // Luôn trả 200 cho Facebook để nó không gửi lại (retry) sự kiện
  return new Response("EVENT_RECEIVED", { status: 200 });
}

// Xử lý toàn bộ sự kiện của 1 lần Facebook gọi webhook (gom tin, soạn, gửi trả lời, nhắn bồi...)
async function processWebhookBody(body, startedAt) {
  for (const entry of body.entry ?? []) {
    // entry.id = ID của Fanpage nhận tin → dùng đúng token của Page đó để trả lời
    const pageId = entry.id ? String(entry.id) : null;
    const pageToken = await getPageToken(pageId);
    for (const event of entry.messaging ?? []) {
      // Tin do CHỦ PAGE gửi (từ điện thoại / Messenger / Business Suite) → Facebook gửi về dạng "echo".
      // Lưu lại để hiện trên trang quản trị, KHÔNG cho bot trả lời.
      if (event.message?.is_echo) {
        await handleEcho(event, pageId, pageToken).catch((e) => console.error("Lỗi lưu tin echo:", e.message));
        continue;
      }

      const senderId = event.sender?.id;
      // Khách gõ chữ, hoặc bấm câu hỏi có sẵn/nút (Facebook gửi dạng postback, "title" chính là câu hỏi)
      let text = event.message?.text || event.postback?.title || "";
      const mid = event.message?.mid || event.postback?.mid || "";
      // Ảnh khách gửi (bỏ qua sticker/like)
      const fbImages = (event.message?.attachments || [])
        .filter((a) => a.type === "image" && a.payload?.url && !a.payload?.sticker_id)
        .map((a) => a.payload.url);
      // Khách gửi tin thoại / video / file / vị trí (không chữ, không ảnh): lưu thành 1 dòng ghi chú để bot trả lời (nhờ khách nhắn chữ) thay vì im lặng
      if (!text && !fbImages.length) text = nonTextAttachmentNote(event.message?.attachments);

      // Bỏ qua echo, tin nhắn không có chữ lẫn ảnh, v.v.
      if (!senderId || event.message?.is_echo || (!text && !fbImages.length)) continue;

      let openedProductId = null; // sản phẩm vừa giữ chỗ gửi câu mở đầu (để trả lại nếu gửi lỗi)
      let lockToken = null; // khóa trả lời của khách này (trả lại ở cuối, dù thành công hay lỗi)
      let phoneInMsg = null; // SĐT có trong tin khách vừa nhắn (nếu có)
      let settingsNow = null; // cài đặt hiện tại (dùng lại ở bước cuối)
      let orderP = null; // việc TỰ TẠO ĐƠN khi khách để lại SĐT (chạy song song với lúc bot soạn tin)
      let wantOrderSync = false; // tin này đã xử lý xong → sau khi nhả khóa, điền thêm thông tin cho đơn tự tạo
      try {
        // Facebook có thể gửi lại đúng sự kiện này (khi webhook chậm) → chỉ xử lý 1 lần
        if (!(await claimEvent(mid).catch(() => true))) continue;

        // Lưu lịch sử chỉ để xem lại; nếu kho dữ liệu lỗi thì bot vẫn phải trả lời khách
        const savedImages = await persistCustomerImages(senderId, fbImages);
        const messageId = await addMessage(senderId, "customer", text, savedImages, pageId, event.timestamp).catch((e) =>
          console.error("Không lưu được tin của khách:", e.message)
        );
        // Chạy SONG SONG (trước đây chờ lần lượt từng việc): hồ sơ khách, lưu SĐT, đọc cài đặt, kiểm tra bot của Page
        // Khách để lại số điện thoại → ghi nhớ ngay (không tốn AI)
        phoneInMsg = extractPhone(text);
        const [, , settings, pageBotOn, convBotOff] = await Promise.all([
          ensureProfile(senderId, pageToken).catch((e) => console.error("Lỗi hồ sơ khách:", e.message)),
          phoneInMsg ? mergeCustomerInfo(senderId, { phone: phoneInMsg }).catch(() => {}) : null,
          getSettings(),
          isPageBotEnabled(pageId),
          isConversationBotOff(senderId).catch(() => false),
        ]);
        settingsNow = settings;
        // Khách để lại SĐT → tự tạo đơn nháp (chạy song song, không làm bot trả lời chậm đi). Làm cả khi bot đang tắt.
        if (phoneInMsg) orderP = syncAutoOrder(senderId, { pageId, phone: phoneInMsg, settings, ai: false }).catch((e) => {
          console.error("Lỗi tự tạo đơn:", e.message);
          return reportError("auto_order_failed", "Lỗi tự tạo đơn nháp khi khách để lại SĐT", { "Khách": senderId, "Page": pageId, "Lỗi": errText(e) });
        });
        if (settings.botEnabled === false) {
          // Bot đang tắt — chỉ lưu lại tin nhắn để chủ shop tự trả lời qua trang quản trị
          wantOrderSync = true;
          continue;
        }
        if (!pageBotOn) {
          // Bot của riêng Page này đang tắt — chỉ lưu tin nhắn
          wantOrderSync = true;
          continue;
        }
        if (convBotOff) {
          // Bot đang tắt riêng cho khách này — chỉ lưu tin nhắn để chủ shop tự trả lời
          wantOrderSync = true;
          // Báo chủ shop qua Telegram ngay (không để khách chờ mà không ai biết); lỗi Telegram không ảnh hưởng gì
          const nameForAlert = await getCustomerName(senderId).catch(() => "");
          await notifyBotOffMessage({ conversationId: senderId, name: nameForAlert, text: text || "[ảnh]" }).catch(() => {});
          continue;
        }

        // Bot đang bật → báo "đã xem" NGAY (trước các khoảng chờ gom tin 6-30s và trước hàng chục lượt hỏi dữ liệu),
        // để khách thấy page đã đọc tin. Bot tắt thì không đánh dấu, để chủ shop tự đọc.
        const seenEarlyP = fbAction(senderId, "mark_seen", pageToken);

        // Khách MỚI nhắn liền mấy tin: chờ một chút cho khách gõ xong, chỉ tin CUỐI CÙNG của loạt mới đi tiếp
        // (các tin trước tự dừng) → bot chỉ trả lời 1 lần duy nhất.
        const imageOnly = fbImages.length > 0 && !text;
        let firstWaitMs = Number.isFinite(Number(settings.firstContactWaitSec)) && settings.firstContactWaitSec !== "" && settings.firstContactWaitSec !== undefined && settings.firstContactWaitSec !== null
          ? Math.max(0, Number(settings.firstContactWaitSec)) * 1000
          : FIRST_CONTACT_WAIT_MS;
        if (imageOnly && firstWaitMs > 0) firstWaitMs = Math.max(firstWaitMs, IMAGE_WAIT_MS);
        const firstContact =
          firstWaitMs > 0 &&
          !!messageId &&
          !(await hasOutgoingMessage(senderId).catch(() => true)) &&
          (await getLastOpeningAgeMs(senderId).catch(() => 0)) === null;
        if (firstContact) {
          // Chờ đủ FIRST_CONTACT_WAIT_MS tính từ tin ĐẦU TIÊN của khách (không phải từ tin vừa nhận)
          const firstAge = (await getFirstPendingCustomerAgeMs(senderId).catch(() => 0)) || 0;
          await sleep(Math.max(0, firstWaitMs - firstAge));
          const latestId = await getLatestCustomerMessageId(senderId).catch(() => messageId);
          if (latestId && Number(latestId) > Number(messageId)) {
            console.log("Khách mới nhắn liền nhiều tin → để tin cuối cùng trả lời:", text);
            continue;
          }
        }

        // Tin này do khách gõ TRƯỚC khi câu mở đầu gửi xong (+ chốt an toàn) → thuộc loạt tin đầu, không trả lời riêng.
        // So theo GIỜ KHÁCH GÕ (event.timestamp), không phải giờ webhook đến — Facebook hay gửi webhook trễ vài giây,
        // nên "Xin màu", "Có size k" có thể đến sau khi mở đầu đã gửi dù khách gõ từ trước.
        if (OPENING_BURST_MS > 0 && (await isInOpeningWindow(senderId, messageId, OPENING_BURST_MS).catch(() => false))) {
          console.log("Tin khách gõ trong loạt tin đầu, bỏ qua:", text);
          continue;
        }

        // Khách cũ nhắn liền mấy tin ngắn ("giá sao" / "có ship k" / "size L"): chờ vài giây, chỉ tin cuối trả lời cho cả loạt.
        // Bấm nút/câu hỏi có sẵn (postback) thì trả lời ngay, không chờ.
        if (!firstContact && !event.postback && messageId) {
          let waitMs = REPLY_DEBOUNCE_MS;
          if (BURST_WAIT_MS > 0) {
            const [pend, outAge] = await Promise.all([
              getPendingCustomerMessages(senderId).catch(() => []),
              getLastOutgoingAgeMs(senderId).catch(() => null),
            ]);
            // Tin chữ DÀI (>= SHORT_MSG_WORDS chữ) không chờ gom: trả lời ngay (xem burstWaitApplies)
            if (burstWaitApplies({ text, hasImages: fbImages.length > 0, pendCount: pend.length, outAgeMs: outAge, burstRecentMs: BURST_RECENT_MS, maxWords: SHORT_MSG_WORDS })) waitMs = Math.max(waitMs, BURST_WAIT_MS);
          }
          if (imageOnly && IMAGE_WAIT_MS > 0) waitMs = Math.max(waitMs, IMAGE_WAIT_MS); // ảnh không kèm chữ: chờ 15 giây cho khách nhắn thêm
          // Tin ngắn (< SHORT_MSG_WORDS chữ, không kèm ảnh): chờ 6s cho khách gõ tiếp, chỉ tin cuối của loạt trả lời cho cả loạt
          if (SHORT_MSG_WAIT_MS > 0 && text && !fbImages.length && isShortMessage(text, SHORT_MSG_WORDS)) {
            if (SHORT_MSG_WAIT_MS > waitMs) console.log("Tin ngắn → chờ", Math.round(SHORT_MSG_WAIT_MS / 1000), "giây cho khách nhắn tiếp rồi trả lời 1 lần:", text);
            waitMs = Math.max(waitMs, SHORT_MSG_WAIT_MS);
          }
          // Khách mới đưa MỘT trong 2 (SĐT hoặc địa chỉ) → chờ ĐÚNG 30 giây kể từ lúc nhận tin cho khách gửi nốt, hết giờ mới hỏi phần còn thiếu
          if (PAIR_WAIT_MS > 0 && !imageOnly && (await contactHalfOnly(senderId, text))) {
            if (await contactAiReleasesHold(senderId, text)) {
              console.log("AI: tin này không phải 1 nửa SĐT/địa chỉ → không chờ 30 giây, trả lời ngay:", text);
            } else {
              const holdMs = Math.max(0, PAIR_WAIT_MS - (Date.now() - startedAt)); // tính SAU khi AI xem xong → tổng thời gian chờ vẫn là 30 giây kể từ lúc nhận tin
              console.log("Khách mới đưa 1 nửa SĐT/địa chỉ → chờ", Math.round(holdMs / 1000), "giây cho khách gửi nốt:", text);
              waitMs = Math.max(waitMs, holdMs);
            }
          }
          if (waitMs > 0) await sleep(waitMs);
          if (waitMs > 0 && await hasNewerDifferentCustomerMessage(senderId, messageId, text).catch(() => false)) {
            console.log("Khách nhắn tiếp tin mới → để tin cuối cùng trả lời chung:", text);
            continue;
          }
        }

        // Khách bấm câu hỏi có sẵn nhiều lần / gửi trùng trong vài phút → chỉ trả lời 1 lần
        // (khách mới đã được gom ở bước trên nên không cần kiểm tra trùng)
        if (
          !firstContact &&
          text &&
          !fbImages.length &&
          (await isRepeatedMessage(senderId, text, messageId).catch(() => false))
        ) {
          console.log("Bỏ qua tin trùng của khách:", text);
          await markHandled(senderId).catch(() => {});
          continue;
        }

        // Xếp hàng: nếu bot đang soạn/gửi trả lời cho CHÍNH khách này thì chờ lượt đó xong rồi mới soạn,
        // để lượt này thấy đủ những gì bot vừa nói. Khách khác không bị ảnh hưởng.
        lockToken = await acquireReplyLock(senderId, { waitMs: REPLY_LOCK_WAIT_MS });
        // Trong lúc chờ, chủ shop có thể vừa tắt bot của khách này → kiểm tra lại cho chắc
        if (await isConversationBotOff(senderId).catch(() => false)) {
          console.log("Bot vừa bị tắt cho khách này, bỏ qua:", text);
          // Bot vừa tự tắt sau khi chốt đơn mà khách nhắn thêm → báo chủ shop (Telegram) để không bỏ sót tin của khách
          const nameForAlert2 = await getCustomerName(senderId).catch(() => "");
          await notifyBotOffMessage({ conversationId: senderId, name: nameForAlert2, text: text || "[ảnh]" }).catch(() => {});
          wantOrderSync = true;
          continue;
        }
        // Chờ xong mà khách đã nhắn thêm tin mới → bỏ lượt này, để tin mới nhất trả lời gộp
        if (
          lockToken &&
          !firstContact &&
          !event.postback &&
          messageId &&
          (await hasNewerDifferentCustomerMessage(senderId, messageId, text).catch(() => false))
        ) {
          console.log("Khách đã nhắn thêm trong lúc xếp hàng → bỏ lượt này, chờ tin mới nhất:", text);
          continue;
        }

        // Hiện "đã xem" + "đang gõ" ngay lập tức (gửi song song cho nhanh)
        // (không chờ Facebook trả lời — gửi song song với lúc AI soạn, chờ xong ở ngay sau đó)
        let typingStartedAt = Date.now();
        const typingP = Promise.all([
          seenEarlyP, // "đã xem" đã gửi từ sớm ở trên
          fbAction(senderId, "typing_on", pageToken),
        ]);

        // Soạn câu trả lời. Nếu trong lúc soạn mà có tin khác của bot/chủ shop vừa được gửi (do 2 luồng chạy song song),
        // soạn lại 1 lần với lịch sử mới để không lặp lại/xác nhận lại điều đã nói.
        let reply;
        for (let pass = 0; pass < 2; pass++) {
          const outBefore = await getMaxOutgoingId(senderId).catch(() => null);
          reply = await generateReply(senderId, text, savedImages, settings, pageId, firstContact, startedAt + 50000);
          if (reply.skip) break;
          const outAfter = await getMaxOutgoingId(senderId).catch(() => outBefore);
          if (String(outAfter ?? "") === String(outBefore ?? "")) break;
          console.log("Có tin khác của bot/chủ shop vừa gửi trong lúc soạn → soạn lại với lịch sử mới:", text);
          if (reply.openingProductId) await releaseOpening(senderId, reply.openingProductId).catch(() => {});
          if (pass === 1) reply = { skip: true }; // vẫn bị đổi lần nữa → dừng, tránh trả lời lặp
        }
        await typingP; // đảm bảo "đang gõ" đã gửi xong trước khi gửi tin / tắt "đang gõ"
        if (reply.skip) {
          await fbAction(senderId, "typing_off", pageToken);
          wantOrderSync = true;
          if (reply.deliberate) await markHandled(senderId).catch(() => {}); // bot chủ ý im lặng → không nhắc "khách chưa được trả lời"
          continue;
        }

        // Trong lúc AI soạn câu trả lời (vài giây), khách có thể đã nhắn thêm tin mới →
        // bỏ câu trả lời cũ này, để tin mới nhất trả lời gộp cho cả loạt (tránh bot trả lời lặp lại từng tin).
        if (
          !firstContact &&
          !event.postback &&
          messageId &&
          (await hasNewerDifferentCustomerMessage(senderId, messageId, text).catch(() => false))
        ) {
          console.log("Khách nhắn thêm trong lúc bot soạn → bỏ câu trả lời cho tin:", text, "→ chờ gộp với tin mới hơn");
          if (reply.openingProductId) await releaseOpening(senderId, reply.openingProductId).catch(() => {});
          continue;
        }
        const { messages, images, imageItems, imageNote } = reply;
        openedProductId = reply.openingProductId || null;

        // Khách vừa nhắn thêm tin mới (sau tin đang xử lý) → không gửi nữa, để tin mới nhất trả lời gộp
        const superseded = async () =>
          !firstContact &&
          !event.postback &&
          !!messageId &&
          (await hasNewerDifferentCustomerMessage(senderId, messageId, text).catch(() => false));

        const askGapMs = readAskConfig(settings).askGapMs;
        let sentCount = 0;
        let orderBlockSent = false; // bảng đơn ("Em lên đơn ạ: ... SĐT ...") đã gửi thành công trong lượt này
        let closingSent = false; // đã gửi xong câu chốt "Đơn hàng giao trong khoảng 3-4 ngày..." → hết việc của bot với khách này
        // Chốt đơn xong (đã gửi câu giao hàng 3-4 ngày) → TẮT bot với khách này (chủ shop tự lo tiếp; bật lại bằng nút gạt trong khung chat).
        // Tách thành hàm để gọi được cả khi vòng gửi tin dừng sớm (khách nhắn thêm...) — trước đây thoát sớm là bỏ luôn bước tắt bot.
        const turnOffIfClosed = async () => {
          if (!closingSent || settings?.offAfterOrder === false) return;
          await setConversationBotOff(senderId, true)
            .then(() => console.log("Đã gửi câu chốt đơn → tắt bot với khách này."))
            .catch((e) => console.error("Không tắt được bot sau khi chốt đơn:", e.message));
        };
        const sendTexts = async () => {
          for (let i = 0; i < messages.length; i++) {
            if (i > 0) {
              await fbAction(senderId, "typing_on", pageToken);
              typingStartedAt = Date.now();
            }
            // Giả gõ: tin đầu 0,75s tính từ lúc bắt đầu "đang gõ" (AI soạn lâu rồi thì gửi ngay); tin thứ 2 trở đi 1,25s; tin lên đơn 2s.
            // Trong lúc chờ, khách nhắn thêm → hủy tin này, trả lời tin mới.
            const delayMs = typingDelayMs(i, messages[i]);
            const waitRaw = i > 0 ? delayMs : Math.max(0, delayMs - (Date.now() - typingStartedAt));
            const waitMs = Math.min(waitRaw, Math.max(0, startedAt + 52000 - Date.now())); // không để hàm Vercel (60s) bị cắt giữa chừng
            await sleep(waitMs);
            // Kiểm tra lần cuối ngay trước khi gửi từng tin.
            // NGOẠI LỆ: câu chốt đơn "Đơn hàng giao trong khoảng 3-4 ngày..." đi liền SAU bảng đơn đã gửi → luôn gửi nốt.
            // Lỗi 05/12/2026: khách nhắn thêm đúng lúc giữa bảng đơn và câu chốt → câu chốt bị bỏ, không bao giờ gửi lại → bot không tự tắt.
            const isClosingLine = orderBlockSent && isOrderClosingMessage(messages[i]);
            if (!isClosingLine && (await superseded())) {
              console.log("Khách nhắn thêm ngay trước lúc gửi → dừng, chờ tin mới nhất:", text);
              if (i === 0 && openedProductId) await releaseOpening(senderId, openedProductId).catch(() => {});
              await turnOffIfClosed();
              return false;
            }
            // Chống hỏi lặp. Luật: câu hỏi LẤY THÔNG TIN (màu, size, SĐT, địa chỉ...) mà bot/shop ĐÃ hỏi rồi thì bỏ câu hỏi đó, vẫn gửi phần trả lời.
            // Lần đầu hỏi thì hỏi luôn. Hỏi lại khi khách chưa trả lời là việc của tin nhắn bồi (sau "Thời gian hỏi lại").
            // "Thời gian hỏi lại" = 0 → dùng luật cũ (so với N tin gần nhất). Tin chốt đơn (khách vừa đưa SĐT/địa chỉ) không bị cắt.
            if (!reply.openingProductId && !reply.skipAskClean && !(reply.openingFollowAsk && messages[i] === reply.openingFollowAsk)) {
              let cleaned = messages[i];
              if (askGapMs > 0) {
                const [rows, recent] = await Promise.all([
                  getRecentOutgoingWithAge(senderId, 15).catch(() => []),
                  NO_REPEAT_QUESTION_LAST > 0 ? getRecentOutgoingTexts(senderId, 0, NO_REPEAT_QUESTION_LAST).catch(() => []) : [],
                ]);
                const unblock = reply.unblockTopics || [];
                const { topics } = recentAskedTopics(rows, Infinity);
                // Khách mới đưa MỘT nửa của cặp (chiều cao/cân nặng, SĐT/địa chỉ) → cho hỏi nốt nửa còn lại, không chặn
                let blocked = new Set([...topics].filter((t) => !unblock.includes(t)));
                // Khách đang lo lắng / nghi ngờ (đổi trả, mất ship, xem hàng...) → chỉ trấn an, KHÔNG hỏi thêm màu/size/SĐT/địa chỉ.
                // Việc hỏi lại để tin nhắn bồi lo sau khi khách im.
                if (!unblock.length && isWorryText(text)) blocked = new Set(["mau", "size", "so luong", "so dien thoai", "dia chi", "ten nguoi nhan"]);
                const beforeClean = cleaned;
                cleaned = removeInfoAsks(cleaned, blocked);
                // Khách vừa nhắn mà câu duy nhất của bot bị cắt sạch (vd khách nói "tư vấn size giúp mình" khi bot đã hỏi cân nặng)
                // → KHÔNG được im lặng: gửi lại đúng câu hỏi đó nhưng viết ngắn gọn/khác cách nói.
                if (!cleaned && sentCount === 0 && i === messages.length - 1) {
                  cleaned = softenRepeatedInfoAsks(beforeClean, rows, { neutral: !!reply.hasNotes }) || beforeClean;
                }
                if (cleaned && !unblock.length) cleaned = softenRepeatedInfoAsks(cleaned, rows, { neutral: !!reply.hasNotes });
                // Các câu hỏi KHÁC (không phải lấy thông tin) vẫn không được hỏi y như câu vừa hỏi
                if (cleaned && NO_REPEAT_QUESTION_LAST > 0) {
                  cleaned = removeRepeatedAsks(cleaned, recent, { skipInfo: true });
                }
              } else if (NO_REPEAT_QUESTION_LAST > 0) {
                const recent = await getRecentOutgoingTexts(senderId, 0, NO_REPEAT_QUESTION_LAST).catch(() => []);
                cleaned = removeRepeatedAsks(cleaned, recent);
              }
              if (cleaned !== messages[i]) {
                console.log("Bỏ câu hỏi/xin thông tin hỏi lại quá sớm:", messages[i], "→", cleaned || "(bỏ cả tin)");
                if (!cleaned) continue;
                messages[i] = cleaned; // vẫn gửi phần còn lại của tin
              }
            }
            // Shop đã có SĐT/địa chỉ/tên của khách → bỏ câu xin lại đúng thông tin đó (tin tóm tắt đơn của hệ thống không bị đụng tới)
            // Lỗi 01/12/2026: trước đây cả lượt chốt đơn của hệ thống bị bỏ qua → câu AI viết TRƯỚC bảng đơn ("Chị cho em xin SĐT và địa chỉ...") vẫn lọt ra dù khách đã đưa rồi (xem lib/knownInfo.js)
            if (!protectFromKnownAskCleaner(messages, i, reply.systemOrder) && (reply.knownTopics || []).length) {
              const known = new Set(reply.knownTopics);
              const trimmed = removeInfoAsks(messages[i], known);
              if (trimmed !== messages[i]) {
                console.log("Bỏ câu xin lại thông tin đã có:", messages[i], "→", trimmed || "(bỏ cả tin)");
                if (!trimmed) continue;
                messages[i] = trimmed;
              }
            }
            // Tin có dòng trống → gửi thành nhiều tin Messenger (câu mở đầu quảng cáo giữ nguyên). Vẫn LƯU 1 tin như cũ.
            const parts = reply.openingProductId ? [messages[i]] : splitBubbles(messages[i]);
            const delivered = await sendMessage(senderId, parts[0] || messages[i], pageToken);
            if (!delivered) {
              // Facebook từ chối (quá 24 giờ, token hết hạn...) → KHÔNG lưu như đã gửi, để bot/shop không tưởng khách đã nhận
              if (i === 0) throw new Error("Facebook từ chối tin đầu tiên");
              break;
            }
            await addMessage(senderId, "bot", messages[i], [], pageId).catch((e) =>
              console.error("Không lưu được tin của bot:", e.message)
            );
            for (const part of parts.slice(1)) {
              await fbAction(senderId, "typing_on", pageToken);
              await sleep(Math.min(typingDelayMs(1, part), Math.max(0, startedAt + 52000 - Date.now())));
              if (!(await sendMessage(senderId, part, pageToken))) {
                console.warn("Facebook không nhận phần sau của tin:", part);
                break;
              }
            }
            sentCount++;
            if (looksLikeOrderBlock(messages[i])) orderBlockSent = true;
            // Chỉ tính là chốt xong khi BẢNG ĐƠN đã gửi rồi, câu giao hàng 3-4 ngày gửi sau đó
            else if (orderBlockSent && isOrderClosingMessage(messages[i])) closingSent = true;
          }
          await turnOffIfClosed();
          if (!sentCount) await fbAction(senderId, "typing_off", pageToken); // bỏ hết câu (toàn câu hỏi quá sớm) → tắt "đang gõ"
          return true;
        };

        const sendImages = async () => {
          if (!images.length) return;
          if (await superseded()) return; // khách đã nhắn thêm → không gửi ảnh cũ
          // Ảnh dừng ở giây 70 (tính từ lúc nhận tin), chừa 50s (maxDuration 120) cho các dòng chữ.
          const deadline = startedAt + 70000;
          const { sent, errors } = await deliverImages({
            recipientId: senderId, urls: images, token: pageToken, cache: attachmentCache(pageId), deadline,
          });
          if (errors.length) {
            console.error("Gửi ảnh lỗi:", errors.join(" | "));
            await reportError("fb_send_image", "Không gửi được ảnh cho khách", { "Khách": senderId, "Page": pageId, "Lỗi": errors.join("\n") }, { gapMs: 30 * 60 * 1000 });
          }
          // Chỉ lưu những ảnh khách THỰC SỰ nhận được
          if (sent.length) {
            const note = sent.length === images.length ? imageNote : String(imageNote || "").replace(`${images.length} ảnh`, `${sent.length} ảnh`);
            await addMessage(senderId, "bot", note, sent, pageId).catch(() => {});
          }
        };

        if (openedProductId) {
          // Câu mở đầu quảng cáo: gửi ẢNH MẪU trước, rồi mới gửi câu mở đầu (giá, ưu đãi...)
          await sendImages();
          if (images.length) {
            await fbAction(senderId, "typing_on", pageToken);
            typingStartedAt = Date.now();
          }
          await sendTexts();
        } else {
          const sent = await sendTexts();
          if (sent) await sendImages();
        }
        wantOrderSync = true;
      } catch (err) {
        console.error("Lỗi xử lý tin nhắn:", err);
        await reportError("webhook_exception", "Lỗi khi xử lý tin nhắn của khách (khách có thể đã nhận câu xin lỗi)", {
          "Khách": senderId,
          "Page": pageId,
          "Tin khách": text || (fbImages.length ? "[ảnh]" : ""),
          "Lỗi": errText(err),
        }, { gapMs: 5 * 60 * 1000 });
        if (openedProductId) await releaseOpening(senderId, openedProductId).catch(() => {});
        if (!SILENT_ON_ERROR) {
          await sendMessage(
            senderId,
            "Dạ shop xin lỗi, hệ thống đang bận xíu, mình nhắn lại giúp shop sau ít phút nha!",
            pageToken
          ).catch(() => {});
        }
      } finally {
        if (lockToken) await releaseReplyLock(senderId, lockToken);
        // Sau khi đã nhả khóa (khách nhắn tiếp không bị chờ): hoàn tất việc tự tạo đơn, rồi điền thêm địa chỉ/sản phẩm cho đơn đó
        if (orderP) await orderP;
        if (wantOrderSync && settingsNow) {
          // Khách gửi SĐT bằng ẢNH CHỤP (tin không có chữ SĐT): lấy số bot vừa đọc từ ảnh và đã lưu vào hồ sơ khách để vẫn tự tạo đơn nháp
          let phoneForOrder = phoneInMsg;
          if (!phoneForOrder && Array.isArray(fbImages) && fbImages.length) {
            phoneForOrder = (await getCustomerInfo(senderId).catch(() => ({})))?.phone || "";
          }
          await syncAutoOrder(senderId, { pageId, phone: phoneForOrder || phoneInMsg, settings: settingsNow, ai: true, budgetMs: 52000 - (Date.now() - startedAt) }).catch((e) => {
            console.error("Lỗi cập nhật đơn tự tạo:", e.message);
            return reportError("auto_order_update_failed", "Lỗi cập nhật đơn tự tạo (điền địa chỉ/sản phẩm)", { "Khách": senderId, "Page": pageId, "Lỗi": errText(e) });
          });
        }
      }
    }
  }

  // Nhắn "bồi" 1 câu lấy thông tin cho khách im lặng quá thời gian đã cài (chạy kèm, tối đa ~14 giây, chỉ khi còn dư thời gian)
  if (Date.now() - startedAt < 30000) {
    try {
      await maybeRunNudge(await getSettings());
    } catch (e) {
      console.error("Lỗi nhắn bồi (chạy kèm):", e.message);
    }
    // Nhắc chủ shop các khách chờ quá lâu chưa ai trả lời (Telegram)
    try {
      await runUnansweredWatch();
    } catch (e) {
      console.error("Lỗi nhắc khách chờ (chạy kèm):", e.message);
    }
  }

}

// ---- Tin nhắn chủ Page tự gửi bằng điện thoại: lưu vào lịch sử để hiện trên web quản lý ----
// Với echo: sender.id = ID của Page, recipient.id = ID của khách.
// app_id = app đã gửi tin. Tin do chính bot/trang quản trị này gửi thì app_id trùng FB_APP_ID
// (những tin đó đã được lưu ngay lúc gửi nên phải bỏ qua để không bị lưu 2 lần).
// Tin gửi từ điện thoại/Page Inbox thì không có app_id, hoặc là app khác của Facebook.
// ID của chính app bot này (để phân biệt tin bot gửi với tin chủ shop nhắn bằng điện thoại / Business Suite).
// Ưu tiên biến FB_APP_ID; nếu chưa khai báo thì hỏi Facebook bằng token của Page (nhớ lại, chỉ hỏi 1 lần).
let cachedOwnAppId = null;
async function getOwnAppId(pageToken) {
  if (process.env.FB_APP_ID) return String(process.env.FB_APP_ID);
  if (cachedOwnAppId) return cachedOwnAppId;
  if (!pageToken) return null;
  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/app?access_token=${encodeURIComponent(pageToken)}`);
    const d = await res.json().catch(() => ({}));
    if (d && d.id) cachedOwnAppId = String(d.id);
  } catch {}
  return cachedOwnAppId;
}

async function handleEcho(event, pageId, pageToken) {
  const customerId = event.recipient?.id;
  const msg = event.message || {};
  if (!customerId || !msg.mid) return;

  const ownAppId = await getOwnAppId(pageToken);
  const echoAppId = msg.app_id ? String(msg.app_id) : null;
  // Chỉ bỏ qua khi CHẮC CHẮN là tin do chính bot này gửi (đã được lưu lúc gửi).
  // Tin gửi từ điện thoại / Messenger / Business Suite có app_id khác hoặc không có → luôn lưu để hiện trên web.
  console.log("Echo từ chủ Page:", { echoAppId, ownAppId, hasText: Boolean(msg.text), attachments: (msg.attachments || []).length });
  if (ownAppId && echoAppId === ownAppId) return;

  const text = msg.text || "";
  const images = (msg.attachments || [])
    .filter((a) => a.type === "image" && a.payload?.url && !a.payload?.sticker_id)
    .map((a) => a.payload.url);
  if (!text && !images.length) return;

  // Facebook có thể gửi lại cùng 1 echo → chỉ xử lý 1 lần
  if (!(await claimEvent("echo:" + msg.mid).catch(() => true))) return;

  // Phòng khi FB_APP_ID chưa khai báo: nếu bot/admin vừa gửi đúng câu này thì không lưu lại lần nữa
  if (text && (await isRecentOutgoingDuplicate(customerId, text).catch(() => false))) return;
  // Bot gửi 1 tin thành nhiều phần (lib/bubbles.js) → tiếng vọng từng phần cũng là tin của bot, không phải chủ shop nhắn
  if (text && !ownAppId) {
    const recent = await getRecentOutgoingTexts(customerId, 60, 5).catch(() => []);
    if (recent.some((t) => splitBubbles(t).some((p) => fixGluedSize(p) === text))) return;
  }

  await addMessage(customerId, "admin", text, images, pageId);
}

// ---- Câu mở đầu quảng cáo: khách hỏi giá lần đầu → gửi câu soạn sẵn + ẢNH MẪU (không gửi ảnh thực tế) ----
const MAX_OPENING_IMAGES = 10;
const QUIET_AFTER_OPENING_MS = OPENING_BURST_MS; // hết thời gian chốt an toàn sau câu mở đầu thì khách hỏi giá tiếp → AI trả lời bình thường (trong 15s đầu thì im lặng)
const QUIET_AFTER_PRESET_MS = OPENING_BURST_MS; // giống trên: chỉ im lặng trong khoảng chốt an toàn ngắn, sau đó khách nhắn gì AI cũng trả lời

/** Tin ngắn hỏi giá kiểu "Giá sản phẩm bao nhiêu?", "giá sao shop", "bn vậy"... */
function isPriceInquiry(text, maxLen = 50) {
  const t = norm(text);
  if (!t || t.length > maxLen) return false;
  if (/gia dinh|gia toc|gia dung/.test(t)) return false;
  return /\b(gia|bao nhieu|bao nhiu|bn|bao tien|nhieu tien|price)\b/.test(t);
}

function splitScript(script) {
  const chunks = [];
  let cur = "";
  for (const para of script.trim().split(/\n{2,}/)) {
    if (cur && (cur + "\n\n" + para).length > 1900) {
      chunks.push(cur);
      cur = para;
    } else {
      cur = cur ? cur + "\n\n" + para : para;
    }
  }
  if (cur) chunks.push(cur.slice(0, 2000));
  return chunks;
}

/** Các tin nhắn mở đầu: câu mở đầu chính + các tin phụ (nút "+" trong cài đặt sản phẩm), gửi lần lượt theo thứ tự. */
function openingMessages(p) {
  const extras = (Array.isArray(p.openingExtras) ? p.openingExtras : [])
    .map((t) => String(t || "").trim())
    .filter(Boolean)
    .map((t) => t.slice(0, 2000));
  return [...splitScript(p.openingScript), ...extras];
}

function openingAlreadySent(history, p) {
  const first = splitScript(p.openingScript)[0];
  return history.some((m) => m.from !== "customer" && m.text === first);
}

function openingReply(p) {
  // Mở đầu chỉ gửi những ảnh chủ shop đã tick. Ảnh không tick để dành, khách hỏi mới gửi.
  const images = openingImageList(p, MAX_OPENING_IMAGES);
  const labels = p.imageLabels || {};
  return {
    messages: openingMessages(p),
    images,
    imageItems: images.map((url) => ({ url, title: labels[url] || p.name })),
    imageNote: images.length ? `📷 [Bot đã gửi ${images.length} ảnh mẫu của "${p.name}" cùng câu mở đầu]` : "",
    openingProductId: p.id,
  };
}

// ---- Gọi Google Gemini API: soạn câu trả lời + quyết định có gửi ảnh không ----
const MAX_IMAGES = 10;
// Câu dùng khi AI lỗi — không được đưa vào lịch sử để model không bắt chước
const FALLBACK_TEXT = "Dạ mình chờ shop một chút, shop kiểm tra rồi phản hồi mình ngay ạ.";
const LEGACY_FALLBACK_TEXT = "Dạ anh/chị chờ shop một chút, shop kiểm tra rồi phản hồi mình ngay ạ."; // bản cũ còn nằm trong lịch sử chat
const OLD_FALLBACK = "Dạ shop chưa rõ ý anh/chị lắm";

/** Tải ảnh (link Blob/Facebook) về dạng base64 để đưa cho Gemini xem. Lỗi thì bỏ qua. */
async function fetchImagePart(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) return null;
    const mimeType = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
    return { inlineData: { mimeType, data: buf.toString("base64") } };
  } catch {
    return null;
  }
}

/**
 * Gemini/máy chủ đôi khi trả về câu báo lỗi tiếng Anh (vd "An error occurred.") như thể là câu trả lời.
 * Những câu này TUYỆT ĐỐI không được gửi cho khách → coi như AI chưa trả lời, để hệ thống thử lại.
 */
function isErrorText(t) {
  const x = String(t || "").trim();
  if (!x) return false;
  if (/^[\[{]/.test(x)) return false; // JSON thật thì để phần phân tích JSON xử lý
  const hasVietnamese = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(x);
  if (hasVietnamese) return false;
  if (/\b(error|errors|exception|failed|failure|something went wrong|internal server|unavailable|overloaded|quota|rate limit|try again|unable to|cannot|can't|sorry)\b/i.test(x)) return true;
  // Câu ngắn hoàn toàn tiếng Anh, không có chữ có dấu → nhiều khả năng không phải câu trả lời cho khách
  return x.length < 80 && /^[\x00-\x7F]+$/.test(x) && /\b(the|an|a|is|was|occurred|please)\b/i.test(x);
}

/** Xoá mọi ghi chú nội bộ kiểu "📷 [Bot đã gửi ...]" mà AI lỡ bắt chước viết vào tin gửi khách. */
function stripBotNotes(t) {
  return fixUnitWords(String(t || ""))
    .replace(/📷?\s*\[\s*(Bot|Shop|Hệ thống|Khách)\s+đã\s+gửi[^\]]*\]?/gi, "")
    .replace(/\[\s*(Bot|Shop)\s+đã\s+gửi[^\]]*\]/gi, "")
    .replace(/📷/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** AI đôi khi nhét tên trường kỹ thuật (send_images, customer_info...) vào danh sách tin nhắn → tuyệt đối không gửi cho khách. */
const isInternalToken = (t) => /^[\W_]*(send_images|use_opening_product|customer_info|no_reply|messages|tinh_huong)\b/i.test(String(t || ""));

/** Đổi lịch sử chat trong DB thành contents của Gemini (xen kẽ user/model, kết thúc bằng user). */
async function buildContents(history, latestText, latestImages) {
  const items = [];
  for (const m of history) {
    const isCustomer = m.from === "customer";
    if (!isCustomer && (m.text.startsWith(OLD_FALLBACK) || m.text === FALLBACK_TEXT || m.text === LEGACY_FALLBACK_TEXT || isErrorText(m.text))) continue;
    const imgs = isCustomer ? m.images || [] : [];
    const text = m.text || (imgs.length ? `[Khách gửi ${imgs.length} ảnh]` : "");
    if (text) items.push({ role: isCustomer ? "user" : "model", text, images: imgs });
  }
  const last = history[history.length - 1];
  if (!last || last.from !== "customer" || (last.text || "") !== (latestText || "")) {
    // phòng khi chưa lưu kịp tin mới nhất vào DB
    const imgs = latestImages || [];
    items.push({ role: "user", text: latestText || `[Khách gửi ${imgs.length} ảnh]`, images: imgs });
  }

  // Chỉ cho bot "nhìn" tối đa 2 ảnh gần nhất của khách
  let budget = 2;
  for (let i = items.length - 1; i >= 0 && budget > 0; i--) {
    if (items[i].role !== "user") continue;
    const urls = items[i].images.slice(0, budget);
    budget -= urls.length;
    items[i].parts = (await Promise.all(urls.map(fetchImagePart))).filter(Boolean);
  }

  const contents = [];
  for (const it of items) {
    const last = contents[contents.length - 1];
    const extra = it.parts || [];
    if (last && last.role === it.role) {
      last.parts[0].text += "\n" + it.text;
      last.parts.push(...extra);
    } else {
      contents.push({ role: it.role, parts: [{ text: it.text }, ...extra] });
    }
  }
  while (contents.length && contents[0].role !== "user") contents.shift();
  return contents;
}

/**
 * AI trả về JSON bị cắt dở / hỏng → vớt lấy phần chữ trả lời, TUYỆT ĐỐI không gửi nguyên đoạn JSON cho khách.
 * Không phải JSON (AI trả chữ thường) thì dùng luôn. Không vớt được gì → trả mảng rỗng (hệ thống sẽ gọi AI lại).
 */
function salvageMessages(raw) {
  const t = String(raw || "").replace(/```json|```/g, "").trim();
  if (!t || isErrorText(t)) return [];
  if (!/^[\[{]/.test(t) && !/"messages"\s*:/.test(t) && !/"use_opening_product"|"send_images"|"customer_info"|"tinh_huong"/.test(t)) {
    return cleanReplyList([t]); // chữ bình thường, không phải JSON (đã bóc phần phân tích/chữ lạ nếu AI lỡ viết ra)
  }
  const out = [];
  const m = t.match(/"messages"\s*:\s*\[([\s\S]*)/);
  if (m) {
    const re = /"((?:[^"\\]|\\.)*)"/g;
    let x;
    while ((x = re.exec(m[1])) && out.length < 2) {
      try {
        out.push(JSON.parse(`"${x[1]}"`));
      } catch {}
    }
  }
  return out;
}

/**
 * Chỉ giữ thông tin mà khách THỰC SỰ đã nhắn (chống AI đoán bừa/bịa rồi lưu làm thật):
 * SĐT phải có đúng dãy số trong tin khách; tên/địa chỉ/màu-size phải có phần lớn từ xuất hiện trong tin khách.
 */
// ---- Cặp thông tin hỏi gộp: (chiều cao + cân nặng), (SĐT + địa chỉ). Khách mới đưa MỘT nửa → được hỏi nốt nửa còn lại dù shop đã hỏi cặp này trước đó ----
// HEIGHT_RE / WEIGHT_RE lấy từ lib/replyDedupe.js (hiểu cả 1,47m, 1.47m, 45 ký...)
// Lỗi 04/12/2026: trước đây dùng /(?:\+?84|0)\d{9}/ (khớp cả khi dãy số dài hơn/ngắn hơn, ghép số qua nhiều tin) → số sai vẫn lọt.
// Giờ dùng đúng bộ kiểm tra chung lib/phoneCheck.js (10 số hợp lệ; chữ o gõ nhầm thay số 0 vẫn tính là 0).
const hasPhoneText = (t) => !!extractPhone(String(t ?? ""));

function partialPairTopics({ history, currentTexts, mergedInfo, verified, bodySized = true }) {
  const out = new Set();
  const cur = (currentTexts || []).join(" \n ");
  // SĐT + địa chỉ: tin này khách đưa SĐT mà chưa có địa chỉ, hoặc ngược lại
  const phoneNow = hasPhoneText(cur);
  // Chỉ tính khi chính tin khách vừa nhắn có địa chỉ (verified.address là địa chỉ lấy từ cả lịch sử chat → lượt nào cũng đúng, làm bot hỏi lại SĐT dồn dập)
  const addrNow = addressInTexts(currentTexts, verified?.address);
  const hasPhone = !!String(mergedInfo?.phone || "").trim() || phoneNow;
  const hasAddr = !!String(mergedInfo?.address || "").trim();
  if (phoneNow && !hasAddr) out.add("dia chi");
  if (addrNow && !hasPhone) out.add("so dien thoai");
  // Chiều cao + cân nặng: xét các tin khách từ sau lần shop hỏi size ĐẦU TIÊN (gồm cả tin hiện tại)
  const list = history || [];
  const firstAsk = list.findIndex((m) => m.from !== "customer" && askedTopics(m.text || "").has("size"));
  // Chỉ quần áo/giày... mới có cặp chiều cao + cân nặng (vòi nước, chậu... khách nói "cao 30cm", "5kg" là thông số khác)
  if (bodySized && firstAsk >= 0) {
    const before = list.slice(firstAsk + 1).filter((m) => m.from === "customer").map((m) => m.text || "");
    const all = before.concat(currentTexts || []).join(" \n ");
    const curH = HEIGHT_RE.test(cur), curW = WEIGHT_RE.test(cur);
    const hasH = HEIGHT_RE.test(all), hasW = WEIGHT_RE.test(all);
    if ((curH || curW) && !(hasH && hasW)) out.add("size");
  }
  return out;
}

const ADDRESS_UNIT_WORDS = new Set("phuong xa quan huyen tinh tp tx tt thon".split(" "));

function verifyCustomerInfo(info, history, latestText, { imageEvidence = false } = {}) {
  const customerTexts = (history || []).filter((m) => m.from === "customer").map((m) => m.text || "");
  customerTexts.push(latestText || "");
  const blob = norm(customerTexts.join(" \n "));
  const blobClean = blob.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ");
  const blobWords = new Set(blobClean.split(" ").filter(Boolean));
  const digits = fixPhoneO(customerTexts.join(" \n ")).replace(/\D/g, ""); // chữ o khách gõ nhầm thay số 0 vẫn tính là 0
  const out = {};
  for (const k of ["name", "phone", "address", "variant"]) {
    const v = typeof info[k] === "string" ? info[k].trim() : "";
    if (!v) continue;
    if (k === "phone") {
      // Lỗi 04/12/2026: trước đây chỉ đòi "từ 9 số trở lên" → SĐT thiếu 1 số (096526378) vẫn được nhận và báo đơn.
      // Giờ SĐT phải ĐÚNG dạng (lib/phoneCheck.js) và số đó phải có trong chữ khách nhắn.
      const okPhone = cleanVnPhone(v);
      if (okPhone && digits.includes(okPhone.replace(/^0/, ""))) out.phone = okPhone;
      continue;
    }
    // Khách chỉ nói nơi ở ("Tp Cần Thơ") để hỏi ship → chưa phải địa chỉ nhận hàng, không lưu (nếu lưu, bot tưởng đã đủ địa chỉ)
    if (k === "address" && isLocationOnlyText(v)) continue;
    // Bỏ dấu câu ("4,", "TP.") và bỏ chữ đơn vị hành chính (phường, xã, tp, tỉnh...) vì AI hay viết đầy đủ còn khách viết tắt ("p", "tp")
    let tokens = norm(v).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
    if (k === "address") tokens = tokens.filter((tk) => !ADDRESS_UNIT_WORDS.has(tk));
    if (!tokens.length) continue;
    const hit = tokens.filter((tk) => blobWords.has(tk) || (tk.length >= 3 && blobClean.includes(tk))).length;
    if (hit / tokens.length >= 0.6) out[k] = v;
  }
  // Khách gửi ẢNH CHỤP có SĐT/địa chỉ (shop vừa xin): AI đọc từ ảnh, chữ khách nhắn không có → nhận nếu đúng dạng SĐT/địa chỉ (lib/imageContact.js)
  if (imageEvidence) {
    const fromImg = acceptImageContact(info, history);
    if (!out.phone && fromImg.phone) out.phone = fromImg.phone;
    if (!out.address && fromImg.address && !isLocationOnlyText(fromImg.address)) out.address = fromImg.address;
  }
  return out;
}

function parseModelJson(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {}
    }
    return null;
  }
}

// Từ đệm cuối câu — bỏ đi khi so sánh ("màu đen nha" = "màu đen")
const FILLER_WORDS = new Set(["da", "a", "nha", "nhe", "nhen", "ha", "hen", "oi", "vang", "ok", "oke", "roi", "do", "di", "chi", "anh", "em"]);
// Dấu hiệu khách đang HỎI (không phải chỉ nhắc lại thông tin)
const QUESTION_RE = /(^| )(k|ko|khong|chua|sao|nao|dau|gi|may|bao nhieu|bao lau|the nao|duoc khong|co khong)( |$)/;

/**
 * Tin khách chỉ NHẮC LẠI thông tin mà bot/chủ shop vừa nói SAU tin đó (vd khách nhắn "Màu đen" cùng lúc với địa chỉ,
 * bot trả lời gộp "lên đơn màu đen..." xong, tin "Màu đen" lại được xử lý riêng → không cần trả lời thêm).
 * Kiểm tra bằng code, không phụ thuộc AI tuân thủ prompt.
 */
function isEchoOfShopReply(history, customerMessage) {
  const raw = String(customerMessage || "");
  if (!raw.trim() || raw.includes("?")) return false;
  let words = normKey(raw).split(" ").filter(Boolean);
  while (words.length && FILLER_WORDS.has(words[words.length - 1])) words.pop();
  while (words.length && FILLER_WORDS.has(words[0])) words.shift();
  if (!words.length || words.length > 5) return false;
  const key = words.join(" ");
  if (key.length < 3 || QUESTION_RE.test(key)) return false;

  // Vị trí tin khách này trong lịch sử; sau nó chỉ được có tin bot/chủ shop (không có tin khách mới hơn)
  let idx = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].from === "customer" && normKey(history[i].text || "") === normKey(raw)) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return false;
  const after = history.slice(idx + 1);
  if (!after.length || after.some((m) => m.from === "customer")) return false;
  return after.some((m) => (" " + normKey(m.text || "") + " ").includes(" " + key + " "));
}

// Bọc ngoài: lưu kết quả AI soát đơn và chặn chốt đơn khi chưa chắc (áp cho mọi đường trả lời bên trong)
async function generateReply(senderId, ...args) {
  const box = {};
  const reply = await generateReplyCore(box, senderId, ...args);
  const check = box.check;
  if (reply?.messages) reply.messages = removeJokes(reply.messages);
  if (!check || !reply) return reply;
  // Bảng giá đếm ra số khác AI soát → coi là chưa chắc, không lên đơn
  if (box.applied && box.ladderQty?.() && box.ladderQty() !== check.total) check.unsure.push("so_luong");
  if (!check.failed) await saveOrderCheck(senderId, check, box.applied);
  const shop = (box.history || []).filter((m) => m.from !== "customer").map((m) => String(m.text || ""));
  const tone = pronounsFrom(shop.slice(-6).reverse().join("\n"), "");
  const closing = isClosingReply(reply.messages, looksLikeOrderBlock);
  const ruleRead = (box.status?.list || []).filter((x) => x.picked?.length).map((x) => `${x.attr.name.toLowerCase()} ${x.picked.join(" và ")}`).join(", ");
  const gate = gateReply({ check, messages: reply.messages, lastShopTexts: shop.slice(-3), kh: tone.kh, tu: tone.tu, closing, ready: box.contactKnown, fallbackSummary: ruleRead });
  if (!gate) return reply;
  const who = (await getCustomerName(senderId).catch(() => "")) || "khách";
  await notifyOwner(`order-check:${senderId}`, `⚠️ Đơn của ${who} chưa chắc (${check.failed ? "AI soát đơn lỗi" : check.unsure.join(", ")}). Bạn vào chat kiểm tra giúp.`, { gapMs: 10 * 60 * 1000 }).catch(() => {});
  if (gate.repeat) return reply;
  console.log("AI soát đơn chưa chắc → hỏi lại, chưa lên đơn:", gate.messages[0]);
  return { ...reply, messages: gate.messages, ...(closing ? { images: [], imageItems: [], imageNote: "" } : {}), skipAskClean: true };
}

async function saveOrderCheck(senderId, check, applied) {
  try {
    const sql = await getSql();
    const data = { orderSkip: check.skip, orderCheckQty: applied ? check.total : 0 };
    await sql`UPDATE conversations SET info = COALESCE(info, '{}'::jsonb) || ${JSON.stringify(data)}::jsonb WHERE id = ${senderId}`;
  } catch (e) {
    console.error("Không lưu được kết quả soát đơn:", e.message);
  }
}

async function generateReplyCore(box, senderId, customerMessage, customerImages, settings, pageId, firstContact = false, hardDeadline = Date.now() + 50000) {
  const fallback = { messages: [FALLBACK_TEXT], images: [], imageItems: [], imageNote: "" };

  // Chỉ lấy sản phẩm của đúng Page đang nhận tin (+ sản phẩm dùng chung cho mọi Page)
  // Đọc sản phẩm + lịch sử chat SONG SONG
  const [allProducts, historyRes] = await Promise.all([
    getProducts(),
    getRecentMessages(senderId, 22, OPENING_BURST_MS).then(
      (h) => ({ ok: true, h }),
      (e) => ({ ok: false, e })
    ),
  ]);
  const products = filterProductsForPage(allProducts, pageId);

  let history = [];
  try {
    // Bộ nhớ 22 tin gần nhất, nhưng bỏ các tin khách gõ trong loạt tin đầu (chỉ để kích hoạt ảnh + câu mở đầu)
    if (!historyRes.ok) throw historyRes.e;
    history = historyRes.h;
    // Lịch sử bắt đầu bằng tin của bot (câu mở đầu) → thêm 1 dòng giữ chỗ để AI biết bot đã gửi mở đầu rồi
    if (history.length && history[0].from !== "customer") {
      history.unshift({ from: "customer", text: "(khách mới nhắn hỏi thông tin sản phẩm)", images: [] });
    }
  } catch (e) {
    console.error("Không đọc được lịch sử chat:", e.message);
  }

  // Suy ra sản phẩm khách đang hỏi: từ câu quảng cáo/tên sản phẩm trong tin nhắn → nhớ lại cho các tin sau
  let match = matchProduct(customerMessage, products);
  if (firstContact) {
    // Khách mới nhắn nhiều tin: tìm sản phẩm trong CẢ loạt tin (câu quảng cáo có sẵn ưu tiên nhất)
    const pending = await getPendingCustomerMessages(senderId).catch(() => []);
    for (const m of pending) {
      const mm = m.text ? matchProduct(m.text, products) : null;
      if (mm && (!match || (mm.exact && !match.exact))) match = mm;
    }
  }
  // Ghi nhớ sản phẩm / đọc sản phẩm đang hỏi / kiểm tra chủ shop đã nhắn chưa — chạy song song
  const [, storedProductId, adminHandled] = await Promise.all([
    match ? setCurrentProduct(senderId, match.product.id).catch(() => {}) : null,
    match ? null : getCurrentProduct(senderId).catch(() => null),
    // Chủ shop đã tự nhắn hỏi khách hộ bot → khách trả lời thì AI trả lời luôn, không gửi câu mở đầu quảng cáo nữa
    firstContact ? false : hasAdminMessage(senderId).catch(() => false),
  ]);
  let currentId = match?.product.id || storedProductId;
  if (!currentId && products.length === 1) currentId = products[0].id;
  const currentProduct = products.find((p) => String(p.id) === String(currentId)) || null;

  // Khách MỚI (dù nhắn 1 hay nhiều tin, nội dung gì cũng được): chỉ gửi ảnh mẫu + câu mở đầu của sản phẩm.
  // Những gì khách hỏi thêm sẽ được trả lời ở lần khách nhắn tiếp theo.
  if (firstContact) {
    let target = match?.product || currentProduct;
    let usedDefault = false;
    if (!target && FIRST_CONTACT_DEFAULT_OPENING) {
      target = products.find((p) => (p.openingScript || "").trim()) || null;
      usedDefault = !!target;
    }
    if (target && (target.openingScript || "").trim()) {
      const sentBefore = openingAlreadySent(history, target);
      const claim = await claimOpening(senderId, target.id).catch(() => ({ claimed: true, ageMs: 0 }));
      if (claim.claimed && !sentBefore) {
        // Nhớ sản phẩm vừa gửi để các câu hỏi tiếp theo của khách hiểu đúng đang nói về sản phẩm nào
        if (usedDefault) await setCurrentProduct(senderId, target.id).catch(() => {});
        return openingReply(target);
      }
      if (!claim.claimed && claim.ageMs < OPENING_BURST_MS) return { skip: true };
    }
  }

  // Đường tắt (không cần gọi AI): khách bấm câu hỏi quảng cáo có sẵn, hoặc hỏi giá → câu mở đầu + ảnh mẫu
  if (!customerImages.length && !adminHandled) {
    const isPreset = !!match?.exact;
    const target = isPreset
      ? match.product
      : isPriceInquiry(customerMessage, match ? 120 : 50)
        ? match?.product || currentProduct
        : null;

    if (target && (target.openingScript || "").trim()) {
      // Cuộc trò chuyện cũ (trước khi có bảng theo dõi) thì dò trong lịch sử xem đã gửi mở đầu chưa
      const sentBefore = openingAlreadySent(history, target);
      const claim = await claimOpening(senderId, target.id).catch(() => ({ claimed: true, ageMs: 0 }));
      if (claim.claimed && !sentBefore) return openingReply(target);
      // Đã gửi mở đầu rồi: khách bấm lại/hỏi lại ngay sau đó thì im lặng, hết khoảng đó mới để AI trả lời
      if (!claim.claimed && claim.ageMs < (isPreset ? QUIET_AFTER_PRESET_MS : QUIET_AFTER_OPENING_MS)) {
        return { skip: true };
      }
    }
  }

  // Khách chỉ nhắc lại đúng thông tin shop vừa nói ngay sau tin đó (race giữa 2 luồng xử lý) → không trả lời thêm
  if (!firstContact && !customerImages.length && isEchoOfShopReply(history, customerMessage)) {
    console.log("Tin khách chỉ lặp lại thông tin bot vừa chốt → không trả lời:", customerMessage);
    return { skip: true };
  }

  const askGapMs = readAskConfig(settings).askGapMs;
  // Đọc cùng lúc: tên + thông tin khách, tin chờ trả lời, tuổi tin bot gần nhất, các tin bot vừa gửi, khóa API
  const [customerName, customerInfo, pendingMsgs, outAgeMs, askRows, apiKeys, customerOrders] = await Promise.all([
    getCustomerName(senderId).catch(() => null),
    getCustomerInfo(senderId).catch(() => ({})),
    // Các tin khách chưa được trả lời (khách nhắn liên tiếp) — dùng cho cả việc tìm tình huống giống + gom trả lời 1 lần
    firstContact ? [] : getPendingCustomerMessages(senderId).catch(() => []),
    firstContact ? null : getLastOutgoingAgeMs(senderId).catch(() => null),
    askGapMs > 0 && !firstContact ? getRecentOutgoingWithAge(senderId, 15).catch(() => []) : [],
    getAllRawKeys(),
    // Đơn khách đã đặt (để bot biết khách đặt từ ngày nào, đã bao nhiêu ngày) — lỗi thì bỏ qua
    listOrders(senderId).catch(() => []),
  ]);
  // Đơn hệ thống TỰ TẠO khi khách để lại SĐT mà chủ shop chưa xác nhận thì chưa tính là khách đã đặt hàng (bot vẫn chat/hỏi thông tin như bình thường)
  const orderContext = buildOrderContext(customerOrders.filter((o) => !isUnconfirmedAuto(o) && o.status !== "returned"), settings.botPrompt);
  // Các câu trả lời chuẩn chủ shop đã dạy ở trang "Dạy bot" (lỗi thì bỏ qua, không ảnh hưởng việc trả lời khách)
  const trainQueries = [customerMessage, ...pendingMsgs.map((m) => (m.text || "").trim()).filter(Boolean).slice(-4).reverse()];
  // ---- Đoán tình huống & ngữ cảnh khách trước khi trả lời ----
  // Lớp 2: nhãn tình huống bằng luật từ khoá (không tốn AI) → tìm câu đã dạy đúng nhóm hơn.
  const ruleLabel = detectSituation(trainQueries);
  // Lớp 3: AI phân loại riêng (model nhẹ, tối đa ~4,5s) — CHỈ khi tin dễ hiểu sai: phàn nàn, mặc cả, đổi trả, phân vân, tin quá ngắn, khách đã có đơn.
  // Lỗi / timeout / không chắc → bỏ qua, bot chạy như cũ.
  // Mặc định TẮT để tiết kiệm quota (mỗi tin tốn thêm 1-2 request). Bật lại bằng biến môi trường SITUATION_AI=1.
  const classifyNow =
    process.env.SITUATION_AI === "1" &&
    !firstContact &&
    shouldClassify({
      customerMessage,
      label: ruleLabel,
      hasOrder: !!orderContext,
      hasImages: customerImages.length > 0,
      historyLen: history.length,
    });
  const situationPromise = classifyNow
    ? classifySituation({
        history,
        customerMessage,
        pendingTexts: pendingMsgs.map((m) => (m.text || "").trim()).filter(Boolean),
        orderBrief: orderContext,
        productName: currentProduct?.name || "",
        keys: apiKeys,
      }).catch(() => null)
    : Promise.resolve(null);
  const contentsPromise = buildContents(history, customerMessage, customerImages); // tải ảnh khách gửi chạy song song với lớp phân loại
  const situation = await situationPromise;
  if (classifyNow) console.log("---- Phân loại tình huống (lớp 3):", situation ? JSON.stringify(situation) : "(bỏ qua / lỗi)");
  const aiLabelOk = !!situation && situation.do_chac !== "thap" && situation.nhom !== "khac" && situation.nhom !== "dong_y_ngan";
  const situationLabel = aiLabelOk ? situation.nhom : ruleLabel;

  // Tìm câu đã dạy (ưu tiên đúng nhóm tình huống) + lịch sử đã dựng
  const ladderOn = hasLadder(currentProduct);
  const [trainingText, contents, ownerPrices, ladderOutgoing] = await Promise.all([
    getTrainingForPrompt(currentProduct?.id, trainQueries, { label: situationLabel, strong: aiLabelOk }).catch(() => ""),
    contentsPromise,
    getOwnerPriceTexts(senderId).catch(() => []),
    ladderOn ? getOutgoingTexts(senderId, 80).catch(() => []) : Promise.resolve([]),
  ]);
  if (ownerPrices.length) console.log("Chủ shop đã tự nhắn giá với khách:", ownerPrices.join(" | "));
  const systemPrompt = buildSystemPrompt(
    formatProductsForPrompt(products),
    settings.botPrompt,
    currentProduct,
    customerName,
    customerInfo,
    trainingText,
    orderContext
  );
  // Bản GỌN cho AI dự phòng (Groq): prompt đầy đủ quá dài, Groq sẽ bị cắt mất phần giữa (mất luật chốt đơn)
  const groqBasePrompt = buildCompactSystemPrompt(
    formatProductsForPrompt(products),
    settings.botPrompt,
    currentProduct,
    customerName,
    customerInfo,
    trainingText,
    orderContext
  );

  // Khách vừa nhắn LIÊN TIẾP nhiều tin (chưa ai trả lời) → dặn AI đọc hết rồi trả lời gộp 1 lần
  let burstNote = "";
  if (!firstContact) {
    const lines = pendingMsgs.map((m) => (m.text || "").trim() || "[ảnh]").filter(Boolean).slice(-8);
    if (lines.length >= 2) {
      burstNote =
        "\n\nKHÁCH VỪA NHẮN LIÊN TIẾP " + lines.length + " TIN (shop chưa trả lời tin nào):\n" +
        lines.map((l, i) => `${i + 1}. ${l}`).join("\n") +
        "\nHãy đọc HẾT các tin này rồi trả lời MỘT lần, gộp gọn: trả lời các câu khách hỏi, ghi nhận thông tin khách vừa đưa (SĐT, địa chỉ, tên...) " +
        "và chỉ hỏi thêm đúng phần còn thiếu để lên đơn (tối đa 1 câu hỏi). Không trả lời từng tin một. " +
        "Sắp xếp các tin trả lời THEO ĐÚNG THỨ TỰ khách nhắn (tin nào khách nhắn trước thì trả lời trước, kể cả khi tin sau là câu hỏi).";
    }
  }
  // Khách nhắn thêm NGAY SAU tin bot vừa gửi (câu trước trả lời hơi sớm) → chỉ trả lời phần mới
  let followupNote = "";
  if (!firstContact && pendingMsgs.length) {
    const outAge = outAgeMs;
    if (outAge !== null && outAge < FOLLOWUP_AFTER_BOT_MS) {
      followupNote =
        "\n\nLƯU Ý: khách vừa nhắn thêm chỉ vài giây sau tin shop vừa gửi, có thể khách nhắn tiếp khi chưa nói hết ý (tin shop vừa rồi có thể trả lời hơi sớm). " +
        "Hãy đọc kỹ các tin MỚI của khách và chỉ trả lời phần mới đó. Nếu tin mới là câu trả lời cho câu shop vừa hỏi thì cứ ghi nhận và đi tiếp bình thường. " +
        "Không lặp lại ý đã nói ở tin shop vừa gửi, không hỏi lại điều khách vừa trả lời (vd khách đã nói màu thì đừng hỏi màu nữa), không chào lại.";
    }
  }
  // ---- BẢNG THUỘC TÍNH của sản phẩm (Màu / Chiều dài / Size...): hệ thống TỰ đối chiếu cuộc chat xem khách đã chọn mục nào, còn thiếu mục nào ----
  const attrs = productAttributes(currentProduct);
  const attrMode = attrs.length > 0;
  // (07/12/2026) khách gõ dính chữ bằng dấu chấm ("Chiều.cao.1m60.nang.51..em.lay.size.M") → đổi dấu chấm thành dấu cách cho các luật đọc được
  let attrCurrent = [String(customerMessage || ""), ...(pendingMsgs || []).map((m) => (typeof m === "string" ? m : m?.text || ""))].map(dotsToSpaces).filter((t) => t.trim());
  // CHỮ ĐỂ ĐỌC SỐ (số lượng / giá): tin có SĐT/địa chỉ → bỏ phần địa chỉ (số nhà "7/2c" không phải 2 cái); còn chữ số lạ thì nhờ AI soát (lib/contactScrub.js, tắt bằng CONTACT_SCRUB_AI=off)
  let attrCurrentNum = attrCurrent;
  try {
    attrCurrentNum = await numberTextsOf(attrCurrent, { keys: apiKeys, log: console.log });
  } catch (e) {
    console.error("Lỗi lọc số trong tin có SĐT/địa chỉ (dùng nguyên văn):", e.message);
  }
  // Tin khách ở các lượt trước đã được AI dịch lại đúng chính tả (messages.text_norm) → luật đọc bản đó (xem lib/customerRewrite.js)
  const attrHistory = ruleRows(history.filter((m) => !(m.from === "customer" && attrCurrent.includes(dotsToSpaces(String(m.text || ""))))));
  // Các tin MỚI của khách lượt này: dặn AI viết lại đúng chính tả (trường khach_viet_lai) — id để lưu lại bản đã dịch
  // Khách nhắn "chị gửi địa chỉ rồi" mà chưa lưu được địa chỉ → tìm lại địa chỉ thật trong các tin trước (kể cả khi AI lỗi)
  if (attrCurrent.some(isSentAlreadyRef) && !String(customerInfo?.address || "").trim()) {
    const found = resolveAddress(attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")));
    const address = typeof found === "string" ? found.replace(/(?:\s+(?:em|e)?\s*(?:nhé|nha|ạ))+[.!]?$/iu, "") : "";
    if (address) {
      if (customerInfo) customerInfo.address = address;
      await mergeCustomerInfo(senderId, { address }).catch((e) => console.error("Không lưu được địa chỉ tìm lại:", e.message));
      console.log("Khách báo đã gửi → lấy lại địa chỉ ở tin trước:", address);
    }
  }
  // AI SOÁT ĐƠN (lib/orderCheck.js): đọc cả cuộc chat trước khi chốt; đoạn "đã mua rồi" được cắt khỏi đầu vào của luật
  let orderCheck = null;
  const contactKnown = !!(String(customerInfo?.phone || "").trim() || phoneInTexts(attrCurrent)) && (!!String(customerInfo?.address || "").trim() || addressInTexts(attrCurrent, ""));
  if (attrMode && process.env.ORDER_CHECK_AI !== "off" && hardDeadline - Date.now() > 25000 && needsOrderCheck(attrCurrent, contactKnown)) {
    const chat = [...attrHistory, ...[...attrCurrent].reverse().map((t) => ({ from: "customer", text: t }))];
    orderCheck = await checkOrder({ attrs, messages: chat, keys: apiKeys, log: console.log });
    const skip = orderCheck.failed ? [] : orderCheck.skip;
    if (skip.length) {
      attrHistory.splice(0, attrHistory.length, ...attrHistory.map((m) => (m.from === "customer" ? { ...m, text: stripFragments(m.text, skip) } : m)));
      attrCurrent = attrCurrent.map((t) => stripFragments(t, skip)).filter((t) => t.trim());
      attrCurrentNum = attrCurrentNum.map((t) => stripFragments(t, skip)).filter((t) => String(t).trim());
    }
    box.check = orderCheck;
    box.contactKnown = contactKnown;
    box.history = history;
  }
  const rewriteTargets = (pendingMsgs || []).map((m) => ({ id: m?.id ?? null, text: String(typeof m === "string" ? m : m?.text || "") })).filter((t) => t.text.trim());
  if (!rewriteTargets.length && String(customerMessage || "").trim()) rewriteTargets.push({ id: null, text: String(customerMessage) });
  const rewriteNote = rewriteTurnNote(rewriteTargets.map((t) => t.text));
  const attrBefore = attrMode ? attributeStatus(attrs, attrHistory, [], customerInfo?.variant) : null;
  const attrNow = attrMode ? attributeStatus(attrs, attrHistory, attrCurrent, customerInfo?.variant) : null;
  if (orderCheck && applyOrderCheck(attrs, attrNow, orderCheck, applyItemsToStatus)) box.applied = true;
  if (attrMode) box.status = attrNow;
  // Khách đang CÂN NHẮC / lo lắng chuyện khác ("để mình hỏi chồng đã", "lăn tăn chất lượng"...) → không ép chốt, không xin SĐT/địa chỉ
  let hesitateNow = analyzeHesitation(attrCurrent); // sau khi AI trả lời có thể đổi theo nhãn y_khach (mergeIntent)
  if (hesitateNow.hesitating) console.log("Khách đang cân nhắc/lo lắng (" + hesitateNow.kind + "):", hesitateNow.quote);
  // Khách ĐÃ có đủ SĐT + địa chỉ (đã lưu từ trước hoặc vừa gõ trong tin này) → dặn AI KHÔNG xin lại
  const haveContactNow = !!(
    (String(customerInfo?.phone || "").trim() || phoneInTexts(attrCurrent)) &&
    (String(customerInfo?.address || "").trim() || addressInTexts(attrCurrent, ""))
  );
  // SIZE THEO CÂN NẶNG: hệ thống tự tính từ bảng của chủ shop (vd 59kg → L) và dặn thẳng AI, không để AI tự so số (lib/sizeByWeight.js)
  const sizeMsgs = (texts) => [...attrHistory, ...(texts || []).map((t) => ({ from: "customer", text: String(t || "") }))];
  let sizeNote = "";
  if (attrMode) {
    try {
      const adv = sizeAdviceFor(attrs, attrNow, sizeMsgs(attrCurrent), attrCurrent);
      sizeNote = sizeAdviceNote(adv);
      if (adv.length) console.log("---- Size theo bảng cân nặng:", adv.map((x) => `${x.kg}kg → ${x.attr.name}=${x.label}`).join(" | "));
      // CHIỀU DÀI THEO BẢNG CHIỀU CAO (08/12/2026): khách cao 1m49 mà AI nói dài 85cm (bảng ghi 75cm: 1m40–1m50) → hệ thống tính và dặn thẳng AI (lib/lengthByHeight.js)
      const ladv = lengthAdviceFor(attrs, attrNow, sizeMsgs(attrCurrent), attrCurrent);
      sizeNote += lengthAdviceNote(ladv);
      if (ladv.length) console.log("---- Chiều dài theo bảng chiều cao:", ladv.map((x) => `${x.cm}cm → ${x.attr.name}=${x.label}`).join(" | "));
    } catch (e) {
      console.error("Lỗi tính size theo cân nặng (bỏ qua):", e.message);
    }
  }
  // KHÁCH NÓI "đẹp thì mua thêm màu trắng" / "nhận về ưng mới mua thêm" = chưa đặt, không ghi vào đơn (lib/laterBuy.js)
  const laterBuyNote = laterBuyTurnNote(attrCurrent);
  if (laterBuyNote) console.log("Khách nói mua thêm CÓ ĐIỀU KIỆN / để sau → không ghi vào đơn:", attrCurrent.map((t) => dropLaterBuy(t) === String(t) ? "" : String(t)).filter(Boolean).join(" | "));
  const attrNote = (attrMode ? attributeTurnNote(currentProduct, attrNow, { hold: hesitateNow.hesitating, haveContact: haveContactNow }) : "") + sizeNote + laterBuyNote + orderCheckNote(orderCheck) + NO_JOKE_NOTE;
  if (attrMode) console.log("---- Thuộc tính:", attrNow.list.map((x) => `${x.attr.name}=${x.state}${x.picked.length ? "(" + x.picked.join("+") + ")" : ""}${x.undecided?.length ? "(đang phân vân: " + x.undecided.join("/") + ")" : ""}`).join(" | "));

  // BẢNG GIÁ MẶC CẢ: sản phẩm có bảng → HỆ THỐNG tính giá của lượt này (đồng ý / hạ nấc / giữ), bot chỉ nói đúng con số hệ thống đưa
  let ladderCtx = null;
  if (ladderOn) {
    try {
      ladderCtx = computePriceContext({
        product: currentProduct,
        outgoing: ladderOutgoing,
        customerNow: attrCurrentNum,
        customerRecent: attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")).reverse(),
        lastShopText: (ladderOutgoing[ladderOutgoing.length - 1] || {}).text || "",
        minQty: Math.max(attrMode ? colorCount(attrNow) : 0, qtyFromReplies([...attrHistory, ...[...attrCurrentNum].reverse().map((t) => ({ from: "customer", text: dropLaterBuy(String(t || "")) }))]) || 0),
      });
    } catch (e) {
      console.error("Lỗi tính bảng giá mặc cả:", e.message);
    }
    if (ladderCtx) console.log("---- Bảng giá mặc cả:", JSON.stringify({ soLuong: ladderCtx.qty, thapNhatDaBao: ladderCtx.lowest, khachDeNghi: ladderCtx.offer, quyetDinh: ladderCtx.decision }));
  }
  const priceNote = ladderCtx ? priceTurnNote(ladderCtx) : "";
  const dDays = parseDeliveryDays(settings?.botPrompt); // thời gian giao hàng chủ shop ghi trong "Thông tin shop" (vd 3-4 ngày)
  // Số lượng khách tự nói ("lấy 2 cái") — dùng khi sản phẩm không có bảng giá mặc cả, để tin báo đơn không mặc định 1 cái
  const qtyHintNow =
    customerQtyHint([...attrCurrentNum].reverse().concat(attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")).reverse()).map((t) => dropLaterBuy(t)), currentProduct) ||
    qtyFromReplies([...attrHistory, ...[...attrCurrentNum].reverse().map((t) => ({ from: "customer", text: dropLaterBuy(String(t || "")) }))]);
  if (box.applied && ladderCtx) ladderCtx = { ...ladderCtx, qtyGuess: false };
  box.ladderQty = () => ladderCtx?.qty;
  let sumDetail = attrMode ? summaryDetail(attrNow, (box.applied && orderCheck.total) || ladderCtx?.qty || qtyHintNow || 1) : null; // chi tiết ghép tin tóm tắt (size, chiều dài, từng màu x số lượng)
  // Các tin của KHÁCH (mới nhất trước) để đọc xem khách tự xưng "chị" hay "anh"
  const custTextNewest = () =>
    [...currentTexts].reverse().concat((history || []).filter((m) => m.from === "customer").map((m) => m.text || "").reverse()).join("\n");
  const ladderTone = (msgs) =>
    pronounsFrom([...(msgs || [])].reverse().concat(ladderOutgoing.slice(-8).map((m) => m.text).reverse()).join("\n"), custTextNewest());

  // Shop ĐÃ hỏi khách xin thông tin (màu, size, SĐT, địa chỉ...) rồi → dặn AI không hỏi lại; hỏi lại là việc của tin nhắn bồi
  let askNote = "";
  const reaskNote = "";
  if (askGapMs > 0 && !firstContact) {
    const { topics } = recentAskedTopics(askRows, Infinity);
    if (topics.size) {
      askNote =
        "\n\nLƯU Ý VỀ VIỆC HỎI LẠI: shop ĐÃ hỏi khách xin [" + [...topics].join(", ") + "] ở các tin trước. " +
        "Lượt này KHÔNG hỏi lại và KHÔNG nhắc lại các thông tin đó dù khách chưa trả lời (hệ thống sẽ tự nhắn bồi sau một lúc). " +
        "Chỉ trả lời đúng điều khách vừa hỏi. Vẫn được hỏi thông tin KHÁC mà shop chưa hỏi, ví dụ khi đã có đủ màu và size thì xin số điện thoại và địa chỉ. " +
        (attrMode
          ? "NGOẠI LỆ — nếu khách vừa trả lời/đưa thông tin cho một mục trong TRẠNG THÁI THUỘC TÍNH thì lượt này ĐƯỢC hỏi mục kế tiếp còn thiếu (đúng theo cách chọn của mục đó) bằng 1 câu ngắn; cặp (số điện thoại + địa chỉ): khách vừa đưa MỘT trong hai thì PHẢI hỏi nốt phần còn lại (mới gửi SĐT → chỉ xin địa chỉ)"
          : isBodySizedProduct(currentProduct)
          ? "NGOẠI LỆ — cặp hỏi gộp (chiều cao + cân nặng) và (số điện thoại + địa chỉ): nếu khách vừa đưa MỘT trong hai thì lượt này PHẢI hỏi nốt phần còn lại bằng 1 câu ngắn (vd khách mới nói chiều cao → chỉ xin cân nặng; mới gửi SĐT → chỉ xin địa chỉ)"
          : "NGOẠI LỆ — cặp (số điện thoại + địa chỉ): nếu khách vừa đưa MỘT trong hai thì lượt này PHẢI hỏi nốt phần còn lại bằng 1 câu ngắn (mới gửi SĐT → chỉ xin địa chỉ). Sản phẩm này KHÔNG tính size theo chiều cao/cân nặng nên TUYỆT ĐỐI không xin chiều cao cân nặng") +
        " Không hỏi lại phần khách đã đưa.";
    }
  }
  // ---- Khách xin "ảnh mẫu" của váy/áo/quần = xin ảnh NGƯỜI MẪU MẶC (không phải ảnh màu sản phẩm) ----
  const modelProduct = currentProduct || (products.length === 1 ? products[0] : null);
  const modelAskText = attrCurrent.join(" ");
  // Khách nhắc màu cụ thể ("ảnh mẫu màu đen") hoặc hỏi chung các màu → KHÔNG phải xin ảnh người mẫu, giữ cách gửi ảnh cũ
  const modelKind =
    !adminHandled && !customerImages.length && isApparelProduct(modelProduct) && !isCatalogQuestion(modelAskText) && !mentionsSpecificColor(modelAskText, modelProduct)
      ? isModelPhotoQuestion(modelAskText)
      : false;
  // Khách nói "Ảnh 75cm" (xin xem ảnh váy dài 75cm) → hiểu là xin ảnh NGƯỜI MẪU MẶC đúng độ dài đó, KHÔNG phải hỏi về độ dài
  const lengthAsk =
    !adminHandled && !customerImages.length && isApparelProduct(modelProduct) && !isCatalogQuestion(modelAskText) ? lengthPhotoAsk(modelAskText) : "";
  let modelPhotoAsk = modelKind === "explicit" || !!lengthAsk;
  if (modelKind === "bare") {
    // "ảnh mẫu" trơn: chỉ hiểu là xin ảnh người mẫu mặc khi khách vừa nói chiều cao, hoặc ảnh sản phẩm đã gửi cho khách rồi.
    // Khách mới hỏi "cho xem ảnh mẫu" từ đầu → vẫn gửi ảnh sản phẩm như cũ.
    const talkedHeight = history.slice(-8).some((m) => m.from === "customer" && HEIGHT_RE.test(String(m.text || "")));
    let sentBefore = false;
    if (!talkedHeight) {
      const sentSet = await getSentImageUrls(senderId).catch(() => new Set());
      const pool = [...(modelProduct?.sampleImages || []), ...(modelProduct?.realImages || []), ...(modelProduct?.catalogImages || [])];
      sentBefore = pool.some((u) => sentSet.has(u));
    }
    modelPhotoAsk = talkedHeight || sentBefore;
  }
  const hasRealPhotos = (modelProduct?.realImages || []).filter(Boolean).length > 0;
  let modelPhotoNote = "";
  if (modelPhotoAsk) {
    console.log("Khách xin ảnh NGƯỜI MẪU MẶC:", modelAskText.slice(0, 80), hasRealPhotos ? "(shop có ảnh thực tế)" : "(shop CHƯA có ảnh thực tế)");
    modelPhotoNote = hasRealPhotos
      ? "\n\nLƯU Ý VỀ ẢNH: khách đang xin xem ẢNH NGƯỜI MẪU MẶC / ẢNH THỰC TẾ (khách có thể gọi là \"ảnh mẫu\", \"hình thật\", \"ảnh thực tế\"), KHÔNG phải ảnh các màu. Đặt send_images với type \"real\" cho sản phẩm này. KHÔNG gửi ảnh màu, KHÔNG đặt send_catalog."
      : "\n\nLƯU Ý VỀ ẢNH: khách đang xin xem ẢNH NGƯỜI MẪU MẶC / ẢNH THỰC TẾ (khách có thể gọi là \"ảnh mẫu\", \"hình thật\", \"ảnh thực tế\") nhưng shop CHƯA có ảnh này. " +
        "KHÔNG đặt send_images, KHÔNG đặt send_catalog, KHÔNG hứa gửi ảnh (ảnh các màu không phải thứ khách cần). " +
        "Nói thật, ngắn gọn là bên shop chưa có ảnh bạn mẫu mặc, rồi trả lời NGAY điều khách đang cần biết (độ dài/size theo chiều cao khách đã nói, theo dữ liệu sản phẩm). " +
        "Không hỏi lại thông tin shop đã hỏi ở tin trước.";
  }
  // Hệ thống nhận ra khách đang LO LẮNG ở tin này (vd "Nhưng phải hợp với cân nặng nhé", "sợ không vừa") → ép AI chỉ trấn an, không thúc khách đổi lựa chọn
  const worryProbe = [String(customerMessage || ""), ...pendingMsgs.map((m) => (m.text || "").trim())].join(" ");
  const worryNote = isWorryText(worryProbe)
    ? "\n\nKHÁCH ĐANG LO LẮNG ở tin này (hệ thống đã nhận ra): CHỈ trấn an 1-2 câu, đúng điều khách lo, bằng thông tin THẬT trong nội dung/ghi chú sản phẩm (vd \"size L vừa đến 75kg nên chị yên tâm nha\"). KHÔNG hỏi thêm màu/size/chiều dài/SĐT/địa chỉ. KHÔNG khuyên khách đổi giá trị khách đã chọn (khách đã chọn chiều dài nào thì tôn trọng, đừng nhắc lại gợi ý cũ). Không có thông tin thật thì nói sẽ hỏi lại shop, không bịa."
    : "";
  // KHÁCH NHẮC LẠI CÙNG MỘT MỐI LO (ship/hoàn hàng, chất vải, size vừa không, hàng thật): từ lần thứ 2 dặn AI đáp 1 câu ngắn, khẳng định thẳng, không giải thích lại (lib/repeatConcern.js)
  let repeatNote = "";
  try {
    const rc = repeatedConcerns(attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")), attrCurrent);
    repeatNote = repeatConcernNote(rc);
    if (rc.length) console.log("Khách nhắc lại mối lo:", rc.map((c) => `${c.name} (lần ${c.count})`).join(" | "));
  } catch (e) {
    console.error("Lỗi đếm mối lo khách nhắc lại (bỏ qua):", e.message);
  }
  const promptNotes = situationNote(situation) + burstNote + followupNote + askNote + reaskNote + attrNote + hesitateNote(hesitateNow) + rewriteNote + worryNote + repeatNote + modelPhotoNote + ownerPriceNote(ownerPrices) + priceNote;
  const finalPrompt = systemPrompt + promptNotes;
  const groqPrompt = groqBasePrompt + promptNotes;

  // Không cho AI chạy quá lâu: hàm Vercel bị cắt ở 60s, phải chừa thời gian gửi tin cho khách
  const deadline = Math.min(Date.now() + REPLY_BUDGET_MS, hardDeadline);

  // Thử lần 1: JSON + suy nghĩ ít. Nếu lỗi/rỗng, thử lần 2 với cấu hình đơn giản hơn.
  // Mỗi lần thử đều tự chạy qua danh sách model dự phòng (xem callGemini).
  const attempts = [
    { maxOutputTokens: 2048, temperature: 0.8, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } },
    { maxOutputTokens: 4096, temperature: 0.8, thinkingConfig: { thinkingLevel: "low" } },
  ];

  // Tin KHÓ (phân vân, lo lắng, mặc cả, đổi trả, phàn nàn, đang chốt đơn / đưa SĐT-địa chỉ) → thử model mạnh hơn trước (GEMINI_COMPLEX_MODEL, mặc định TẮT — mọi tin dùng gemini-3.5-flash-lite trước);
  // tin dễ (hỏi size, giá, ship...) vẫn dùng model mặc định cho nhanh + đỡ tốn quota. Model mạnh lỗi/hết quota → tự rơi về model thường.
  const lastBotTextNow = ([...history].reverse().find((m) => m.from !== "customer") || {}).text || "";
  const complexTurn = isComplexTurn({
    label: situationLabel,
    worry: isWorryText(worryProbe),
    gaveContact: attrCurrent.some((t) => hasPhoneText(t) || looksLikeAddress(t)),
    botAskedContact: /địa chỉ|số điện thoại|sđt|so dien thoai|dia chi/i.test(String(lastBotTextNow)),
  });
  const turnModels = modelsForTurn(complexTurn);
  if (turnModels) console.log(`Tin khó (nhãn: ${situationLabel}) → ưu tiên ${turnModels[0]}`);

  let raw = "";
  let usedModel = null;
  let aiErrors = [];
  for (let i = 0; i < attempts.length && !raw.trim(); i++) {
    const r = await callGemini(finalPrompt, contents, attempts[i], deadline, apiKeys, { groqSystem: groqPrompt, ...(turnModels ? { models: turnModels } : {}) });
    raw = r.text;
    usedModel = r.model;
    aiErrors = r.errors || aiErrors;
    if (String(usedModel || "").startsWith("claude:")) {
      // Claude là API TRẢ PHÍ → báo chủ shop (30 phút/lần) để biết Gemini đang hỏng và bot đang tốn tiền Claude
      console.warn("⚠ Câu trả lời này do AI DỰ PHÒNG Claude (trả phí) viết vì Gemini lỗi/hết hạn mức:", usedModel);
      await reportError("ai_backup_claude", "Gemini lỗi/chậm → bot đang trả lời bằng Claude dự phòng (tốn tiền Claude)", {
        "Các lỗi Gemini": aiErrors.join("\n"),
        "Khách": senderId,
        "Tin khách": customerMessage,
      }, { gapMs: 30 * 60 * 1000 });
    } else if (String(usedModel || "").startsWith("groq:")) {
      console.warn("⚠ Câu trả lời này do AI DỰ PHÒNG Groq viết (Gemini lỗi/hết hạn mức) → kiểm tra key Gemini ở nút 🔑:", usedModel);
      await reportError("ai_backup_groq", "Gemini lỗi/chậm → bot đang trả lời bằng Groq dự phòng", {
        "Các lỗi Gemini": aiErrors.join("\n"),
        "Khách": senderId,
        "Tin khách": customerMessage,
      }, { gapMs: 15 * 60 * 1000 });
    }
    if (isErrorText(raw)) {
      console.warn("AI trả về câu báo lỗi, bỏ qua và thử lại:", raw);
      raw = "";
    }
  }
  if (!raw.trim()) {
    await reportError("ai_no_answer", "AI KHÔNG trả lời được (Gemini, Claude và Groq đều lỗi)", {
      "Các lỗi": aiErrors.join("\n"),
      "Khách": senderId,
      "Page": pageId,
      "Tin khách": customerMessage,
    }, { gapMs: 5 * 60 * 1000 });
  }
  console.log("---- Khách hỏi:", customerMessage);
  console.log(`---- Bot trả lời (${usedModel || "không có model nào trả lời"}):`, raw || "(không có nội dung)");
  // AI chính (Gemini hoặc Claude dự phòng) đã trả lời → tin cậy quyết định "chưa có địa chỉ" của AI; chỉ Groq / không có AI mới dùng luật đoán rộng
  const aiIsTrusted = !!usedModel && !String(usedModel).startsWith("groq:");

  const parsed = parseModelJson(raw);
  // NHÃN Ý KHÁCH do AI ghi (y_khach: xin_anh | tu_choi | do_du | khac) — dùng để đối chiếu với luật so chữ (lib/intentLabel.js).
  // Hai bên lệch nhau → chọn cách IM LẶNG hơn (không gửi ảnh / không hỏi thêm / không bồi). AI không ghi nhãn → chạy như cũ, chỉ theo luật.
  const aiIntent = normalizeIntent(parsed?.y_khach);
  const ruleDeclined = hesitateNow.kind === "decline";
  if (aiIntent) {
    console.log(`---- Nhãn ý khách do AI ghi: ${aiIntent} | luật: ${hesitateNow.kind || "không thấy gì"}`);
    const merged = mergeIntent(aiIntent, hesitateNow);
    if (merged !== hesitateNow) {
      console.log(`---- AI và luật KHÁC nhau → theo hướng im lặng: ${merged.kind} (${merged.quote})`);
      hesitateNow = merged;
    }
    saveIntent(senderId, aiIntent).catch(() => {});
  }
  // AI ghi nhãn ý khách KHÁC "đổi / từ chối tư vấn" (khac / xin_anh) mà luật thấy lời từ chối "mềm" (vd "Mình kiểm hàng nếu ko đúng là mình gửi lại nha")
  // → tin AI: không coi là khách từ chối size / chiều dài / màu đã tư vấn, nên không tự thêm lại câu tư vấn (lỗi 20/12/2026). Không có nhãn → chạy như cũ.
  let attrKeepOpts = {};
  if (attrMode && attrNow && aiKeepsAdvice(aiIntent) && attrCurrent.some((t) => softRefusalOnly(t))) {
    attrKeepOpts = { aiKeepsAdvice: true };
    const measuredBefore = measuredItems(attrNow).length;
    Object.assign(attrNow, attributeStatus(attrs, attrHistory, attrCurrent, customerInfo?.variant, attrKeepOpts));
    if (box.applied) applyOrderCheck(attrs, attrNow, orderCheck, applyItemsToStatus);
    if (measuredItems(attrNow).length !== measuredBefore) {
      console.log(`---- AI ghi nhãn "${aiIntent}" (khách không đổi / từ chối tư vấn) nhưng luật thấy lời từ chối mềm → tin AI, giữ size / chiều dài đã tư vấn`);
    }
  }
  if (parsed?.tinh_huong) console.log(`---- Tình huống AI tự ghi (nhãn luật: ${ruleLabel}):`, String(parsed.tinh_huong).slice(0, 300));
  // AI ghi tình huống là hỏi giá/ship/chất vải/ảnh/phân vân (không nói khách đưa địa chỉ) → hệ thống không tự nhặt địa chỉ từ tin khách
  const aiSaysNoAddress = aiSaysNotAddress(parsed?.tinh_huong);

  // Lấy danh sách tin từ JSON (chịu được vài kiểu trả về lệch chuẩn); không phải JSON thì coi cả đoạn là câu trả lời
  let list = [];
  if (Array.isArray(parsed?.messages)) list = parsed.messages;
  else if (typeof parsed?.messages === "string") list = [parsed.messages];
  else if (typeof parsed?.reply === "string") list = [parsed.reply];
  else if (!parsed && raw.trim()) list = salvageMessages(raw);
  // AI nhét chữ "send_images" vào danh sách tin (thay vì đặt đúng trường send_images) → bỏ chữ đó, nhưng vẫn hiểu là khách cần xem ảnh
  const strayImages = list.some((m) => /^[\W_]*send_images\b/i.test(String(m || "")));
  let messages = cleanReplyList(
    list
      .map((m) => stripBotNotes(m).slice(0, 1900))
      .filter((m) => m && !isErrorText(m) && !isInternalToken(m))
  );
  // Khách nhắn liền nhiều tin → gộp thành MỘT tin trả lời (không gửi 2 tin rời làm khách rối)
  if (burstNote && messages.length > 1) {
    const joined = messages.join("\n\n");
    if (joined.length <= 1900) messages = [joined];
  }
  const openingRequested = !!parsed?.use_opening_product;
  // ---- AI DỊCH LẠI CHÍNH TẢ TIN KHÁCH → BÁO CHO HỆ THỐNG ----
  // AI viết lại tin khách đúng chính tả / đúng dạng hệ thống hiểu ("M61" → "cao 1m61", "5ok" → "nặng 50kg"). Hệ thống kiểm tra (không cho bịa số),
  // lưu vào messages.text_norm (nhắn bồi, tạo đơn... đọc từ đó) rồi tính lại trạng thái bằng bản đúng chính tả → không hỏi lại điều khách đã nói.
  let attrCurrentRule = attrCurrent;
  let rewrites = [];
  // (17/12/2026) Chốt cuối trước khi gửi: khách hỏi chiều dài → trả lời số đo, chưa xin lại cao/nặng; size + chiều dài gộp 1 tin (lib/lengthReply.js)
  const lengthPolish = (msgs) => {
    if (!attrMode) return msgs;
    try {
      const answered = answerLength(msgs, { attrs, texts: attrCurrentRule, heightKnown: !!heightFromMessages(sizeMsgs(attrCurrentRule)), neutral: notesForbidPronouns(currentProduct?.notes) });
      const out = mergeSizeLength(answered, attrs);
      if (JSON.stringify(out) !== JSON.stringify(msgs)) console.log("Chỉnh tin chiều dài/size:", JSON.stringify(msgs), "→", JSON.stringify(out));
      return out;
    } catch (e) {
      console.error("Lỗi chỉnh tin chiều dài (bỏ qua):", e.message);
      return msgs;
    }
  };
  try {
    rewrites = pickRewrites(parsed, rewriteTargets);
    if (rewrites.length) {
      console.log("AI dịch lại chính tả khách:", rewrites.map((r) => `"${r.orig}" → "${r.norm}"`).join(" | "));
      await Promise.all(rewrites.filter((r) => r.id).map((r) => setMessageNorm(r.id, r.norm).catch((e) => console.error("Lỗi lưu bản dịch chính tả (bỏ qua):", e.message))));
      attrCurrentRule = applyRewritesToTexts(attrCurrent, rewrites, rewriteTargets);
      if (orderCheck?.skip?.length) attrCurrentRule = attrCurrentRule.map((t) => stripFragments(t, orderCheck.skip)).filter((t) => String(t).trim());
      if (attrMode && attrNow) {
        Object.assign(attrNow, attributeStatus(attrs, attrHistory, attrCurrentRule, customerInfo?.variant, attrKeepOpts));
        if (box.applied) applyOrderCheck(attrs, attrNow, orderCheck, applyItemsToStatus);
        console.log("---- Thuộc tính (sau khi dịch lại chính tả):", attrNow.list.map((x) => `${x.attr.name}=${x.state}${x.picked.length ? "(" + x.picked.join("+") + ")" : ""}`).join(" | "));
      } else {
        // Sản phẩm không có bảng thuộc tính: chỉ cần bỏ câu xin lại chiều cao / cân nặng khách đã đưa
        const known = bodyInfoGiven([...ruleRows(history).filter((m) => m.from === "customer").slice(-6).map((m) => String(m.text || "")), ...attrCurrentRule]);
        const ded = dropKnownBodyAsks(messages, known);
        if (ded.dropped.length) {
          console.log("Bỏ câu xin lại số đo khách đã đưa (theo bản dịch chính tả):", ded.dropped.join(" | "));
          messages = ded.messages;
        }
      }
    }
  } catch (e) {
    console.error("Lỗi dịch lại chính tả khách (bỏ qua):", e.message);
  }
  // SỬA SIZE THEO BẢNG CÂN NẶNG: AI lỡ nói size khác bảng (vd khách 59kg mà AI nói 2XL, bảng ghi L 54–60kg) → hệ thống đổi lại đúng size trước khi gửi khách.
  // Khách tự nói size (vd "XL là đc") thì theo khách, không sửa (lib/sizeByWeight.js).
  const fixSizeByWeight = (msgs) => {
    if (!attrMode || !attrNow || !Array.isArray(msgs) || !msgs.length) return msgs;
    try {
      const adv = sizeAdviceFor(attrs, attrNow, sizeMsgs(attrCurrentRule), attrCurrentRule);
      const fx = fixSizeInMessages(msgs, adv);
      let outMsgs = msgs;
      if (fx.changes.length) {
        console.log("Sửa size AI nói sai theo bảng cân nặng:", fx.changes.map((c) => `${c.from} → ${c.to}`).join(", "), "(khách " + adv.map((x) => x.kg + "kg").join("/") + ")");
        outMsgs = fx.messages;
      }
      // (08/12/2026) tương tự cho CHIỀU DÀI theo chiều cao: AI nói dài 85cm trong khi khách cao 1m49 (bảng: 75cm) → đổi lại đúng
      const ladv = lengthAdviceFor(attrs, attrNow, sizeMsgs(attrCurrentRule), attrCurrentRule);
      const fl = fixLengthInMessages(outMsgs, ladv);
      if (fl.changes.length) {
        console.log("Sửa chiều dài AI nói sai theo bảng chiều cao:", fl.changes.map((c) => `${c.from} → ${c.to}`).join(", "), "(khách " + ladv.map((x) => x.cm + "cm").join("/") + ")");
        outMsgs = fl.messages;
      }
      if (outMsgs !== msgs) return outMsgs;
    } catch (e) {
      console.error("Lỗi sửa size theo cân nặng (bỏ qua):", e.message);
    }
    return msgs;
  };
  messages = fixSizeByWeight(messages);
  // ĐỐI CHIẾU: AI đã nói giá trị khách chọn (vd "size L") mà bộ nhận diện còn thấy "missing" (khách gõ lạ như "zai l")
  // → ghi nhận vào trạng thái để khối đơn + đơn lưu không bị thiếu, và bot không hỏi lại cân nặng để chọn size.
  if (attrMode && attrNow) {
    const recentBot = (history || []).filter((m) => m.from !== "customer").slice(-3).map((m) => m.text || "");
    const recentCust = [...attrHistory.filter((m) => m.from === "customer").slice(-4).map((m) => String(m.text || "")), ...attrCurrentRule];
    const fixedAttrs = reconcileWithReply(attrNow, { replyTexts: [...recentBot, ...messages], customerTexts: recentCust });
    if (fixedAttrs.length) {
      sumDetail = summaryDetail(attrNow, (box.applied && orderCheck.total) || ladderCtx?.qty || qtyHintNow || 1);
      console.log("Đối chiếu tin AI: bổ sung lựa chọn khách mà bộ nhận diện bỏ sót:", fixedAttrs.map((f) => `${f.name}=${f.value}`).join(", "));
    }
    // ĐỐI CHIẾU SỐ ĐO: AI nhắc lại "chị cao 1m62 nặng 58kg" VÀ tin khách có đúng các con số đó, nhưng bộ nhận diện luật không hiểu cách khách viết
    // (vd "M62 58kg") → ghi nhận khách ĐÃ đưa số đo (mục chiều dài/size suy ra từ số đo thành "đã đo") và bỏ câu xin lại chiều cao/cân nặng.
    try {
      const crossBody = crossCheckBody({ customerTexts: recentCust, replyTexts: messages });
      const bodyFixed = applyCrossBody(attrNow, crossBody);
      if (bodyFixed.length) console.log("Đối chiếu tin AI + tin khách: khách đã đưa", bodyFixed.join(", "), "mà bộ nhận diện bỏ sót → không hỏi lại");
      const ded = dropKnownBodyAsks(messages, attrNow.body);
      if (ded.dropped.length) {
        console.log("Bỏ câu xin lại số đo khách đã đưa:", ded.dropped.join(" | "));
        messages = ded.messages;
      }
      // Lỗi 06/12/2026: khách gõ "dài 92p" → AI xin chiều cao dù chiều dài đã chọn (sau khi dịch chính tả hệ thống mới biết) → bỏ câu xin thừa
      const dedH = dropUnneededHeightAsks(messages, attrNow);
      if (dedH.dropped.length) {
        console.log("Bỏ câu xin chiều cao (mục theo chiều cao khách đã chọn xong):", dedH.dropped.join(" | "));
        messages = dedH.messages;
      }
    } catch (e) {
      console.error("Lỗi đối chiếu số đo (bỏ qua):", e.message);
    }
  }

  // ĐỌC ĐƠN = AI + HỆ THỐNG (không hỏi lại khách): AI ghi danh sách món (order_items) → hệ thống kiểm từng giá trị rồi đối chiếu với cách đọc bằng luật.
  //   giống nhau → dùng | AI đọc được thêm điều luật bỏ sót → dùng bản AI | mâu thuẫn → dùng bản hệ thống + báo chủ shop | AI ghi sai → bỏ bản AI
  let reading = null;
  if (attrMode && attrNow && !box.applied) { // AI soát đơn đã quyết định thì không đọc đè lại
    try {
      // bỏ vế "mua thêm có điều kiện" (lib/laterBuy.js) để AI ghi màu đó vào đơn thì bị loại ("khách không hề nhắc")
      const custTexts = [...attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")), ...[...attrCurrentRule].reverse()].map((t) => dropLaterBuy(t)).filter((t) => String(t).trim());
      // Khách đã chốt danh sách món ở lượt trước và không nhắn gì đổi → vẫn dùng (AI lượt này thường không ghi lại)
      let statusChanged = false;
      let aiRaw = Array.isArray(parsed?.order_items) ? parsed.order_items : null;
      const sysQty = Math.max(1, qtyHintNow || 0, colorCount(attrNow) || 0);
      const shopTexts = (history || []).filter((m) => m.from !== "customer").slice(-10).map((m) => String(m.text || "")); // lời tư vấn size/chiều dài của shop cũng là căn cứ
      reading = readOrder({ attrs, status: attrNow, aiRaw, customerTexts: custTexts, shopTexts, sysQty });
      if (!reading.final && !attrNow.items) {
        const saved = await getSavedItems(senderId);
        const still = saved ? savedItemsStillValid(attrs, saved, custTexts) : null;
        if (still && still.length >= 2 && !attrNow.items) {
          const ch = applyItemsToStatus(attrs, attrNow, still, { mode: "multi" });
          if (attrNow.items) statusChanged = true;
          console.log("Dùng lại danh sách món đã lưu:", ch.join(", ") || "(không đổi)");
        }
      }
      if (reading.final) {
        const ch = applyItemsToStatus(attrs, attrNow, reading.final, { mode: reading.mode === "multi" ? "multi" : "fill" });
        console.log(`Đọc đơn [${reading.verdict}] dùng bản AI:`, ch.join(", ") || "(không đổi)");
        statusChanged = true;
      }
      if (statusChanged) {
        if (attrNow.itemsRaw?.length >= 2 && ladderOn && ladderCtx) {
          try {
            ladderCtx = computePriceContext({
              product: currentProduct,
              outgoing: ladderOutgoing,
              customerNow: attrCurrentNum,
              customerRecent: attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")).reverse(),
              lastShopText: (ladderOutgoing[ladderOutgoing.length - 1] || {}).text || "",
              minQty: colorCount(attrNow),
            });
          } catch (e) {
            console.error("Lỗi tính lại bảng giá sau khi đọc đơn:", e.message);
          }
        }
        sumDetail = summaryDetail(attrNow, (box.applied && orderCheck.total) || ladderCtx?.qty || qtyHintNow || 1);
      } else if (reading.verdict !== "none") {
        console.log(`Đọc đơn [${reading.verdict}]`, reading.notes.join("; "));
      }
      // Lưu danh sách món (nhiều món) để các lượt sau + đơn lưu dùng đúng; đổi sang 1 món thì xóa
      if (attrNow.itemsRaw?.length >= 2) await saveItems(senderId, attrs, attrNow.itemsRaw, attrCurrent[0] || customerMessage);
      else if (reading.verdict === "agree" || reading.verdict === "ai_filled" || reading.verdict === "conflict") await saveItems(senderId, attrs, null, "");
      // Nhật ký + báo chủ shop khi mâu thuẫn
      if (reading.verdict !== "none") {
        await logReading({ conversationId: senderId, product: currentProduct?.name, attrs, reading, customerText: String(customerMessage || attrCurrent[0] || "") });
        if (reading.verdict === "conflict") await alertConflict({ conversationId: senderId, name: await getCustomerName(senderId).catch(() => ""), attrs, reading });
      }
    } catch (e) {
      console.error("Lỗi đọc đơn (AI + hệ thống) — bỏ qua, dùng cách đọc cũ:", e.message);
    }
  }

  // Khách HẸN GỬI SAU ("mai chị gửi địa chỉ nha", "để chị gửi thông tin sau", "chưa có địa chỉ"...):
  // bot chỉ đáp lịch sự, KHÔNG xin SĐT/địa chỉ nữa và KHÔNG lưu câu hẹn đó làm địa chỉ giao hàng.
  const deferNow = analyzeDefer([String(customerMessage || ""), ...(pendingMsgs || []).map((m) => (typeof m === "string" ? m : m?.text || ""))]);
  if (deferNow.defer) console.log("Khách hẹn gửi sau → không xin thông tin:", [...deferNow.topics].join(", "), "|", String(customerMessage || "").slice(0, 80));
  // Ghi nhớ thông tin khách vừa nói (tên, SĐT, địa chỉ, màu/size) — lần sau bot không hỏi lại
  let verified = null;
  if (parsed?.customer_info && typeof parsed.customer_info === "object") {
    verified = verifyCustomerInfo(parsed.customer_info, history, customerMessage, { imageEvidence: customerImages.length > 0 });
    // Câu hẹn gửi sau không phải địa chỉ: bỏ địa chỉ AI tự điền nếu phần còn lại của tin không có địa chỉ thật
    if (deferNow.defer && deferNow.topics.has("dia chi") && !deferNow.rest.some((t) => looksLikeAddressStrict(t))) {
      delete verified.address;
      parsed.customer_info = { ...parsed.customer_info, address: "" };
    }
    // Sản phẩm có bảng thuộc tính: màu/size/chiều dài do HỆ THỐNG ghép từ lựa chọn đã xác nhận, KHÔNG nhận chữ AI tự ghi (AI từng ghi cả chiều dài không có như 70cm)
    if (attrMode) delete verified.variant;
    await mergeCustomerInfo(senderId, verified).catch((e) =>
      console.error("Không lưu được thông tin khách:", e.message)
    );
  }

  // AI SOÁT ĐƠN (lib/orderAudit.js): khách đã có SĐT + địa chỉ mà luật còn báo thiếu → nhờ AI tìm bằng chứng, code kiểm chứng rồi mới chốt
  // Địa chỉ: câu "gửi rồi / ở trên" không phải địa chỉ; địa chỉ AI soát đơn đã kiểm chứng thì ghi đè
  if (verified?.address && isSentAlreadyRef(verified.address)) delete verified.address;
  if (orderCheck && !orderCheck.failed && orderCheck.address) {
    verified = { ...(verified || {}), address: orderCheck.address };
    await mergeCustomerInfo(senderId, { address: orderCheck.address }).catch((e) => console.error("Không lưu được địa chỉ AI soát:", e.message));
  }

  const hasContact = haveContactNow || !!(String(verified?.phone || "").trim() && String(verified?.address || "").trim());
  if (attrMode && attrNow && hasContact && !deferNow.defer && !hesitateNow.hesitating) {
    try {
      const chat = [...attrHistory, ...[...attrCurrentRule].reverse().map((t) => ({ from: "customer", text: String(t || "") }))];
      const audited = await auditOrder({ attrs, status: attrNow, messages: chat, keys: apiKeys, hardDeadline, log: console.log });
      if (audited.length) sumDetail = summaryDetail(attrNow, (box.applied && orderCheck.total) || ladderCtx?.qty || qtyHintNow || 1);
    } catch (e) {
      console.error("Lỗi AI soát đơn (bỏ qua):", e.message);
    }
  }

  // Sản phẩm có bảng thuộc tính: màu/size/chiều dài khách đã chọn do HỆ THỐNG ghép (đúng hơn chữ AI tự ghi) → lưu cho đơn hàng
  if (attrMode) {
    const composed = composeVariant(attrNow);
    const savedVariant = String(customerInfo?.variant || "").trim();
    if (composed && composed !== savedVariant) {
      verified = { ...(verified || {}), variant: composed };
      // composed thay hẳn bản đã lưu (xóa trước rồi ghi) để không sót giá trị cũ không còn hợp lệ
      await mergeCustomerInfo(senderId, { variant: composed }, { clear: ["variant"] }).catch((e) => console.error("Không lưu được lựa chọn của khách:", e.message));
    } else if (!composed && savedVariant) {
      // Chưa có lựa chọn nào được xác nhận mà trong thông tin đã lưu vẫn còn giá trị lạ → chỉ giữ phần hợp lệ
      const clean = sanitizeVariant(attrs, savedVariant);
      if (clean !== savedVariant) {
        await mergeCustomerInfo(senderId, clean ? { variant: clean } : {}, { clear: ["variant"] }).catch((e) => console.error("Không làm sạch được lựa chọn đã lưu:", e.message));
        verified = { ...(verified || {}), variant: clean };
      }
    }
  }
  // Lưới an toàn: khách đã gửi địa chỉ (shop vừa xin SĐT/địa chỉ) mà AI không điền → tự lấy từ tin khách, để bot không hỏi lại / hỏi thêm "số nhà, đường phố"
  if (!aiSaysNoAddress && !String(customerInfo?.address || "").trim() && !String(verified?.address || "").trim()) {
    const histArr = history || [];
    let askIdx = -1;
    histArr.forEach((m, k) => {
      if (m.from !== "customer" && /địa chỉ|dia chi|số điện thoại|sđt|so dien thoai|nhận hàng|nhan hang/i.test(String(m.text || ""))) askIdx = k;
    });
    if (askIdx >= 0) {
      const sinceAsk = histArr.slice(askIdx + 1).filter((m) => m.from === "customer").map((m) => m.text || "");
      const nowTexts = deferNow.defer
        ? deferNow.rest // đã bỏ câu hẹn gửi sau → không nhận "mai chị gửi địa chỉ cty nha" làm địa chỉ
        : [...(pendingMsgs || []).map((m) => (typeof m === "string" ? m : m?.text || "")), String(customerMessage || "")];
      const addr = pickAddressFromTexts([...sinceAsk, ...nowTexts], { requireClearSignal: aiIsTrusted });
      if (addr) {
        verified = { ...(verified || {}), address: addr };
        await mergeCustomerInfo(senderId, { address: addr }).catch((e) => console.error("Không lưu được địa chỉ tự lấy:", e.message));
        console.log("AI không điền địa chỉ → hệ thống tự lấy từ tin khách:", addr);
      }
    }
  }
  // Tên + địa chỉ khách gõ → chỉnh chính tả trước khi dùng báo đơn / lưu đơn
  if (verified) {
    if (String(verified.address || "").trim()) verified = { ...verified, address: tidyAddress(verified.address) };
    if (String(verified.name || "").trim()) verified = { ...verified, name: tidyName(verified.name) };
  }
  const mergedInfo = { ...(customerInfo || {}), ...Object.fromEntries(Object.entries(verified || {}).filter(([, v]) => String(v || "").trim())) };
  // Khách VỪA gửi SĐT/địa chỉ ở lượt này → chuỗi chốt đơn thay hẳn câu nháp của AI
  const replaceDraft = !!(verified && (String(verified.phone || "").trim() || String(verified.address || "").trim()));
  const currentTexts = [String(customerMessage || ""), ...(pendingMsgs || []).map((m) => (typeof m === "string" ? m : m?.text || ""))].filter(Boolean);
  // Có bảng thuộc tính: cặp chiều cao + cân nặng chỉ áp dụng khi mục "cặp" CHƯA chọn (khách đã nói "sz L" thì không hỏi nữa)
  const bodySizedNow = attrMode ? attrNow.list.some((x) => x.attr.kind === "pair" && x.state === "missing") : isBodySizedProduct(currentProduct);
  // Thông tin shop ĐÃ CÓ (SĐT, địa chỉ, tên) → câu bot xin lại đúng thông tin đó bị bỏ. Trừ khi khách đang nói về chính thông tin đó/đổi thông tin.
  // Khách đang ĐƯA SĐT/địa chỉ (có số/địa chỉ thật trong tin) thì không phải đang đổi thông tin → vẫn bỏ câu xin lại (xem lib/knownInfo.js)
  const customerTouchesInfo = touchesInfo(currentTexts, { givingContact: phoneInTexts(currentTexts) || addressInTexts(currentTexts, verified?.address) });
  const knownTopics = customerTouchesInfo
    ? []
    : [
        String(mergedInfo.phone || "").trim() && "so dien thoai",
        String(mergedInfo.address || "").trim() && "dia chi",
        // Đã có SĐT + địa chỉ thì không xin họ tên (đơn không cần), trừ khi chủ shop ghi rõ trong "Thông tin shop" là cần tên người nhận
        (String(mergedInfo.name || "").trim() || (String(mergedInfo.phone || "").trim() && String(mergedInfo.address || "").trim() && !/(họ tên|tên người nhận|tên nhận hàng)/i.test(String(settings?.botPrompt || "")))) && "ten nguoi nhan",
        // Màu đã chốt → không hỏi lại màu. Mọi mục còn lại (size, chiều dài...) đã chốt hết → không hỏi lại chiều cao/cân nặng/size
        attrMode && attrNow && attrNow.list.some((x) => /(^| )mau( |$)/.test(x.attr.key) && x.state === "chosen") && "mau",
        attrMode && attrNow && (() => { const rest = attrNow.list.filter((x) => !/(^| )mau( |$)/.test(x.attr.key)); return rest.length > 0 && rest.every((x) => x.state === "chosen"); })() && "size",
      ].filter(Boolean);
  const unblockTopics = [
    ...new Set([
      ...[...partialPairTopics({ history, currentTexts, mergedInfo, verified, bodySized: bodySizedNow })].filter((t) => !deferNow.topics.has(t)),
      // Khách vừa trả lời một mục → được hỏi mục kế tiếp (vd vừa chốt size L thì được hỏi chiều cao để chọn chiều dài)
      ...(attrMode ? topicsToUnblock(attrNow, progressedBy(attrBefore, attrNow)) : []),
    ]),
  ];
  // Khách VỪA đưa số điện thoại sau khi shop hỏi xin SĐT/địa chỉ → luôn phải có câu trả lời (hỏi nốt địa chỉ còn thiếu hoặc báo đã nhận thông tin),
  // không được im lặng dù AI trả rỗng hoặc đánh dấu no_reply (SĐT đã được lưu sẵn nên AI hay tưởng khách chỉ lặp lại thông tin cũ).
  const phoneNow = hasPhoneText(customerMessage);
  const lastBotText = ([...history].reverse().find((m) => m.from !== "customer") || {}).text || "";
  const botAskedInfo = /địa chỉ|số điện thoại|sđt|so dien thoai|dia chi/i.test(String(lastBotText));
  const mustReplyOrderInfo = phoneNow && botAskedInfo;
  // Lỗi 04/12/2026: khách gửi SĐT SAI (thiếu/dư số) mà chưa có SĐT đúng nào → HỆ THỐNG xin lại số (không ghi nhận, không báo đơn). Khách đã có SĐT đúng trong hồ sơ thì giữ cách xử lý cũ.
  const badPhoneNow = !cleanVnPhone(mergedInfo.phone) && !phoneNow && !deferNow.defer
    ? phoneProblem(currentTexts, { botAskedContact: botAskedInfo })
    : null;
  // Bảng giá: đã đủ SĐT + địa chỉ (và chọn đủ phân loại) → HỆ THỐNG ghép tin tóm tắt đơn đúng giá, bot không tự viết lại
  // Lỗi 04/12/2026: bảng đơn chỉ có "size 2XL, SL:1", thiếu màu + chiều dài. Nguyên nhân: sumDetail được tính 1 lần từ bản đọc luật của tin khách GỐC
  // (còn gõ sai chính tả: "dài 75 cm", "ban 1 vay") — sau đó AI dịch lại chính tả / đối chiếu / đọc đơn làm attrNow đủ cả 3 mục nhưng sumDetail vẫn là bản cũ.
  // → tính lại từ attrNow CUỐI CÙNG ngay trước khi ghép bảng đơn (idempotent: nhánh đọc đơn ở trên cũng tính bằng đúng công thức này).
  if (attrMode && attrNow) sumDetail = summaryDetail(attrNow, (box.applied && orderCheck.total) || ladderCtx?.qty || qtyHintNow || 1);
  let ladderReady = false;
  let ladderSummary = "";
  if (ladderCtx) {
    ladderReady =
      !!(String(mergedInfo.phone || "").trim() && String(mergedInfo.address || "").trim()) &&
      (attrMode ? attrNow.list.every((x) => x.state === "chosen") : !productNeedsVariant(currentProduct) || !!String(mergedInfo.variant || "").trim());
    if (ladderReady) {
      const tone = ladderTone(messages);
      const t = buildSummaryText({ product: currentProduct, ctx: ladderCtx, info: mergedInfo, kh: tone.kh, tu: tone.tu, detail: sumDetail, hintQty: qtyHintNow });
      if (t && !summarySentBefore(t, ladderOutgoing.map((m) => m.text))) ladderSummary = t;
    }
  }
  const orderInfoReply = () => {
    const hasAddr = !!(customerInfo?.address || parsed?.customer_info?.address);
    const neutral = notesForbidPronouns(currentProduct?.notes);
    if (!hasAddr) return neutral ? "Shop xin địa chỉ nhận hàng nữa ạ?" : "Dạ mình cho shop xin địa chỉ nhận hàng nữa nhé?";
    return neutral ? "Shop đã nhận được thông tin, sẽ lên đơn và báo lại ạ." : "Dạ shop đã nhận được thông tin, sẽ lên đơn và báo lại mình nhé.";
  };
  // Khách vừa đổi size (đồng ý câu hỏi đổi, hoặc nói thẳng "đổi 2xl") → cuối lượt bot phải báo lại (lib/habitSize.js)
  const newSize = attrMode && attrNow && attrBefore ? switchedSize(attrBefore.list, attrNow.list) : "";
  // AI thấy tin khách chỉ lặp lại/xác nhận thông tin shop vừa chốt → không trả lời thêm (tránh "dạ em ghi nhận màu đen" lần nữa)
  if (!mustReplyOrderInfo && !badPhoneNow && !newSize && !attrNow?.bodyChange?.fresh && !ladderSummary && parsed?.no_reply === true && !messages.length && !asksSizeChart(currentTexts.join(". ")) && !asksModelShot(currentTexts.join(". ")) && !parsed?.send_images && !parsed?.use_opening_product) {
    console.log("AI quyết định không trả lời (tin khách chỉ lặp lại thông tin đã chốt):", customerMessage);
    return { skip: true, deliberate: true };
  }
  // Khách VỪA đưa số đo không có trong danh sách (vd chiều dài 70cm khi chỉ có 75/85/92cm): HỆ THỐNG tự hỏi xác nhận,
  // không để AI tự chốt hay tự ghi nhận giá trị lạ. Chưa xin SĐT/địa chỉ, chưa lên đơn cho tới khi khách xác nhận một giá trị hợp lệ.
  // Khách ĐÃ chọn size/chiều dài rồi mà vừa NÓI LẠI chiều cao/cân nặng (04/12/2026, lib/bodyChange.js): bot tính lại theo bảng của chủ shop.
  //  - có phần KHÁC lựa chọn → HỆ THỐNG báo lại số đo + hỏi khách có muốn đổi phần khác, chờ khách trả lời (chưa xin SĐT/địa chỉ, chưa lên đơn)
  //  - TRÙNG lựa chọn → HỆ THỐNG báo lại (câu này đi kèm các tin còn lại, bot vẫn xin SĐT/địa chỉ như bình thường)
  if (attrMode && attrNow?.bodyChange?.fresh && attrNow.bodyChange.mode === "ask") {
    const toneBC = ladderTone(messages);
    const askBC = buildBodyChangeText(attrNow.bodyChange, { kh: toneBC.kh, neutral: notesForbidPronouns(currentProduct?.notes) });
    if (askBC) {
      console.log("Khách nói lại số đo, khác lựa chọn đã chọn → hệ thống báo lại + hỏi đổi:", attrNow.bodyChange.items.map((x) => `${x.attrName}: ${x.chosen}→${x.rec}${x.same ? " (trùng)" : ""}`).join("; "));
      // Khách kể thói quen mà trong lượt này còn HỎI chuyện khác → vẫn giữ câu trả lời của AI (bỏ câu nói về size / xin SĐT, địa chỉ)
      const answers = attrNow.bodyChange.habit && /\?/.test(attrCurrent.join(" "))
        ? messages.filter((m) => !/size|số điện thoại|sđt|địa chỉ|đổi/iu.test(m))
        : [];
      return { messages: [...answers, askBC], images: [], imageItems: [], imageNote: "", hasNotes: notesForbidPronouns(currentProduct?.notes), skipAskClean: true, unblockTopics: [], knownTopics: [], systemOrder: false };
    }
  }
  const bodyReportText =
    attrMode && attrNow?.bodyChange?.fresh && attrNow.bodyChange.mode === "report"
      ? buildBodyChangeText(attrNow.bodyChange, { kh: ladderTone(messages).kh, neutral: notesForbidPronouns(currentProduct?.notes) })
      : "";
  if (bodyReportText) console.log("Khách nói lại số đo, trùng lựa chọn → hệ thống báo lại:", bodyReportText);
  // Lỗi 05/12/2026: số lạ luật thấy ("01" trong "Chọn 01 chân váy") mà AI đã ghi đúng giá trị hợp lệ → tin AI, không hỏi lại khách (lib/aiOverConfirm.js)
  if (attrMode && attrNow) {
    for (const x of confirmItems(attrNow)) {
      if (!x.fresh) continue;
      const v = aiOverridesConfirm({ item: x, attrs, reading, customerText: currentTexts.join(" ") });
      if (!v) continue;
      const i = attrs.findIndex((a) => a.name === x.attr.name);
      console.log(`Luật thấy số lạ "${x.pending?.raw}" cho ${x.attr.name} nhưng AI đã ghi ${v} → tin AI, không hỏi lại khách`);
      attrNow.list[i] = { attr: x.attr, state: "chosen", picked: [v], qtys: null, filledByAi: true };
    }
  }
  if (attrMode) {
    const cf = confirmItems(attrNow).find((x) => x.fresh && x.pending?.kind !== "bodyChange");
    if (cf) {
      const tone = ladderTone(messages);
      const ask = buildConfirmAsk(cf, { kh: tone.kh, tu: tone.tu, neutral: notesForbidPronouns(currentProduct?.notes), body: attrNow.body });
      console.log("Khách đưa giá trị ngoài danh sách → hệ thống hỏi xác nhận:", cf.attr.name, cf.pending?.raw, "→", cf.pending?.suggested);
      return { messages: [ask], images: [], imageItems: [], imageNote: "", hasNotes: notesForbidPronouns(currentProduct?.notes), skipAskClean: true, unblockTopics: [], knownTopics: [], systemOrder: false };
    }
  }

  // Khách nhắn "M 40" (M = mình; 40 có thể là 40kg hoặc cao 1m40) khi shop đang xin chiều cao/cân nặng: HỆ THỐNG hỏi lại cho chắc, không đoán (lib/mNumber.js)
  {
    const lastCurM = currentTexts[currentTexts.length - 1] || "";
    const amb = ambiguousMNumber(lastCurM);
    if (amb && (bodySizedNow || /chiều cao|cân nặng|số đo|nặng bao nhiêu|cao bao nhiêu/i.test(String(lastBotText)))) {
      const toneM = ladderTone(messages);
      console.log("Khách nhắn số đo không đơn vị → hỏi lại cao hay nặng:", lastCurM);
      return {
        messages: [mNumberClarifyAsk({ raw: amb.raw, n: amb.n, kh: toneM.kh, tu: toneM.tu, neutral: notesForbidPronouns(currentProduct?.notes) })],
        images: [], imageItems: [], imageNote: "", hasNotes: notesForbidPronouns(currentProduct?.notes), skipAskClean: true, unblockTopics: [], knownTopics: [], systemOrder: false,
      };
    }
  }

  const sizeChartAsk = asksSizeChart(currentTexts.join(". "));

  // Model muốn dùng câu mở đầu quảng cáo (khách hỏi tương tự "giá bao nhiêu")
  const shotByRule = asksModelShot(currentTexts.join(". "));

  if (parsed?.use_opening_product && !sizeChartAsk && !shotByRule) {
    const p = products.find((x) => String(x.id) === String(parsed.use_opening_product));
    if (!adminHandled && p && (p.openingScript || "").trim() && !openingAlreadySent(history, p)) {
      const opening = openingReply(p);
      // Tin đầu tiên đã hỏi chiều dài → trả lời số đo trước, câu mở đầu giữ nguyên
      return attrMode ? { ...opening, messages: [...answerLength([], { attrs, texts: attrCurrentRule, neutral: notesForbidPronouns(currentProduct?.notes) }), ...opening.messages] } : opening;
    }
  }

  // Chọn ảnh cần gửi
  let images = [];
  let imageItems = [];
  let imageNote = "";
  let req = parsed?.send_images;
  let repeatInfo = null; // ảnh khách xin đã gửi rồi → không gửi lại, chỉ nói thông tin người mẫu
  // CHỐT CHẶN: khách đang đưa SĐT/địa chỉ (chốt đơn) mà KHÔNG xin xem ảnh/hỏi màu mẫu → không gửi ảnh dù AI có yêu cầu
  const msgText = String(customerMessage || "");
  // Lỗi 30/11/2026: chữ "hình như" (= có vẻ) bị đọc là xin hình → dùng customerAsksPhoto (lib/imageAsk.js) thay cho so chữ trực tiếp
  const askedForPhotos = customerAsksPhoto(msgText);
  const phoneInMsg = hasPhoneText(msgText);
  const orderInfoNow = !!(
    phoneInMsg ||
    customerInfo?.phone ||
    customerInfo?.address ||
    parsed?.customer_info?.phone ||
    parsed?.customer_info?.address
  );
  // CHỐT CHẶN 2: khách KHÔNG xin xem ảnh (không có chữ ảnh/hình/xem/video/feedback và không hỏi chung \"có mấy màu/mẫu nào\")
  // mà AI lỡ yêu cầu gửi ảnh → bỏ yêu cầu ảnh, trả lời bằng chữ. Khách chỉ nhắc tên màu/mẫu (vd \"váy trắng\", \"màu đen có không\") cũng KHÔNG gửi ảnh.
  // Xét cả các tin khách vừa nhắn liền nhau. Khách tự gửi ảnh cho bot thì vẫn cho gửi.
  const allCurrent = currentTexts.join(" ");
  // Lỗi 30/11/2026: trước đây chỉ cần có chữ "hinh"/"xem"/"anh" (bỏ dấu) là coi như khách xin ảnh → "hình như ngả vàng", "để chị xem lại", "anh chị" đều mở chốt nhầm
  // Khách nói rõ "gửi ảnh / cho xem / video..." (mạnh) → cho gửi. Chỉ có chữ ảnh/hình trơ trọi (yếu) → cần AI cũng ghi nhãn xin_anh (hoặc không ghi nhãn).
  const photoLevel = photoAskLevel(allCurrent);
  const photoDecision = photoGate({ level: photoLevel, aiIntent });
  if (photoDecision.vetoedByAi) console.log(`---- Luật thấy chữ ảnh/hình nhưng AI ghi nhãn "${aiIntent}" (không xin ảnh) → không gửi ảnh`);
  const photoWord = photoDecision.allow;
  // Khách TỰ GỬI ảnh: chỉ cho bot gửi ảnh lại khi khách HỎI về ảnh ("có mẫu này không", "giống cái này", "giá bao nhiêu", dấu ?).
  // Ảnh trơn / "lấy màu này" (khách chụp màn hình ảnh của shop để chỉ màu mình chọn) → KHÔNG gửi lại ảnh, chỉ xác nhận bằng chữ.
  const customerAsksAboutImage = /\?|giong|tuong tu|y chang|gia\b|bao nhieu|(?<![a-z])(?:co|con)(?![a-z])[^.!?]{0,30}(?<![a-z])(?:khong|ko|k|hong|ha)(?![a-z])/.test(normKey(allCurrent));
  // AI đã nhận ra khách xin xem bảng màu (send_catalog) và khách có nhắc màu/mẫu + chữ gửi/xem → tin AI, kể cả khi khách gõ sai chính tả ("gửi bản màu") — lib/imageAsk.js
  const catalogByAi = catalogAskByAi({ sendCatalog: parsed?.send_catalog, text: allCurrent, hasPhone: phoneInMsg });
  if (catalogByAi) console.log("AI nhận ra khách xin xem bảng màu (khách gõ lạ) → không chặn ảnh:", msgText.slice(0, 80));
  // Lỗi 04/12/2026: trước đây có thêm điều kiện "chủ shop chưa từng nhắn tay cho khách" (!adminHandled) → khách nào chủ shop đã nhắn tay thì CHỐT CHẶN này tắt hẳn,
  // khách chỉ hỏi giá mà bot vẫn gửi 4 ảnh mặc định. Giờ khách nào cũng như nhau (xem imagesUnasked trong lib/imageAsk.js).
  const unaskedImages = imagesUnasked({
    photoWord,
    catalogQuestion: isCatalogQuestion(allCurrent),
    catalogByAi,
    hasCustomerImages: customerImages.length > 0,
    customerAsksAboutImage,
  });
  const blockImages = (orderInfoNow && !askedForPhotos && !isCatalogQuestion(msgText) && !catalogByAi) || unaskedImages || (modelPhotoAsk && !hasRealPhotos);
  if (blockImages) {
    if (parsed?.send_images || strayImages || parsed?.send_catalog) console.log("Chặn gửi ảnh: khách không xin xem ảnh:", msgText.slice(0, 80));
    req = null;
  }
  // AI muốn gửi ảnh nhưng ghi sai định dạng (thiếu product_id, hoặc chỉ viết chữ send_images) → dùng sản phẩm khách đang hỏi
  if (!blockImages && !req?.product_id && (parsed?.send_images || strayImages)) {
    const pid = currentProduct?.id || (products.length === 1 ? products[0].id : null);
    req = pid ? { product_id: pid } : null;
  }
  // Khách xin ảnh người mẫu mặc mà shop có ảnh thực tế → chỉ gửi ảnh thực tế (không gửi ảnh màu)
  if (modelPhotoAsk && hasRealPhotos && modelProduct) {
    req = { product_id: modelProduct.id, type: "real" };
    // Khách xin ảnh đúng 1 độ dài (vd 75cm): ảnh nào chủ shop đặt tên có chữ độ dài đó thì gửi đúng ảnh đó
    if (lengthAsk) {
      const labs = modelProduct.imageLabels || {};
      const codes = [
        ...(modelProduct.sampleImages || []).map((url, i) => ({ code: `S${i + 1}`, url })),
        ...(modelProduct.realImages || []).map((url, i) => ({ code: `R${i + 1}`, url })),
      ];
      const want = " " + normKey(lengthAsk).replace(/cm$/, "") + " ";
      const hit = codes.filter((x) => ` ${normKey(labs[x.url] || "").replace(/cm\b/g, "")} `.includes(want)).map((x) => x.code);
      if (hit.length) req.image_ids = hit.slice(0, MAX_IMAGES);
    }
  }
  // Lỗi 05/12/2026: khách đang hỏi riêng 1 màu rồi nhắn "xem màu / cho xem" → lấy ảnh ĐÚNG màu đó trong kho ảnh (tên ảnh khớp màu), không gửi bừa ảnh mặc định / ảnh tổng hợp.
  // Khách đòi xem nhiều / tất cả màu ("các màu", "gửi hết", "màu nào") thì không dùng bộ nhớ này. Ảnh màu đó đã gửi rồi thì bỏ qua (để gửi ảnh tổng hợp).
  const rememberedColorPick = async (pool) => {
    try {
      if (!pool || !pool.length || asksAllColors(allCurrent)) return [];
      const prevCust = attrHistory.filter((m) => m.from === "customer").map((m) => String(m.text || "")).reverse(); // tin khách CŨ (đã loại tin lượt này), mới nhất trước
      const hit = rememberedColorItems(pool, prevCust);
      if (!hit.length) return [];
      const sentSet = await getSentImageUrls(senderId).catch(() => new Set());
      return hit.filter((x) => !sentSet.has(x.url));
    } catch (e) {
      console.error("Lỗi nhớ màu khách đang hỏi (bỏ qua):", e.message);
      return [];
    }
  };
  const catalogSentRecently = () => history.slice(-8).some((m) => m.from !== "customer" && String(m.text || "").includes("ảnh tổng hợp mẫu mã"));
  if (req?.product_id) {
    const p = products.find((x) => String(x.id) === String(req.product_id));
    if (p) {
      const labels = p.imageLabels || {};
      const sample = p.sampleImages || [];
      const real = p.realImages || [];
      const all = [
        ...sample.map((url, i) => ({ code: `S${i + 1}`, url, label: labels[url] || "" })),
        ...real.map((url, i) => ({ code: `R${i + 1}`, url, label: labels[url] || "" })),
      ];

      let picked = [];
      // 1) Khách hỏi mẫu/màu cụ thể → chọn theo mã hoặc tên ảnh
      if (Array.isArray(req.image_ids) && req.image_ids.length) {
        for (const id of req.image_ids) {
          const key = String(id).trim();
          const hit =
            all.find((x) => x.code.toLowerCase() === key.toLowerCase()) ||
            all.find((x) => x.label && norm(x.label) === norm(key));
          if (hit && !picked.includes(hit)) picked.push(hit);
        }
      }
      // 2) Khách xin ảnh chung → theo loại
      if (!picked.length && !(Array.isArray(req.image_ids) && req.image_ids.length)) {
        const sm = all.filter((x) => x.code.startsWith("S"));
        const rl = all.filter((x) => x.code.startsWith("R"));
        // Lỗi 30/11/2026: khách hỏi MỘT màu (vd "kem") mà AI chỉ ghi product_id, không nói mã ảnh → trước đây gửi mặc định 2 ảnh mẫu đầu + 2 ảnh thực tế đầu (ra cả màu trắng).
        // Giờ: tên ảnh khớp màu khách nhắc → chỉ gửi đúng những ảnh đó (trong loại ảnh AI chọn). Không ảnh nào khớp tên → giữ cách chọn cũ.
        const typePool = req.type === "real" ? rl : req.type === "sample" ? sm : all;
        const byColor = pickImagesByColorName(typePool, allCurrent);
        if (byColor.length) {
          picked = byColor;
          console.log("Khách nhắc màu cụ thể → chỉ gửi ảnh đúng màu:", byColor.map((x) => `${x.code}(${x.label})`).join(", "));
        } else {
          // Khách không nhắc màu trong tin này: nhớ màu khách đang hỏi riêng ở các tin trước (vd "màu đen có không" → "xem màu")
          const mem = await rememberedColorPick(typePool);
          // Lỗi 05/12/2026: khách hỏi CHUNG "Xem màu?" mà AI chỉ ghi product_id → trước đây gửi 2 ảnh mẫu đầu (chỉ ra 1 ảnh màu Kem) và
          // khối ảnh tổng hợp bên dưới bị bỏ qua vì đã có ảnh. Giờ: sản phẩm có ảnh tổng hợp + khách hỏi chung → để khối ảnh tổng hợp gửi.
          const generalAsk = !modelPhotoAsk && !req.type && (isCatalogQuestion(allCurrent) || parsed?.send_catalog === true || (asksAllColors(allCurrent) && photoWord));
          if (mem.length) {
            picked = mem;
            console.log("Khách xin xem màu, nhớ màu đang hỏi → gửi ảnh đúng màu:", mem.map((x) => `${x.code}(${x.label})`).join(", "));
          } else if (generalAsk && catalogImageList(p).length && !catalogSentRecently()) {
            picked = [];
            console.log("Khách hỏi chung các màu → gửi ảnh tổng hợp, không gửi ảnh mặc định:", allCurrent.slice(0, 80));
          } else {
            picked = req.type === "real" ? rl : req.type === "sample" ? sm : [...sm.slice(0, 2), ...rl.slice(0, 2)];
          }
        }
      }

      picked = picked.slice(0, MAX_IMAGES);
      // ẢNH ĐÃ GỬI RỒI (trong cuộc chat này) thì KHÔNG gửi lại, trừ khi khách xin xem lại. Thay vào đó nói thông tin bạn mẫu.
      const wantsResend = /\b(gui lai|xem lai|lan nua|them lan nua)\b/.test(normKey(allCurrent));
      if (!wantsResend && picked.length) {
        const sentSet = await getSentImageUrls(senderId).catch(() => new Set());
        const dropped = picked.filter((x) => sentSet.has(x.url));
        if (dropped.length) {
          picked = picked.filter((x) => !sentSet.has(x.url));
          repeatInfo = { product: p, droppedReal: dropped.some((x) => x.code.startsWith("R")), allDropped: !picked.length };
          console.log(`Không gửi lại ${dropped.length} ảnh đã gửi cho khách:`, dropped.map((x) => x.code).join(", "));
        }
      }
      images = picked.map((x) => x.url);
      imageItems = picked.map((x) => ({ url: x.url, title: x.label || p.name }));
      if (images.length) {
        const names = picked.map((x) => x.label).filter(Boolean);
        imageNote = `📷 [Bot đã gửi ${images.length} ảnh của "${p.name}"${names.length ? ": " + names.join(", ") : ""}]`;
      }
    }
  }

  // Khách hỏi chung "có mấy màu / mẫu nào..." → gửi ẢNH TỔNG HỢP tất cả mẫu mã mà chủ shop đã chọn trong cài đặt sản phẩm.
  // AI tự quyết (send_catalog) + có luật dự phòng theo từ khóa, vì AI hay chỉ trả lời chữ mà quên gửi ảnh.
  if (!images.length) {
    const cp =
      (req?.product_id && products.find((x) => String(x.id) === String(req.product_id))) ||
      currentProduct ||
      (products.length === 1 ? products[0] : null);
    const cat = catalogImageList(cp);
    const wantCatalog = !blockImages && !modelPhotoAsk && (parsed?.send_catalog === true || isCatalogQuestion(customerMessage) || isCatalogQuestion(allCurrent) || (asksAllColors(allCurrent) && photoWord));
    const sentRecently = catalogSentRecently();
    // Khách đang hỏi riêng 1 màu rồi nhắn "xem màu" (không đòi xem tất cả) → gửi ảnh đúng màu trong kho ảnh thay vì ảnh tổng hợp
    let memPick = [];
    if (wantCatalog && cp) {
      const lb = cp.imageLabels || {};
      const pool = [
        ...(cp.sampleImages || []).map((url, i) => ({ code: `S${i + 1}`, url, label: lb[url] || "" })),
        ...(cp.realImages || []).map((url, i) => ({ code: `R${i + 1}`, url, label: lb[url] || "" })),
      ];
      memPick = (await rememberedColorPick(pool)).slice(0, MAX_IMAGES);
    }
    if (memPick.length) {
      images = memPick.map((x) => x.url);
      imageItems = memPick.map((x) => ({ url: x.url, title: x.label || cp.name }));
      imageNote = `📷 [Bot đã gửi ${images.length} ảnh của "${cp.name}": ${memPick.map((x) => x.label).filter(Boolean).join(", ")}]`;
      console.log("Khách xin xem màu, nhớ màu đang hỏi → gửi ảnh đúng màu:", memPick.map((x) => `${x.code}(${x.label})`).join(", "));
    } else if (cat.length && wantCatalog && !sentRecently) {
      images = cat;
      imageItems = cat.map((url) => ({ url, title: cp.name }));
      imageNote = `📷 [Bot đã gửi ảnh tổng hợp mẫu mã của "${cp.name}"]`;
      console.log("Gửi ảnh tổng hợp mẫu mã cho khách:", customerMessage);
    }
  }

  // KHÁCH XIN BẢNG SIZE → hệ thống gửi đúng ảnh tên "bảng size" (kể cả đã gửi trước đó), không phụ thuộc bộ chặn ảnh hay AI chọn mã nào
  if (sizeChartAsk) {
    const cp = currentProduct || (products.length === 1 ? products[0] : null);
    const chart = sizeChartImage(cp);
    const tn = ladderTone(messages);
    const neutral = notesForbidPronouns(cp?.notes);
    if (chart) {
      // Khách xin kèm ảnh khác ("bảng size với ảnh thật") thì giữ các ảnh đó, không thì chỉ gửi bảng size
      const alsoOther = /(?<![\p{L}])(ảnh thật|hình thật|thực tế|feedback|video|màu|mẫu)(?![\p{L}])/iu.test(currentTexts.join(" "));
      const others = alsoOther ? imageItems.filter((x) => x.url !== chart.url) : [];
      imageItems = [{ url: chart.url, title: chart.label }, ...others].slice(0, MAX_IMAGES);
      images = imageItems.map((x) => x.url);
      imageNote = `📷 [Bot đã gửi ${images.length} ảnh của "${cp.name}": ${imageItems.map((x) => x.title).join(", ")}]`;
      repeatInfo = null;
      if (!messages.length) messages = [neutral ? "Dạ shop gửi mình bảng size ạ." : `Dạ ${tn.tu} gửi ${tn.kh} bảng size ạ.`];
      console.log("Khách xin bảng size → gửi ảnh bảng size:", chart.label);
    } else {
      messages = dropSizeChartPromise(messages);
      if (!messages.length) messages = [neutral ? "Dạ shop chưa có ảnh bảng size ạ." : "Dạ bên em chưa có ảnh bảng size ạ."];
      console.log("Khách xin bảng size nhưng sản phẩm chưa có ảnh đặt tên \"bảng size\".");
    }
  }

  // KHÁCH XIN XEM MẪU / DÁNG theo cách nói bất kỳ: AI hiểu là xin ảnh (mà luật chữ không thấy) hoặc khớp cụm dự phòng → gửi ĐÚNG 1 ảnh, kể cả đã gửi trước đó
  const shotByAi = aiIntent === "xin_anh" && photoLevel === "none" && !customerImages.length && !modelPhotoAsk && !blocksAiPhoto(allCurrent);
  if (!sizeChartAsk && !phoneInMsg && aiIntent !== "tu_choi" && (shotByRule || shotByAi)) {
    const askedId = parsed?.send_images?.product_id;
    const cp = currentProduct || products.find((p) => String(p.id) === String(askedId)) || (products.length === 1 ? products[0] : null);
    const labs = cp?.imageLabels || {};
    const notChart = (u) => !/size|bảng|bang/i.test(labs[u] || "");
    const toItems = (urls) => (urls || []).filter(Boolean).filter(notChart).map((url) => ({ url, label: labs[url] || "" }));
    const sample = toItems(cp?.sampleImages);
    const real = toItems(cp?.realImages);
    const named = pickImagesByColorName([...sample, ...real], allCurrent);
    const combined = catalogImageList(cp || {})[0];
    let pick = [];
    if (named.length) pick = named.slice(0, 1);
    else if (!shotByRule && parsed?.send_images?.type === "real" && real.length) pick = real.slice(0, 1); // khách muốn xem cận vải
    else if (combined) pick = [{ url: combined, label: "ảnh tổng hợp mẫu mã" }];
    else pick = sample.slice(0, 2);
    if (pick.length) {
      imageItems = pick.map((x) => ({ url: x.url, title: x.label || "ảnh mẫu" }));
      images = imageItems.map((x) => x.url);
      imageNote = `📷 [Bot đã gửi ${images.length} ảnh của "${cp.name}": ${imageItems.map((x) => x.title).join(", ")}]`;
      repeatInfo = null;
      messages = messages.filter((m) => !/^\s*dạ(\s+vâng)?\s*ạ?[.!]?\s*$/i.test(String(m)));
      if (!messages.length) {
        const tn = ladderTone([]);
        messages = [notesForbidPronouns(cp.notes) ? "Shop gửi mình ảnh mẫu ạ." : `${tn.tu.charAt(0).toUpperCase() + tn.tu.slice(1)} gửi ${tn.kh} ảnh mẫu ạ.`];
      }
      console.log(`Khách xin xem mẫu (${shotByRule ? "luật" : "AI hiểu"}) → gửi:`, imageItems.map((x) => x.title).join(", "));
    }
  }

  // Khách chỉ gửi ảnh (chụp màn hình màu mình chọn...) mà không xin xem ảnh → không gửi ảnh lại, bỏ câu hứa "gửi ảnh"; không còn gì để nói thì xác nhận ngắn
  if (unaskedImages && customerImages.length && !images.length && messages.length) {
    const photoPromise = /(gửi|gui)[^,.!?\n]{0,40}(ảnh|hình|anh|hinh)|xem (ảnh|hình|anh|hinh)/i;
    messages = messages
      .map((m) => {
        let out = String(m).split(/(?<=[,;.!?])\s*/).filter((c) => !photoPromise.test(c)).join(" ").trim().replace(/[,;]\s*$/, "");
        if (out && !/[.!?]$/.test(out)) out += /ạ$/i.test(out) ? "." : " ạ.";
        return out;
      })
      .filter(Boolean);
    if (!messages.length) {
      const colorPicked = attrMode ? (attrNow.list.find((x) => /(^| )mau( |$)/.test(x.attr.key))?.picked || []) : [];
      const tn = ladderTone([]);
      messages = [colorPicked.length ? `Dạ vâng, màu ${colorPicked.map((c) => String(c).toLowerCase()).join(", ")} nha ${tn.kh}.` : `Dạ em nhận được ảnh của ${tn.kh} rồi ạ.`];
    }
    console.log("Khách gửi ảnh mà không xin xem ảnh → không gửi ảnh lại:", messages.join(" | "));
  }

  // Ảnh bị CHẶN (khách không xin ảnh) mà tin trả lời vẫn hứa "em gửi chị xem ảnh / bảng màu..." → bỏ câu hứa suông (các trường hợp riêng bên dưới/trên tự xử lý)
  if (blockImages && !images.length && messages.length && !(unaskedImages && customerImages.length) && !(modelPhotoAsk && !hasRealPhotos) && !(repeatInfo && repeatInfo.allDropped)) {
    const dp = dropImagePromises(messages);
    if (dp.dropped.length) {
      // AI muốn gửi ảnh mà không gửi được → đừng trả lời cụt "Dạ vâng ạ", hỏi lại khách muốn xem gì
      const wantedPhoto = !phoneInMsg && (aiIntent === "xin_anh" || parsed?.send_images || parsed?.send_catalog) && !blocksAiPhoto(allCurrent);
      const tnAsk = ladderTone([]);
      const who = notesForbidPronouns(currentProduct?.notes) ? "Mình" : tnAsk.kh.charAt(0).toUpperCase() + tnAsk.kh.slice(1);
      const clarify = /váy/i.test(currentProduct?.name || "") ? `${who} muốn xem ảnh cả váy hay ảnh cận vải ạ?` : `${who} muốn xem ảnh nào ạ?`;
      messages = dp.messages.length ? dp.messages : [wantedPhoto ? clarify : "Dạ vâng ạ."];
      console.log("Ảnh bị chặn → bỏ câu hứa gửi ảnh:", dp.dropped.join(" | "));
    }
  }

  // Khách xin ảnh người mẫu mặc mà shop CHƯA có → không gửi ảnh màu, bỏ câu hứa "gửi ảnh", nói thật là chưa có ảnh bạn mẫu
  if (modelPhotoAsk && !hasRealPhotos && !images.length) {
    const neutralNow = notesForbidPronouns(currentProduct?.notes);
    const photoPromise = /(gửi|gui)[^,.!?\n]{0,40}(ảnh|hình|anh|hinh)|xem (ảnh|hình|anh|hinh)/i;
    messages = messages
      .map((m) => {
        let out = String(m).split(/(?<=[,;.!?])\s*/).filter((c) => !photoPromise.test(c)).join(" ").trim().replace(/[,;]\s*$/, "");
        if (out && !/[.!?]$/.test(out)) out += /ạ$/i.test(out) ? "." : " ạ.";
        return out;
      })
      .filter(Boolean);
    const saysNoPhoto = messages.some((m) => /(chưa|không|hiện chưa)[^.!?\n]{0,20}(ảnh|hình)/i.test(String(m)));
    if (!saysNoPhoto) messages.unshift(neutralNow ? "Shop chưa có ảnh bạn mẫu mặc ạ." : "Dạ bên em chưa có ảnh bạn mẫu mặc ạ.");
    messages = messages.slice(0, 2);
  }

  // Ảnh khách xin đã gửi rồi: bỏ câu hứa "gửi ảnh", nói thông tin bạn mẫu (ghi trong cài đặt sản phẩm) thay cho việc gửi lại ảnh
  if (repeatInfo && repeatInfo.allDropped && !images.length) {
    const neutralNow = notesForbidPronouns(currentProduct?.notes);
    // Chỉ cắt đúng vế "em gửi chị xem ảnh...", giữ phần còn lại của câu (vd "chiều dài 75cm là ngắn nhất rồi")
    const photoPromise = /(gửi|gui)[^,.!?\n]{0,40}(ảnh|hình|anh|hinh)|xem (ảnh|hình|anh|hinh)/i;
    messages = messages
      .map((m) => {
        let out = String(m).split(/(?<=[,;.!?])\s*/).filter((c) => !photoPromise.test(c)).join(" ").trim().replace(/[,;]\s*$/, "");
        if (out && !/[.!?]$/.test(out)) out += /ạ$/i.test(out) ? "." : " ạ.";
        return out;
      })
      .filter(Boolean);
    const info = String(repeatInfo.product?.modelInfo || "").trim();
    const recentBot = history.filter((m) => m.from !== "customer").slice(-6).map((m) => norm(m.text || "")).join(" | ");
    const aiMentionsModel = messages.some((m) => /(bạn mẫu|người mẫu|mẫu trong ảnh|mẫu mặc)/i.test(String(m)));
    if (info && repeatInfo.droppedReal && !aiMentionsModel && !recentBot.includes(norm(info))) {
      const line = /(bạn mẫu|người mẫu|mẫu )/i.test(info)
        ? info
        : neutralNow
          ? `Bạn mẫu trong ảnh bên shop ${info} ạ.`
          : `Dạ bạn mẫu trong ảnh bên em ${info} ạ.`;
      messages.push(line.slice(0, 1900));
    }
    if (!messages.length) {
      messages = [neutralNow ? "Ảnh thực tế shop đã gửi phía trên rồi ạ." : "Dạ ảnh thực tế bên em đã gửi phía trên rồi ạ, mình xem lại giúp em nhé."];
    }
    messages = messages.slice(0, 2);
  }

  // KIỂM TRA CUỐI: khách đã đưa số đo mà tin trả lời chưa nói giá trị (vd có chiều cao rồi nhưng chưa báo chiều dài váy)
  // → nhờ AI viết lại 1 lần, bắt buộc nói giá trị đó (AI hay quên vì chỉ bị nhắc bằng lời).
  if (attrMode && !images.length) {
    const due = measuredItems(attrNow).filter((x) => x.attr.values.length);
    const said = messages.join(" ");
    let lacking = due.filter((x) => !advisedIn(x.attr, said));
    // Các tin khách lượt này theo đúng thứ tự khách nhắn (cũ → mới), ưu tiên bản AI đã sửa chính tả ("4ok" → "40kg")
    const customerSeq = rewriteTargets
      .map((t) => {
        const r = rewrites.find((x) => (x.id && t.id && String(x.id) === String(t.id)) || x.orig === t.text);
        return String(r?.norm || t.text || "").trim();
      })
      .filter(Boolean);
    const keepCustomerOrder = (list) => {
      const ordered = orderByCustomerSequence(list, customerSeq);
      if (ordered !== list) console.log("Sắp lại tin trả lời theo thứ tự khách nhắn:", customerSeq.join(" | "));
      return ordered;
    };
    messages = keepCustomerOrder(messages);
    // Các mục khác đã đủ + chưa có SĐT → sau khi tư vấn xong phải xin SĐT + địa chỉ NGAY trong lượt này (không chờ khách nhắn tiếp)
    const askContact = !nextAttrToAsk(attrNow) && !String(mergedInfo?.phone || "").trim() && !deferNow.defer && !hesitateNow.hesitating;
    // Giá trị hệ thống TÍNH ĐƯỢC từ bảng số đo → tự viết câu tư vấn, không cần gọi lại AI
    const table = lacking.length
      ? [...sizeAdviceFor(attrs, attrNow, sizeMsgs(attrCurrentRule), attrCurrentRule), ...lengthAdviceFor(attrs, attrNow, sizeMsgs(attrCurrentRule), attrCurrentRule)]
      : [];
    // Shop đã báo giá trị này ở tin trước và khách đang hỏi chuyện khác → không nhắc lại (lib/alreadyAdvised.js)
    const stillDue = withoutAlreadyAdvised(lacking, { history, currentTexts: [...attrCurrent, ...customerSeq], table });
    if (stillDue.length < lacking.length) console.log("Đã tư vấn ở tin trước → không nhắc lại:", lacking.filter((x) => !stillDue.includes(x)).map((x) => x.attr.name).join(", "));
    lacking = stillDue;
    const fromTable = lacking.map((x) => table.find((t) => t.attr.name === x.attr.name));
    if (lacking.length && fromTable.every(Boolean)) {
      const neutral = notesForbidPronouns(currentProduct?.notes);
      const pr = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
      const who = neutral ? "" : `Dạ ${pr.kh} `;
      const lines = fromTable.map((t) => {
        const body = t.cm ? `cao ${cmToText(t.cm)}` : `nặng ${t.kg}kg`;
        const line = `${who}${body} thì ${t.attr.name.toLowerCase()} ${t.label} là vừa ạ.`;
        return line.charAt(0).toUpperCase() + line.slice(1);
      });
      // bỏ câu chỉ liệt kê các lựa chọn của mục đó, chèn lời tư vấn trước câu xin SĐT/địa chỉ (nếu có)
      messages = messages
        .map((m) => splitReplySentences(m).filter((s) => !lacking.some((x) => isListing(x.attr, s))).join(" "))
        .filter(Boolean);
      const at = messages.findIndex((m) => ["so dien thoai", "dia chi"].some((k) => askedTopics(m).has(k)));
      messages.splice(at < 0 ? messages.length : at, 0, ...lines);
      console.log("Tự thêm lời tư vấn theo bảng số đo:", lines.join(" | "));
    } else if (lacking.length && hardDeadline - Date.now() > 14000) {
      console.log("Chưa tư vấn giá trị cho:", lacking.map((x) => x.attr.name).join(", "), "→ nhờ AI viết lại");
      const redo = await retryForAdvice(finalPrompt, contents, deadline, apiKeys, hardDeadline, lacking, messages, askContact, groqPrompt, customerSeq);
      const redoText = redo.join(" ");
      if (redo.length && lacking.every((x) => matchValues(x.attr, redoText).length)) {
        let redone = fixSizeByWeight(keepCustomerOrder(redo));
        // Lỗi 06/12/2026: khách gõ "M57N 65kg" → bản AI viết lại vẫn chèn "Em xin chiều cao để chọn chiều dài váy nha chị?" (AI còn nhớ trạng thái cũ "chưa có chiều cao")
        // và tin viết lại thay thẳng tin cũ nên không qua bộ lọc bỏ câu xin số đo khách đã đưa → lọc lại ở đây.
        try {
          const dedRedo = dropKnownBodyAsks(redone, attrNow.body);
          if (dedRedo.dropped.length) {
            console.log("Bỏ câu xin lại số đo khách đã đưa (trong bản AI viết lại):", dedRedo.dropped.join(" | "));
            redone = dedRedo.messages;
          }
        } catch (e) {
          console.error("Lỗi lọc câu xin số đo ở bản viết lại (bỏ qua):", e.message);
        }
        messages = redone;
      } else console.warn("Viết lại vẫn chưa có giá trị cần tư vấn → giữ tin cũ.");
    }
    // CHỐT CHẶN: đã tư vấn xong giá trị cuối mà tin trả lời chưa xin SĐT/địa chỉ → tự thêm câu xin
    if (askContact && due.length && messages.length) {
      const asked = askedTopics(messages.join(" "));
      if (!asked.has("so dien thoai") && !asked.has("dia chi")) {
        const pr = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
        const neutralNow = notesForbidPronouns(currentProduct?.notes);
        const ask = neutralNow
          ? "Shop xin số điện thoại và địa chỉ nhận hàng để lên đơn nha."
          : `${pr.kh.charAt(0).toUpperCase() + pr.kh.slice(1)} cho ${pr.tu} xin số điện thoại và địa chỉ nhận hàng để ${pr.tu} lên đơn nha?`;
        console.log("Đã tư vấn xong nhưng chưa xin SĐT/địa chỉ → thêm câu xin:", ask);
        if (messages.length >= 2) messages = [...messages.slice(0, -1), `${String(messages[messages.length - 1]).replace(/\s+$/, "")} ${ask}`];
        else messages = [...messages, ask];
      }
    }
  }

  if (ladderCtx && ladderSummary && !messages.length && !images.length) {
    const tone = ladderTone([]);
    const fin = finalizePriceReply({ product: currentProduct, ctx: ladderCtx, messages: [], info: mergedInfo, ready: true, sentBefore: ladderOutgoing.map((m) => m.text), kh: tone.kh, tu: tone.tu , detail: sumDetail, deliveryDays: dDays, replaceDraft, hintQty: qtyHintNow })
    return { messages: bodyReportText ? [bodyReportText, ...fin.messages] : fin.messages, images: [], imageItems: [], imageNote: "", hasNotes: notesForbidPronouns(currentProduct?.notes), skipAskClean: true, unblockTopics };
  }
  if (!messages.length && !images.length && mustReplyOrderInfo) {
    return { messages: bodyReportText ? [bodyReportText, orderInfoReply()] : [orderInfoReply()], images: [], imageItems: [], imageNote: "", hasNotes: notesForbidPronouns(currentProduct?.notes), skipAskClean: true, unblockTopics };
  }
  // Khách vừa đồng ý đổi size mà AI không viết gì → vẫn phải báo đã đổi
  if (!messages.length && !images.length && newSize) {
    messages = [`Dạ vâng, em đổi sang size ${newSize} cho ${notesForbidPronouns(currentProduct?.notes) ? "mình" : ladderTone([]).kh} ạ`];
  }
  if (!messages.length) {
    // Model chỉ yêu cầu gửi ảnh mà quên viết câu dẫn → tự thêm 1 câu ngắn
    if (images.length) {
      // Sản phẩm có "Lưu ý của chủ shop" → câu dẫn không xưng hô anh/chị để không lệch với lưu ý
      messages = [String(currentProduct?.notes || "").trim() ? "Shop gửi ảnh để xem thử nhé." : "Dạ shop gửi mình xem ảnh nhé."];
    }
    else {
      // Trường hợp hay gặp: khách hỏi kiểu "giảm k", model đặt use_opening_product + messages rỗng,
      // nhưng câu mở đầu đã gửi rồi nên hệ thống không gửi lại → không còn gì để trả. Gọi lại AI, ép phải viết câu trả lời.
      console.warn("AI trả về messages rỗng.", { openingRequested, raw: (raw || "").slice(0, 300) });
      const retried = await retryForcedText(finalPrompt, contents, deadline, apiKeys, hardDeadline, groqPrompt);
      if (retried.length) return { messages: lengthPolish(retried), images: [], imageItems: [], imageNote: "" };
      // AI lỗi hẳn: im lặng, không gửi gì cho khách (chủ shop tự nhắn tay; khách nhắn tiếp thì bot thử lại bình thường)
      if (SILENT_ON_ERROR) {
        console.warn("AI không trả lời được → im lặng, chờ chủ shop hoặc tin tiếp theo của khách.");
        return { skip: true };
      }
      return fallback;
    }
  }
  // Sản phẩm KHÔNG có bảng giá mặc cả (hoặc chưa tính được giá): khách vừa gửi nốt SĐT/địa chỉ → HỆ THỐNG tự gửi tóm tắt đơn (không tin vào việc AI tự tóm tắt)
  let basicSent = false;
  if (!ladderCtx?.dealTotal && botAskedInfo && !images.length) {
    const readyBasic =
      !!(String(mergedInfo.phone || "").trim() && String(mergedInfo.address || "").trim()) &&
      (attrMode ? attrNow.list.every((x) => x.state === "chosen") : !productNeedsVariant(currentProduct) || !!String(mergedInfo.variant || "").trim());
    if (readyBasic) {
      const toneB = pronounsFrom((history || []).filter((m) => m.from !== "customer").slice(-8).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
      const botTexts = (history || []).filter((m) => m.from !== "customer").map((m) => m.text || "");
      const orderB = buildOrderMessages({ product: currentProduct, ctx: ladderCtx, info: mergedInfo, kh: toneB.kh, tu: toneB.tu, noPrice: true, detail: sumDetail, sentBefore: botTexts, deliveryDays: dDays, hintQty: qtyHintNow });
      // Đơn chỉ khác chút xíu, khách không đưa SĐT/địa chỉ mới và AI đã có câu trả lời thật → giữ câu của AI, không chèn tin mẫu "cập nhật đơn"
      const keepAiReplyB = !!(orderB && orderB.ackOnly && !replaceDraft && (messages || []).length);
      if (orderB && !keepAiReplyB && !summarySentBefore(orderB.block, botTexts)) {
        console.log("Đủ thông tin đơn → hệ thống gửi chuỗi chốt đơn (không có bảng giá).");
        messages = orderB.specChanged && !replaceDraft && (messages || []).length ? [messages[0], ...orderB.messages] : orderB.messages;
        basicSent = true;
      }
    }
  }
  let ladderSent = false;
  if (ladderCtx) {
    const tone = ladderTone(messages);
    const fin = finalizePriceReply({ product: currentProduct, ctx: ladderCtx, messages, info: mergedInfo, ready: ladderReady, sentBefore: ladderOutgoing.map((m) => m.text), kh: tone.kh, tu: tone.tu, detail: sumDetail, deliveryDays: dDays, replaceDraft, hintQty: qtyHintNow });
    if (fin.scrubbed) console.warn("Bot lỡ nói giá thấp hơn mức shop chấp nhận → đã cắt câu đó. Tin gốc:", messages.join(" | "));
    messages = fin.messages;
    ladderSent = !!fin.summary;
  }
  // CHỐT CHẶN: khách VỪA gửi SĐT/địa chỉ (hoặc đang bảo "kiểm tra") mà tin trả lời không có khối đơn nào
  // (điều kiện ghép đơn chưa đủ, hoặc đơn trùng đã gửi trước đó) → hệ thống ghép khối đơn từ thông tin đã lưu và gửi, không để khách nhận câu trả lời trống.
  let forcedSummary = false;
  {
    const saysCheck = (messages || []).some((m) => mentionsOrderCheck(m));
    const hasBlock = (messages || []).some((m) => /SĐT:?\s*[\d .]{9,}/.test(String(m)));
    const haveContact = !!(String(mergedInfo.phone || "").trim() && String(mergedInfo.address || "").trim());
    const custAskCheck = mentionsOrderCheck(customerMessage) || /đơn đâu|đâu rồi/i.test(String(customerMessage || ""));
    const gaveContactNow = phoneNow || replaceDraft;
    // Còn thiếu màu / size / chiều dài (chưa chốt) thì KHÔNG tự ghép tin báo đơn khi khách vừa gửi SĐT/địa chỉ — để AI tư vấn/hỏi nốt phần thiếu trước
    const attrsOk = !attrMode || attributesComplete(attrNow);
    if (!attrsOk && !hasBlock && haveContact && gaveContactNow && !saysCheck && !custAskCheck) console.log("Còn thiếu thuộc tính chưa chốt → không tự ghép tin báo đơn:", attrNow.list.filter((x) => x.state !== "chosen").map((x) => `${x.attr.name}:${x.state}`).join(", "));
    // Khách vừa gửi SĐT/địa chỉ, đơn còn thiếu mà bot cũng không hỏi gì → đơn đang kẹt, báo chủ shop
    if (!attrsOk && !hasBlock && haveContact && gaveContactNow && !(messages || []).some((m) => String(m).includes("?"))) {
      const missing = attrNow.list.filter((x) => x.state !== "chosen").map((x) => x.attr.name).join(", ");
      await notifyOwner(`stuck:${senderId}`, `⚠️ Đơn của ${(await getCustomerName(senderId).catch(() => "")) || "khách"} đang kẹt: còn thiếu ${missing}. Bạn vào chat xử lý giúp.`, { gapMs: 6 * 60 * 60 * 1000 }).catch((e) => console.error("Lỗi báo đơn kẹt:", e.message));
    }
    if (haveContact && !hasBlock && !images.length && (saysCheck || custAskCheck || (gaveContactNow && attrsOk))) {
      const tone = ladderTone(messages);
      const sentTexts = (history || []).filter((m) => m.from !== "customer").map((m) => m.text || "");
      const askedCheck = saysCheck || custAskCheck;
      const forced = buildOrderMessages({ product: currentProduct, ctx: ladderCtx, info: mergedInfo, kh: tone.kh, tu: tone.tu, noPrice: !ladderCtx?.dealTotal, detail: sumDetail, sentBefore: askedCheck ? [] : sentTexts, deliveryDays: dDays, hintQty: qtyHintNow });
      if (forced) {
        messages = askedCheck ? [`Dạ ${tone.tu} gửi lại đơn để ${tone.kh} kiểm tra giúp ${tone.tu} nhé:\n${forced.block}`] : forced.messages;
        forcedSummary = true;
        console.log("Thiếu khối đơn sau khi khách đưa SĐT/địa chỉ → hệ thống ghép khối đơn.", { gaveContactNow, askedCheck });
      }
    }
  }
  // CHỐT CHẶN: khách VỪA đưa đúng MỘT nửa của cặp (địa chỉ hoặc SĐT) mà AI quên xin nửa còn lại
  // (hay gặp: AI chỉ viết "dạ em nhận được thông tin rồi ạ" theo câu ví dụ trong luật chốt đơn) → hệ thống tự thêm câu xin phần còn thiếu.
  let contactAskAdded = false;
  if (!forcedSummary && !ladderSent && !basicSent && !images.length && (messages || []).length && !deferNow.defer && !hesitateNow.hesitating) {
    const trChat = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
    const fix = missingContactAsk({
      messages,
      gaveAddress: addressInTexts(currentTexts, verified?.address, { requireClearSignal: aiIsTrusted, ruleOff: aiSaysNoAddress }), // chỉ xét tin khách VỪA nhắn (không xét lịch sử) — câu này làm hệ thống tự gửi tin cho khách
      gavePhone: phoneNow || phoneInTexts(currentTexts),
      havePhone: !!String(mergedInfo.phone || "").trim(),
      haveAddress: !!String(mergedInfo.address || "").trim(),
      kh: trChat.kh,
      tu: trChat.tu,
      neutral: notesForbidPronouns(currentProduct?.notes),
    });
    if (fix) {
      console.log(`Khách mới đưa ${fix.need === "phone" ? "địa chỉ" : "SĐT"} mà AI quên xin ${fix.need === "phone" ? "SĐT" : "địa chỉ"} → hệ thống thêm câu xin:`, fix.ask);
      messages = fix.messages;
      contactAskAdded = true;
    }
  }
  // Khách THẬT SỰ vừa đưa SĐT/địa chỉ ở lượt này? (chữ khách vừa nhắn hoặc ảnh chụp) — KHÔNG tính việc AI chép lại thông tin đã lưu trong customer_info.
  // Lỗi 28/11/2026: trước đây skipAskClean bật hễ AI có điền customer_info → từ khi khách đưa địa chỉ, bộ lọc chống hỏi lặp tắt hết các lượt sau → bot xin SĐT liên tục.
  const gaveContactThisTurn =
    !!phoneNow ||
    phoneInTexts(currentTexts) ||
    addressInTexts(currentTexts, verified?.address, { requireClearSignal: aiIsTrusted, ruleOff: aiSaysNoAddress }) ||
    (customerImages.length > 0 && replaceDraft);
  // Khách hẹn gửi sau: giữ câu đáp lịch sự của AI, bỏ mọi câu xin lại SĐT/địa chỉ; AI chỉ toàn câu xin → thay bằng 1 câu đáp ngắn
  if (deferNow.defer && !forcedSummary && !ladderSent && !basicSent && !images.length) {
    const before = messages;
    messages = dropAsksForDeferred(messages, deferNow.topics);
    if (!messages.length) {
      const trD = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
      messages = [notesForbidPronouns(currentProduct?.notes) ? "Dạ vâng ạ, khi nào tiện mình gửi shop nhé." : `Dạ vâng ạ, khi nào tiện ${trD.kh} gửi ${trD.tu} nhé.`];
    }
    if (before.join("|") !== messages.join("|")) console.log("Khách hẹn gửi sau → bỏ câu xin thông tin:", before.join(" | "), "→", messages.join(" | "));
  }
  // Khách nói KHÔNG CÒN QUAN TÂM / KHÔNG MUA ("tôi không còn quan tâm", "hết nhu cầu"): chỉ đáp đúng 1 câu lịch sự, KHÔNG hỏi thêm gì, KHÔNG gửi ảnh.
  // (Lỗi 30/11/2026: bot đáp "dạ vâng" rồi vẫn xin chiều cao cân nặng / nhắn bồi.) Khách vừa từ chối vừa hỏi (có dấu ?) thì giữ câu trả lời của AI.
  if (hesitateNow.kind === "decline" && !forcedSummary && !ladderSent && !basicSent && (messages || []).length && !currentTexts.some((t) => /[?？]/.test(t))) {
    const before = messages;
    const trX = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
    const goodbye = notesForbidPronouns(currentProduct?.notes) ? "Dạ vâng ạ, khi nào cần mình cứ nhắn shop nha." : `Dạ vâng ạ, khi nào cần ${trX.kh} cứ nhắn ${trX.tu} nha.`;
    // Luật cũng thấy khách từ chối → câu chuẩn. Chỉ AI thấy → giữ đúng 1 tin AI đã viết nếu tin đó không hỏi/xin thêm gì, không có thì dùng câu chuẩn.
    messages = [ruleDeclined ? goodbye : goodbyeFromAi(before) || goodbye];
    images = [];
    imageItems = [];
    imageNote = "";
    console.log("Khách không còn quan tâm → chỉ đáp 1 câu, không hỏi thêm:", before.join(" | "), "→", messages.join(" | "));
  }
  // Khách đang CÂN NHẮC / lo lắng: bỏ câu xin SĐT/địa chỉ và câu ép chốt/thúc giục của AI (giữ phần đáp + giải đáp)
  if (hesitateNow.hesitating && !deferNow.defer && !forcedSummary && !ladderSent && !basicSent && !images.length && (messages || []).length) {
    const before = messages;
    messages = dropAsksForDeferred(messages, new Set(["so dien thoai", "dia chi"]));
    messages = dropPushyClose(messages).messages;
    if (!messages.length) {
      const trH = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
      messages = [notesForbidPronouns(currentProduct?.notes) ? "Dạ vâng ạ, mình cứ thong thả cân nhắc, cần shop tư vấn thêm thì nhắn shop nhé." : `Dạ vâng ạ, ${trH.kh} cứ thong thả cân nhắc, cần ${trH.tu} tư vấn thêm thì nhắn ${trH.tu} nhé.`];
    }
    if (before.join("|") !== messages.join("|")) console.log("Khách đang cân nhắc → bỏ câu xin thông tin/ép chốt:", before.join(" | "), "→", messages.join(" | "));
  }
  // CHỐT CHẶN: khách đang PHÂN VÂN giữa các màu/size ("phân vân giữa màu kem và trắng") mà AI vẫn viết câu ép chọn
  // ("chị lấy cả hai màu hoặc chọn một trong hai màu giúp em nha") → bỏ câu ép, giữ phần tư vấn.
  if (attrMode && !forcedSummary && !ladderSent && !basicSent && !images.length && (messages || []).length) {
    const trU = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
    const soft = softenPushyChoice(messages, attrNow, { kh: trU.kh, tu: trU.tu, neutral: notesForbidPronouns(currentProduct?.notes) });
    if (soft.changed) {
      console.log("Khách đang phân vân → bỏ câu ép chọn của AI:", messages.join(" | "), "→", soft.messages.join(" | "));
      messages = soft.messages;
    }
  }
  // Khách VỪA đưa nốt SĐT/địa chỉ (đủ cả hai) mà còn thiếu màu / size / chiều dài → báo đã nhận rồi HỎI LUÔN phần còn thiếu bằng câu hỏi chủ shop đã cài.
  // Lỗi 29/11/2026: bot chỉ nói "dạ em nhận được số điện thoại rồi ạ" và dừng; thiếu màu nên chủ shop phải nhắn tay "Chị lấy chân váy màu nào ạ".
  let attrAskAfterContactAdded = false;
  if (
    attrMode && attrNow && !forcedSummary && !ladderSent && !basicSent && !images.length && (messages || []).length && gaveContactThisTurn &&
    !deferNow.defer && !hesitateNow.hesitating && !attributesComplete(attrNow) &&
    String(mergedInfo.phone || "").trim() && String(mergedInfo.address || "").trim()
  ) {
    const nextAttr = nextAttrToAsk(attrNow);
    if (nextAttr) {
      const recentBotA = history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "");
      const askA = buildAttrAsk(nextAttr, attrNow, { pronounText: custTextNewest() + "\n" + recentBotA.slice().reverse().join("\n"), avoid: recentBotA, neutral: notesForbidPronouns(currentProduct?.notes) });
      if (askA && messagesAskAttr(attrNow, messages, nextAttr)) {
        console.log("AI đã tự hỏi", nextAttr.attr.name, "trong tin này → không nối thêm câu hỏi giống hệt");
      } else if (askA) {
        const lastM = String(messages[messages.length - 1] || "").replace(/\s+$/, "");
        messages = [...messages.slice(0, -1), `${lastM} ${askA}`.trim()];
        attrAskAfterContactAdded = true;
        console.log("Khách vừa đủ SĐT + địa chỉ, còn thiếu", nextAttr.attr.name, "→ hỏi luôn:", askA);
      }
    }
  }
  // XIN SĐT / ĐỊA CHỈ CÒN THIẾU THEO NHỊP (lib/contactCadence.js): sau khi bot đã xin 1 lần, khách hỏi tiếp / lo lắng / phân vân thì bot chỉ tư vấn (bộ lọc chống hỏi lặp lo việc đó).
  // Nhưng khách nhắn qua lại mãi mà chưa đưa nốt → sau khoảng 4 lần bot trả lời kể từ lần xin gần nhất, bot thêm đúng 1 câu xin phần còn thiếu (không chờ tin nhắn bồi).
  let cadenceAskAdded = false;
  if (
    contactAskEvery() > 0 && !forcedSummary && !ladderSent && !basicSent && !contactAskAdded && !images.length && (messages || []).length &&
    !deferNow.defer && !hesitateNow.hesitating && (!attrMode || attributesComplete(attrNow)) && !gaveContactThisTurn && !repeatNote &&
    !isWorryText(currentTexts.join(" ")) && !(attrMode && attrNow.list.some((x) => x.undecided?.length))
  ) {
    const hasPhoneC = !!String(mergedInfo.phone || "").trim();
    const hasAddrC = !!String(mergedInfo.address || "").trim();
    if ((!hasPhoneC || !hasAddrC) && contactAskDue(attrHistory)) {
      const recentBotC = history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "");
      const trC = pronounsFrom(recentBotC.slice().reverse().join("\n"), custTextNewest());
      const askC = cadenceContactAsk({ havePhone: hasPhoneC, haveAddress: hasAddrC, kh: trC.kh, tu: trC.tu, neutral: notesForbidPronouns(currentProduct?.notes), avoid: recentBotC });
      if (askC) {
        const kept = dropAsksForDeferred(messages, new Set(["so dien thoai", "dia chi"]));
        messages = kept.length >= 2 ? [...kept.slice(0, -1), `${kept[kept.length - 1].replace(/\s+$/, "")} ${askC}`] : [...kept, askC];
        cadenceAskAdded = true;
        console.log(`Đã ~${contactAskEvery()} lần bot trả lời mà còn thiếu ${!hasPhoneC && !hasAddrC ? "SĐT + địa chỉ" : !hasPhoneC ? "SĐT" : "địa chỉ"} → thêm 1 câu xin:`, askC);
      }
    }
  }
  // CHỐT CHẶN: khách đã đủ SĐT + địa chỉ, AI vừa tư vấn nốt chiều dài/size theo số đo nhưng không còn câu hỏi nào → thêm 1 câu xin chốt để đơn không đứng yên
  let adviceConfirmAdded = false;
  if (attrMode && !forcedSummary && !ladderSent && !basicSent && !images.length && (messages || []).length && !deferNow.defer && !hesitateNow.hesitating) {
    const trA = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
    const conf = buildAdviceConfirm({
      status: attrNow,
      messages,
      haveContact: !!(String(mergedInfo.phone || "").trim() && String(mergedInfo.address || "").trim()),
      kh: trA.kh,
      tu: trA.tu,
      neutral: notesForbidPronouns(currentProduct?.notes),
      recentBotTexts: history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || ""),
    });
    if (conf) {
      const asked = askWithinMessages(messages);
      if (asked) console.log("AI đã viết sẵn câu lên đơn → đổi thành câu hỏi, không chèn thêm câu:", asked.join(" | "));
      else console.log("Khách đã đủ SĐT/địa chỉ, AI vừa tư vấn nốt mà không còn câu hỏi → thêm câu xin chốt:", conf);
      messages = asked || [...messages, conf];
      adviceConfirmAdded = true;
    }
  }
  // TIN ĐẦU TIÊN SAU CÂU MỞ ĐẦU mà khách hỏi kiểu lo lắng → trả lời xong hỏi luôn 1 câu (ưu tiên màu vì câu mở đầu đã xin số đo)
  let openingFollowAsk = "";
  if (
    attrMode && attrNow && currentProduct && !forcedSummary && !ladderSent && !basicSent && !gaveContactThisTurn && !badPhoneNow &&
    (messages || []).length && !deferNow.defer && aiIntent !== "tu_choi" && aiIntent !== "do_du" && !attributesComplete(attrNow) &&
    isOpeningWorry(attrCurrent) && isFirstTurnAfterOpening(history, openingMessages(currentProduct), attrCurrent, dotsToSpaces)
  ) {
    const colorItem = attrNow.list.find((x) => x.state === "missing" && /(^| )mau( |$)/.test(x.attr.key));
    const gaveBody = attrNow.body?.height || attrNow.body?.weight;
    const item = !gaveBody && colorItem ? colorItem : nextAttrToAsk(attrNow);
    const recentB = history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "");
    const pronounText = custTextNewest() + "\n" + recentB.slice().reverse().join("\n");
    const alreadyAsks = messages.some((m) => /\?|(màu|size) nào\s*(ạ|nha|nhé)?\s*[.!]?\s*$/i.test(String(m)));
    if (item && !alreadyAsks) {
      if (item === colorItem && item.attr.values.length) {
        const vals = item.attr.values.map((v) => v.toLowerCase());
        const what = vals.length > 1 ? `${vals.slice(0, -1).join(", ")} và ${vals[vals.length - 1]}` : vals[0];
        const tr = pronounsFrom(recentB.slice().reverse().join("\n"), custTextNewest());
        openingFollowAsk = notesForbidPronouns(currentProduct.notes)
          ? `Bên shop đang có màu ${what}, mình lấy màu nào ạ?`
          : `Bên ${tr.tu} đang có màu ${what}, ${tr.kh} lấy màu nào ạ?`;
      } else {
        openingFollowAsk = buildAttrAsk(item, attrNow, { pronounText, avoid: recentB, neutral: notesForbidPronouns(currentProduct.notes) });
      }
      if (openingFollowAsk) {
        messages = [...messages, openingFollowAsk];
        console.log("Tin đầu sau câu mở đầu, khách đang lo lắng → hỏi luôn:", openingFollowAsk);
      }
    }
  }
  // Câu báo số đo (trùng lựa chọn) đi TRƯỚC các tin còn lại của lượt này
  // Lỗi 05/12/2026: khách nói "cao 1m55 nặng 45kg, size S vừa k" → bot gửi 2 tin nói cùng một ý (tin báo số đo của hệ thống + tin AI tư vấn size/dài).
  // AI đã nói đúng giá trị theo số đo rồi thì bỏ câu báo của hệ thống, chỉ giữ tin AI.
  if (bodyReportText && !messages.includes(bodyReportText)) {
    if (bodyReportRedundant(attrNow.bodyChange, { attrs, messages, matchValues })) {
      console.log("Tin AI đã tư vấn đúng theo số đo khách nói → bỏ câu báo số đo của hệ thống (tránh gửi 2 tin trùng ý):", bodyReportText);
    } else {
      messages = [bodyReportText, ...messages];
    }
  }
  // Lỗi 06/12/2026: khách trả lời "không đổi, vẫn lấy dài 92cm" thì tin xác nhận phải nói "giữ", không phải "đổi" (AI hay viết nhầm)
  if (attrMode && attrNow) {
    try {
      const lastBot = [...(history || [])].reverse().find((m) => m.from !== "customer");
      const pairsKeep = lastBot ? parseChangePairs(lastBot.text || "") : [];
      if (pairsKeep.length) {
        const keptNow = attrNow.list.filter((x) => x.state === "chosen").flatMap((x) => x.picked || []);
        const fk = fixKeepWording(messages, pairsKeep, keptNow);
        if (fk.fixed.length) {
          console.log("Khách giữ nguyên lựa chọn mà AI viết \"đổi\" → sửa thành \"giữ\":", fk.fixed.join(" | "));
          messages = fk.messages;
        }
      }
    } catch (e) {
      console.error("Lỗi sửa chữ đổi/giữ (bỏ qua):", e.message);
    }
  }
  // CHỐT CHẶN SĐT SAI / THIẾU SỐ (lỗi 04/12/2026): khách vừa gửi SĐT thiếu hoặc dư số → chỉ gửi 1 câu xin lại số đúng,
  // bỏ mọi tin AI định gửi (bảng "Em lên đơn ạ", câu "đã nhận thông tin", ảnh...). Địa chỉ khách đã gửi vẫn được lưu bình thường.
  let badPhoneAsked = false;
  if (badPhoneNow) {
    const trBP = pronounsFrom(history.filter((m) => m.from !== "customer").slice(-6).map((m) => m.text || "").reverse().join("\n"), custTextNewest());
    const recentBotBP = history.filter((m) => m.from !== "customer").slice(-4).map((m) => m.text || "");
    const askBP = invalidPhoneAsk({
      kind: badPhoneNow.kind,
      kh: trBP.kh,
      tu: trBP.tu,
      neutral: notesForbidPronouns(currentProduct?.notes),
      repeat: recentBotBP.some(isBadPhoneAsk),
    });
    console.log("Khách gửi SĐT sai/thiếu số → bỏ mọi tin khác, chỉ xin lại số:", badPhoneNow.kind, badPhoneNow.digits, "→", askBP);
    messages = [askBP];
    images = [];
    imageItems = [];
    imageNote = "";
    badPhoneAsked = true;
  }
  if (!badPhoneAsked && !forcedSummary && !ladderSent && !basicSent) messages = lengthPolish(messages);
  if (newSize && !badPhoneAsked && !forcedSummary && !ladderSent && !basicSent && !messages.join(" ").toLowerCase().includes(newSize.toLowerCase())) {
    const khNew = notesForbidPronouns(currentProduct?.notes) ? "mình" : ladderTone(messages).kh;
    messages = [`Dạ vâng, em đổi sang size ${newSize} cho ${khNew} ạ`, ...messages.filter((m) => !/^\s*dạ(\s+vâng)?(\s+ạ)?[.!]*\s*$/iu.test(m))];
  }
  return { openingFollowAsk, messages, images, imageItems, imageNote, hasNotes: notesForbidPronouns(currentProduct?.notes), skipAskClean: badPhoneAsked || deferNow.defer || ladderSent || basicSent || forcedSummary || contactAskAdded || cadenceAskAdded || attrAskAfterContactAdded || adviceConfirmAdded || (gaveContactThisTurn && !!(parsed?.customer_info && (String(parsed.customer_info.phone || "").trim() || String(parsed.customer_info.address || "").trim()))), unblockTopics, knownTopics, systemOrder: ladderSent || basicSent || forcedSummary };
}

/** Nhờ AI viết lại tin trả lời, bắt buộc nói giá trị (chiều dài, size...) mà khách đã đưa đủ số đo nhưng tin nháp chưa nói. */
async function retryForAdvice(systemPrompt, contents, deadline, apiKeys, hardDeadline, items, draftMessages, askContact = false, groqPrompt = "", customerTexts = []) {
  try {
    const orderedTexts = (customerTexts || []).map((t) => String(t || "").trim()).filter(Boolean).slice(-8);
    const need = items
      .map((x) => `- ${x.attr.name}: chọn đúng 1 giá trị trong [${x.attr.values.join(" / ")}]; cách chọn của chủ shop: ${x.attr.how || "theo số đo khách đã nói"}`)
      .join("\n");
    const extra =
      "\n\nLƯU Ý BẮT BUỘC: khách đã đưa số đo nhưng tin trả lời nháp CHƯA nói giá trị của các mục sau:\n" + need +
      "\nTin nháp: " + JSON.stringify(draftMessages) +
      (orderedTexts.length >= 2
        ? "\nCác tin khách vừa nhắn, THEO ĐÚNG THỨ TỰ (cũ → mới): " + JSON.stringify(orderedTexts) +
          "\nBẮT BUỘC sắp xếp tin trả lời THEO ĐÚNG THỨ TỰ KHÁCH NÓI: thông tin / câu hỏi khách nhắn trước thì trả lời trước " +
          "(vd khách nói cân nặng trước rồi mới hỏi chiều cao → nói size theo cân nặng TRƯỚC, rồi mới nói chiều dài váy theo chiều cao). " +
          "Không đảo thứ tự, không dồn phần còn thiếu xuống cuối."
        : "") +
      "\nHãy viết lại 1-2 tin: vẫn trả lời các tin vừa rồi của khách, và phải nói rõ MỘT giá trị cụ thể cho mỗi mục trên, dựa đúng số đo khách đã nói " +
      '(vd "chị cao 1m48 thì chân váy dài 75cm là vừa đẹp ạ"). ' +
      (askContact
        ? 'Các mục khác khách đã chọn đủ → sau khi nói giá trị, tin CUỐI phải xin luôn số điện thoại và địa chỉ nhận hàng (1 câu ngắn, vd "chị cho em xin số điện thoại và địa chỉ nhận hàng để em lên đơn nha"), KHÔNG hỏi "chọn được mẫu ưng ý chưa". '
        : 'Chưa xin số điện thoại/địa chỉ. ') +
      'Không hỏi lại số đo đã có. Giữ nguyên xưng hô và các luật khác.';
    const { text: raw, model } = await callGemini(
      systemPrompt + extra,
      contents,
      { maxOutputTokens: 2048, temperature: 0.6, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } },
      Math.min(Math.max(deadline, Date.now() + 12000), hardDeadline),
      apiKeys,
      groqPrompt ? { groqSystem: groqPrompt + extra } : {}
    );
    console.log(`---- Bot trả lời (viết lại để tư vấn, ${model || "lỗi"}):`, raw || "(không có nội dung)");
    const parsed = parseModelJson(raw);
    const list = Array.isArray(parsed?.messages) ? parsed.messages : parsed?.reply ? [parsed.reply] : [];
    return cleanReplyList(list.map((m) => stripBotNotes(m).slice(0, 1900)).filter((m) => m && !isErrorText(m) && !isInternalToken(m)));
  } catch (e) {
    console.error("Lỗi viết lại để tư vấn:", e.message);
    return [];
  }
}

/** Gọi lại Gemini lần nữa, nhắc bắt buộc phải có câu trả lời bằng chữ (không được để messages rỗng). */
async function retryForcedText(systemPrompt, contents, deadline, apiKeys, hardDeadline = Date.now() + 50000, groqPrompt = "") {
  try {
    const extra =
      "\n\nLƯU Ý BẮT BUỘC: mảng messages KHÔNG được rỗng. Câu mở đầu quảng cáo đã gửi rồi nên use_opening_product phải là null. " +
      "Hãy trả lời trực tiếp câu vừa rồi của khách bằng chữ (1-2 câu).";
    const { text: raw, model } = await callGemini(
      systemPrompt + extra,
      contents,
      {
        maxOutputTokens: 2048,
        temperature: 0.8,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: "low" },
      },
      Math.min(Math.max(deadline, Date.now() + 15000), hardDeadline), // chừa tới 15s cho lần thử lại, nhưng không vượt giới hạn 60s của Vercel
      apiKeys,
      groqPrompt ? { groqSystem: groqPrompt + extra } : {}
    );
    console.log(`---- Bot trả lời (thử lại, ${model || "lỗi"}):`, raw || "(không có nội dung)");
    const parsed = parseModelJson(raw);
    const list = Array.isArray(parsed?.messages) ? parsed.messages : parsed?.reply ? [parsed.reply] : [];
    return cleanReplyList(list.map((m) => stripBotNotes(m)).filter((m) => m && !isErrorText(m)));
  } catch (e) {
    console.error("Lỗi thử lại Gemini:", e.message);
    return [];
  }
}

// ---- Lưu ảnh khách gửi vào Blob (link Facebook sẽ hết hạn) ----
async function persistCustomerImages(senderId, urls) {
  const out = [];
  for (const [i, url] of urls.slice(0, 4).entries()) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 6 * 1024 * 1024) throw new Error("ảnh quá lớn");
      const type = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
      const blob = await put(`chat-images/${senderId}-${Date.now()}-${i}`, buf, {
        access: "public",
        addRandomSuffix: true,
        contentType: type,
      });
      out.push(blob.url);
    } catch (e) {
      console.error("Không lưu được ảnh khách vào Blob, dùng link gốc:", e.message);
      out.push(url);
    }
  }
  return out;
}

// ---- Gửi qua Facebook Send API ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tin khách chỉ có tin thoại/video/file/vị trí → dòng ghi chú để AI biết (sticker/like thì bỏ qua như cũ). */
function nonTextAttachmentNote(atts) {
  for (const a of atts || []) {
    if (a?.payload?.sticker_id) continue;
    if (a?.type === "audio") return "[Khách gửi tin nhắn thoại]";
    if (a?.type === "video") return "[Khách gửi video]";
    if (a?.type === "file") return "[Khách gửi một tệp]";
    if (a?.type === "location") return "[Khách gửi vị trí]";
  }
  return "";
}
const FB_URL = (token) => `https://graph.facebook.com/v21.0/me/messages?access_token=${token}`;

async function fbPost(payload, token) {
  const res = await fetch(FB_URL(token), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error("Facebook từ chối:", JSON.stringify(err.error || err));
    if (!payload.sender_action) {
      const fe = err.error || {};
      await reportError(`fb_send_${fe.code ?? res.status}`, "Facebook từ chối gửi tin cho khách", {
        "Mã lỗi Facebook": `${fe.code ?? res.status}${fe.error_subcode ? "/" + fe.error_subcode : ""}`,
        "Nội dung": fe.message || JSON.stringify(err),
        "Khách": payload.recipient?.id,
        "Gợi ý": fe.code === 190 ? "Token Page hết hạn/bị đổi → lấy token mới và cập nhật lại." : fe.code === 10 || fe.code === 551 || fe.error_subcode === 2018278 ? "Có thể khách nhắn đã quá 24 giờ hoặc đã chặn Page — thường không phải lỗi bot." : "",
      }, { gapMs: 30 * 60 * 1000 });
    }
    return false;
  }
  return true;
}

async function fbAction(recipientId, action, token) {
  await fbPost({ recipient: { id: recipientId }, sender_action: action }, token).catch(() => {});
}

async function sendMessage(recipientId, text, token) {
  return await fbPost({
    recipient: { id: recipientId },
    message: { text: fixGluedSize(text) },
    messaging_type: "RESPONSE",
  }, token);
}
