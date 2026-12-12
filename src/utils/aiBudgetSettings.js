export const BUDGET_FIELDS = [
  { key: 'dailyProviderCalls', label: '每日模型调用额度', unit: '次', scale: 1,
    description: '按北京时间每天重置，统计实际发起的模型调用。一条消息可能调用模型多次；提高后可进行更多对话，单轮仍受模型调用上限限制。' },
  { key: 'maxProviderCalls', label: '单轮模型调用上限', unit: '次', scale: 1,
    description: '一次对话中模型处理、工具后续推理、最终答复与纠错共用此上限，默认 5 次。设为 1 时直接最终化，无法先调用工具取数。提高次数可支持更多步骤，可能增加费用；Token、每日额度与超时仍生效。' },
  { key: 'maxToolCalls', label: '单轮工具调用上限', unit: '次', scale: 1,
    description: '一次对话中工具的实际尝试次数上限，默认 8 次，失败尝试也计数。提高次数可支持更多取数与处理，可能增加费用；授权、去重、取数范围与外发大小限制不变，最后一次模型调用不执行工具。' },
  { key: 'maxUsageTokens', label: '单轮累计 Token 上限', unit: 'Token', scale: 1,
    description: '按接入商返回的用量统计一次对话的累计用量，包含输入、输出及计入用量的思考内容。达到上限后停止下一次调用，单次调用可能超过剩余额度；接入商不返回用量时无法准确判断。提高后可能增加费用。Token 不等于字数。' },
  { key: 'providerTimeoutMs', label: '单次模型请求超时', unit: '秒', scale: 1000,
    description: '从发起请求到接收完整响应的最长时间，包含持续输出的流式响应。提高后允许较慢的模型完成响应；超过此时间请求会中止，不自动重试。' },
  { key: 'turnTimeoutMs', label: '整轮处理超时', unit: '秒', scale: 1000,
    description: '一次对话从处理开始到结束的总时限，包含模型与工具调用，排队等待另计。提高后给多步处理更多时间；整轮时限仍会提前终止尚未完成的单次请求。' },
];
export const BUDGET_KEYS = ['dailyProviderCalls', 'maxProviderCalls', 'maxToolCalls', 'maxUsageTokens', 'maxOutputTokens', 'providerTimeoutMs', 'turnTimeoutMs'];
const CALL_LIMITS = { maxProviderCalls: { min: 1, max: 20 }, maxToolCalls: { min: 1, max: 50 } };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export function validateBudgetResponse(value) {
  if (!object(value) || value.contractVersion !== 1 || ['limits', 'values', 'defaults', 'overrides'].some(group => !object(value[group])) || BUDGET_KEYS.some(key => {
    const limit = value.limits[key], bounds = CALL_LIMITS[key];
    if (!Object.hasOwn(value.limits, key) || !object(limit) || !Number.isSafeInteger(limit.min) || !Number.isSafeInteger(limit.max) || limit.min > limit.max ||
        bounds && (limit.min < bounds.min || limit.max > bounds.max)) return true;
    return ['values', 'defaults', 'overrides'].some(group => {
      if (!Object.hasOwn(value[group], key)) return true;
      const field = value[group][key];
      if (field === null) return group !== 'overrides' && key !== 'maxOutputTokens';
      return !(key === 'maxOutputTokens' && field === 'max')
        && (!Number.isSafeInteger(field) || field < limit.min || field > limit.max);
    });
  })) throw new Error('额度与超时设置响应不完整，请重新读取。');
  return value;
}
export function budgetPayload(form, outputMode, outputTokens) {
  const payload = Object.fromEntries(BUDGET_FIELDS.map(field => [field.key,
    field.scale === 1000 ? Math.round(Number(form[field.key]) * field.scale) : Number(form[field.key])]));
  payload.maxOutputTokens = outputMode === 'default' ? null : outputMode === 'max' ? 'max' : Number(outputTokens);
  return payload;
}
