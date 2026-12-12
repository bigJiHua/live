const RECOVERIES = ['AI_REVISE', 'USER_INPUT', 'USER_AUTHORIZATION', 'USER_REVIEW', 'REFRESH_STATE',
  'READ_RECEIPT', 'BLOCKED', 'SYSTEM_RECOVERY', 'LIMIT_STOP', 'OMIT_OPTIONAL'];
// P3-A（chat-demo 模式⑥）：恢复枚举 → 呈现动作单源表（语义与原 if-else 链逐字节一致）。
// 有 recovery 但不在表内 → none（不可恢复类只展示说明）；无 recovery → retry（纯请求失败）。
const RECOVERY_ACTION_RULES = Object.freeze({
  READ_RECEIPT: 'read', SYSTEM_RECOVERY: 'retry', LIMIT_STOP: 'retry' });
export function validateAiInterception(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !['ruleId', 'origin', 'stage', 'recovery', 'effects'].includes(key))
    || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,159}$/.test(value.ruleId)
    || !['model', 'user', 'server-data', 'infrastructure'].includes(value.origin)
    || !['input', 'tools', 'final-validation', 'persist', 'review', 'execute'].includes(value.stage)
    || !RECOVERIES.includes(value.recovery) || !['none', 'prepared', 'committed', 'uncertain'].includes(value.effects)
    || value.recovery === 'AI_REVISE' && (value.origin !== 'model' || !['tools', 'final-validation'].includes(value.stage) || value.effects !== 'none'))
    throw Object.assign(new Error('AI 恢复状态不符合协议'), { code: 'AI_RESPONSE_INVALID', kind: 'protocol' });
  return value;
}
export function aiInterceptionPresentation(item) {
  const value = item?.lastError?.interception;
  if (value) validateAiInterception(value);
  if (item?.turn?.state === 'uncertain' || value?.effects === 'uncertain') return {
    title: item?.receiptBusy ? '正在读取最终结果…' : '正在核对最终结果',
    description: item?.text || '正在读取原请求回执，请先确认结果。', action: 'read', label: '立即读取' };
  const titles = { USER_INPUT: '请补充信息后继续', USER_AUTHORIZATION: '需要使用能力的授权', USER_REVIEW: '请核对这次操作',
    REFRESH_STATE: '内容已变化，请重新核对', READ_RECEIPT: '请查看原操作状态', BLOCKED: '本次操作已停止',
    SYSTEM_RECOVERY: '服务暂时无法完成处理', LIMIT_STOP: '本轮处理已停止', AI_REVISE: '本轮校验尚未完成', OMIT_OPTIONAL: '已保留有效结果' };
  const recovery = value?.recovery;
  let action = recovery ? (RECOVERY_ACTION_RULES[recovery] || 'none') : 'retry';
  if (action === 'retry' && !item?.turn?.message) action = 'read';
  return { title: titles[recovery] || '这条回复没有成功',
    description: recovery ? item?.text || '原问题和已完成的操作状态已保留。' : '没有重新请求 AI，你的问题还在原处。',
    action, label: action === 'read' ? '立即读取' : '重试此问题' };
}
