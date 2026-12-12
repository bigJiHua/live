// v1/OCR history still emits query evidence cards. V3 chat does not render
// AiEvidenceCard (formally removed from the required component list in
// BROWSER-ACCEPTANCE §1.6): its tool names are query_data/list_choices, so
// this filter intentionally returns [] for V3 turns. Keep the helper because
// restoreAiHistory() and OCR replies still depend on this folding contract.
const QUERY_TOOLS = ['query_finance_summary', 'query_transactions'];

export function getAiQueryEvidence(trace = []) {
  return trace.filter(item => item.readOnly === true && QUERY_TOOLS.includes(item.tool));
}

function mergeOcr(original, next) {
  if (!original) return next;
  if (!next) return original;
  // Keep the original image evidence, including when the proposal has been edited.
  return { ...original, truncated: original.truncated || next.truncated,
    warnings: [...new Set([...next.warnings, ...original.warnings])].slice(0, 10) };
}

export function collapseAiDraftCards(messages) {
  const anchors = new Map();
  const visible = [];
  for (const item of messages) {
    const draftId = item.role === 'assistant' && (item.draftId || item.draft?.id);
    if (!draftId || item.pending || item.error) { visible.push(item); continue; }
    item.draftId = draftId;
    const anchor = anchors.get(draftId);
    if (!anchor) { anchors.set(draftId, item); visible.push(item); continue; }
    if (item.draft && (!anchor.draft || item.draft.version >= anchor.draft.version)) {
      anchor.draft = item.draft;
      anchor.draftNotice = '';
    }
    anchor.ocr = mergeOcr(anchor.ocr, item.ocr);
    if (item.captureConfirmation) anchor.captureConfirmation = item.captureConfirmation;
    if (!anchor.draft && item.draftNotice) anchor.draftNotice = item.draftNotice;
    // Completion phrases belong to the updated card, not a second assistant bubble.
    item.text = ''; item.draft = null; item.ocr = null; item.draftNotice = '';
    if (item.evidence?.length) visible.push(item);
  }
  return visible;
}

export function collapseAiDraftBatches(messages) {
  const result = [];
  let batch = null;
  const flush = () => {
    if (!batch) return;
    if (batch.drafts.length > 1) batch.entry.pendingDrafts = batch.drafts;
    result.push(batch.entry);
    batch = null;
  };
  for (const item of messages) {
    const plain = item.role === 'assistant' && item.draft?.id && !item.pending && !item.error
      && !(item.text || '').trim() && !item.proposal && !item.inputCandidate && !item.pendingTask
      && !item.businessContinuation && !item.askUser && !item.captureCard && !item.captureConfirmation && !item.ocr
      && !(item.evidence?.length) && !item.financialError && !item.draftNotice && !item.continuation;
    if (!plain) { flush(); result.push(item); continue; }
    const sameBatch = batch && (batch.requestId == null || item.requestId == null
      || batch.requestId === item.requestId);
    if (sameBatch) { batch.drafts.push(item.draft); continue; }
    flush();
    batch = { entry: item, requestId: item.requestId ?? null, drafts: [item.draft] };
  }
  flush();
  return result;
}

export function projectAiCaptureBatches(messages, conversationId) {
  const groups = new Map(), members = new Map(), hidden = new Set();
  for (const item of messages) {
    const receipt = item.captureConfirmation;
    if (!receipt || receipt.conversationId !== conversationId || item.role !== 'assistant' ||
        !item.draftId || item.draft?.id !== item.draftId || item.pending || item.error ||
        item.pendingDrafts?.length || item.draftNotice || item.text?.trim() || item.evidence?.length || item.ocr) continue;
    if (!groups.has(receipt.captureId)) groups.set(receipt.captureId, []);
    groups.get(receipt.captureId).push(item);
  }
  for (const group of groups.values()) {
    if (group.length < 2 || new Set(group.map(item => item.draftId)).size !== group.length) continue;
    const ordered = [...group].sort((left, right) => left.captureConfirmation.index - right.captureConfirmation.index);
    if (!ordered.every(({ captureConfirmation: receipt }, index) =>
      receipt.index === index && receipt.fields.length === group.length)) continue;
    members.set(group[0], ordered);
    for (const item of group.slice(1)) hidden.add(item);
  }
  return { members, visible: hidden.size ? messages.filter(item => !hidden.has(item)) : messages };
}

// P2（chat-demo 模式④）：done 回执 sources 的防御性再校验。
// 服务端已过 safeSourceUrl + egress 清洗（webSearchTools.project）并只投影四字段；
// 这里只拒形状/协议越界值，不二次拼接、不补字段：非法项丢弃，合法项原样展示。
const WEB_SOURCE_LIMITS = { title: 160, url: 2048, snippet: 500, date: 10 };
export function normalizeWebSources(value) {
  if (!Array.isArray(value)) return null;
  const list = value.filter(item => item && typeof item === 'object' && !Array.isArray(item)
    && typeof item.url === 'string' && /^https?:\/\//.test(item.url)
    && ['title', 'url', 'snippet', 'date'].every(field => item[field] == null || typeof item[field] === 'string'))
    .slice(0, 5)
    .map(item => ({
      title: typeof item.title === 'string' ? item.title.slice(0, WEB_SOURCE_LIMITS.title) : '',
      url: item.url.slice(0, WEB_SOURCE_LIMITS.url),
      snippet: typeof item.snippet === 'string' ? item.snippet.slice(0, WEB_SOURCE_LIMITS.snippet) : '',
      date: typeof item.date === 'string' ? item.date.slice(0, WEB_SOURCE_LIMITS.date) : '',
    }));
  return list.length ? list : null;
}

export function applyAiReply(messages, entry, result) {
  const sources = normalizeWebSources(result.sources);
  Object.assign(entry, { pending: false, error: false, text: result.answer, draft: result.draft || null,
    draftId: result.draft?.id || null, draftNotice: '', ocr: result.ocr || null,
    evidence: getAiQueryEvidence(result.trace), ...(sources ? { sources } : {}) });
  // retry 复用同一 entry 时清掉上一轮的来源，防止旧来源挂到新答复上。
  if (!sources) delete entry.sources;
  delete entry.requestText; delete entry.requestImage;
  return collapseAiDraftCards(messages);
}
