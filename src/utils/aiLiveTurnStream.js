// Reconnection observes an existing run; it never sends a generation request.
export async function observeLiveTurn({ subscribe, requestId, conversationId, since = 0, signal,
  onEvent, onConnection, onCursor, validateResult, deadlineMs = 370000,
  now = Date.now, wait = waitForReconnect }) {
  const invalid = message => Object.assign(new Error(message), { kind: 'protocol', code: 'AI_RESPONSE_INVALID' });
  if (typeof requestId !== 'string' || !requestId || !Number.isSafeInteger(since) || since < 0)
    throw invalid('续流请求身份或游标无效');
  let cursor = since, failures = 0;
  const deadline = now() + deadlineMs;
  while (!signal?.aborted && now() < deadline) {
    let terminal = false, connected = false;
    try {
      await subscribe({ url: `/ai/v3/turns/${encodeURIComponent(requestId)}/stream?since=${cursor}`, signal,
        onEvent: async ({ event, data }) => {
          if (signal?.aborted || terminal) return;
          if (event === 'turn') {
            if (!data || data.contractVersion !== 1 || data.requestId !== requestId ||
              conversationId && data.conversationId != null && data.conversationId !== conversationId || typeof data.finished !== 'boolean' ||
              !Number.isSafeInteger(data.startedAt) || data.startedAt < 0)
              throw invalid('续流响应与当前聊天不一致');
            connected = true; failures = 0;
            if (data.conversationId == null && !data.finished) return;
            onConnection?.('connected', data);
            await onEvent?.({ event, data });
            if (data.finished && data.lastSequence != null && data.lastSequence <= cursor) terminal = true;
            return;
          }
          if (!connected) throw invalid('续流缺少轮次身份');
          if (!data || typeof data !== 'object' || Array.isArray(data) ||
            !Number.isSafeInteger(data.streamSequence) || data.streamSequence < 1)
            throw invalid('续流事件缺少有效游标');
          if (data.streamSequence <= cursor) {
            if (event === 'done' || event === 'error') terminal = true;
            return;
          }
          if (data.requestId != null && data.requestId !== requestId) throw invalid('续流事件请求身份不一致');
          let value = data;
          if (event === 'done') {
            const result = validateResult(data.data);
            if (result.request?.requestId !== requestId || conversationId && result.conversationId !== conversationId)
              throw invalid('续流回执与当前聊天不一致');
            value = { ...data, status: 200, data: result };
          }
          await onEvent?.({ event, data: value });
          cursor = data.streamSequence; onCursor?.(cursor);
          terminal = event === 'done' || event === 'error';
        } });
      if (terminal) return 'completed';
    } catch (error) {
      if (signal?.aborted) throw signal.reason || error;
      if (error?.code === 'AI_TURN_NOT_LIVE') return 'not-live';
      if (error?.terminalStream || error?.kind === 'protocol' || error?.code === 'AI_RESPONSE_INVALID' ||
        ['PIN_REQUIRED', 'AUTH_REQUIRED'].includes(error?.code) ||
        Number(error?.status) >= 400 && Number(error?.status) < 500) throw error;
      failures++;
    }
    if (signal?.aborted) break;
    onConnection?.('reconnecting');
    await wait(Math.min(5000, 500 * 2 ** Math.min(failures, 4)), signal);
  }
  if (signal?.aborted) throw signal.reason || new DOMException('已停止续流', 'AbortError');
  return 'timeout';
}

function waitForReconnect(ms, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort);
      reject(signal?.reason || new DOMException('已停止续流', 'AbortError')); };
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
  });
}
