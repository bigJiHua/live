<template>
  <div class="page-deleted-card-flows">
    <div class="page-content">
      <div class="list-header">
        <span class="list-title">已删卡流水明细</span>
        <app-tag plain size="small" v-if="total">{{ total }} 条</app-tag>
      </div>

      <div class="card-select" @click="showCardPicker = true">
        <span class="card-select-text">{{ selectedCardLabel }}</span>
        <van-icon name="arrow-down" class="card-select-icon" />
      </div>

      <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
        <van-list
          v-model:loading="loading"
          :finished="finished"
          finished-text="没有更多了"
          :immediate-check="false"
          @load="loadMore"
        >
          <van-empty v-if="!loading && !flowList.length" :description="emptyText" />

          <div v-for="item in flowList" :key="item.id" class="flow-item">
            <div class="flow-main">
              <div class="flow-title">
                {{ item.category_name || item.pay_type || '未知分类' }}
              </div>
              <div class="flow-desc">
                {{ item.trans_date }}<template v-if="item.remark"> · {{ item.remark }}</template>
              </div>
            </div>
            <div class="flow-amount" :class="item.direction === 1 ? 'text-income' : 'text-expense'">
              {{ item.direction === 1 ? '+' : '-' }}{{ formatMoney(item.amount) }}
              <span class="flow-currency" v-if="item.currency && item.currency !== 'CNY'">{{ item.currency }}</span>
            </div>
          </div>
        </van-list>
      </van-pull-refresh>
    </div>

    <van-popup v-model:show="showCardPicker" position="bottom" round>
      <div class="card-picker">
        <div class="picker-header">
          <span class="picker-title">选择已删卡片</span>
          <van-icon name="cross" class="picker-close" @click="showCardPicker = false" />
        </div>
        <div class="picker-list">
          <div
            v-for="card in deletedCards"
            :key="card.id"
            class="picker-item"
            :class="{ active: selectedCardId === card.id }"
            @click="selectCard(card.id)"
          >
            <span class="picker-name">{{ formatCardLabel(card) }}</span>
            <span class="picker-count" v-if="Number(card.flow_count)">{{ card.flow_count }} 条</span>
            <van-icon v-if="selectedCardId === card.id" name="success" class="picker-check" />
          </div>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { getDeletedCards, getDeletedCardFlows } from '@/utils/api/card'
import { formatMoney } from '@/utils/money'

const pageSize = 30
const deletedCards = ref([])
const selectedCardId = ref('')
const showCardPicker = ref(false)
const flowList = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const finished = ref(false)
const refreshing = ref(false)

const formatCardLabel = (card) => {
  const bank = card?.bank_name || ''
  const alias = card?.alias || ''
  const base = bank || alias || '未知银行'
  const extra = bank && alias ? ` · ${alias}` : ''
  const tail = card?.last4_no ? ` 尾号 ${card.last4_no}` : ''
  return `${base}${tail}${extra}`
}

const selectedCardLabel = computed(() => {
  if (!selectedCardId.value) return '请选择已删卡片'
  const card = deletedCards.value.find((c) => c.id === selectedCardId.value)
  return card ? formatCardLabel(card) : '已删卡片'
})

const emptyText = computed(() => {
  if (!deletedCards.value.length) return '暂无已删卡片'
  if (!selectedCardId.value) return '请选择已删卡片查看流水'
  return '该卡片暂无流水记录'
})

const loadData = async (reset = false) => {
  if (!selectedCardId.value) return
  if (reset) {
    page.value = 1
    finished.value = false
    flowList.value = []
  }
  loading.value = true
  try {
    const res = await getDeletedCardFlows(selectedCardId.value, { page: page.value, pageSize })
    const data = res.data || {}
    const rows = data.list || []
    flowList.value = reset ? rows : flowList.value.concat(rows)
    total.value = Number(data.total) || 0
    finished.value = flowList.value.length >= total.value || rows.length < pageSize
    if (!finished.value) page.value += 1
  } catch (error) {
    finished.value = true
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

const loadMore = () => loadData(false)
const onRefresh = () => loadData(true)

const selectCard = (id) => {
  selectedCardId.value = id
  showCardPicker.value = false
  loadData(true)
}

const loadCards = async () => {
  try {
    const res = await getDeletedCards()
    deletedCards.value = Array.isArray(res.data) ? res.data : []
    // 默认选中第一张有流水的卡，避免打开即空态
    const first = deletedCards.value.find((card) => Number(card.flow_count) > 0) || deletedCards.value[0]
    if (first) {
      selectedCardId.value = first.id
      loadData(true)
    }
  } catch (error) {
    deletedCards.value = []
  }
}

onMounted(loadCards)
</script>

<style scoped>
.page-deleted-card-flows {
  min-height: 100vh;
  background: var(--theme-bg-primary);
  padding-bottom: 30px;
}
.page-content {
  padding: 12px 16px 0;
}
.list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.list-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--theme-text-primary);
}

.card-select {
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--theme-bg-secondary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  cursor: pointer;
  margin-bottom: 8px;
}
.card-select-text {
  font-size: 13px;
  color: var(--theme-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card-select-icon {
  font-size: 10px;
  color: var(--theme-text-tertiary);
}

.flow-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  padding: 12px;
  border-radius: 10px;
  background: var(--theme-bg-secondary);
}
.flow-main {
  min-width: 0;
  flex: 1;
}
.flow-title {
  font-size: 14px;
  color: var(--theme-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.flow-desc {
  margin-top: 3px;
  font-size: 11px;
  color: var(--theme-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.flow-amount {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 600;
}
.flow-currency {
  font-size: 10px;
  font-weight: 400;
  margin-left: 2px;
}
.text-expense { color: var(--money-expense); }
.text-income { color: var(--money-income); }

.card-picker {
  display: flex;
  flex-direction: column;
  max-height: 70vh;
}
.picker-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 10px;
}
.picker-title {
  font-size: 15px;
  font-weight: 500;
  color: var(--theme-text-primary);
}
.picker-close {
  font-size: 16px;
  color: var(--theme-text-tertiary);
  cursor: pointer;
}
.picker-list {
  overflow-y: auto;
  padding: 0 16px 16px;
}
.picker-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 12px;
  border-radius: 8px;
  border: 1px solid var(--theme-border);
  margin-bottom: 8px;
  cursor: pointer;
}
.picker-item.active {
  border-color: var(--theme-primary);
}
.picker-name {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: var(--theme-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.picker-check {
  flex-shrink: 0;
  color: var(--theme-primary);
}
.picker-count {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--theme-text-tertiary);
}
</style>
