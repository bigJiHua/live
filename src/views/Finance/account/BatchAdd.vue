<template>
  <div class="page-batch-add">
    <div class="ba-top">
      <div class="ba-date">
        <van-icon name="calendar-o" />
        <span>今日 · {{ todayLabel }}</span>
      </div>
      <div class="ba-top-count" :class="balanceValue < 0 ? 'neg' : 'pos'">
        余值 ¥{{ balanceText }}
      </div>
    </div>

    <div class="ba-columns">
      <section v-for="side in sides" :key="side.key" class="ba-side">
        <header class="ba-side-header">
          <span class="ba-accent" :style="{ background: side.color }"></span>
          <span class="ba-side-title">{{ side.title }}</span>
          <span class="ba-side-count">{{ side.rows.length }} 笔</span>
          <button class="ba-plus" :disabled="locked" @click="openAdd(side.isIncome)">
            <van-icon name="plus" :color="locked ? 'var(--theme-text-tertiary)' : side.color" />
          </button>
        </header>
        <div class="ba-total">合计 ¥{{ sideTotal(side.rows) }}</div>
        <div class="ba-list">
          <div
            v-for="row in side.rows"
            :key="row.id"
            class="ba-row"
            :class="{ submitted: row.submitted, error: row.error }"
            @click="openEdit(row, side.isIncome)"
          >
            <div class="ba-row-main">
              <div class="ba-amount">¥ {{ row.amount || '0.00' }}</div>
              <div class="ba-meta">
                {{ row.category?.name || '未选分类' }} · {{ accountLabel(row.account) || '未选账户' }}
              </div>
            </div>
            <van-icon v-if="row.submitted" name="success" class="ba-ok" />
            <div v-else class="ba-del" @click.stop="removeRow(side.rows, row)">
              <van-icon name="clear" />
            </div>
          </div>
          <div v-if="!side.rows.length" class="ba-empty">
            <div class="ba-empty-text">{{ side.isIncome ? '还没有收入笔数' : '还没有支出笔数' }}</div>
            <app-button
              v-if="!locked"
              type="primary"
              plain
              round
              size="small"
              icon="plus"
              @click="openAdd(side.isIncome)"
              >添加一笔</app-button
            >
            <div v-else class="ba-locked">{{ allDone ? '本次已完成' : '正在提交…' }}</div>
          </div>
        </div>
      </section>
    </div>

    <div class="ba-footer">
      <button v-if="allDone" class="ba-complete" @click="finish">
        全部完成 <van-icon name="success" />
      </button>
      <app-button
        v-else
        type="primary"
        round
        block
        size="large"
        :loading="submitting"
        :disabled="submitting || pendingCount === 0"
        @click="doSubmit"
      >
        {{ submitting ? '提交中' : pendingCount > 0 ? `提交 ${pendingCount} 笔` : '提交' }}
      </app-button>
      <div v-if="submittedCount > 0 && !allDone" class="ba-progress">
        {{ submitting ? '正在逐笔提交…' : `已提交 ${submittedCount} 笔 · 剩余 ${pendingCount} 笔` }}
      </div>
    </div>

    <app-popup
      v-model:show="showEditor"
      position="bottom"
      round
      teleport="body"
      :style="{ height: '80%' }"
      :close-on-click-overlay="false"
    >
      <div class="ba-sheet">
        <div class="ba-sheet-header">
          <span class="ba-sheet-title">{{ editorTitle }}</span>
          <div class="ba-sheet-close" @click="closeEditor"><van-icon name="cross" /></div>
        </div>
        <div class="ba-steps">
          <div
            v-for="(label, idx) in stepLabels"
            :key="label"
            class="ba-step"
            :class="{ active: editorStep === idx + 1, done: editorStep > idx + 1 }"
            @click="gotoStep(idx + 1)"
          >
            <span class="ba-step-num">{{ idx + 1 }}</span>
            <span class="ba-step-label">{{ label }}</span>
          </div>
        </div>

        <div v-if="editorStep === 1" class="ba-panel">
          <div class="ba-section-label">选择分类</div>
          <div v-if="!currentCategories.length" class="ba-panel-empty">暂无可用分类</div>
          <div v-else class="ba-cat-grid">
            <div
              v-for="cat in currentCategories"
              :key="cat.id"
              class="ba-cat"
              :class="{ active: draft?.category?.id === cat.id }"
              :style="catActiveStyle"
              @click="pickCategory(cat)"
            >
              {{ cat.name }}
            </div>
          </div>
        </div>

        <div v-else-if="editorStep === 2" class="ba-panel">
          <div class="ba-account-top">
            <div
              class="ba-account-tile"
              :class="{ active: draft?.account?.kind === 'cash' }"
              @click="pickAccount({ kind: 'cash' })"
            >
              <van-icon name="cash-back-record-o" class="cash" />
              <span>现金</span>
            </div>
            <div
              class="ba-account-tile"
              :class="{ active: draft?.account?.kind === 'balance' }"
              @click="pickAccount({ kind: 'balance' })"
            >
              <van-icon name="balance-o" class="balance" />
              <span>余额</span>
            </div>
          </div>

          <template v-if="realCards.length">
            <div class="ba-divider"><span>我的卡片</span></div>
            <div v-if="!editorIsIncome" class="ba-card-tabs">
              <div
                class="ba-card-tab"
                :class="{ active: cardTab === 'credit' }"
                @click="cardTab = 'credit'"
              >
                信用卡
              </div>
              <div
                class="ba-card-tab"
                :class="{ active: cardTab === 'debit' }"
                @click="cardTab = 'debit'"
              >
                借记卡
              </div>
            </div>
            <van-search
              v-model="accountSearch"
              class="ba-search"
              shape="round"
              placeholder="搜索银行卡名/尾号"
            />
            <div class="ba-cards">
              <div
                v-for="card in filteredCards"
                :key="card.id"
                class="ba-card"
                :class="{ active: draft?.account?.card?.id === card.id }"
                @click="pickAccount({ kind: 'card', card })"
              >
                <div class="ba-card-main">
                  <div class="ba-card-line">
                    <span class="ba-card-last4">{{ cardLast4(card) }}</span>
                    <span class="ba-card-type">{{ cardTypeText(card.card_type) }}</span>
                  </div>
                  <div class="ba-card-bank">{{ getBankName(card.bank_id) }}</div>
                </div>
                <van-icon v-if="draft?.account?.card?.id === card.id" name="success" class="ba-ok" />
              </div>
            </div>
            <div v-if="!filteredCards.length" class="ba-panel-empty">该类型暂无卡片</div>
          </template>
          <div v-else class="ba-panel-empty">暂无真实银行卡</div>
        </div>

        <div v-else class="ba-panel ba-amount-panel">
          <div class="ba-amount-meta">
            {{ draft?.category?.name || '未选分类' }} · {{ accountLabel(draft?.account) || '未选账户' }}
          </div>
          <div v-if="draftItems.length" class="ba-draft-list">
            <div
              v-for="(item, idx) in draftItems"
              :key="item.id"
              class="ba-draft-row"
              :class="{ editing: idx === editingDraftIndex }"
            >
              <span class="ba-draft-index">{{ idx + 1 }}</span>
              <span class="ba-draft-amount">¥ {{ item.amount }}</span>
              <span v-if="idx === editingDraftIndex" class="ba-draft-editing">编辑中</span>
              <div
                class="ba-edit"
                @touchstart.stop
                @click.stop="idx === editingDraftIndex ? commitDraftItem() : editDraftItem(idx)"
              >
                <van-icon :name="idx === editingDraftIndex ? 'success' : 'edit'" />
              </div>
            </div>
          </div>
          <div class="ba-section-label">金额（人民币）</div>
          <div class="ba-amount-box" @touchstart.stop @click.stop="showKeyboard = true">
            <span class="ba-yen">¥</span>
            <span class="ba-amount-value" :class="{ empty: !draft?.amount }">{{ draft?.amount || '0.00' }}</span>
            <van-icon name="arrow-down" class="ba-arrow" />
          </div>
          <div v-if="!editorTarget" class="ba-add-more">
            <button
              class="ba-add-more-btn"
              :disabled="!amountValid || (editingDraftIndex < 0 && draftItems.length >= MAX_DRAFT_ITEMS)"
              @touchstart.stop
              @click.stop="addAnotherAmount"
            >
              <van-icon :name="editingDraftIndex >= 0 ? 'success' : 'plus'" />
              <span>
                {{
                  editingDraftIndex >= 0
                    ? `保存第 ${editingDraftIndex + 1} 笔`
                    : draftItems.length >= MAX_DRAFT_ITEMS
                      ? `已达 ${MAX_DRAFT_ITEMS} 笔上限`
                      : `确认添加第 ${draftItems.length + 1} 笔`
                }}
              </span>
            </button>
          </div>
          <div v-if="!showKeyboard && editorError" class="ba-error">{{ editorError }}</div>
        </div>

        <div v-if="editorStep === 3 && !showKeyboard" class="ba-sheet-footer">
          <app-button
            type="primary"
            round
            block
            size="large"
            :disabled="!amountValid && draftItems.length === 0"
            @click="saveEditor"
            >完成</app-button
          >
        </div>
      </div>
    </app-popup>

    <van-number-keyboard
      v-if="draft"
      v-model="draft.amount"
      :show="showKeyboard"
      theme="custom"
      extra-key="."
      close-button-text="完成"
      :maxlength="12"
      teleport="body"
      :z-index="3000"
      @blur="showKeyboard = false"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue';
import { useRouter, onBeforeRouteLeave } from 'vue-router';
import { showConfirmDialog } from 'vant';
import { showToast } from '@/utils/toast';
import { apiErrorToast } from '@/utils/request/helpers';
import { categoryApi } from '@/utils/api/category';
import { getCardList } from '@/utils/api/card';
import { createDebitAccount, createCreditAccount } from '@/utils/api/account';
import { useFlowSyncStore } from '@/stores/flowSync';
import dayjs from 'dayjs';

defineOptions({ name: 'BatchAdd' });

const router = useRouter();
const flowSync = useFlowSyncStore();

const stepLabels = ['分类', '账户', '金额'];
const today = dayjs().format('YYYY-MM-DD');
const todayLabel = `${dayjs().month() + 1}月${dayjs().date()}日`;

const expenseRows = ref([]);
const incomeRows = ref([]);
const sides = computed(() => [
  { key: 'expense', title: '支出', color: 'var(--money-expense)', isIncome: false, rows: expenseRows.value },
  { key: 'income', title: '收入', color: 'var(--money-income)', isIncome: true, rows: incomeRows.value },
]);

const expenseCats = ref([]);
const incomeCats = ref([]);
const allCards = ref([]);
const banks = ref([]);

const submitting = ref(false);
const showEditor = ref(false);
const draft = ref(null);
const editorTarget = ref(null);
const editorIsIncome = ref(false);
const editorStep = ref(1);
const editorError = ref('');
const cardTab = ref('debit');
const accountSearch = ref('');
const showKeyboard = ref(false);
const draftItems = ref([]);
/** 正在编辑的追加笔下标（-1 = 未编辑，新输入按追加处理） */
const editingDraftIndex = ref(-1);
const MAX_DRAFT_ITEMS = 5;
let nextRowId = 1;

const locked = computed(() => submitting.value || allDone.value);
const pendingCount = computed(
  () => expenseRows.value.filter(r => !r.submitted).length + incomeRows.value.filter(r => !r.submitted).length
);
const submittedCount = computed(
  () => expenseRows.value.filter(r => r.submitted).length + incomeRows.value.filter(r => r.submitted).length
);
const allDone = computed(() => !submitting.value && submittedCount.value > 0 && pendingCount.value === 0);

const sumRows = rows => rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
const balanceValue = computed(() => sumRows(incomeRows.value) - sumRows(expenseRows.value));
const balanceText = computed(() => `${balanceValue.value < 0 ? '-' : ''}${Math.abs(balanceValue.value).toFixed(2)}`);

const currentCategories = computed(() => (editorIsIncome.value ? incomeCats.value : expenseCats.value));
const currentAccent = computed(() =>
  editorIsIncome.value ? 'var(--money-income)' : 'var(--money-expense)'
);
const catActiveStyle = computed(() => ({
  '--ba-accent': currentAccent.value,
}));
const editorTitle = computed(
  () => `${editorIsIncome.value ? '收入' : '支出'} · ${editorTarget.value ? '编辑' : '添加'}`
);

const realCards = computed(() =>
  allCards.value.filter(c => c.card_type !== 'virtual_cash' && c.card_type !== 'virtual_balance')
);
const filteredCards = computed(() => {
  const base = realCards.value.filter(c =>
    editorIsIncome.value ? c.card_type === 'debit' : c.card_type === cardTab.value
  );
  const key = accountSearch.value.trim().toLowerCase();
  if (!key) return base;
  return base.filter(c => {
    const text = `${getBankName(c.bank_id)} ${cardLast4(c)} ${cardTypeText(c.card_type)}`.toLowerCase();
    return text.includes(key);
  });
});
const amountValid = computed(() => {
  const n = Number(draft.value?.amount);
  return Number.isFinite(n) && n > 0;
});

onMounted(async () => {
  try {
    const [expense, income, cardRes, bankRes] = await Promise.all([
      categoryApi.list('expense').catch(() => []),
      categoryApi.list('income').catch(() => []),
      getCardList().catch(() => []),
      categoryApi.list('bank').catch(() => []),
    ]);
    // 批量页不处理转账：两侧都不展示「转账」分类，避免生成单边转账
    expenseCats.value = (expense.data || expense || []).filter(c => c.name !== '转账');
    incomeCats.value = (income.data || income || []).filter(c => c.name !== '转账');
    allCards.value = cardRes.data || cardRes || [];
    banks.value = bankRes.data || bankRes || [];
  } catch (e) {
    apiErrorToast(e, '加载分类/卡片失败');
  }
});

watch(showEditor, visible => {
  if (!visible) showKeyboard.value = false;
});
watch(editorStep, step => {
  if (showEditor.value && step === 3) setTimeout(() => { showKeyboard.value = true; }, 80);
  else showKeyboard.value = false;
});

const newRow = () => ({ id: nextRowId++, amount: '', category: null, account: null, submitted: false, error: false });

function openAdd(isIncome) {
  if (locked.value) return;
  draft.value = reactive(newRow());
  editorTarget.value = null;
  editorIsIncome.value = isIncome;
  editorStep.value = 1;
  editorError.value = '';
  cardTab.value = 'debit';
  accountSearch.value = '';
  draftItems.value = [];
  editingDraftIndex.value = -1;
  showEditor.value = true;
}

function openEdit(row, isIncome) {
  if (row.submitted || submitting.value) return;
  draft.value = reactive({
    id: row.id,
    amount: row.amount,
    category: row.category,
    account: row.account,
    submitted: false,
    error: false,
  });
  editorTarget.value = row;
  editorIsIncome.value = isIncome;
  editorStep.value = 3;
  editorError.value = '';
  cardTab.value = row.account?.card?.card_type === 'credit' ? 'credit' : 'debit';
  accountSearch.value = '';
  draftItems.value = [];
  editingDraftIndex.value = -1;
  showEditor.value = true;
}

function closeEditor() {
  showEditor.value = false;
  showKeyboard.value = false;
  accountSearch.value = '';
  editorStep.value = 1;
  editorError.value = '';
  draft.value = null;
  editorTarget.value = null;
  editingDraftIndex.value = -1;
}

function gotoStep(step) {
  if (step < editorStep.value) {
    editorStep.value = step;
    editorError.value = '';
  }
}

function pickCategory(cat) {
  if (!draft.value) return;
  draft.value.category = cat;
  draft.value.error = false;
  editorError.value = '';
  editorStep.value = 2;
}

function pickAccount(account) {
  if (!draft.value) return;
  draft.value.account = account;
  draft.value.error = false;
  editorError.value = '';
  editorStep.value = 3;
}

function addAmountRow() {
  // 统一分类/账户：金额加入弹窗内的序号列表，清空输入继续录下一笔
  const current = draft.value;
  if (!current || !current.category || !current.account) return false;
  const amount = Number(current.amount);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (editingDraftIndex.value >= 0 && editingDraftIndex.value < draftItems.value.length) {
    // 编辑中：原地回写，不新增、不影响其它笔
    draftItems.value[editingDraftIndex.value].amount = current.amount;
    editingDraftIndex.value = -1;
  } else {
    if (draftItems.value.length >= MAX_DRAFT_ITEMS) return false;
    draftItems.value.push({ id: nextRowId++, amount: current.amount });
  }
  current.amount = '';
  editorError.value = '';
  showKeyboard.value = true;
  return true;
}

function addAnotherAmount() {
  addAmountRow();
}

/** 已追加列表右侧「编辑」：切换前先保住输入框里未提交的金额，再进入该笔编辑。 */
function editDraftItem(index) {
  const item = draftItems.value[index];
  if (!item || !draft.value) return;
  const pending = Number(draft.value.amount) > 0;
  if (pending) {
    if (editingDraftIndex.value >= 0 && editingDraftIndex.value < draftItems.value.length) {
      // 正在编辑某笔：新值原地回写，避免切走即丢失
      draftItems.value[editingDraftIndex.value].amount = draft.value.amount;
    } else if (draftItems.value.length < MAX_DRAFT_ITEMS) {
      // 新输的一笔还没追加：先按追加落进列表，避免被覆盖
      draftItems.value.push({ id: nextRowId++, amount: draft.value.amount });
    } else {
      // 已满且无处存放：不切换，避免输入被静默丢弃
      showToast(`已达 ${MAX_DRAFT_ITEMS} 笔上限`);
      return;
    }
  }
  editingDraftIndex.value = index;
  draft.value.amount = draftItems.value[index].amount;
  editorError.value = '';
  showKeyboard.value = true;
}

/** 「✓」提交当前编辑：把输入框金额回写到该笔 */
function commitDraftItem() {
  addAmountRow();
}

function saveEditor() {
  const current = draft.value;
  if (!current) return;
  if (!current.category) {
    editorError.value = '请选择分类';
    editorStep.value = 1;
    return;
  }
  if (!current.account) {
    editorError.value = '请选择账户';
    editorStep.value = 2;
    return;
  }

  // 编辑已有行：单笔回写
  if (editorTarget.value) {
    if (!Number(current.amount) || Number(current.amount) <= 0) {
      editorError.value = '请输入金额';
      editorStep.value = 3;
      return;
    }
    Object.assign(editorTarget.value, {
      amount: current.amount,
      category: current.category,
      account: current.account,
      error: false,
    });
    closeEditor();
    return;
  }

  // 编辑中的追加笔先原地回写，避免「完成」后该笔丢失或重复
  if (
    editingDraftIndex.value >= 0 &&
    editingDraftIndex.value < draftItems.value.length &&
    Number(current.amount) > 0
  ) {
    draftItems.value[editingDraftIndex.value].amount = current.amount;
    current.amount = '';
  }
  editingDraftIndex.value = -1;

  const amounts = draftItems.value.map(item => item.amount);
  if (Number(current.amount) > 0) amounts.push(current.amount);
  if (!amounts.length) {
    editorError.value = '请输入金额';
    editorStep.value = 3;
    return;
  }

  const targetRows = editorIsIncome.value ? incomeRows.value : expenseRows.value;
  amounts.forEach(amount => {
    targetRows.push({
      id: nextRowId++,
      amount,
      category: current.category,
      account: current.account,
      submitted: false,
      error: false,
    });
  });
  closeEditor();
}

function removeRow(rows, row) {
  if (submitting.value) return;
  const index = rows.indexOf(row);
  if (index >= 0) rows.splice(index, 1);
}

function finish() {
  router.back();
}

const cardLast4 = card => card.last4_no || card.last4No || card.card_last4 || '****';
const getBankName = bankId => banks.value.find(b => b.id === bankId)?.name || '';
const cardTypeText = type =>
  ({ credit: '信用卡', debit: '借记卡', virtual_cash: '现金', virtual_balance: '余额' }[type] || type || '卡片');

function accountLabel(account) {
  if (!account) return '';
  if (account.kind === 'cash') return '现金';
  if (account.kind === 'balance') return '余额';
  const card = account.card;
  if (!card) return '';
  const bank = getBankName(card.bank_id);
  return bank ? `${bank} ${cardLast4(card)}` : `${cardTypeText(card.card_type)} ${cardLast4(card)}`;
}

function sideTotal(rows) {
  const total = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  return total.toFixed(2);
}

function toPayload(row, isIncome) {
  const account = row.account;
  if (!row.category || !account) return null;
  const amount = Number(row.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  let cardId = '';
  let payMethod = '';
  if (account.kind === 'cash') {
    cardId = 'xxxx';
    payMethod = '现金';
  } else if (account.kind === 'balance') {
    cardId = 'yyyy';
    payMethod = '余额';
  } else {
    cardId = account.card?.id || '';
    payMethod = cardTypeText(account.card?.card_type);
  }
  return {
    amount,
    currency: 'CNY',
    exchangeRate: 1,
    transDate: today,
    direction: isIncome ? 1 : 0,
    categoryId: row.category.id,
    payType: row.category.name,
    payMethod,
    cardId,
    remark: '',
  };
}

async function submitOne(payload) {
  const card = allCards.value.find(c => c.id === payload.cardId);
  return card?.card_type === 'credit' ? createCreditAccount(payload) : createDebitAccount(payload);
}

async function doSubmit() {
  if (submitting.value) return;
  const items = [];
  let invalid = false;
  const collect = (rows, isIncome) => {
    rows.forEach(row => {
      if (row.submitted) return;
      const payload = toPayload(row, isIncome);
      if (!payload) {
        row.error = true;
        invalid = true;
      } else {
        items.push({ row, payload });
      }
    });
  };
  collect(expenseRows.value, false);
  collect(incomeRows.value, true);

  if (invalid) {
    showToast('有未填完整的笔数，请点开修改');
    return;
  }
  if (!items.length) {
    showToast('请先添加一笔');
    return;
  }

  submitting.value = true;
  let success = 0;
  let failedRow = null;
  let failure = null;
  try {
    for (const item of items) {
      try {
        await submitOne(item.payload);
        item.row.submitted = true;
        item.row.error = false;
        success += 1;
      } catch (error) {
        item.row.error = true;
        failedRow = item.row;
        failure = error;
        break;
      }
    }
  } finally {
    submitting.value = false;
  }

  if (!failure) {
    flowSync.markListRefresh();
    return;
  }
  const prefix = success > 0 ? `已成功 ${success} 笔；` : '';
  apiErrorToast(failure, `${prefix}${failedRow?.category?.name || '下一笔'}提交失败`);
}

onBeforeRouteLeave(async () => {
  if (submitting.value || !pendingCount.value) return true;
  try {
    await showConfirmDialog({
      title: '已有数据',
      message: '确定返回吗？返回数据列表将丢失',
      confirmButtonText: '确定',
      cancelButtonText: '取消',
    });
    return true;
  } catch {
    return false;
  }
});
</script>

<style scoped>
.page-batch-add {
  height: calc(100vh - 90px);
  height: calc(100dvh - 90px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  background: var(--theme-bg-primary);
}
.ba-top {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 8px 12px;
}
.ba-date {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--theme-bg-secondary);
  color: var(--theme-text-primary);
  font-size: 13px;
  font-weight: 500;
}
.ba-date .van-icon {
  color: var(--theme-primary);
  font-size: 14px;
}
.ba-top-count {
  margin-left: auto;
  font-size: 12px;
  font-weight: 600;
  color: var(--theme-text-tertiary);
}
.ba-top-count.pos {
  color: var(--money-income);
}
.ba-top-count.neg {
  color: var(--money-expense);
}
.ba-columns {
  flex: 1;
  display: flex;
  gap: 8px;
  padding: 0 10px;
  min-height: 0;
  overflow: hidden;
}
.ba-side {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.ba-side-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px;
}
.ba-accent {
  width: 3px;
  height: 16px;
  border-radius: 2px;
}
.ba-side-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--theme-text-primary);
}
.ba-side-count {
  font-size: 11px;
  color: var(--theme-text-tertiary);
}
.ba-plus {
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--theme-bg-tertiary, var(--theme-bg-secondary));
  padding: 0;
}
.ba-plus:disabled {
  opacity: 0.45;
}
.ba-total {
  flex-shrink: 0;
  padding: 2px 2px 7px 9px;
  font-size: 11px;
  color: var(--theme-text-tertiary);
}
.ba-list {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding-bottom: 4px;
}
.ba-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-secondary);
}
.ba-row.error {
  border-color: var(--theme-danger, #ee0a24);
}
.ba-row.submitted {
  opacity: 0.75;
}
.ba-row-main {
  flex: 1;
  min-width: 0;
}
.ba-amount {
  font-size: 17px;
  font-weight: 700;
  color: var(--theme-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ba-row.submitted .ba-amount {
  color: var(--theme-text-secondary);
}
.ba-meta {
  margin-top: 2px;
  font-size: 11px;
  color: var(--theme-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ba-del,
.ba-edit {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--theme-text-tertiary);
}
.ba-ok {
  color: var(--theme-success, #07c160);
  font-size: 15px;
}
.ba-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 96px;
  padding: 16px 8px;
  border-radius: 10px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-secondary);
}
.ba-empty-text,
.ba-locked {
  font-size: 12px;
  color: var(--theme-text-tertiary);
}
.ba-footer {
  flex-shrink: 0;
  padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
}
.ba-complete {
  width: 100%;
  height: 50px;
  border: 0;
  border-radius: 25px;
  background: #3f7d5a;
  color: #fff;
  font-size: 16px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.ba-progress {
  padding-top: 5px;
  text-align: center;
  font-size: 10px;
  color: var(--theme-text-tertiary);
}
.ba-sheet {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--theme-bg-primary);
}
.ba-sheet-header {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--theme-border);
}
.ba-sheet-title {
  flex: 1;
  font-size: 16px;
  font-weight: 600;
  color: var(--theme-text-primary);
}
.ba-sheet-close {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--theme-text-tertiary);
}
.ba-steps {
  display: flex;
  justify-content: space-between;
  padding: 8px 20px;
}
.ba-step {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  color: var(--theme-text-tertiary);
  font-size: 11px;
}
.ba-step-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--theme-bg-tertiary, var(--theme-bg-secondary));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
}
.ba-step.active .ba-step-num {
  background: var(--ba-accent, var(--theme-primary));
  color: #fff;
}
.ba-step.done .ba-step-num {
  background: color-mix(in srgb, var(--ba-accent, var(--theme-primary)) 15%, transparent);
  color: var(--ba-accent, var(--theme-primary));
}
.ba-step.active,
.ba-step.done {
  color: var(--ba-accent, var(--theme-primary));
}
.ba-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 16px 12px;
}
.ba-section-label {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--theme-text-secondary);
}
.ba-panel-empty {
  padding: 20px 0;
  text-align: center;
  font-size: 13px;
  color: var(--theme-text-tertiary);
}
.ba-cat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.ba-cat {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  border-radius: 8px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-tertiary, var(--theme-bg-secondary));
  color: var(--theme-text-primary);
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ba-cat.active {
  border-color: var(--ba-accent, var(--theme-primary));
  color: var(--ba-accent, var(--theme-primary));
  background: color-mix(in srgb, var(--ba-accent, var(--theme-primary)) 12%, transparent);
  font-weight: 600;
}
.ba-account-top {
  display: flex;
  gap: 10px;
}
.ba-account-tile {
  flex: 1;
  min-height: 72px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border-radius: 10px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-secondary);
  font-size: 13px;
  font-weight: 600;
  color: var(--theme-text-primary);
}
.ba-account-tile .van-icon {
  font-size: 20px;
}
.ba-account-tile .cash {
  color: #ff976a;
}
.ba-account-tile .balance {
  color: #1989fa;
}
.ba-account-tile.active {
  border-color: var(--theme-primary);
  background: color-mix(in srgb, var(--theme-primary) 10%, transparent);
}
.ba-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0;
  color: var(--theme-text-tertiary);
  font-size: 11px;
}
.ba-divider::before,
.ba-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--theme-border);
}
.ba-card-tabs {
  display: flex;
  gap: 8px;
}
.ba-card-tab {
  flex: 1;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--theme-bg-tertiary, var(--theme-bg-secondary));
  color: var(--theme-text-secondary);
  font-size: 13px;
}
.ba-card-tab.active {
  background: var(--theme-primary);
  color: #fff;
  font-weight: 600;
}
.ba-search {
  padding: 4px 0;
  background: transparent;
}
.ba-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.ba-card {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 48px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-secondary);
}
.ba-card.active {
  border-color: var(--theme-primary);
  background: color-mix(in srgb, var(--theme-primary) 8%, transparent);
}
.ba-card-main {
  flex: 1;
  min-width: 0;
}
.ba-card-line {
  display: flex;
  align-items: center;
  gap: 4px;
}
.ba-card-last4 {
  font-size: 14px;
  font-weight: 700;
  color: var(--theme-text-primary);
}
.ba-card-type {
  font-size: 12px;
  color: var(--theme-text-tertiary);
}
.ba-card-bank {
  margin-top: 2px;
  font-size: 12px;
  color: var(--theme-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ba-amount-panel {
  display: flex;
  flex-direction: column;
}
.ba-amount-meta {
  padding-top: 8px;
  font-size: 12px;
  color: var(--theme-text-secondary);
}
.ba-amount-box {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding: 14px;
  border-radius: 10px;
  background: var(--theme-bg-tertiary, var(--theme-bg-secondary));
}
.ba-yen {
  font-size: 18px;
  color: var(--theme-text-tertiary);
}
.ba-amount-value {
  flex: 1;
  font-size: 32px;
  font-weight: 700;
  color: var(--theme-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ba-amount-value.empty {
  color: var(--theme-text-tertiary);
}
.ba-arrow {
  font-size: 12px;
  color: var(--theme-text-tertiary);
}
.ba-add-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 10px;
}
.ba-draft-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0 10px;
}
.ba-draft-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-border);
  background: var(--theme-bg-secondary);
}
.ba-draft-index {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--theme-primary) 12%, transparent);
  color: var(--theme-primary);
  font-size: 11px;
  font-weight: 600;
}
.ba-draft-amount {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  color: var(--theme-text-primary);
}
.ba-draft-row.editing {
  border-color: var(--theme-primary);
}
.ba-draft-editing {
  font-size: 11px;
  color: var(--theme-primary);
}
.ba-add-more-btn {
  height: 42px;
  border: 1px solid color-mix(in srgb, var(--theme-primary) 45%, transparent);
  border-radius: 21px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 22px;
  background: color-mix(in srgb, var(--theme-primary) 12%, transparent);
  color: var(--theme-primary);
  font-size: 14px;
}
.ba-add-more-btn:disabled {
  opacity: 0.4;
}
.ba-add-more-text {
  font-size: 11px;
  color: var(--theme-text-tertiary);
}
.ba-error {
  margin-top: 8px;
  font-size: 12px;
  color: var(--theme-danger, #ee0a24);
}
.ba-sheet-footer {
  padding: 8px 16px 12px;
}
</style>
