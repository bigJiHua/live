// Shared by final SSE results, receipts, persisted history and current-state reads.
// This DTO describes non-executing server choices, NEVER an authorization to write.
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const date = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const string = (value, max) => typeof value === 'string' && value.length <= max;
const fail = () => { throw Object.assign(new Error('预算续接来源、项目或版本不符合安全协议'), { code: 'AI_RESPONSE_INVALID', kind: 'protocol' }); };
const ITEM_STATUSES = ['remaining', 'needs_input', 'prepared', 'completed', 'cancelled', 'expired'];
const REQUIRED = { title: '标题', budgetType: '预算类型', budgetAmount: '金额', cycle: '周期', planDate: '预计日期' };
const itemId = value => typeof value === 'string' && /^bc_[a-f0-9]{32}$/.test(value);

export function validateAiBusinessContinuationSelection(value) {
  if (!object(value) || Object.keys(value).length !== 3 || Object.keys(value).some(key => !['taskId', 'revision', 'itemId'].includes(key)) ||
      !uuid(value.taskId) || !Number.isSafeInteger(value.revision) || value.revision < 1 || !itemId(value.itemId)) fail();
  return { taskId: value.taskId, revision: value.revision, itemId: value.itemId };
}

export function validateAiBusinessContinuation(value, { conversationId } = {}) {
  if (!object(value) || Object.keys(value).some(key => !['version', 'taskId', 'revision', 'conversationId', 'originTurnId', 'expiresAt', 'status', 'items'].includes(key)) ||
      value.version !== 1 || !uuid(value.taskId) || !uuid(value.originTurnId) || value.taskId !== value.originTurnId || !uuid(value.conversationId) ||
      conversationId != null && value.conversationId !== conversationId || !Number.isSafeInteger(value.revision) || value.revision < 1 ||
      !Number.isFinite(value.expiresAt) || !['awaiting_selection', 'awaiting_input', 'completed', 'cleared', 'expired'].includes(value.status) ||
      !Array.isArray(value.items) || value.items.length < 2 || value.items.length > 10) fail();
  const ids = new Set(), proposals = new Set();
  for (const [index, item] of value.items.entries()) {
    const fields = item?.fields;
    if (!object(item) || Object.keys(item).some(key => !['itemId', 'index', 'kind', 'originTurnId', 'sourceText', 'sourceDate',
        'fields', 'fieldsDigest', 'missingFields', 'expiresAt', 'status', 'proposalId'].includes(key)) ||
        !itemId(item.itemId) || ids.has(item.itemId) || item.index !== index || item.kind !== 'budget.create' || item.originTurnId !== value.originTurnId ||
        !string(item.sourceText, 1500) || !item.sourceText.trim() || !date(item.sourceDate) ||
        !object(fields) || Object.keys(fields).some(key => !['title', 'route', 'budgetType', 'budgetAmount', 'cycle', 'planDate', 'notes'].includes(key)) ||
        !string(fields.title, 50) || !fields.title.trim() || fields.route != null && !string(fields.route, 50) ||
        fields.notes != null && !string(fields.notes, 2000) || fields.budgetType != null && !['吃', '买', '行'].includes(fields.budgetType) ||
        fields.cycle != null && !['月', '季', '年'].includes(fields.cycle) || fields.planDate != null && !date(fields.planDate) ||
        fields.budgetAmount != null && (!string(fields.budgetAmount, 20) || !/^(?:0|[1-9]\d{0,9})\.\d{2}$/.test(fields.budgetAmount) || !/[1-9]/.test(fields.budgetAmount)) ||
        !/^[a-f0-9]{64}$/.test(item.fieldsDigest) || item.expiresAt !== value.expiresAt || !ITEM_STATUSES.includes(item.status) ||
        item.proposalId !== null && (!uuid(item.proposalId) || proposals.has(item.proposalId)) || !Array.isArray(item.missingFields)) fail();
    ids.add(item.itemId); if (item.proposalId) proposals.add(item.proposalId);
    const expectedMissing = Object.entries(REQUIRED).filter(([key]) => fields[key] == null).map(([, label]) => label);
    if (JSON.stringify(item.missingFields) !== JSON.stringify(expectedMissing) || item.status === 'needs_input' && !expectedMissing.length ||
        item.status === 'remaining' && expectedMissing.length || ['prepared', 'completed'].includes(item.status) && (!item.proposalId || expectedMissing.length) ||
        item.sourceText !== value.items[0].sourceText || item.sourceDate !== value.items[0].sourceDate) fail();
  }
  if (value.items.filter(item => item.status === 'prepared').length > 1 ||
      ['awaiting_selection', 'awaiting_input'].includes(value.status) && !value.items.some(item => ['remaining', 'needs_input', 'prepared'].includes(item.status)) ||
      value.status === 'awaiting_input' && value.items.filter(item => item.status === 'needs_input' && item.missingFields.length === 1 && item.missingFields[0] === '金额').length !== 1 ||
      ['completed', 'cleared'].includes(value.status) && value.items.some(item => !['completed', 'cancelled'].includes(item.status)) ||
      value.status === 'expired' && value.items.some(item => ['remaining', 'needs_input', 'prepared'].includes(item.status))) fail();
  return value;
}

// Clone only validated DTOs; never spread unknown fields into the card.
export function sanitizeAiBusinessContinuation(value, options) {
  if (value == null) return null;
  return JSON.parse(JSON.stringify(validateAiBusinessContinuation(value, options)));
}
