<template>
  <div class="page-finance">
    <div class="app-card finance-header">
      <div class="month-selector" @click="showMonthPicker = true">
        <span class="num-font">{{ currentYear }}</span>年<span class="num-font">{{ currentMonth }}</span>月
        <van-icon name="arrow-down" />
      </div>

      <van-row class="total-info">
        <van-col span="12" class="info-item">
          <div class="label">本月总支出：</div>
          <div class="amount total-expense num-font">
            {{ formatAmount(stats.expense) }}
          </div>
        </van-col>
        <van-col span="12" class="info-item">
          <div class="label">本月总收入：</div>
          <div class="amount total-income num-font">
            {{ formatAmount(stats.income) }}
          </div>
        </van-col>
      </van-row>

      <div class="header-footer">
        <div class="net-assets">
          <span class="label">结余：</span>
          <span class="val num-font">￥{{ formatAmount(stats.balance) }}</span>
        </div>
        <app-button plain size="small" type="primary" class="quick-add-btn" icon="plus"
          @click="$router.push('/finance/add')">
          记一笔
        </app-button>
      </div>
    </div>

    <div class="app-card menu-grid-wrapper">
      <div class="grid-section-title">财务把控中心</div>
      <app-grid :column-num="3" :border="false" clickable>
        <app-grid-item @click="goFunction('assets')">
          <template #icon><van-icon name="gem" class="grid-icon purple" /></template>
          <template #text><span class="grid-text">系统账户余额</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('flow')">
          <template #icon><van-icon name="orders-o" class="grid-icon blue" /></template>
          <template #text><span class="grid-text">流水明细</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('fixed-assets')">
          <template #icon><van-icon name="shop-o" class="grid-icon teal" /></template>
          <template #text><span class="grid-text">固定资产</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('credit')">
          <template #icon><van-icon name="credit-pay" class="grid-icon orange" /></template>
          <template #text><span class="grid-text">信用卡专项</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('bill-list')">
          <template #icon><van-icon name="todo-list-o" class="grid-icon red" /></template>
          <template #text><span class="grid-text">信用卡账单</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('repay-list')">
          <template #icon><van-icon name="paid" class="grid-icon green" /></template>
          <template #text><span class="grid-text">还款记录</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('assets-reg')">
          <template #icon><van-icon name="location-o" class="grid-icon teal" /></template>
          <template #text><span class="grid-text">资产结构登记</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('assets-list')">
          <template #icon><van-icon name="todo-list-o" class="grid-icon gray" /></template>
          <template #text><span class="grid-text">登记记录</span></template>
        </app-grid-item>
        <!-- <app-grid-item @click="goFunction('super-calc')" class="special-item">
          <template #icon
            ><van-icon name="points" class="grid-icon gold"
          /></template>
          <template #text><span class="grid-text">超级计算</span></template>
        </app-grid-item> -->
        <app-grid-item @click="goFunction('budget')">
          <template #icon><van-icon name="balance-list" class="grid-icon cyan" /></template>
          <template #text><span class="grid-text">预算表</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('recurring')">
          <template #icon><van-icon name="clock-o" class="grid-icon pink" /></template>
          <template #text><span class="grid-text">固定事件</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('report')">
          <template #icon><van-icon name="chart-trending-o" class="grid-icon blue" /></template>
          <template #text><span class="grid-text">报表</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('invest')">
          <template #icon><van-icon name="gold-coin-o" class="grid-icon gold" /></template>
          <template #text><span class="grid-text">理财投资</span></template>
        </app-grid-item>
        <app-grid-item @click="goFunction('data-manage')">
          <template #icon><van-icon name="notes-o" class="grid-icon gold" /></template>
          <template #text><span class="grid-text">数据管理</span></template>
        </app-grid-item>
        <!-- 2026-11-21：AI 站点总开关联动——ai_config.mode='disabled' 时隐藏入口；
             读取期间默认显示（避免闪烁），env 关闭部署不受影响（沿用既有 AI 页内降级态）。 -->
        <app-grid-item v-if="!aiEntryHidden" @click="$router.push('/ai')">
          <template #icon><van-icon name="chat-o" class="grid-icon blue" /></template>
          <template #text><span class="grid-text">AI财</span></template>
        </app-grid-item>
      </app-grid>
    </div>
    <app-popup v-model:show="showMonthPicker" position="bottom" round>
      <van-picker title="选择月份" v-model="selectedValues" :columns="pickerColumns" @confirm="onPickerConfirm"
        @cancel="showMonthPicker = false" />
    </app-popup>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { getAiCapabilities } from "@/utils/api/ai";
defineOptions({ name: 'Finance' })
import { useRouter } from "vue-router";
import { showToast, showFailToast } from '@/utils/toast';
import { getMonthStats } from "@/utils/api/account";

const router = useRouter();
const showMonthPicker = ref(false);

const now = new Date();
const currentYear = ref(now.getFullYear());
const currentMonth = ref(now.getMonth() + 1);
const selectedValues = ref([
  `${now.getFullYear()}年`,
  `${now.getMonth() + 1}月`,
]);

const stats = ref({ expense: 0, income: 0, balance: 0 });

const formatAmount = (val) => {
  if (val === null || val === undefined) return '0.00'
  const v = Number(val)
  const isNegative = v < 0
  const abs = Math.abs(v)
  let result
  if (abs >= 100000000) {
    const yi = abs / 100000000
    const intPart = Math.floor(yi)
    let decPart = Math.round((yi - intPart) * 1000)
    if (decPart >= 1000) decPart = 999
    result = intPart + '.' + String(decPart).padStart(3, '0') + '亿'
  } else if (abs >= 10000) {
    const wan = abs / 10000
    const intPart = Math.floor(wan)
    let decPart = Math.round((wan - intPart) * 1000)
    if (decPart >= 1000) decPart = 999
    result = intPart + '.' + String(decPart).padStart(3, '0') + '万'
  } else {
    const intPart = Math.floor(abs)
    let decPart = Math.round((abs - intPart) * 100)
    if (decPart >= 100) decPart = 99
    result = intPart + '.' + String(decPart).padStart(2, '0')
  }
  return (isNegative ? '-' : '') + result
};

const pickerColumns = computed(() => {
  const years = [];
  const startYear = 2020;
  const endYear = new Date().getFullYear() + 5;
  for (let i = startYear; i <= endYear; i++) {
    years.push({ text: `${i}年`, value: `${i}年` });
  }
  const months = Array.from({ length: 12 }, (_, i) => ({
    text: `${i + 1}月`,
    value: `${i + 1}月`,
  }));
  return [years, months];
});

const onPickerConfirm = ({ selectedOptions }) => {
  const yearText = selectedOptions[0].text;
  const monthText = selectedOptions[1].text;
  currentYear.value = parseInt(yearText);
  currentMonth.value = parseInt(monthText);
  selectedValues.value = [yearText, monthText];
  showMonthPicker.value = false;
  loadMonthStats();
};

const loadMonthStats = async () => {
  try {
    const res = await getMonthStats({
      year: currentYear.value,
      month: currentMonth.value,
    });

    if (res.data) {
      stats.value = {
        expense: res.data.expense || 0,
        income: res.data.income || 0,
        balance: res.data.balance || 0,
      };
    }
  } catch (e) {
    showFailToast("加载失败");
  }
};

const goFunction = (type) => {
  const routes = {
    flow: "/finance/flow",
    credit: "/credit-center",
    "bill-list": "/card/bill/list",
    "repay-list": "/card/repay/list",
    assets: "/finance/structure",
    "assets-reg": "/finance/assets/register",
    "assets-list": "/finance/assets/list",
    "fixed-assets": "/finance/fixed-asset",
    report: "/finance/report",
    "data-manage": "/finance/data",
    budget: "/finance/budget",
    recurring: "/finance/events",
    invest: "/finance/report/fund",
  };
  if (routes[type]) router.push(routes[type]);
};

// 2026-11-21：AI 站点总开关联动——全站关闭（ai_config.mode='disabled'）时隐藏本入口；
// 仅动态旗标触发，env.AI_MODE=disabled 部署沿用既有页内降级态不隐藏。
const aiEntryHidden = ref(false);
onMounted(async () => {
  try {
    const caps = await getAiCapabilities();
    aiEntryHidden.value = caps.siteMode === "disabled";
  } catch (_) { /* 读取失败按可见处理，AI 页内有既有降级态 */ }
});
onMounted(() => loadMonthStats());
</script>

<style scoped>
.page-finance {
  height: 100vh;
  padding: 8px 16px;
}

.finance-header {
  background: var(--theme-bg-secondary);
  padding: 20px;
  border-radius: 20px;
  margin-bottom: 16px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03);
}

.month-selector {
  font-size: 14px;
  color: var(--theme-text-secondary);
  margin-bottom: 15px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.info-item .label {
  font-size: 12px;
  color: var(--theme-text-tertiary);
  margin-bottom: 4px;
}

.info-item .amount {
  font-size: 24px;
  font-weight: bold;
}

/* 总收支金额：跟随收支颜色设置联动 */
.info-item .amount.total-expense {
  color: var(--money-expense);
}

.info-item .amount.total-income {
  color: var(--money-income);
}

.header-footer {
  margin-top: 18px;
  padding-top: 15px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.net-assets .label {
  font-size: 12px;
  color: var(--theme-text-tertiary);
}

.net-assets .val {
  font-size: 14px;
  color: var(--theme-text-primary);
  font-weight: 500;
}

.quick-add-btn {
  padding: 0 15px;
  height: 32px;
  border-radius: 8px;
}

.menu-grid-wrapper {
  background: var(--theme-bg-secondary);
  padding: 16px 8px;
  border-radius: 20px;
  margin-bottom: 16px;
}

.grid-section-title {
  font-size: 14px;
  font-weight: bold;
  padding-left: 10px;
  margin-bottom: 15px;
  color: var(--theme-text-primary);
}

.grid-icon {
  font-size: 26px;
  margin-bottom: 8px;
}

.grid-text {
  font-size: 13px;
  color: var(--theme-text-secondary);
}

.blue {
  color: var(--theme-primary);
}

.green {
  color: var(--van-green, #07c160);
}

.orange {
  color: var(--van-orange, #ff976a);
}

.red {
  color: var(--van-danger-color, #ee0a24);
}

.purple {
  color: #7232dd;
}

.cyan {
  color: #00bcd4;
}

.teal {
  color: #009688;
}

.pink {
  color: #e91e63;
}

.gold {
  color: #ffb300;
}

.gray {
  color: var(--theme-text-tertiary);
}

.special-item {
  background: var(--van-orange-bg);
  border-radius: 12px;
}

.text-income {
  color: var(--money-income);
}

.text-expense {
  color: var(--money-expense);
}
</style>
