import { sanitizeAiBusinessContinuation, validateAiBusinessContinuationSelection } from '../../../../utils/aiBusinessContinuation.js';
import { deriveAiAskUserStatus } from '../../../../utils/aiBusinessContract.js';
import { aiUsageScale } from '../../../../utils/aiUsageDisplay.js';

// Business artifacts keep their identity, version and local draft receipt guards.
// This compatibility module also retains candidate actions for future card wiring.
export function useAssistantArtifacts({ state, services, runtime, actions }) {
  const { messages, conversationId, transferBusy, draftBusy, cardWork, aiMode, pendingTargetIndex } = state;
  const { createAiTransactionDraft, cancelAiTransactionCandidate, getAiTransactionCandidate,
    getAiLocalDraftReceipt, getAiDraft, getAiFinancialGate, createAiRequestId,
    getAiPendingTransaction, resumeAiPendingTransaction, getAiBusinessContinuation, confirmAiCapture } = services;
  const { bottom, finishTurn, finishActivities, sendBusinessContinuation, sendAskAnswer, openGrantDialog } = actions;
  // A conversation boundary releases this action even if its request ignores
  // cancellation; a late result/finally cannot own the next action's locks.
  let candidateRun = null;
  function currentEntry(entry, id) {
    return runtime.isActive() && conversationId.value === id && messages.value.includes(entry);
  }
  function setCardWorking(item, kind, value) {
    if (value && !currentEntry(item, conversationId.value)) return;
    const key = String(item.id) + '|' + kind;
    if (value) cardWork.value[key] = true;
    else delete cardWork.value[key];
  }
  function updateCard(entry, kind, value) {
    if (!currentEntry(entry, conversationId.value) || !value?.id || entry[kind]?.id !== value.id ||
      (entry[kind]?.version || 0) > (value.version || 0)) return;
    entry[kind] = value;
    if (kind === 'draft') entry.draftId = value.id;
  }
  function updateProposal(entry, proposal) { updateCard(entry, 'proposal', proposal); }
  function updateDraft(entry, draft) { updateCard(entry, 'draft', draft); }
  function beginCandidateAction(entry) {
    const run = { entry };
    candidateRun = run; draftBusy.value = true; setCardWorking(entry, 'candidate', true);
    return run;
  }
  function finishCandidateAction(run) {
    if (candidateRun !== run) return false;
    candidateRun = null; draftBusy.value = false; setCardWorking(run.entry, 'candidate', false);
    return true;
  }
  function invalidateArtifactActions() {
    if (candidateRun) finishCandidateAction(candidateRun);
  }
  function applyBusinessReply(entry, result) {
    conversationId.value = result.conversationId;
    finishTurn(entry);
    // Keep both groups when only some entries have all required fields.
    const multiCards = result.drafts || result.candidates ? [
      ...(result.drafts || []).map(draft => ({ draft })), ...(result.candidates || []),
    ] : [];
    if (multiCards.length) result = { ...result, draft: null, inputCandidate: null,
      financialCheck: null, financialChoices: null, proposal: null, ...multiCards[0] };
    Object.assign(entry, { pending: false, error: false, text: result.answer, datasets: result.datasets || [], chart: result.chart || null, chartNotice: result.chartNotice || '', proposal: result.draft ? null : result.proposal || null, draft: result.draft || null, draftId: result.draft?.id || null,
      inputCandidate: result.inputCandidate || null, financialCheck: result.financialCheck || null,
      financialChoices: result.financialChoices || null, financialClosed: Boolean(result.draft), toolTrace: result.toolTrace || [], promptVersion: result.promptVersion || null,
      operationOutcome: result.operationOutcome || null });
    entry.semanticSummary = result.semanticSummary || null;
    entry.pendingTask = result.pendingTask || null;
    entry.askUser = result.askUser || null;
    entry.captureCard = result.captureCard || null;
    entry.businessContinuation = sanitizeAiBusinessContinuation(result.businessContinuation, { conversationId: result.conversationId });
    entry.businessContinuationUnavailable = false;
    // A newer snapshot/tombstone hides old choices but never rewrites old evidence.
    if (entry.businessContinuation) for (const other of messages.value) if (other !== entry &&
        other.businessContinuation?.taskId === entry.businessContinuation.taskId &&
        other.businessContinuation.revision > entry.businessContinuation.revision) entry.businessContinuationUnavailable = true;
    entry.pendingTaskClosed = false;
    entry.pendingTaskUnavailable = false;
    entry.businessArtifactId = result.draft?.id || result.inputCandidate?.sourceCandidateId || result.inputCandidate?.id || null;
    delete entry.lastError;
    delete entry.providerDetail;
    delete entry.failure;
    delete entry.authorizationRequest;
    delete entry.authorizationDenied;
    delete entry.receiptNotice;
    // 思考只来自成功终态后核验过的reasoning事件，不读取未定义的result.thinking。
    entry.thinking = entry.thinking || '';
    const usageScale = aiUsageScale(result.request);
    entry.usage = usageScale.usage || null;
    entry.context = usageScale.context || null;
    finishActivities(entry, entry.usage, entry.context);
    if (entry.turn) { entry.turn.state = 'completed'; entry.turn.preview = null; }
    applyFinancialFields(entry, result);
    if (entry.proposal) {
      const previous = messages.value.find(item => item !== entry && item.proposal?.id === result.proposal.id);
      if (previous) { previous.proposal = result.proposal; entry.proposal = null; entry.text = ''; }
    }
    if (multiCards.length) {
      const index = messages.value.indexOf(entry);
      let offset = 1;
      for (const card of multiCards.slice(1)) {
        const id = card.draft?.id || card.inputCandidate?.sourceCandidateId || card.inputCandidate?.id;
        const previous = messages.value.find(item => item !== entry &&
          (item.businessArtifactId === id || item.draft?.id === id || candidateId(item) === id));
        if (previous) {
          if (card.draft && (!previous.draft || previous.draft.version <= card.draft.version)) {
            previous.draft = card.draft; previous.draftId = card.draft.id;
          } else if (!card.draft && !previous.financialClosed) applyFinancialFields(previous, card);
          continue;
        }
        // 2026-11-10 B4：拆卡消息弱化锚——续卡不再重复完整发言人行，只显示「财务助手 · 续 N」
        messages.value.splice(index + offset, 0, { id: runtime.nextId(), role: 'assistant', requestId: entry.requestId, text: '', sentAt: Date.now(), continuation: offset + 1,
          businessArtifactId: id, ...card, ...(card.draft ? { draftId: card.draft.id, financialClosed: true } : {}) });
        offset++;
      }
    }
  }
  function applyFinancialFields(entry, result) {
    if (Object.hasOwn(result, 'pendingTask')) entry.pendingTask = result.pendingTask;
    if (result.inputCandidate) entry.inputCandidate = result.inputCandidate;
    if (result.financialCheck) entry.financialCheck = result.financialCheck;
    if (result.financialChoices) entry.financialChoices = result.financialChoices;
    else if (result.inputCandidate?.choices) entry.financialChoices = result.inputCandidate.choices;
    if (result.draft) { entry.financialClosed = true; entry.financialError = ''; }
  }
  function candidateId(entry) { return entry.inputCandidate?.sourceCandidateId || entry.inputCandidate?.id; }
  function financialChoices(entry) { return entry.financialChoices || entry.inputCandidate?.choices || { accounts: [], categories: [] }; }
  function financialInputOpen(entry) { return !entry.draft && !entry.financialClosed &&
    !['discarded','expired','failed','consumed'].includes(entry.inputCandidate?.status) &&
    Boolean(entry.inputCandidate || entry.financialCheck) && (!entry.turn?.preview || entry.turn.state === 'needs_input'); }
  function businessContinuationVisible(entry) {
    const task = entry.businessContinuation;
    if (!task || entry.role !== 'assistant' || entry.pending || entry.turn?.state === 'uncertain' ||
        task.conversationId !== conversationId.value || ['cleared', 'completed'].includes(task.status)) return false;
    const index = messages.value.indexOf(entry);
    return !messages.value.some((other, position) => other !== entry &&
      (other.businessContinuation?.taskId === task.taskId && (other.businessContinuation.revision > task.revision ||
        other.businessContinuation.revision === task.revision && position > index) || position > index &&
        Object.hasOwn(other, 'businessContinuation') && (!other.businessContinuation || other.businessContinuation.taskId !== task.taskId)));
  }
  function selectBusinessContinuation(entry, selection) {
    const id = conversationId.value, task = entry.businessContinuation;
    if (!currentEntry(entry, id) || transferBusy.value || draftBusy.value || entry.businessContinuationUnavailable ||
        !businessContinuationVisible(entry) || !task || !['awaiting_selection', 'awaiting_input'].includes(task.status) ||
        task.expiresAt <= Date.now() || !sendBusinessContinuation) return;
    const checked = validateAiBusinessContinuationSelection(selection);
    if (checked.taskId !== task.taskId || checked.revision !== task.revision) return;
    const item = task.items.find(member => member.itemId === checked.itemId);
    if (!item || !['remaining', 'needs_input', 'prepared'].includes(item.status) ||
        task.items.some(member => member.status === 'prepared' && member.itemId !== item.itemId)) return;
    return sendBusinessContinuation(item.status === 'prepared' ? '读取这项预算的原待核对草稿' : `准备预算分项：${item.fields.title}，只生成待核对草稿，不自动提交。`, checked);
  }
  async function recoverBusinessContinuation(entry) {
    const id = conversationId.value, requestId = entry.requestId;
    if (!getAiBusinessContinuation || !id || !currentEntry(entry, id) || entry.turn?.state !== 'failed') return;
    try {
      const result = await getAiBusinessContinuation(id);
      if (!currentEntry(entry, id) || entry.requestId !== requestId || entry.turn?.state !== 'failed') return;
      const latest = sanitizeAiBusinessContinuation(result.businessContinuation, { conversationId: id });
      const newest = messages.value.filter(item => item.businessContinuation?.taskId === latest?.taskId)
        .reduce((revision, item) => Math.max(revision, item.businessContinuation.revision), 0);
      if (latest && latest.revision < newest) return;
      entry.businessContinuation = latest; entry.businessContinuationUnavailable = false;
    } catch { /* Failure keeps original receipt controls; no POST is retried. */ }
  }
  // 澄清反问卡（PLAN_AI_CLARIFY_20261121）：展示态在端上重派生——其后用户行带 askAnswer
  // 标记=resolved（端点/普通轮闭环），其后有任何用户行=acknowledged（自由回复），过期=expired。
  function deriveAskUser(entry) {
    const card = entry.askUser;
    if (!card || entry.role !== 'assistant' || !messages.value.includes(entry)) return null;
    const index = messages.value.indexOf(entry);
    const later = messages.value.slice(index + 1);
    return deriveAiAskUserStatus(card, {
      answered: later.some(item => item.role === 'user' && item.askAnswer?.askId === card.askId),
      replied: later.some(item => item.role === 'user'),
    });
  }
  function askUserVisible(entry) {
    if (!entry.askUser || entry.role !== 'assistant' || entry.pending || entry.turn?.state === 'uncertain') return false;
    const index = messages.value.indexOf(entry);
    // 只有最新一张卡展示；旧卡被新卡取代（连问会出新卡）。
    return !messages.value.slice(index + 1).some(item => item.role === 'assistant' && item.askUser);
  }
  function resolveAskUser(entry, answer) {
    const id = conversationId.value, card = entry.askUser;
    if (!currentEntry(entry, id) || transferBusy.value || draftBusy.value || !card || !sendAskAnswer) return;
    if (askUserVisible(entry) !== true || deriveAskUser(entry)?.status !== 'open' || card.expiresAt <= Date.now()) return;
    const option = answer?.optionId != null ? card.options.find(item => item.id === answer.optionId) : null;
    if (answer?.optionId != null && !option) return;
    let freeText = null;
    if (answer?.freeText != null) {
      if (card.allowFreeText !== true) return;
      freeText = String(answer.freeText).trim();
      if (!freeText || freeText.length > 300) return;
    }
    const marker = { askId: card.askId, ...(option ? { optionId: option.id } : {}), ...(freeText != null ? { freeText } : {}) };
    return sendAskAnswer(`回答澄清提问：${option ? option.label : freeText}`, marker);
  }
  // 记账确认卡（PLAN_AI_V4_CHAT_CAPTURE_20261122）：只有最新一张 open 卡可操作；确认后
  // 本地置 confirmed（隐藏卡片），由其后 draft 卡承载确认事实。旧卡/确认卡不渲染。
  function captureCardProgress(entry) {
    const card = entry.captureCard;
    const preparedIndexes = new Set(entry.capturePreparedIndexes || []);
    let fields = null, cursor = -1;
    for (const item of messages.value) {
      const saved = item.captureConfirmation;
      if (!saved || saved.captureId !== card?.captureId || saved.conversationId !== card.conversationId ||
          saved.fields.length !== card.transactions.length) continue;
      preparedIndexes.add(saved.index);
      if ((item.messageId || 0) >= cursor) { fields = saved.fields; cursor = item.messageId || 0; }
    }
    return { fields, indexes: [...preparedIndexes].sort((left, right) => left - right) };
  }
  function captureCardVisible(entry) {
    if (!entry.captureCard || entry.role !== 'assistant' || entry.pending || entry.turn?.state === 'uncertain') return false;
    if (entry.captureCard.status !== 'open') return false;
    const progress = captureCardProgress(entry);
    if (progress.indexes.length) return progress.indexes.length < entry.captureCard.transactions.length;
    const index = messages.value.indexOf(entry);
    return !messages.value.slice(index + 1).some(item => item.role === 'assistant' && item.captureCard);
  }
  async function confirmCapture(entry, fieldsList) {
    const id = conversationId.value, card = entry.captureCard;
    if (!currentEntry(entry, id) || transferBusy.value || draftBusy.value || !card || card.status !== 'open'
        || !Array.isArray(fieldsList) || !fieldsList.length || !confirmAiCapture) return;
    if (captureCardVisible(entry) !== true) return;
    const run = beginCandidateAction(entry), current = () => candidateRun === run && currentEntry(entry, id);
    entry.financialError = '';
    entry.captureConfirming = true;
    try {
      // 2026-11-23：卡片级请求号（幂等）——优先用服务端下发的 captureId（同一张卡片在
      // 刷新/重登后仍是同一个号），回执重放保护据此挡住重复草稿。
      entry.captureRequestId ||= card.captureId || createAiRequestId();
      const data = await confirmAiCapture(fieldsList, id, aiMode?.value, entry.captureRequestId, card.captureId);
      if (!current()) return;
      if (!Array.isArray(data?.results) || data.results.length !== fieldsList.length ||
          data.results.some(item => !item?.draft?.id || !Number.isSafeInteger(item.draft.version) || item.draft.version < 1))
        throw new Error('草稿回执不完整，确认卡已保留；请保持原字段重试或查看聊天中的草稿。');
      const cards = data.results.map(item => ({ draft: item.draft }));
      entry.captureCard = { ...card, status: 'confirmed' };
      entry.capturePreparedIndexes = [];
      entry.financialClosed = true; entry.text = '';
      if (cards[0].draft?.conversationId) conversationId.value = cards[0].draft.conversationId;
      const localDrafts = cards.map(item => item.draft).filter(draft => !messages.value.some(item => item !== entry && item.draftId === draft.id));
      entry.draft = localDrafts[0] || null; entry.draftId = entry.draft?.id || null;
      if (entry.turn) { entry.turn.state = 'completed'; entry.turn.preview = null; }
      if (localDrafts.length > 1) entry.pendingDrafts = localDrafts;
    } catch (error) {
      if (!current()) return;
      const progress = error?.captureProgress;
      if (progress?.total === fieldsList.length && Array.isArray(progress.preparedIndexes)
          && progress.preparedIndexes.every(index => Number.isInteger(index) && index >= 0 && index < fieldsList.length))
        entry.capturePreparedIndexes = [...new Set([...(entry.capturePreparedIndexes || []), ...progress.preparedIndexes])];
      // 2026-11-23：授权失效（换过接入商/会话过期）→ 就地弹授权卡，授权成功后自动重试确认。
      // 此前用户只能看到 403 报错，卡在"选不明白"的体验里。
      // authorizationRequest 带上（含 access='operate'）→ 授权卡按写入级档位申请，
      // 否则授权成功也可能只拿到 read 档、确认仍然被拒。
      if (error?.code === 'AI_GRANT_REQUIRED' || error?.code === 'AI_DOMAIN_NOT_GRANTED') {
        entry.financialError = error?.message || '需要重新授权后才能生成草稿。';
        if (typeof openGrantDialog === 'function') {
          openGrantDialog({ retryAction: () => confirmCapture(entry, fieldsList), requiredAccess: 'operate',
            reason: '把这张记账卡转成待核对草稿。', authorizationRequest: error?.authorizationRequest || null });
          return;
        }
      }
      entry.financialError = error?.kind === 'network' ? '未收到确认结果。请保持原字段，用这张卡重试，不要另发同一笔。'
        : error?.message || '确认未完成，卡片仍在，请稍后重试。';
    } finally {
      entry.captureConfirming = false;
      if (finishCandidateAction(run) && currentEntry(entry, id)) await bottom();
    }
  }
  function pendingTaskVisible(entry) {
    // 2026-11-22 负责人需求：续接核对卡/草稿卡在原 pending 卡所在消息内展开——pending 卡与
    // 核对卡（financialInputOpen）同 entry 共存（多笔滑动选笔），不再互斥隐藏；draft 落地且
    // 还有未完成笔时 pending 卡继续显示（滑动切下一笔）。旧 draft 单值互斥条件移除。
    if (!entry.pendingTask || entry.pendingTaskClosed || entry.pending || entry.turn?.state === 'uncertain') return false;
    if (entry.pendingTask.items.every(item => entry.pendingCompletedIndices?.includes(item.index))) return false;
    const index = messages.value.indexOf(entry);
    return entry.pendingTaskMember || !messages.value.slice(index + 1).some(item => item.pendingTask?.taskId === entry.pendingTask.taskId && !item.pendingTaskMember && !item.pendingTaskClosed);
  }
  function completePendingItem(taskId, itemIndex) {
    for (const item of messages.value) if (item.pendingTask?.taskId === taskId) {
      item.pendingCompletedIndices = [...new Set([...(item.pendingCompletedIndices || []), itemIndex])];
      item.pendingTaskClosed = item.pendingTask.items.every(member => item.pendingCompletedIndices.includes(member.index));
    }
  }
  async function recoverPendingTask(entry) {
    const id = conversationId.value, requestId = entry.requestId;
    if (!getAiPendingTransaction || !id || !currentEntry(entry, id) || entry.turn?.state !== 'failed') return;
    try {
      const result = await getAiPendingTransaction(id);
      if (!currentEntry(entry, id) || entry.requestId !== requestId || entry.turn?.state !== 'failed') return;
      entry.pendingTask = result.pendingTask || null; entry.pendingTaskUnavailable = false;
    } catch { /* The original failure and its read-only receipt controls remain available. */ }
  }
  async function resumePendingTask(entry, itemIndex) {
    const id = conversationId.value, task = entry.pendingTask;
    if (!task || !resumeAiPendingTransaction || !currentEntry(entry, id) || transferBusy.value || entry.turn?.state === 'uncertain') return;
    const run = beginCandidateAction(entry), current = () => candidateRun === run && currentEntry(entry, id) && entry.pendingTask?.taskId === task.taskId;
    entry.financialError = '';
    try {
      // 2026-11-22（负责人指示"补充必须绑定到指定的那一笔"）：用户点了哪一笔，就把那一笔
      // 记成当前目标；随后在聊天里补的任何信息都并进这一笔（服务器按 pendingItemIndex 绑定）。
      if (pendingTargetIndex && Number.isInteger(itemIndex)) pendingTargetIndex.value = {
        conversationId: id, taskId: task.taskId, revision: task.revision, itemIndex,
      };
      const result = await resumeAiPendingTransaction({ conversationId: id, taskId: task.taskId, revision: task.revision, itemIndex });
      if (!current()) return;
      // 2026-11-22 负责人需求：续接出的核对卡/草稿一律在原 pending 卡所在消息内展开，
      // 不再往消息流插 pendingTaskMember 成员卡（多笔与单笔同构，target 恒为原 entry）。
      applyFinancialFields(entry, result);
      entry.pendingTaskUnavailable = false; entry.pendingTaskClosed = false;
      entry.financialChoices = result.choices || result.financialChoices || {};
      if (result.draft) {
        // 续接出的草稿进 pendingDrafts 在原消息内累积渲染（AiDraftCard 自治提交按卡片自己的 draft 走）；
        // 不写 entry.draft——多笔时核对卡要继续为下一笔打开（financialInputOpen 要求 !entry.draft）。
        entry.pendingDrafts = [...(entry.pendingDrafts || []).filter(item => item.id !== result.draft.id), result.draft];
        completePendingItem(task.taskId, itemIndex);
        entry.financialClosed = Boolean(entry.pendingTaskClosed);
      }
      else { entry.inputCandidate = result.inputCandidate; entry.localDraftStatus = ''; delete entry.localDraftRequestId; }
      if (entry.turn) { entry.turn.state = result.draft ? 'completed' : 'needs_input'; entry.turn.preview = null; }
      entry.error = false; entry.text = '';
    } catch (error) {
      if (current()) entry.financialError = error?.message || '待补状态尚未确认，请稍后重新读取。';
      if (current() && getAiPendingTransaction && ['AI_PENDING_CONFLICT', 'AI_PENDING_ENDED'].includes(error?.code)) {
        try {
          const latest = await getAiPendingTransaction(id);
          if (current()) {
            entry.pendingTask = latest.pendingTask?.taskId === task.taskId ? latest.pendingTask : null;
            entry.financialClosed = true; entry.financialCheck = null;
          }
        } catch { /* A rejected recovery never starts another POST. */ }
      }
    } finally { if (finishCandidateAction(run) && currentEntry(entry, id)) await bottom(); }
  }
  // 续接草稿卡的 actOnAiDraft 回执版本同步（卡片自治提交，父级只按 id 对齐版本）。
  function updatePendingDraft(entry, draft) {
    if (!currentEntry(entry, conversationId.value) || !draft?.id) return;
    entry.pendingDrafts = (entry.pendingDrafts || [])
      .map(item => item.id === draft.id && (item.version || 0) <= (draft.version || 0) ? draft : item);
    if (entry.draft?.id === draft.id && (entry.draft.version || 0) <= (draft.version || 0)) entry.draft = draft;
  }
  function enableFinancialCorrection(entry) { if (entry.turn) entry.turn.state = 'needs_input'; }
  function applyFinancialCheck(entry, result) {
    applyFinancialFields(entry, result);
    entry.inputCandidate = { ...(entry.inputCandidate || {}), ...(result.inputCandidate || {}), fields: result.fields };
    entry.financialChoices = result.choices; entry.financialError = '';
  }
  async function createFinancialDraft(entry, options) {
    const id = conversationId.value;
    if (!currentEntry(entry, id) || transferBusy.value || entry.localDraftStatus === 'uncertain' || !getAiFinancialGate(entry.financialCheck,Date.now(),entry.inputCandidate?.fields).ready) return;
    const run = beginCandidateAction(entry), current = () => candidateRun === run && currentEntry(entry, id);
    entry.financialError = '';
    if (entry.localDraftStatus === 'failed') delete entry.localDraftRequestId;
    entry.localDraftRequestId ||= createAiRequestId();
    try {
      const draft = await createAiTransactionDraft({ ...options, requestId: entry.localDraftRequestId,
        ...(conversationId.value ? { conversationId: conversationId.value } : {}) });
      if (!current()) return;
      // 2026-11-22 负责人需求：pending 任务上下文的草稿进 pendingDrafts 在原消息内累积渲染
      // （多笔逐笔核对：entry.draft 单值会把下一笔的核对卡关掉）；非 pending 场景维持原链。
      if (entry.pendingTask) {
        entry.pendingDrafts = [...(entry.pendingDrafts || []).filter(item => item.id !== draft.id), draft];
        completePendingItem(entry.pendingTask.taskId, entry.inputCandidate?.pendingTaskIndex ?? entry.pendingTask.items[0].index);
        entry.financialClosed = Boolean(entry.pendingTaskClosed);
      } else {
        entry.draft = draft; entry.draftId = draft.id; entry.financialClosed = true;
      }
      entry.text = '';
      entry.localDraftStatus = 'completed';
      if (draft.conversationId) conversationId.value = draft.conversationId;
      if (entry.turn) { entry.turn.state = 'completed'; entry.turn.preview = null; }
    } catch (error) { if (current()) { entry.localDraftStatus = 'uncertain'; entry.financialError = error?.message || '草稿尚未确认生成，请读取状态。不会再次请求 AI。'; } }
    finally { if (finishCandidateAction(run) && currentEntry(entry, id)) await bottom(); }
  }
  async function cancelFinancialCandidate(entry) {
    const id = conversationId.value;
    if (!currentEntry(entry, id) || transferBusy.value) return;
    const run = beginCandidateAction(entry), current = () => candidateRun === run && currentEntry(entry, id);
    entry.financialError = '';
    try {
      if (candidateId(entry)) await cancelAiTransactionCandidate(candidateId(entry));
      if (!current()) return;
      entry.financialClosed = true; entry.financialCheck = null; entry.inputCandidate = null; entry.text = '记账候选已取消。';
      if (entry.turn) { entry.turn.state = 'cancelled'; entry.turn.preview = null; }
    } catch (error) { if (current()) entry.financialError = error?.message || '取消未得到确认，核查卡仍保留。'; }
    finally { if (finishCandidateAction(run) && currentEntry(entry, id)) await bottom(); }
  }
  async function recoverFinancialCandidate(entry) {
    const id = conversationId.value;
    if (!currentEntry(entry, id) || transferBusy.value || (!candidateId(entry) && !entry.localDraftRequestId)) return;
    const run = beginCandidateAction(entry), current = () => candidateRun === run && currentEntry(entry, id);
    try {
      if (entry.localDraftRequestId) {
        const receipt = await getAiLocalDraftReceipt(entry.localDraftRequestId);
        if (!current()) return;
        if (receipt.result?.draft) {
          // A receipt is an old snapshot; current state prevents a committed/canceled card from reviving.
          const draft = await getAiDraft(receipt.result.draft.id);
          if (!current()) return;
          entry.draft = draft; entry.draftId = draft.id; entry.financialClosed = true;
          entry.localDraftStatus = 'completed'; entry.financialError = ''; entry.text = '';
          if (entry.turn) { entry.turn.state = 'completed'; entry.turn.preview = null; }
          return;
        }
        entry.localDraftStatus = receipt.status === 'failed' ? 'failed' : 'uncertain';
        if (entry.localDraftStatus === 'uncertain') { entry.financialError = '本次草稿尚未确认结束，请稍后手动读取状态；不会自动重发。'; return; }
      }
      if (!candidateId(entry)) { entry.financialError = '本次生成已停止，请核对输入后再明确生成。'; return; }
      const result = await getAiTransactionCandidate(candidateId(entry));
      if (!current()) return;
      applyFinancialFields(entry, result);
      if (result.draft) { entry.draft = result.draft; entry.draftId = result.draft.id; entry.text = ''; }
      else if (['discarded','expired','failed','consumed'].includes(result.inputCandidate?.status)) {
        entry.financialClosed = true; entry.financialCheck = null;
        entry.text = result.inputCandidate.status==='discarded'?'记账候选已取消。':'这份记账候选已结束，请重新核查。';
      }
      entry.financialError = '';
    } catch (error) { if (current()) entry.financialError = error?.message || '候选状态暂时无法读取。'; }
    finally { if (finishCandidateAction(run) && currentEntry(entry, id)) await bottom(); }
  }

  return { applyBusinessReply, applyFinancialFields, setCardWorking, updateProposal, updateDraft, invalidateArtifactActions, candidateId,
    financialChoices, financialInputOpen, enableFinancialCorrection, applyFinancialCheck,
    createFinancialDraft, cancelFinancialCandidate, recoverFinancialCandidate,
    pendingTaskVisible, recoverPendingTask, resumePendingTask,
    businessContinuationVisible, selectBusinessContinuation, recoverBusinessContinuation,
    deriveAskUser, askUserVisible, resolveAskUser, captureCardVisible, captureCardProgress, confirmCapture, updatePendingDraft };
}
