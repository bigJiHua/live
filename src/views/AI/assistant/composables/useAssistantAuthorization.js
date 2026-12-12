import { computed, ref } from 'vue';

// 2026-12-12: the conversation modes are merged into one, so a conversation that is
// not yet authorized always asks for the full "operate" scope up front. Web search
// keeps its own switch and its own paid sub-grant.
const ASSISTANT_ACCESS = 'operate';

// Authorization owns its revision and expiry clock. Continuation is an explicit
// callback to the turn runner, so authorization never starts a second run itself.
export function useAssistantAuthorization({ state, services, runtime, actions }) {
  const { capability, conversationId, transferBusy, grantBusy, grant, grantClock,
    authDialogOpen, authDialogMode, authError, pendingGrantEntry, authGranted,
    businessEnabled, settingsNotice } = state;
  const { getAiGrant, putAiGrant, deleteAiGrant, setCachedAiGrant, clearCachedAiGrant } = services;
  const { retryTurn, finishTurn } = actions;
  let revision = 0;
  const dialogContext = ref(null);
  const timer = setInterval(() => { grantClock.value = Date.now(); }, 1000);
  function current(id, version) {
    return runtime.isActive() && id === conversationId.value && version === revision;
  }
  function requestBlock(request, now) {
    if (!request) return '';
    if (request.expiresAt != null && request.expiresAt <= now) return '这次授权请求已过期，请重新发起原操作。';
    if ((request.conversationId && request.conversationId !== conversationId.value)
      || (request.providerHost && request.providerHost !== capability.value?.provider))
      return '会话或接入商已更换，请重新发起原操作。';
    return '';
  }
  const pendingAccess = computed(() => pendingGrantEntry.value?.authorizationRequest?.access || pendingGrantEntry.value?.requiredAccess);
  const authorizationAccess = computed(() => pendingAccess.value ||
    (authDialogMode.value === 'edit' ? grant.value?.access : null) || ASSISTANT_ACCESS);
  const authorizationBlock = computed(() => requestBlock(dialogContext.value, grantClock.value) ||
    requestBlock(pendingGrantEntry.value?.authorizationRequest, grantClock.value));
  async function refreshGrant(id) {
    const version = ++revision;
    try {
      const value = await getAiGrant(id);
      if (!current(id, version)) return;
      grant.value = value; setCachedAiGrant(value);
      // Entering a conversation without a valid grant opens the authorization dialog
      // right away (first visit, expired, or a changed provider). A granted
      // conversation is never asked again; a failed grant read is not treated as
      // "unauthorized", so an offline moment cannot raise the dialog.
      if (businessEnabled?.value === true && authGranted?.value === false) openGrantDialog();
    } catch { if (current(id, version)) grant.value = { granted: false }; }
  }
  async function grantAuth({ access, lifetime }) {
    if (transferBusy.value || !capability.value?.provider || !conversationId.value) return;
    const pending = pendingGrantEntry.value;
    const request = pending?.authorizationRequest;
    const blocked = requestBlock(dialogContext.value, Date.now()) || requestBlock(request, Date.now());
    if (blocked || (pendingAccess.value && pendingAccess.value !== access)) {
      authError.value = blocked || '授权范围与这次请求不一致，请重新打开授权。'; return;
    }
    const id = conversationId.value, version = ++revision;
    grantBusy.value = true; authError.value = '';
    try {
      const value = await putAiGrant({ providerHost: capability.value.provider, conversationId: id, access, lifetime });
      if (!current(id, version)) return;
      grant.value = value; setCachedAiGrant(value); authDialogOpen.value = false; dialogContext.value = null;
      settingsNotice.value = '本会话已授权，有效期内可按需使用，不会重复询问。';
    } catch (error) {
      if (current(id, version)) authError.value = error?.message || '授权未保存，请稍后重试。';
      return;
    } finally { grantBusy.value = false; }
    if (!current(id, version) || pendingGrantEntry.value !== pending) return;
    pendingGrantEntry.value = null;
    if (pending?.turn) {
      await retryTurn(pending);
    } else if (typeof pending?.retryAction === 'function') {
      // 2026-11-23：卡片动作（如记账确认卡）的授权续跑——授权成功后原样重试该动作。
      await pending.retryAction();
    }
  }
  async function revokeAuth() {
    if (transferBusy.value) return;
    const blocked = requestBlock(dialogContext.value, Date.now());
    if (blocked) { authError.value = blocked; return; }
    const id = conversationId.value, version = ++revision;
    grantBusy.value = true; authError.value = '';
    try {
      const value = await deleteAiGrant(id);
      if (!current(id, version)) return;
      grant.value = value; clearCachedAiGrant(); authDialogOpen.value = false; dialogContext.value = null;
      settingsNotice.value = '已撤回本会话授权；下次需要使用能力时会重新询问。';
    } catch (error) { if (current(id, version)) authError.value = error?.message || '撤回未得到确认，请稍后重试。'; }
    finally { grantBusy.value = false; }
  }
  function openGrantDialog(entry) {
    if (grantBusy.value) return;
    authError.value = '';
    dialogContext.value = { conversationId: conversationId.value, providerHost: capability.value?.provider };
    // 2026-11-23：卡片动作可以带 retryAction（授权成功后原样重试），与轮次续跑同等对待。
    pendingGrantEntry.value = entry?.turn ? entry : entry?.retryAction ? entry : null;
    authDialogMode.value = !entry && authGranted.value ? 'edit' : 'create'; authDialogOpen.value = true;
  }
  function closeGrantDialog() {
    if (grantBusy.value) return;
    dialogContext.value = null;
    authDialogOpen.value = false; pendingGrantEntry.value = null; authError.value = '';
  }
  function rejectAuthorization(entry) {
    if (grantBusy.value) return;
    closeGrantDialog();
    if (!entry?.turn) return;
    entry.authorizationDenied = true; entry.turn.state = 'cancelled';
    entry.error = false; entry.pending = false;
    entry.text = '这次授权已拒绝，原请求没有继续。可以调整问题，或发起新的请求。';
    delete entry.lastError; finishTurn(entry);
  }
  function dispose() { revision++; clearInterval(timer); }
  return { refreshGrant, grantAuth, revokeAuth, openGrantDialog, closeGrantDialog, rejectAuthorization, authorizationAccess, authorizationBlock, dispose };
}
