<template>
  <section class="capture-card" aria-label="记账确认卡">
    <div class="capture-head">
      <strong>记账确认（{{ capture.transactions.length }} 笔）</strong>
      <span class="capture-badge">第 1 步 · 确认信息</span>
    </div>
    <p class="capture-guide">此步只生成草稿，不会入账。</p>
    <div v-if="local.length > 1" class="capture-nav">
      <div class="capture-dots" role="group" aria-label="选择要核对的笔次">
        <button v-for="(txn, idx) in local" :key="idx" type="button" class="dot"
          :class="{ on: idx === current, ready: preparedIndexes.includes(idx) || txnReady(txn) }"
          :aria-label="`第 ${idx + 1} 笔${preparedIndexes.includes(idx) ? '，已有草稿' : txnReady(txn) ? '，信息齐全' : '，待补齐'}`"
          :aria-pressed="idx === current" @click="current = idx">{{ idx + 1 }}</button>
      </div>
      <p class="capture-progress" role="status">{{ progressLabel }}</p>
    </div>
    <div ref="captureForm" class="capture-swiper" @pointerdown="onPointerDown" @pointerup="onPointerUp" @pointercancel="resetPointer">
      <div class="swiper-track" :style="trackStyle">
        <div v-for="(txn, idx) in local" :key="idx" class="capture-txn"
          :aria-hidden="idx === current ? undefined : 'true'" :inert="idx === current ? null : ''">
          <div class="txn-head">
            <h3 tabindex="-1">第 {{ idx + 1 }} 笔</h3>
            <span :class="preparedIndexes.includes(idx) || txnReady(txn) ? 'ok' : 'lack'">{{ preparedIndexes.includes(idx) ? '已有草稿回执' : txnReady(txn) ? '信息齐全' : txnHint(txn) }}</span>
          </div>
          <div class="field-row"><label>金额</label>
            <input v-model="txn.fields.amount" type="text" inputmode="decimal" aria-label="金额（元）" placeholder="请输入金额"
              :aria-invalid="amountInvalid(txn) || undefined" :aria-describedby="amountInvalid(txn) ? `${amountHelpId}-${idx}` : undefined" :disabled="!canEdit(idx)" />
          </div>
          <p v-if="amountInvalid(txn)" :id="`${amountHelpId}-${idx}`" class="amount-error">请输入大于 0 的金额，最多两位小数。</p>
          <div class="field-row"><label>方向</label>
            <div class="dir-btns">
              <button type="button" :class="{ on: txn.fields.direction === 0 }" :aria-pressed="txn.fields.direction === 0" :disabled="!canEdit(idx)" @click="onDirectionClick(txn, 0)">支出</button>
              <button type="button" :class="{ on: txn.fields.direction === 1 }" :aria-pressed="txn.fields.direction === 1" :disabled="!canEdit(idx)" @click="onDirectionClick(txn, 1)">收入</button>
            </div>
          </div>
          <div class="field-row"><label>日期</label>
            <button type="button" class="fake-input" :class="{ empty: !txn.fields.transDate }" :disabled="!canEdit(idx)"
              @click="openDatePicker">{{ txn.fields.transDate || '选择日期' }}</button>
          </div>
          <div class="field-row"><label>分类</label>
            <button type="button" class="fake-input" :class="{ empty: !txn.fields.categoryRef }" :disabled="!canEdit(idx)"
              @click="openCategoryPicker">{{ txn.fields.categoryName || '选择分类' }}</button>
          </div>
          <div class="field-row"><label>账户</label>
            <button type="button" class="fake-input" :class="{ empty: !txn.fields.accountRef }" :disabled="!canEdit(idx)"
              @click="openAccountPicker">{{ txn.fields.accountName || '选择账户' }}</button>
          </div>
          <div class="field-row"><label>支付方式</label>
            <select v-model="txn.fields.payMethod" aria-label="支付方式" :disabled="!canEdit(idx)">
              <option value="">请选择支付方式</option>
              <option v-for="m in methods" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>
          <div class="field-row"><label>备注</label>
            <input v-model="txn.fields.remark" type="text" aria-label="备注" maxlength="50" placeholder="选填" :disabled="!canEdit(idx)" />
          </div>
        </div>
      </div>
    </div>
    <button v-if="active && jumpIndex >= 0" type="button" class="confirm-btn jump-btn"
      :disabled="disabled" @click="goToIncomplete">去补第 {{ jumpIndex + 1 }} 笔</button>
    <button v-else-if="active" type="button" class="confirm-btn" :disabled="!allReady || disabled"
      @click="emit('confirm', local.map(txn => ({ ...txn.fields })))">
      <van-icon :name="disabled ? 'clock-o' : 'checked'" aria-hidden="true" />
      <span>{{ allReady ? (preparedIndexes.length ? '继续确认剩余项目' : '确认生成草稿（' + capture.transactions.length + ' 笔）') : '请先补齐缺少的信息' }}</span>
    </button>

    <van-popup v-model:show="showDatePicker" position="bottom" round teleport="body">
      <van-date-picker v-model="dateValue" :min-date="minDate" :max-date="maxDate" title="选择日期"
        @confirm="onDateConfirm" @cancel="showDatePicker = false" />
    </van-popup>
    <van-popup v-model:show="showCategoryPicker" position="bottom" round teleport="body">
      <div class="category-sheet">
        <div class="sheet-head">
          <strong>选择分类</strong>
          <button type="button" class="sheet-close" aria-label="关闭分类选择" @click="showCategoryPicker = false"><van-icon name="cross" /></button>
        </div>
        <label class="sheet-search"><van-icon name="search" /><input v-model="categorySearch" type="search" placeholder="搜索本笔可用的分类" aria-label="搜索分类" /></label>
        <div class="category-grid">
          <button v-for="cat in filteredCategories" :key="cat.ref" type="button" class="category-item"
            :class="{ on: targetTxn?.fields.categoryRef === cat.ref }" :aria-pressed="targetTxn?.fields.categoryRef === cat.ref"
            @click="pickCategory(cat)">{{ cat.name }}</button>
          <p v-if="!filteredCategories.length" class="sheet-empty" role="status">{{ categorySearch.trim() ? '没有匹配的分类' : '没有本笔可用的分类' }}</p>
        </div>
      </div>
    </van-popup>
    <van-popup v-model:show="showAccountPicker" position="bottom" round teleport="body">
      <div class="account-sheet">
        <div class="sheet-head">
          <strong>选择账户</strong>
          <button type="button" class="sheet-close" aria-label="关闭账户选择" @click="showAccountPicker = false"><van-icon name="cross" /></button>
        </div>
        <div class="sheet-search account-search">
          <van-icon name="search" aria-hidden="true" />
          <input ref="accountSearchInput" v-model="accountSearch" type="search" aria-label="搜索银行卡" placeholder="搜索卡名、别名或尾号" />
          <button v-if="accountSearch" type="button" class="search-clear" @click="clearAccountSearch">清空搜索</button>
        </div>
        <div v-if="!accountQuery && quickEntries.length" class="quick-accounts">
          <button v-for="entry in quickEntries" :key="entry.card.ref" type="button" class="quick-entry"
            :class="[entry.tone, { on: targetTxn?.fields.accountRef === entry.card.ref }]"
            :aria-pressed="targetTxn?.fields.accountRef === entry.card.ref" @click="pickAccount(entry.card)">
            <van-icon :name="entry.icon" />
            <span>{{ entry.card.name }}<template v-if="entry.card.alias">（{{ entry.card.alias }}）</template></span>
            <van-icon v-if="targetTxn?.fields.accountRef === entry.card.ref" name="success" class="quick-check" />
          </button>
        </div>
        <div v-if="!accountQuery" class="sheet-tabs">
          <button type="button" class="tab" :class="{ on: activeTab === 'credit' }" :aria-pressed="activeTab === 'credit'" @click="activeTab = 'credit'">信用卡</button>
          <button type="button" class="tab" :class="{ on: activeTab === 'debit' }" :aria-pressed="activeTab === 'debit'" @click="activeTab = 'debit'">借记卡</button>
        </div>
        <p v-if="accountQuery" class="search-scope" role="status">在信用卡和借记卡中搜索 · {{ filteredCards.length }} 张</p>
        <div class="sheet-body">
          <template v-if="filteredCards.length">
            <button v-for="c in filteredCards" :key="c.ref" type="button" class="account-row"
              :class="{ on: targetTxn?.fields.accountRef === c.ref }" :aria-pressed="targetTxn?.fields.accountRef === c.ref" @click="pickAccount(c)">
              <span class="row-main"><strong>{{ c.name }}</strong><small v-if="accountQuery || c.alias"><span v-if="accountQuery" class="card-type">{{ c.cardType === 'credit' ? '信用卡' : '借记卡' }}</span><span v-if="c.alias">别名：{{ c.alias }}</span></small></span>
              <van-icon v-if="targetTxn?.fields.accountRef === c.ref" name="success" aria-hidden="true" />
            </button>
          </template>
          <div v-else class="sheet-empty">{{ accountQuery ? '没有匹配的银行卡，试试其他关键词' : '当前类型没有可选银行卡' }}</div>
        </div>
      </div>
    </van-popup>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue';

const props = defineProps({
  capture: { type: Object, required: true },
  active: Boolean,
  disabled: Boolean,
  preparedIndexes: { type: Array, default: () => [] },
  restoredFields: Array,
});
const emit = defineEmits(['confirm']);
const amountHelpId = useId();
const methods = ['现金', '余额', '支付宝', '微信', '银行卡'];
const local = ref(props.capture.transactions.map(txn => ({ fields: { ...txn.fields } })));
watch(() => JSON.stringify(props.restoredFields || null), () => {
  const fields = props.restoredFields;
  if (!fields || fields.length !== local.value.length) return;
  fields.forEach((saved, index) => {
    const categoryName = props.capture.choices.categories.find(row => row.ref === saved.categoryRef)?.name;
    const accountName = props.capture.choices.cards.find(row => row.ref === saved.accountRef)?.name;
    local.value[index].fields = { ...local.value[index].fields, ...saved,
      categoryName: categoryName || '已提交分类', accountName: accountName || '已提交账户' };
  });
}, { immediate: true });
const canEdit = index => index === current.value && props.active && !props.disabled && !props.preparedIndexes.includes(index);
// 必填字段必须与后端 v4/validate.js 的 REQUIRED、以及 financialWorkflow 的缺项判定**完全一致**
// （2026-11-25 第三轮审计 P1）：此前这里没有 payMethod，卡片角标显示「✓ 可确认」，
// 但 confirm 时后端把支付方式算进缺项 → 必 409。一致性由 api/tests/unit/aiV4Boundary.test.js 守护。
const REQUIRED = ['amount', 'direction', 'transDate', 'categoryRef', 'accountRef', 'payMethod'];
const LABELS = { amount: '金额', direction: '方向', transDate: '日期', categoryRef: '分类', accountRef: '账户', payMethod: '支付方式' };
function missingOf(txn) { return REQUIRED.filter(key => txn.fields[key] == null || txn.fields[key] === '').map(key => LABELS[key]); }
function amountInvalid(txn) {
  const amount = txn.fields.amount;
  return amount != null && amount !== '' && (!/^\d+(\.\d{1,2})?$/.test(String(amount)) || !(Number(amount) > 0));
}
function txnHint(txn) {
  if (amountInvalid(txn)) return '金额待修正';
  return `还缺：${missingOf(txn).join('、')}`;
}
function txnReady(txn) { return missingOf(txn).length === 0 && !amountInvalid(txn); }
const allReady = computed(() => local.value.length > 0 && local.value.every(txnReady));
const needsInput = (txn, index) => Boolean(txn) && !props.preparedIndexes.includes(index) && !txnReady(txn);
const progressLabel = computed(() => {
  const prepared = local.value.filter((_txn, index) => props.preparedIndexes.includes(index)).length;
  const waiting = local.value.filter(needsInput).length;
  return prepared ? `已有草稿 ${prepared}/${local.value.length} · 待补 ${waiting} 笔`
    : `信息齐全 ${local.value.length - waiting}/${local.value.length}`;
});

// 多笔单行滑动展示（2026-11-22 负责人实机需求）：一次看一笔，左右滑/点底部编号切换；
// 表单占满滑块、空白区有限，编号点是主要导航，滑动仅作辅助。判定对齐 pending/draft 卡：
// closest() 交互元素判定 + 垂直位移判定防竖向滚动误翻 + pointercancel 兜底 + 鼠标非左键忽略。
const current = ref(0);
const captureForm = ref(null);
const jumpIndex = computed(() => needsInput(local.value[current.value], current.value) ? -1 : local.value.findIndex(needsInput));
async function goToIncomplete() {
  if (jumpIndex.value < 0) return;
  current.value = jumpIndex.value;
  await nextTick();
  const form = captureForm.value;
  form?.querySelector('.capture-txn:not([inert]) h3')?.focus({ preventScroll: true });
  form?.scrollIntoView?.({ block: 'start', inline: 'nearest' });
}
const trackStyle = computed(() => ({ transform: `translateX(-${current.value * 100}%)` }));
let pointerStart = null;
const SWIPE_THRESHOLD = 40;
function isInteractive(target) {
  return Boolean(target?.closest?.('button,a,input,select,textarea,label,summary,[role="button"]'));
}
function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) { pointerStart = null; return; }
  // 交互控件上的按下是编辑/选择，不是滑动。
  if (isInteractive(event.target)) { pointerStart = null; return; }
  pointerStart = { x: event.clientX, y: event.clientY };
}
function onPointerUp(event) {
  if (!pointerStart) { pointerStart = null; return; }
  const dx = event.clientX - pointerStart.x, dy = event.clientY - pointerStart.y;
  pointerStart = null;
  if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.2) return;
  if (dx < 0 && current.value < local.value.length - 1) current.value += 1;
  else if (dx > 0 && current.value > 0) current.value -= 1;
}
function resetPointer() { pointerStart = null; }

// 日期/分类/账户改为底部弹出选择（2026-11-22 负责人实机需求）：日期用 van-date-picker 滚轮
// （参照 AssetForm），分类平铺网格点选、账户走「我的银行卡」页信息架构（入口卡+tab+搜索）。
// 弹层作用于当前滑动显示的那一笔（targetIdx）。

const showDatePicker = ref(false), showCategoryPicker = ref(false), showAccountPicker = ref(false);
const targetIdx = ref(0);
const targetTxn = computed(() => local.value[targetIdx.value]);
const today = new Date();
const minDate = computed(() => { const d = new Date(today); d.setFullYear(d.getFullYear() - 1); return d; });
const maxDate = computed(() => new Date(today));
const dateValue = ref([]);
function openDatePicker() {
  targetIdx.value = current.value;
  const txn = local.value[current.value];
  if (txn.fields.transDate && /^\d{4}-\d{2}-\d{2}$/.test(txn.fields.transDate)) {
    const [y, m, d] = txn.fields.transDate.split('-');
    dateValue.value = [y, String(Number(m)), String(Number(d))];
  } else {
    dateValue.value = [String(today.getFullYear()), String(today.getMonth() + 1), String(today.getDate())];
  }
  showDatePicker.value = true;
}
function onDateConfirm({ selectedValues }) {
  showDatePicker.value = false;
  if (!canEdit(targetIdx.value)) return;
  const [y, m, d] = selectedValues;
  local.value[targetIdx.value].fields.transDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const categorySearch = ref('');
function openCategoryPicker() { targetIdx.value = current.value; categorySearch.value = ''; showCategoryPicker.value = true; }
// 分类按本笔方向筛（2026-11-22 负责人需求）：支出笔只给 expense 类、收入笔只给 income 类；
// 方向未锚定时给全量。切换方向时清掉与新方向矛盾的已选分类（不保留矛盾值）。
const filteredCategories = computed(() => {
  const categories = props.capture.choices.categories || [];
  const direction = targetTxn.value?.fields.direction;
  const keyword = categorySearch.value.trim().toLowerCase();
  const categoryType = direction === 0 ? 'expense' : direction === 1 ? 'income' : '';
  return categories.filter(cat => (!categoryType || cat.type === categoryType) && (!keyword || cat.name.toLowerCase().includes(keyword)));
});
function onDirectionClick(txn, value) {
  if (txn.fields.direction === value) return;
  txn.fields.direction = value;
  const cat = (props.capture.choices.categories || []).find(c => c.ref === txn.fields.categoryRef);
  if (cat && ((value === 0 && cat.type !== 'expense') || (value === 1 && cat.type !== 'income'))) {
    txn.fields.categoryRef = null;
    txn.fields.categoryName = null;
  }
}
function pickCategory(cat) {
  showCategoryPicker.value = false;
  if (!canEdit(targetIdx.value)) return;
  const txn = local.value[targetIdx.value];
  txn.fields.categoryRef = cat.ref;
  txn.fields.categoryName = cat.name;
}

// 账户弹层信息架构对齐「我的银行卡」页（2026-11-22 负责人截图拍板）：
// 顶部「现金/余额」两个独立入口卡（virtual_cash/virtual_balance）→【信用卡|借记卡】tab 切换
// → 搜索框（行名/别名/尾号；搜索两种银行卡）→ 列表。不与银行卡混排、不做默认预选——
// 后端 matchByIdentity 仅在尾号/银行+卡类型唯一命中时预填，其余留给用户在对应分区里选。

const activeTab = ref('debit');
const accountSearch = ref('');
const accountSearchInput = ref(null);
const accountQuery = computed(() => accountSearch.value.trim().toLowerCase());
function clearAccountSearch() {
  accountSearch.value = '';
  accountSearchInput.value?.focus();
}
const bankCards = computed(() => (props.capture.choices.cards || []).filter(card => ['credit', 'debit'].includes(card.cardType)));
const quickEntries = computed(() => {
  const cards = props.capture.choices.cards || [];
  return [
    { tone: 'cash', icon: 'gold-coin-o', card: cards.find(c => c.cardType === 'virtual_cash') },
    { tone: 'balance', icon: 'balance-o', card: cards.find(c => c.cardType === 'virtual_balance') },
  ].filter(entry => entry.card);
});
const filteredCards = computed(() => {
  const keyword = accountQuery.value;
  return bankCards.value.filter(card => keyword
    ? [card.name, card.alias, card.tail].some(value => String(value ?? '').toLowerCase().includes(keyword))
    : card.cardType === activeTab.value);
});
function openAccountPicker() {
  targetIdx.value = current.value;
  const selected = bankCards.value.find(card => card.ref === targetTxn.value?.fields.accountRef);
  activeTab.value = selected?.cardType || (bankCards.value.some(card => card.cardType === 'debit') ? 'debit' : 'credit');
  accountSearch.value = '';
  showAccountPicker.value = true;
}
function pickAccount(card) {
  showAccountPicker.value = false;
  if (!canEdit(targetIdx.value)) return;
  const txn = local.value[targetIdx.value];
  txn.fields.accountRef = card.ref;
  txn.fields.accountName = card.name;
}
</script>

<style scoped>
.capture-card{margin-top:8px;padding:12px;border:1px solid var(--theme-border);border-radius:12px;background:var(--theme-bg-secondary)}
.capture-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.capture-head strong{font-size:13px}
.capture-guide{margin:0 0 10px;color:var(--theme-text-secondary);font-size:12px;line-height:1.5}
.capture-card :is(button,input,select):focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.capture-nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;margin-bottom:8px}
.capture-progress{margin:0;padding:3px 8px;border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-secondary);font-size:12px;line-height:1.5;font-variant-numeric:tabular-nums}
.capture-card .capture-dots{justify-content:flex-start;flex-wrap:wrap;margin:0}
.capture-card .capture-dots .dot{min-width:44px;min-height:44px}
@media(prefers-reduced-motion:reduce){.capture-card .swiper-track{transition:none}}
.capture-badge{font-size:10px;color:var(--theme-text-secondary)}
.capture-swiper{overflow:hidden;scroll-margin-block-start:10px}
.swiper-track{display:flex;transition:transform .25s ease;touch-action:pan-y}
.capture-txn{flex:0 0 100%;min-width:0;box-sizing:border-box;padding:10px 0}
.capture-txn:first-child{padding-top:0}
.txn-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.txn-head h3{margin:0;font-size:13px}
.txn-head h3:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.txn-head span{font-size:11px}
.txn-head span.ok{color:var(--van-success-color,#07c160)}
.txn-head span.lack{color:var(--theme-text-secondary)}
.field-row{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.field-row label{flex-shrink:0;width:48px;font-size:12px;color:var(--theme-text-secondary);text-align:right}
.field-row input,.field-row select{flex:1;min-width:0;min-height:34px;padding:4px 10px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:13px}
.field-row input:focus-visible,.field-row select:focus-visible,.fake-input:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:1px}
.fake-input{flex:1;min-width:0;min-height:34px;padding:4px 10px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer;display:flex;align-items:center}
.fake-input.empty{color:var(--theme-text-secondary)}
.fake-input:disabled{opacity:.5;cursor:default}
.dir-btns{display:flex;gap:6px;flex:1}
.dir-btns button{flex:1;min-height:34px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:13px;cursor:pointer}
.dir-btns button.on{background:var(--van-primary-color);color:#fff;border-color:var(--van-primary-color)}
.dir-btns button:disabled{opacity:.5;cursor:default}
.capture-dots{display:flex;justify-content:center;gap:8px;margin-top:8px}
.capture-dots .dot{min-width:28px;height:24px;padding:0 8px;border-radius:12px;border:1px solid var(--theme-border);background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:12px;cursor:pointer}
.capture-dots .dot.ready{border-color:var(--van-success-color,#07c160);color:var(--van-success-color,#07c160)}
.capture-dots .dot.on{background:var(--van-primary-color);border-color:var(--van-primary-color);color:#fff}
.confirm-btn{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;min-height:42px;border:0;border-radius:10px;background:var(--van-primary-color);color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer;margin-top:8px}
.confirm-btn:disabled{opacity:.5;cursor:default}
.jump-btn{background:var(--theme-bg-primary);color:var(--van-primary-color);border:1px solid var(--theme-border)}
.field-row input[aria-invalid="true"]{border-color:var(--van-danger-color)}
.amount-error{margin:0 0 8px 56px;color:var(--theme-danger-text);font-size:12px;line-height:1.5}
.category-sheet,.account-sheet{width:min(100%,640px);margin-inline:auto}
.category-sheet{max-height:calc(var(--embed-vh, 100vh) * .7);display:flex;flex-direction:column}
.category-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:12px 16px 16px;overflow-y:auto}
.category-item{min-height:40px;padding:8px 4px;border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:13px;cursor:pointer;text-align:center;box-sizing:border-box}
.category-item.on{border-color:var(--van-primary-color);background:var(--van-primary-color);color:#fff;font-weight:600}
.account-sheet{display:flex;flex-direction:column;height:min(410px,calc(var(--embed-vh, 100vh) * .74))}
.sheet-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--theme-border);font-size:14px}
.sheet-close{display:grid;place-items:center;min-width:44px;min-height:44px;border:0;border-radius:8px;background:transparent;color:var(--theme-text-secondary);font:inherit;cursor:pointer}
.sheet-close:focus-visible,.category-item:focus-visible,.tab:focus-visible,.account-row:focus-visible,.quick-entry:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.quick-accounts{display:flex;gap:10px;padding:12px 16px 0}
.quick-entry{flex:1;display:flex;align-items:center;gap:8px;padding:12px;border:1px solid var(--theme-border);border-radius:12px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.quick-entry>.van-icon:first-child{font-size:18px}
.quick-entry.cash>.van-icon:first-child{color:#f2704d}
.quick-entry.balance>.van-icon:first-child{color:#3a6ef5}
.quick-entry.on{border-color:var(--van-primary-color)}
.quick-entry .quick-check{margin-left:auto;color:var(--van-primary-color)}
.sheet-tabs{display:flex;gap:8px;padding:12px 16px 0}
.sheet-tabs .tab{flex:1;min-height:38px;border:0;border-radius:10px;background:var(--theme-bg-secondary);color:var(--theme-text-secondary);font:inherit;font-size:13px;cursor:pointer}
.sheet-tabs .tab.on{background:var(--van-primary-color);color:#fff}
.sheet-search{display:flex;align-items:center;gap:6px;margin:10px 16px 0;padding:0 12px;min-height:38px;border-radius:19px;background:var(--theme-bg-secondary)}
.sheet-search .van-icon{color:var(--theme-text-secondary)}
.sheet-search input{flex:1;min-width:0;border:0;background:transparent;font:inherit;font-size:13px;color:var(--theme-text-primary);outline:none}
.account-search input::-webkit-search-cancel-button{display:none}
.account-search{padding-right:4px;box-sizing:border-box}
.search-clear{flex:none;min-height:44px;padding:0 8px;border:0;border-radius:10px;background:transparent;color:var(--van-primary-color);font:inherit;font-size:12px;cursor:pointer}
.search-clear:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:-2px}
.sheet-search:focus-within{outline:2px solid var(--van-primary-color);outline-offset:1px}
.search-scope{margin:8px 16px 0;color:var(--theme-text-secondary);font-size:12px}
.sheet-body{flex:1;min-height:0;overflow-y:auto;padding:10px 16px 14px;display:grid;grid-template-columns:repeat(2,1fr);align-content:start;gap:8px}
.account-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer;box-sizing:border-box}
.account-row .row-main{flex:1;min-width:0;overflow-wrap:anywhere}
.row-main strong{display:block;font-weight:600;line-height:1.45}
.row-main small{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-top:4px;color:var(--theme-text-secondary);font-size:12px;font-weight:400}
.card-type{padding:1px 5px;border-radius:4px;background:var(--theme-bg-secondary)}
.account-row.on{border-color:var(--van-primary-color);color:var(--van-primary-color);font-weight:600}
.sheet-empty{grid-column:1/-1;padding:24px 0;text-align:center;font-size:12px;color:var(--theme-text-secondary)}
@media(max-width:600px){
  .field-row input,.field-row select,.fake-input,.dir-btns button,.category-item,.sheet-tabs .tab,.sheet-search{min-height:44px;box-sizing:border-box}
  .field-row input,.field-row select,.sheet-search input{font-size:16px}
  .sheet-head{padding-block:6px}
  .sheet-body{grid-template-columns:minmax(0,1fr)}
}
@media(max-height:420px){.account-sheet{overflow-y:auto}.sheet-body{min-height:64px}}
.spinning{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
</style>
