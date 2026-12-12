<template>
  <section class="financial-card" :class="check?.status" aria-label="财务核查">
    <!-- 2026-11-15 C4：标题行与折叠行互斥二选一——collapsible 时只留 check-line（状态与摘要已并入该行），避免「核验通过」重复出现 -->
    <div v-if="!collapsible" class="heading"><strong>{{ editable ? '记账前核查' : '资金与风险核验' }}</strong><span role="status">{{ statusLabel }}</span></div>
    <!-- 2026-11-15 C3：readonly 且核验通过时折叠为一行（含仅有原因提示的场景）；状态非通过/核验过期/待补充时自动展开（安全信息不折叠） -->
    <button v-if="collapsible" type="button" class="check-line" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
      <van-icon name="shield-o" class="cl-icon" />
      <span class="cl-t">资金核验 · {{ statusLabel }} · {{ shortFacts }}<template v-if="shortTime"> · {{ shortTime }}</template></span>
      <span class="cl-tg">{{ collapsed ? '展开' : '收起' }}</span>
      <van-icon :name="collapsed ? 'arrow-down' : 'arrow-up'" class="cl-chev" />
    </button>
    <template v-if="!collapsible || !collapsed">
    <dl v-if="check && check.requestedAmount != null" class="facts primary-fact">
      <dt>拟登记金额</dt><dd>{{ moneyFact(check.requestedAmount, check.currency) }}</dd>
    </dl>
    <dl v-if="check && (check.availableAmount != null || check.shortfall != null)" class="facts fact-sub">
      <div v-if="check.availableAmount != null"><dt>{{ isCredit ? '账本可用额度' : '账本可用余额' }}</dt><dd>{{ moneyFact(check.availableAmount, check.currency) }}</dd></div>
      <div v-if="check.shortfall != null" class="shortfall"><dt>不足金额</dt><dd class="warn">{{ moneyFact(check.shortfall, check.currency) }}</dd></div>
    </dl>
    <template v-if="!editable">
      <div v-if="reasons.length || check" class="check-meta">
        <ul v-if="reasons.length" class="reasons"><li v-for="message in reasons" :key="message">{{ message }}</li></ul>
        <p v-if="check" class="source">依据本系统账本 · {{ checkedTime }}<span v-if="check.coverage === 'incomplete'"> · 数据不完整</span></p>
      </div>
      <p v-if="check && !gate.fresh" class="stale" role="status">核验已过期，请重新核验；不会再次请求 AI。</p>
    </template>
    <button v-if="!editable && !gate.fresh && !hideRecheck" class="read-refresh" type="button" :disabled="disabled" @click="emit('recheck')">重新核验</button>
    </template>
    <form v-if="editable" class="form" @submit.prevent="checkNow">
      <p v-if="sourceEnded" class="stale" role="status">这份待补候选已过期，请继续补充原交易，重新核验账户。</p>
      <button v-if="sourceEnded" type="button" class="read-refresh" :disabled="disabled || checking" @click="emit('resume')">继续补充原交易</button>
      <div v-if="!factsLocked" class="field-row" :class="fieldClass('direction')"><label class="row-label">收支方向<em v-if="fieldMissing('direction')" class="tag missing">待补</em></label><select v-model="form.direction" :disabled="disabled || factsLocked" @change="directionChanged"><option :value="null">待明确</option><option :value="0">支出</option><option :value="1">收入</option></select></div>
      <div v-if="!factsLocked" class="field-row" :class="fieldClass('amount')"><label class="row-label">金额<em v-if="fieldMissing('amount')" class="tag missing">待补</em></label><input v-model="form.amount" aria-label="核查金额" inputmode="decimal" maxlength="40" :disabled="disabled || factsLocked" /></div>
      <div v-if="!factsLocked" class="field-row" :class="fieldClass('transDate')"><label class="row-label">日期<em v-if="fieldMissing('transDate')" class="tag missing">待补</em></label><button type="button" class="fake-input" :class="{ empty: !form.transDate }" :disabled="disabled || factsLocked" @click="openDatePicker">{{ form.transDate || '选择日期' }}</button></div>
      <div class="field-row" :class="fieldClass('categoryId')"><label class="row-label">分类<em v-if="fieldMissing('categoryId')" class="tag missing">待补</em></label><button type="button" class="fake-input" :class="{ empty: !form.categoryId }" :disabled="disabled" @click="openCategoryPicker">{{ categoryName || '选择分类' }}</button></div>
      <div class="field-row" :class="fieldClass('accountId')"><label class="row-label">资金账户<em v-if="fieldMissing('accountId')" class="tag missing">待补</em></label><button type="button" class="fake-input" :class="{ empty: !form.accountId }" :disabled="disabled" @click="openAccountPicker">{{ accountName || '选择账户' }}</button></div>
      <div class="field-row" :class="fieldClass('payMethod')"><label class="row-label">支付方式<em v-if="fieldMissing('payMethod')" class="tag missing">待补</em></label><select v-model="form.payMethod" :disabled="disabled"><option :value="null">待选择</option><option v-for="method in methods" :key="method" :value="method">{{ method }}</option></select></div>
      <div class="remark-row"><label class="row-label">备注</label><textarea v-model="form.remark" maxlength="255" rows="2" aria-label="备注" :disabled="disabled"></textarea></div>

      <div v-if="reasons.length || check" class="check-meta">
        <ul v-if="reasons.length" class="reasons"><li v-for="message in reasons" :key="message">{{ message }}</li></ul>
        <p v-if="check" class="source">依据本系统账本 · {{ checkedTime }}<span v-if="check.coverage === 'incomplete'"> · 数据不完整</span></p>
      </div>
      <p v-if="check && !gate.fresh" class="stale" role="status">核验已过期，请重新核验；不会再次请求 AI。</p>
      <div class="actions">
        <button type="submit" :disabled="disabled || checking || sourceEnded">{{ checking ? '核验中…' : '重新核验' }}</button>
        <span class="spacer" aria-hidden="true"></span>
        <button type="button" class="cancel" :disabled="disabled || checking" @click="cancel">放弃草稿</button>
        <button v-if="createEnabled" type="button" class="primary" :disabled="disabled || checking || sourceEnded || !gate.ready || missingFields.length > 0" @click="create">生成记账草稿</button>
      </div>


    </form>
    <!-- 分类/账户/日期弹层（对齐记账确认卡交互）：日期滚轮、分类平铺网格、账户走「我的银行卡」信息架构 -->
    <van-popup v-model:show="showDatePicker" position="bottom" round teleport="body">
      <van-date-picker v-model="dateValue" :min-date="minDate" :max-date="maxDate" title="选择日期"
        @confirm="onDateConfirm" @cancel="showDatePicker = false" />
    </van-popup>
    <van-popup v-model:show="showCategoryPicker" position="bottom" round teleport="body">
      <div class="category-sheet">
        <div class="sheet-head"><strong>选择分类</strong><van-icon name="cross" aria-label="关闭分类选择" @click="showCategoryPicker = false" /></div>
        <div class="category-grid">
          <button v-for="cat in categories" :key="cat.id" type="button" class="category-item"
            :class="{ on: form.categoryId === cat.id }" @click="pickCategory(cat)">{{ cat.name }}</button>
        </div>
      </div>
    </van-popup>
    <van-popup v-model:show="showAccountPicker" position="bottom" round teleport="body">
      <div class="account-sheet">
        <div class="sheet-head"><strong>选择账户</strong><van-icon name="cross" aria-label="关闭账户选择" @click="showAccountPicker = false" /></div>
        <div class="quick-accounts">
          <button v-for="entry in quickEntries" :key="entry.choice.id" type="button" class="quick-entry"
            :class="[entry.tone, { on: form.accountId === entry.choice.id }]" @click="pickAccount(entry.choice)">
            <van-icon :name="entry.icon" /><span>{{ entry.choice.name }}</span>
            <van-icon v-if="form.accountId === entry.choice.id" name="success" class="quick-check" />
          </button>
        </div>
        <div class="sheet-tabs">
          <button type="button" class="tab" :class="{ on: activeTab === 'credit' }" @click="activeTab = 'credit'">信用卡</button>
          <button type="button" class="tab" :class="{ on: activeTab === 'debit' }" @click="activeTab = 'debit'">借记卡</button>
        </div>
        <div class="sheet-search"><van-icon name="search" /><input v-model="accountSearch" type="text" placeholder="搜索卡名/尾号" /></div>
        <div class="sheet-body">
          <template v-if="sheetResults.length">
            <button v-for="choice in sheetResults" :key="choice.id" type="button" class="account-row"
              :class="{ on: form.accountId === choice.id }" @click="pickAccount(choice)">
              <span class="row-main">{{ choice.name }}<template v-if="choice.tail">（尾号 {{ choice.tail }}）</template></span>
              <van-icon v-if="form.accountId === choice.id" name="success" />
            </button>
          </template>
          <div v-else class="sheet-empty">没有匹配的账户，试试其他关键词</div>
        </div>
      </div>
    </van-popup>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { preflightAiTransaction } from '@/utils/api/ai';
import { getAiTransactionFields, getAiMissingTransactionFields, getAiFinancialGate, getAiFinancialReasons, formatAiMoneyWithCurrency, createAiPreflightController, aiPreflightKey } from '@/utils/aiFinancialCheck';

const props = defineProps({ financialCheck: Object, fields: { type: Object, default: () => ({}) },
  choices: { type: Object, default: () => ({ accounts: [], categories: [] }) }, conversationId: String,
  sourceCandidateId: String, sourceCandidateExpiresAt: Number, disabled: Boolean, factsLocked: Boolean, hideRecheck: Boolean, editable: { type: Boolean, default: true }, createEnabled: { type: Boolean, default: true } });
const emit = defineEmits(['checked', 'create', 'cancel', 'working', 'recheck', 'resume']);
const form = reactive(getAiTransactionFields(props.fields));
const check = ref(props.financialCheck || null), currentChoices = ref(props.choices);
const latest = ref(null), checking = ref(false), error = ref(''), clock = ref(Date.now());
const sourceExpiredError = ref(false);
const sourceEnded = computed(() => props.factsLocked && (sourceExpiredError.value || Number.isFinite(props.sourceCandidateExpiresAt) && props.sourceCandidateExpiresAt <= clock.value));
watch(() => props.sourceCandidateExpiresAt, () => { sourceExpiredError.value = false; });
let live = true, clockTimer;
const methods = ['现金', '余额', '支付宝', '微信', '银行卡'];
const gate = computed(() => getAiFinancialGate(check.value, clock.value, form));
const reasons = computed(() => getAiFinancialReasons(check.value));
const statusLabel = computed(() => checking.value ? '核验中' : !check.value ? '请补充并核验' :
  ({ pass: '核验通过', warn: '请核对', needs_input: '待补充', block: '暂不可生成' }[check.value.status] || '待核验'));
const isCredit = computed(() => check.value?.accountType === 'credit');
const checkedTime = computed(() => {
  const value = check.value?.asOf, date = new Date(value);
  return Number.isNaN(date.getTime()) ? '时间待核验' : date.toLocaleString('zh-CN', { hour12: false });
});
// 2026-11-15 C3：折叠单行的摘要（readonly 且通过即折叠；非通过/过期/待补充时 collapsible 失效自动展开）
const collapsed = ref(true);
const collapsible = computed(() => !props.editable && Boolean(check.value) && gate.value.fresh && check.value.status === 'pass');
const shortFacts = computed(() => {
  const c = check.value; if (!c) return '';
  const money = value => value != null ? `${c.currency || 'CNY'} ${value}` : '';
  if (c.requestedAmount != null && c.availableAmount != null) return `拟登记 ${money(c.requestedAmount)} · 可用 ${money(c.availableAmount)}`;
  if (c.availableAmount != null) return `可用 ${money(c.availableAmount)}`;
  if (c.requestedAmount != null) return `拟登记 ${money(c.requestedAmount)}`;
  return '已通过核验';
});
const shortTime = computed(() => {
  const date = check.value?.asOf ? new Date(check.value.asOf) : null;
  return date && !Number.isNaN(date.getTime()) ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : '';
});
const categories = computed(() => (currentChoices.value.categories || []).filter(choice => choice.type === (form.direction === 1 ? 'income' : 'expense')));
const accounts = computed(() => (currentChoices.value.accounts || []).filter(choice => form.direction !== 1 || choice.type !== 'credit'));
const missingFields = computed(() => getAiMissingTransactionFields(form,currentChoices.value));
const moneyFact = (value, currency) => formatAiMoneyWithCurrency(value, currency);
// 字段视觉状态：factsLocked 锁定原交易事实（方向/金额/日期）；missingFields 标记待补字段
const LOCKED_KEYS = ['direction', 'amount', 'transDate'];
function fieldLocked(key) { return Boolean(props.factsLocked) && LOCKED_KEYS.includes(key); }
function fieldMissing(key) { return !fieldLocked(key) && missingFields.value.includes(FIELD_MISSING_LABELS[key]); }
function fieldClass(key) {
  return { 'is-locked': fieldLocked(key), 'is-missing': fieldMissing(key) };
}
const FIELD_MISSING_LABELS = { direction: '收支方向', amount: '金额', transDate: '日期', categoryId: '分类', accountId: '账户', payMethod: '支付方式' };
// 分类/账户/日期弹层（对齐记账确认卡交互）：日期滚轮、分类平铺网格按方向筛、
// 账户走「我的银行卡」页信息架构（现金/余额快捷入口 → 信用卡|借记卡 tab → 搜索 → 单列列表）。
const showDatePicker = ref(false), showCategoryPicker = ref(false), showAccountPicker = ref(false);
const today = new Date();
const minDate = computed(() => { const d = new Date(today); d.setFullYear(d.getFullYear() - 1); return d; });
const maxDate = computed(() => new Date(today));
const dateValue = ref([]);
function openDatePicker() {
  if (form.transDate && /^\d{4}-\d{2}-\d{2}$/.test(form.transDate)) {
    const [y, m, d] = form.transDate.split('-');
    dateValue.value = [y, String(Number(m)), String(Number(d))];
  } else {
    dateValue.value = [String(today.getFullYear()), String(today.getMonth() + 1), String(today.getDate())];
  }
  showDatePicker.value = true;
}
function onDateConfirm({ selectedValues }) {
  const [y, m, d] = selectedValues;
  form.transDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  showDatePicker.value = false;
}
function openCategoryPicker() { showCategoryPicker.value = true; }
const categoryName = computed(() => (currentChoices.value.categories || []).find(choice => choice.id === form.categoryId)?.name || '');
function pickCategory(choice) { form.categoryId = choice.id; showCategoryPicker.value = false; }
const accountName = computed(() => (currentChoices.value.accounts || []).find(choice => choice.id === form.accountId)?.name || '');
const activeTab = ref('debit');
const accountSearch = ref('');
const quickEntries = computed(() => (currentChoices.value.accounts || []).filter(choice => ['virtual_cash', 'virtual_balance'].includes(choice.type))
  .map(choice => ({ choice, tone: choice.type === 'virtual_cash' ? 'cash' : 'balance', icon: choice.type === 'virtual_cash' ? 'gold-coin-o' : 'balance-o' })));
const sheetResults = computed(() => {
  const key = accountSearch.value.trim().toLowerCase();
  const rows = accounts.value.filter(choice => choice.type === activeTab.value);
  if (!key) return rows;
  return rows.filter(choice => `${choice.name || ''}${choice.tail || ''}`.toLowerCase().includes(key));
});
function openAccountPicker() { activeTab.value = 'debit'; accountSearch.value = ''; showAccountPicker.value = true; }
function pickAccount(choice) { form.accountId = choice.id; showAccountPicker.value = false; }
function options() {
  return { fields: getAiTransactionFields(form), ...(props.conversationId ? { conversationId: props.conversationId } : {}),
    ...(props.sourceCandidateId ? { sourceCandidateId: props.sourceCandidateId } : {}) };
}
let lastKey = aiPreflightKey(options());
const controller = createAiPreflightController(preflightAiTransaction, { onBusy(value) {
  if (!live) return;
  checking.value = value; emit('working', value);
} });
watch(() => props.financialCheck, value => { check.value = value || null; });
watch(() => props.choices, value => { currentChoices.value = value; });
watch(() => props.fields, value => { Object.assign(form,getAiTransactionFields(value));lastKey=aiPreflightKey(options()); });
watch(() => aiPreflightKey(options()), key => {
  if (!props.editable || key === lastKey || !live) return;
  lastKey = key; check.value = null; latest.value = null; error.value = '';
  void runCheck(false);
});
function directionChanged() {
  if (!categories.value.some(choice => choice.id === form.categoryId)) form.categoryId = null;
  if (!accounts.value.some(choice => choice.id === form.accountId)) form.accountId = null;
}
async function runCheck(immediate) {
  if (sourceEnded.value) return null;
  error.value = '';
  try {
    const result = await controller.schedule(options(), { immediate });
    if (!result || !live) return null;
    latest.value = result; check.value = result.financialCheck; currentChoices.value = result.choices;
    // Canonical server fields update the form once; this response does not cause a new request.
    Object.assign(form, getAiTransactionFields(result.fields));
    lastKey = aiPreflightKey(options());
    clock.value = Date.now();
    emit('checked', result);
    await nextTick();
    return result;
  } catch (exception) {
    if (['AI_CANDIDATE_EXPIRED', 'AI_CANDIDATE_ENDED'].includes(exception?.code)) sourceExpiredError.value = true;
    if (live) { check.value = null; latest.value = null; error.value = exception?.message || '核验暂时失败，请手动重试。'; }
    return null;
  }
}
function checkNow() { if (!props.disabled && !checking.value && !sourceEnded.value) void runCheck(true); }
function create() {
  clock.value = Date.now();
  if (props.disabled || checking.value || sourceEnded.value || !gate.value.ready || missingFields.value.length) return;
  emit('create', { fields: getAiTransactionFields(latest.value?.fields || form),
    ...(props.sourceCandidateId ? { sourceCandidateId: props.sourceCandidateId } : {}) });
}
function cancel() { controller.cancel(); emit('cancel'); }
onMounted(() => { clockTimer = setInterval(() => { clock.value = Date.now(); }, 15000); });
onBeforeUnmount(() => { live = false; clearInterval(clockTimer); controller.dispose(); emit('working',false); });
</script>

<style scoped>
.financial-card{margin-top:var(--ai-card-gap,6px);padding:var(--ai-card-padding,10px);border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-secondary);min-width:0;font-size:var(--ai-body-size,11px);line-height:1.55}
button,input,select,textarea,summary,a{font:inherit}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
button:disabled,input:disabled,select:disabled,textarea:disabled{opacity:.5;cursor:default}
input,select,textarea{box-sizing:border-box;width:100%;min-width:0;border:1px solid var(--theme-border);border-radius:7px;padding:6px 8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font-size:var(--ai-body-size,11px);min-height:34px}
input[type=checkbox]{width:18px;height:18px;min-height:0;padding:0;accent-color:var(--van-primary-color)}
.actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:var(--ai-card-gap,6px);margin-top:var(--ai-card-gap,6px)}
.actions .spacer{flex:1}
.actions button,.read-refresh,.original-link{box-sizing:border-box;min-height:34px;border:1px solid var(--theme-border);border-radius:7px;padding:5px 9px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font-size:var(--ai-body-size,11px);cursor:pointer;text-decoration:none;line-height:1.4}
.actions .primary{background:var(--van-primary-color);border-color:var(--van-primary-color);color:#fff}
@media(max-width:600px){.actions button,.read-refresh,.original-link{min-height:44px;min-width:44px;display:inline-flex;align-items:center;justify-content:center;padding:5px 9px}input,select,textarea{font-size:16px}input:not([type=checkbox]),select{min-height:44px}textarea{line-height:1.5}}

.heading{display:flex;justify-content:space-between;align-items:center;gap:var(--ai-card-gap,6px);font-size:var(--ai-title-size,11px)}.heading strong{min-width:0;overflow-wrap:anywhere}.heading span{font-size:var(--ai-label-size,10px);color:var(--van-primary-color);flex-shrink:0}
.facts.primary-fact{display:flex;align-items:baseline;gap:10px;margin:var(--ai-card-gap,6px) 0 0}
.facts.primary-fact dt{flex-shrink:0;font-size:var(--ai-label-size,10px);color:var(--theme-text-secondary)}
.facts.primary-fact dd{margin:0;overflow-wrap:anywhere;white-space:nowrap;font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.01em;line-height:1.2}
.facts.fact-sub{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:14px;row-gap:3px;margin:5px 0 0;font-size:var(--ai-label-size,10px)}
.facts.fact-sub>div{min-width:0;display:flex;align-items:baseline;gap:5px}
.facts.fact-sub dt{flex-shrink:0;font-size:var(--ai-label-size,10px);color:var(--theme-text-tertiary)}
.facts.fact-sub dd{margin:0;overflow-wrap:anywhere;white-space:nowrap;font-size:var(--ai-label-size,10px);font-weight:550;font-variant-numeric:tabular-nums;color:var(--theme-text-secondary)}
.facts.fact-sub dd.warn{color:var(--van-warning-color,#ee9a01);font-weight:600}
.check-meta{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:var(--ai-card-gap,6px) 0 0}
.reasons{list-style:none;padding-left:0;margin:0;color:var(--theme-text-primary);font-size:var(--ai-label-size,10px);line-height:1.55}.reasons li{position:relative;padding-left:10px}.reasons li::before{content:'';position:absolute;left:0;top:.6em;width:3px;height:3px;border-radius:50%;background:var(--theme-text-tertiary,var(--theme-text-secondary))}.reasons li+li{margin-top:3px}
.source,.footnote{font-size:var(--ai-label-size,10px);color:var(--theme-text-secondary);line-height:1.55;margin:0;overflow-wrap:anywhere}
.footnote{margin:var(--ai-card-gap,6px) 0 0}
.stale,.error{font-size:var(--ai-body-size,11px);color:var(--van-danger-color);line-height:1.55;margin:var(--ai-card-gap,6px) 0 0;overflow-wrap:anywhere}
.form{margin-top:var(--ai-card-gap,6px)}
.field-row{display:flex;align-items:center;gap:8px;margin-top:var(--ai-card-gap,6px)}
.field-row .row-label{flex-shrink:0;width:72px;display:flex;align-items:center;gap:4px;min-width:0;font-size:var(--ai-label-size,10px);color:var(--theme-text-secondary)}
.field-row .row-label .tag{flex-shrink:0;font-style:normal;font-size:9px;line-height:1;padding:2px 4px;border-radius:3px;color:var(--theme-text-secondary);background:var(--theme-bg-tertiary)}
.field-row .row-label .tag.missing{color:var(--van-warning-color,#ee9a01);background:rgba(238,154,1,.12)}
.remark-row{margin-top:var(--ai-card-gap,6px)}
.remark-row .row-label{display:block;font-size:var(--ai-label-size,10px);color:var(--theme-text-secondary)}
.remark-row textarea{margin-top:4px;min-height:58px;resize:none;line-height:1.5}
.field-row input,.field-row select{flex:1;width:auto;min-width:0;min-height:34px;padding:4px 10px;border-radius:8px;font-size:13px}
.field-row .fake-input{flex:1;min-width:0;min-height:34px;padding:4px 10px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font-size:13px;text-align:left;cursor:pointer;display:flex;align-items:center}
.field-row .fake-input.empty{color:var(--theme-text-secondary)}
.field-row.is-locked input,.field-row.is-locked select,.field-row.is-locked .fake-input{opacity:.6;background:var(--theme-bg-tertiary)}
.field-row.is-missing input,.field-row.is-missing select,.field-row.is-missing .fake-input{border-color:var(--van-warning-color,#ee9a01)}
@media(max-width:600px){.field-row input,.field-row select,.field-row .fake-input{font-size:16px;min-height:44px}}
/* 弹层：分类平铺网格 / 账户「我的银行卡」式信息架构（尺寸与记账确认卡一致） */
.category-sheet{max-height:calc(var(--embed-vh, 100vh) * .7);display:flex;flex-direction:column}
.category-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:12px 16px 16px;overflow-y:auto}
.category-item{min-height:40px;padding:8px 4px;border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font-size:13px;cursor:pointer;text-align:center;box-sizing:border-box}
.category-item.on{border-color:var(--van-primary-color);background:var(--van-primary-color);color:#fff;font-weight:600}
.account-sheet{display:flex;flex-direction:column;max-height:calc(var(--embed-vh, 100vh) * .74)}
.sheet-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--theme-border);font-size:14px}
.sheet-head .van-icon{cursor:pointer}
.quick-accounts{display:flex;gap:10px;padding:12px 16px 0}
.quick-entry{flex:1;display:flex;align-items:center;gap:8px;padding:12px;border:1px solid var(--theme-border);border-radius:12px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font-size:13px;text-align:left;cursor:pointer}
.quick-entry>.van-icon:first-child{font-size:18px}
.quick-entry.cash>.van-icon:first-child{color:#f2704d}
.quick-entry.balance>.van-icon:first-child{color:#3a6ef5}
.quick-entry.on{border-color:var(--van-primary-color)}
.quick-entry .quick-check{margin-left:auto;color:var(--van-primary-color)}
.sheet-tabs{display:flex;gap:8px;padding:12px 16px 0}
.sheet-tabs .tab{flex:1;min-height:38px;border:0;border-radius:10px;background:var(--theme-bg-secondary);color:var(--theme-text-secondary);font-size:13px;cursor:pointer}
.sheet-tabs .tab.on{background:var(--van-primary-color);color:#fff}
.sheet-search{display:flex;align-items:center;gap:6px;margin:10px 16px 0;padding:0 12px;min-height:38px;border-radius:19px;background:var(--theme-bg-secondary)}
.sheet-search .van-icon{color:var(--theme-text-secondary)}
.sheet-search input{flex:1;min-width:0;width:auto;border:0;background:transparent;font-size:13px;color:var(--theme-text-primary);outline:none;min-height:0;padding:0;border-radius:0}
.sheet-body{overflow-y:auto;padding:10px 16px 14px;max-height:calc(var(--embed-vh, 100vh) * .4);display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.account-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font-size:13px;text-align:left;cursor:pointer;box-sizing:border-box}
.account-row .row-main{flex:1;min-width:0;overflow-wrap:anywhere}
.account-row.on{border-color:var(--van-primary-color);color:var(--van-primary-color);font-weight:600}
.sheet-empty{grid-column:1/-1;padding:24px 0;text-align:center;font-size:12px;color:var(--theme-text-secondary)}
.actions .cancel{background:transparent;border-color:transparent;color:var(--theme-text-secondary)}.read-refresh{display:flex;margin:var(--ai-card-gap,6px) 0 0 auto}
.check-line{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;margin:0;padding:0;border:0;background:transparent;color:var(--theme-text-secondary);font:inherit;font-size:var(--ai-body-size,11px);cursor:pointer;text-align:left}
.check-line .cl-icon{flex-shrink:0;color:var(--van-success-color,#07c160)}
.check-line .cl-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.check-line .cl-tg{flex-shrink:0;font-size:var(--ai-label-size,10px)}
.check-line .cl-chev{flex-shrink:0;font-size:10px;color:var(--theme-text-tertiary)}
@media(max-width:600px){.check-line{min-height:44px}}
.block .heading span{color:var(--van-danger-color)}.warn .heading span{color:var(--van-primary-color)}
</style>
