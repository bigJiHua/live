const object = value => value && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const POLICY_KEYS = Object.freeze(['ruleId', 'version', 'originalCurrency', 'bookingBasis', 'numericAmount',
  'noConversion', 'fieldsDigest', 'decisionStatus', 'sourceIndices', 'expiresAt', 'id']);
const fail = () => { throw Object.assign(new Error('预算方案摘要不符合安全协议，已停止展示'),
  { code: 'AI_RESPONSE_INVALID', kind: 'protocol' }); };

// Server-created display DTO only: neither interpretation nor a policy selection is an execution grant.
export function validateAiBookingPolicy(value) {
  if (value == null) return null;
  if (!object(value) || Object.keys(value).some(key => !POLICY_KEYS.includes(key)) ||
      value.ruleId !== 'budget.numericBasisRestatement' || value.version !== 1 ||
      typeof value.originalCurrency !== 'string' || !/^[A-Z]{3}$/.test(value.originalCurrency) || value.bookingBasis !== 'CNY' ||
      typeof value.numericAmount !== 'string' || value.numericAmount.length > 40 ||
      !/^\d+(\.\d+)?$/.test(value.numericAmount) || !/[1-9]/.test(value.numericAmount) || value.noConversion !== true ||
      typeof value.fieldsDigest !== 'string' || !/^[a-f0-9]{64}$/i.test(value.fieldsDigest) ||
      !['selected', 'awaiting_selection', 'revoked', 'expired'].includes(value.decisionStatus) ||
      !Array.isArray(value.sourceIndices) || !value.sourceIndices.length || value.sourceIndices.length > 16 ||
      value.sourceIndices.some(index => !Number.isSafeInteger(index) || index < 0 || index > 15) ||
      new Set(value.sourceIndices).size !== value.sourceIndices.length ||
      !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= 0 ||
      Object.hasOwn(value, 'id') && !uuid(value.id)) fail();
  return value;
}

const SEMANTIC_KINDS = Object.freeze(['transaction.create', 'budget.create', 'todo.create', 'todo.update', 'todo.complete', 'todo.delete',
  'diary.create', 'card.metadata', 'fixedAsset.create', 'fixedAsset.update', 'fixedAsset.delete', 'fixedAsset.restore',
  'fixedAsset.permanentDelete', 'fund.returnBatch', 'system.backup', 'category.create', 'category.update']);
const taskUuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function validateAiSemanticSummary(value) {
  if (value == null) return null;
  if (!object(value) || Object.keys(value).some(key => !['version', 'tasks'].includes(key)) || value.version !== 1 ||
      !Array.isArray(value.tasks) || value.tasks.length > 12) fail();
  const refs = new Set();
  for (const task of value.tasks) {
    const ref = task?.taskRef;
    if (!object(task) || Object.keys(task).some(key => !['taskRef', 'kind', 'status', 'proposalId', 'bookingPolicy'].includes(key)) ||
        !object(ref) || Object.keys(ref).some(key => !['taskId', 'revision', 'itemId'].includes(key)) || !taskUuid(ref.taskId) ||
        !Number.isSafeInteger(ref.revision) || ref.revision < 1 ||
        !(taskUuid(ref.itemId) || typeof ref.itemId === 'string' && /^st_[a-f0-9]{32}$/.test(ref.itemId)) ||
        !SEMANTIC_KINDS.includes(task.kind) ||
        !['pending', 'needs_input', 'needs_specific_review', 'cancelled', 'completed', 'expired'].includes(task.status) ||
        task.proposalId != null && !uuid(task.proposalId) ||
        task.bookingPolicy != null && task.kind !== 'budget.create') fail();
    const identity = `${ref.taskId.toLowerCase()}:${ref.itemId.toLowerCase()}`;
    if (refs.has(identity)) fail();
    refs.add(identity);
    validateAiBookingPolicy(task.bookingPolicy);
  }
  return value;
}

export function getAiBookingPolicySummary(value, { now = Date.now() } = {}) {
  const policy = validateAiBookingPolicy(value);
  if (!policy) return null;
  const status = policy.decisionStatus === 'selected' && now >= policy.expiresAt ? 'expired' : policy.decisionStatus;
  return {
    title: { selected: '采用方案', awaiting_selection: '待选择方案', revoked: '方案已撤销', expired: '方案已过期' }[status],
    description: `人民币（CNY）预算数值口径：${policy.numericAmount}；原币背景：${policy.originalCurrency}。`,
    notice: '未进行币种换算，未使用汇率。方案摘要不代表已提交，正式操作以服务器回执为准。',
  };
}
