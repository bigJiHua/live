// 2026-11-17：模型消耗展示的纯函数。
// 服务端按轮累计后随答复返回：usage（prompt/completion/cached/reasoning tokens）与
// context（本次请求的上下文规模：消息条数、字节、工具定义体积、估算 tokens）。
// 展示层读两种字段形态（服务端蛇形、归一化后驼峰），缺数据就不显示，绝不编造。

const number = value => (value === null || value === undefined || value === '' ? null
  : (Number.isFinite(Number(value)) ? Number(value) : null));

function usageField(usage, camel, snake) {
  return number(usage?.[camel] ?? usage?.[snake]);
}

// 消息操作栏里的 Tokens 胶囊文本；没有用量返回空串（不显示胶囊）。
export function aiUsageTokenLabel(usage) {
  const missing = usageField(usage, 'unreportedCalls', 'unreported_calls');
  const prompt = usageField(usage, 'promptTokens', 'prompt_tokens');
  const completion = usageField(usage, 'completionTokens', 'completion_tokens');
  const total = usageField(usage, 'totalTokens', 'total_tokens') ??
    (!missing && prompt !== null && completion !== null ? prompt + completion : null);
  return total > 0 ? `${missing > 0 ? '≥ ' : ''}${total.toLocaleString()}` : '';
}

// 输入框下方消耗入口展开的明细行。
export function aiUsageRows(stats) {
  const usage = stats?.usage || null;
  const context = stats?.context || null;
  const rows = [];
  const prompt = usageField(usage, 'promptTokens', 'prompt_tokens');
  const completion = usageField(usage, 'completionTokens', 'completion_tokens');
  const cached = usageField(usage, 'cachedTokens', 'cached_tokens');
  const reasoning = usageField(usage, 'reasoningTokens', 'reasoning_tokens');
  const total = usageField(usage, 'totalTokens', 'total_tokens');
  const missing = usageField(usage, 'unreportedCalls', 'unreported_calls');
  if (prompt !== null) rows.push({ label: '输入 tokens', value: prompt.toLocaleString() });
  if (cached) rows.push({ label: '其中缓存命中', value: cached.toLocaleString() });
  if (completion !== null) rows.push({ label: '输出 tokens', value: completion.toLocaleString() });
  if (reasoning) rows.push({ label: '其中思考', value: reasoning.toLocaleString() });
  if (total !== null) rows.push({ label: missing > 0 ? '已知合计 tokens' : '合计 tokens', value: total.toLocaleString() });
  if (missing > 0) rows.push({ label: '用量未完整报告', value: `${missing.toLocaleString()} 次调用` });
  const messages = number(context?.messageCount);
  if (messages !== null) rows.push({ label: '上下文消息', value: `${messages.toLocaleString()} 条` });
  const estimated = number(context?.estimatedTokens);
  if (estimated !== null) rows.push({ label: '上下文估算', value: `约 ${estimated.toLocaleString()} tokens` });
  const bytes = number(context?.bodyBytes);
  if (bytes !== null) rows.push({ label: '请求体大小', value: `${(bytes / 1024).toFixed(1)} KB` });
  const toolBytes = number(context?.toolSchemaBytes);
  if (toolBytes) rows.push({ label: '工具定义', value: `${(toolBytes / 1024).toFixed(1)} KB` });
  return rows;
}
// 历史恢复用的字段白名单：只保留纯数值，避免把任意内容带进展示层。
const USAGE_NUMERIC = ['prompt_tokens', 'completion_tokens', 'total_tokens', 'cached_tokens', 'reasoning_tokens',
  'promptTokens', 'completionTokens', 'totalTokens', 'cachedTokens', 'reasoningTokens',
  'reported_calls', 'unreported_calls', 'reportedCalls', 'unreportedCalls'];
const CONTEXT_NUMERIC = ['messageCount', 'messageChars', 'messageBytes', 'toolCount', 'toolSchemaChars',
  'toolSchemaBytes', 'bodyBytes', 'estimatedTokens', 'providerCalls'];

function pickNumbers(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = {};
  for (const key of keys) {
    const count = number(value[key]);
    if (count === null || count < 0) continue;
    result[key] = Math.min(Math.floor(count), 1e12);
  }
  return Object.keys(result).length ? result : null;
}

// 从一条（历史或当前）消息里取出本轮消耗与上下文规模，只留数值字段。
export function aiUsageScale(entry) {
  const usage = pickNumbers(entry?.usage, USAGE_NUMERIC);
  const context = pickNumbers(entry?.context, CONTEXT_NUMERIC);
  return { ...(usage ? { usage } : {}), ...(context ? { context } : {}) };
}
