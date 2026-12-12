import { validateAiSemanticSummary } from './aiSemanticTask.js';

const KINDS = new Set(['transaction.create', 'budget.create', 'todo.create', 'todo.update', 'todo.complete', 'todo.delete',
  'diary.create', 'card.metadata', 'fixedAsset.create', 'fixedAsset.update', 'fixedAsset.delete', 'fixedAsset.restore',
  'fixedAsset.permanentDelete', 'fund.returnBatch', 'system.backup', 'category.create', 'category.update']);
const TASK_STATUSES = new Set(['pending', 'needs_input', 'needs_specific_review', 'completed', 'cancelled', 'expired', 'blocked']);
const BLOCK_REASONS = new Set(['projection_unavailable', 'kind_mismatch', 'binding_version_unavailable',
  'terminal_state_conflict', 'version_mismatch', 'expired']);
const STORED_STATUSES = new Set(['pending', 'reviewed', 'committed', 'discarded']);
const closed = status => ['completed', 'cancelled', 'expired'].includes(status);
const terminal = status => ['completed', 'cancelled'].includes(status);
const integer = value => Number.isSafeInteger(value) && value > 0;
const nullableInteger = value => value === null || integer(value);
const uuid = value => typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
const itemId = value => uuid(value) || typeof value === 'string' && /^st_[a-f\d]{32}$/.test(value);
const artifactRef = value => typeof value === 'string' && /^ar_[a-f\d]{32}$/.test(value);
const stableKey = ref => `${ref.taskId.toLowerCase()}:${ref.itemId.toLowerCase()}`;
const fail = () => { throw Object.assign(new Error('当前任务观察不符合安全协议，已停止展示'),
  { code: 'AI_RESPONSE_INVALID', kind: 'protocol' }); };

// Accept JSON data only, including own non-enumerable/symbol keys in the check.
// No accessors, inherited grants, coercion or trimming can manufacture evidence.
function shape(value, required, optional = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail();
  const keys = Reflect.ownKeys(value);
  if (keys.some(key => typeof key !== 'string' || !required.includes(key) && !optional.includes(key) ||
      !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value')) ||
      required.some(key => !Object.hasOwn(value, key))) fail();
}
function list(value, max) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > max ||
      Reflect.ownKeys(value).length !== value.length + 1) fail();
  for (let index = 0; index < value.length; index++) {
    if (!Object.hasOwn(value, index) || !Object.hasOwn(Object.getOwnPropertyDescriptor(value, String(index)), 'value')) fail();
  }
}
function validateRef(ref) {
  shape(ref, ['taskId', 'revision', 'itemId']);
  if (!uuid(ref.taskId) || !itemId(ref.itemId) || !integer(ref.revision)) fail();
}
function validateReceipt(receipt, artifact, asOf) {
  shape(receipt, ['available', 'status', 'completed'], ['kind', 'committedAt', 'recordCount']);
  if (typeof receipt.available !== 'boolean' || Object.hasOwn(receipt, 'kind') && receipt.kind !== artifact.kind) fail();
  if (!receipt.available) {
    if (receipt.status !== 'unknown' || receipt.completed !== null ||
        Object.hasOwn(receipt, 'committedAt') || Object.hasOwn(receipt, 'recordCount')) fail();
    return;
  }
  if (!artifact.available) fail();
  if (artifact.status !== 'committed') {
    if (receipt.status !== 'not_applicable' || receipt.completed !== false || Reflect.ownKeys(receipt).length !== 3) fail();
    return;
  }
  if (receipt.kind !== artifact.kind) fail();
  if (artifact.kind === 'system.backup') {
    if (!['queued', 'running', 'succeeded', 'failed'].includes(receipt.status) ||
        receipt.completed !== (receipt.status === 'succeeded') ||
        Object.hasOwn(receipt, 'committedAt') || Object.hasOwn(receipt, 'recordCount')) fail();
  } else if (receipt.status !== 'committed' || receipt.completed !== true ||
      Object.hasOwn(receipt, 'committedAt') && (!integer(receipt.committedAt) || receipt.committedAt > asOf) ||
      Object.hasOwn(receipt, 'recordCount') && (!Number.isSafeInteger(receipt.recordCount) || receipt.recordCount < 0)) fail();
}
function validateArtifact(artifact, asOf) {
  shape(artifact, ['artifactRef', 'type', 'availability', 'available', 'status', 'observedStatus',
    'observedVersion', 'expiresAt', 'readyForReview', 'receipt'], ['kind', 'reason']);
  if (!artifactRef(artifact.artifactRef) || !['draft', 'proposal'].includes(artifact.type) ||
      typeof artifact.available !== 'boolean') fail();
  if (artifact.available) {
    if (asOf === null || artifact.availability !== 'available' || !KINDS.has(artifact.kind) ||
        artifact.type === 'draft' && artifact.kind !== 'transaction.create' ||
        !integer(artifact.observedVersion) || !integer(artifact.expiresAt) ||
        !STORED_STATUSES.has(artifact.observedStatus) || typeof artifact.readyForReview !== 'boolean' ||
        Object.hasOwn(artifact, 'reason')) fail();
    const mutable = ['pending', 'reviewed'].includes(artifact.observedStatus);
    const expected = mutable && artifact.expiresAt <= asOf ? 'expired' : artifact.observedStatus;
    if (artifact.status !== expected || (!mutable || expected === 'expired') && artifact.readyForReview) fail();
  } else if (artifact.availability !== 'unavailable' || artifact.status !== 'unknown' ||
      artifact.observedStatus !== null || artifact.observedVersion !== null || artifact.expiresAt !== null ||
      artifact.readyForReview !== null || Object.hasOwn(artifact, 'kind') ||
      !['invalid_row', 'not_found', 'read_failed'].includes(artifact.reason)) fail();
  validateReceipt(artifact.receipt, artifact, asOf);
}
function validateTask(task, artifacts, asOf) {
  shape(task, ['taskKey', 'taskRef', 'kind', 'status', 'available', 'blocked', 'blockReason',
    'versionMismatch', 'boundVersion', 'observedVersion', 'observedStatus'], ['artifactRef']);
  validateRef(task.taskRef);
  if (task.taskKey !== `${task.taskRef.taskId}:${task.taskRef.itemId}` || !KINDS.has(task.kind) ||
      !TASK_STATUSES.has(task.status) || typeof task.available !== 'boolean' || typeof task.blocked !== 'boolean' ||
      typeof task.versionMismatch !== 'boolean' || !nullableInteger(task.boundVersion) || !nullableInteger(task.observedVersion) ||
      !(task.blockReason === null || BLOCK_REASONS.has(task.blockReason)) || task.blocked !== (task.blockReason !== null) ||
      Object.hasOwn(task, 'artifactRef') && !artifactRef(task.artifactRef)) fail();
  const artifact = Object.hasOwn(task, 'artifactRef') ? artifacts.get(task.artifactRef) : null;
  if (Object.hasOwn(task, 'artifactRef') && (!artifact || artifact.type !== 'proposal') ||
      task.observedStatus !== (artifact?.status ?? null) || task.observedVersion !== (artifact?.observedVersion ?? null) ||
      artifact && task.available !== artifact.available || asOf === null && task.available ||
      task.versionMismatch !== !!(artifact?.available && task.boundVersion !== null && task.boundVersion !== artifact.observedVersion) ||
      task.blocked && !['blocked', 'expired', 'completed', 'cancelled'].includes(task.status) ||
      !task.blocked && ['blocked', 'expired'].includes(task.status)) fail();
  if (!task.available) {
    if (!task.blocked || task.blockReason !== 'projection_unavailable') fail();
  } else if (!artifact) {
    if (task.blocked && task.blockReason !== 'expired') fail();
  } else if (artifact.kind !== task.kind) {
    if (!task.blocked || task.blockReason !== 'kind_mismatch') fail();
  } else if (['committed', 'discarded'].includes(artifact.status)) {
    if (task.status !== (artifact.status === 'committed' ? 'completed' : 'cancelled') || task.blocked) fail();
  } else {
    const reason = task.boundVersion === null ? 'binding_version_unavailable'
      : terminal(task.status) ? 'terminal_state_conflict' : artifact.status === 'expired' ? 'expired'
        : task.versionMismatch ? 'version_mismatch' : task.status === 'expired' ? 'expired' : null;
    if (task.blockReason !== reason || reason === 'expired' && task.status !== 'expired') fail();
  }
}

// Read-only currentArtifactSnapshot v1. It has neither business IDs nor the
// full fields/signature required by a draft/proposal validator or executor.
export function validateAiArtifactProjection(input) {
  if (input == null) return null;
  shape(input, ['version', 'scope', 'asOf', 'status', 'availability', 'truncated', 'tasks', 'artifacts']);
  if (input.version !== 1 || input.scope !== 'current-conversation' || !nullableInteger(input.asOf) ||
      !['available', 'not_needed', 'partial', 'unavailable'].includes(input.availability) ||
      input.status !== (input.availability === 'available' ? 'current' : input.availability) ||
      input.asOf === null && input.availability !== 'unavailable' || typeof input.truncated !== 'boolean') fail();
  list(input.tasks, 12); list(input.artifacts, 24);
  const artifacts = new Map(), keys = new Set();
  for (const artifact of input.artifacts) {
    validateArtifact(artifact, input.asOf);
    if (artifacts.has(artifact.artifactRef)) fail();
    artifacts.set(artifact.artifactRef, artifact);
  }
  const anyAvailable = input.artifacts.some(artifact => artifact.available);
  const anyUnavailable = input.artifacts.some(artifact => !artifact.available || !artifact.receipt.available);
  const availability = !input.artifacts.length ? null : !anyAvailable ? 'unavailable' : anyUnavailable ? 'partial' : 'available';
  if (input.artifacts.length ? input.availability !== availability : !['not_needed', 'unavailable'].includes(input.availability)) fail();
  for (const task of input.tasks) {
    validateTask(task, artifacts, input.asOf);
    const key = stableKey(task.taskRef);
    if (keys.has(key) || !input.artifacts.length && task.available !== (input.availability === 'not_needed')) fail();
    keys.add(key);
  }
  return input;
}

// Caller must clear previous when owner/conversation changes; this anonymous
// DTO cannot establish ownership. Equal/older or undated arrivals never replace
// a dated observation. No wall clock, I/O or state mutation is involved.
export function chooseCurrentArtifactSnapshot(previous, incoming) {
  const old = validateAiArtifactProjection(previous), next = validateAiArtifactProjection(incoming);
  if (!old) return next;
  if (!next) return old;
  return next.asOf !== null && (old.asOf === null || next.asOf > old.asOf) ? next : old;
}

// Generation-time history (including proposalId, policy and CAS) is untouched.
// Only observations for the SAME semantic task are attached to a separate DTO;
// absence is unknown, not a fallback to historical pending or an action grant.
export function applyCurrentSemanticProjection(summary, snapshot) {
  validateAiSemanticSummary(summary);
  const current = validateAiArtifactProjection(snapshot);
  const observations = new Map((current?.tasks || []).map(task => [stableKey(task.taskRef), task]));
  const artifacts = new Map((current?.artifacts || []).map(artifact => [artifact.artifactRef, artifact]));
  const currentTasks = (summary?.tasks || []).map(generation => {
    const key = stableKey(generation.taskRef), candidate = observations.get(key);
    const observation = candidate?.kind === generation.kind && candidate.taskRef.revision >= generation.taskRef.revision ? candidate : null;
    const available = observation?.available === true;
    let status = available ? observation.status : 'unknown';
    if (closed(generation.status) && !terminal(status)) status = generation.status;
    const task = { taskKey: key, taskRef: { ...(observation?.taskRef || generation.taskRef) }, kind: generation.kind,
      status, asOf: current?.asOf ?? null, available,
      blocked: !available || observation.blocked || closed(generation.status) && !closed(observation.status),
      blockReason: !available ? 'projection_unavailable' : closed(generation.status) && !closed(observation.status)
        ? 'terminal_state_conflict' : observation.blockReason,
      versionMismatch: observation?.versionMismatch ?? false, boundVersion: observation?.boundVersion ?? null,
      observedVersion: observation?.observedVersion ?? null, observedStatus: observation?.observedStatus ?? null };
    if (observation?.artifactRef) {
      const artifact = artifacts.get(observation.artifactRef);
      task.artifactRef = observation.artifactRef;
      task.expiresAt = artifact.expiresAt;
      task.receipt = { ...artifact.receipt };
    }
    return task;
  });
  return { generationSummary: summary, currentTasks };
}
