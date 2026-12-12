<template>
  <div class="page-card-logs">
    <div class="log-filters">
      <div class="card-select" @click="showCardPicker = true">
        <span class="card-select-text">{{ selectedCardLabel }}</span>
        <van-icon name="arrow-down" class="card-select-icon" />
      </div>
      <van-field
        v-model="keyword"
        class="search-input"
        left-icon="search"
        placeholder="搜索卡片/操作/字段"
        clearable
        :border="false"
        @update:model-value="onKeywordInput"
        @keyup.enter="onSearch"
      />
    </div>

    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <van-list
        v-model:loading="loading"
        :finished="finished"
        finished-text="没有更多了"
        :immediate-check="false"
        @load="loadMore"
      >
        <van-empty v-if="!list.length && !loading" description="暂无操作日志" />
        <div v-for="item in list" :key="item.id" class="log-card">
          <div class="log-head">
            <span class="log-type">{{ item.operateType }}</span>
            <span class="log-time">{{ formatTime(item.operateTime) }}</span>
          </div>
          <div class="log-card-name" v-if="!selectedCardId && (item.cardAlias || item.cardLast4)">
            {{ item.cardAlias || '卡片' }}<template v-if="item.cardLast4"> · 尾号 {{ item.cardLast4 }}</template>
          </div>
          <div class="log-changes" v-if="item.changes && item.changes.length">
            <div v-for="(change, index) in item.changes" :key="index" class="change-line">
              <span class="change-field">{{ change.label }}</span>
              <span class="change-value">
                <span class="change-old">{{ displayValue(change.old) }}</span>
                <van-icon name="arrow" class="change-arrow" />
                <span class="change-new">{{ displayValue(change.new) }}</span>
              </span>
            </div>
          </div>
        </div>
      </van-list>
    </van-pull-refresh>

    <van-popup v-model:show="showCardPicker" position="bottom" round>
      <div class="card-picker">
        <div class="picker-header">
          <span class="picker-title">选择卡片</span>
          <van-icon name="cross" class="picker-close" @click="showCardPicker = false" />
        </div>
        <div class="picker-list">
          <div class="picker-item" :class="{ active: !selectedCardId }" @click="selectCard('')">
            <span class="picker-name">全部卡片</span>
            <van-icon v-if="!selectedCardId" name="success" class="picker-check" />
          </div>
          <div
            v-for="card in sortedCardOptions"
            :key="card.id"
            class="picker-item"
            :class="{ active: selectedCardId === card.id }"
            @click="selectCard(card.id)"
          >
            <div class="picker-main">
              <span class="picker-name">{{ formatCardLabel(card) }}</span>
            </div>
            <van-icon v-if="selectedCardId === card.id" name="success" class="picker-check" />
          </div>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getCardLogs, getCardList } from '@/utils/api/card'

const route = useRoute()
const router = useRouter()

const pageSize = 30
const selectedCardId = ref(String(route.query.cardId || ''))
const cardOptions = ref([])
const showCardPicker = ref(false)
const keyword = ref('')
const list = ref([])
const page = ref(1)
const loading = ref(false)
const finished = ref(false)
const refreshing = ref(false)

const formatCardLabel = (card) => {
  const bank = card?.bank_name || '未知银行'
  const tail = card?.last4_no ? ` 尾号 ${card.last4_no}` : ''
  return `${bank}${tail}`
}

// 选择列表按银行拼音 A→Z 排序，同银行归到一组；组内按尾号升序
const sortedCardOptions = computed(() => [...cardOptions.value].sort((a, b) => {
  const bankCompare = String(a.bank_name || '未知银行').localeCompare(String(b.bank_name || '未知银行'), 'zh-CN')
  if (bankCompare !== 0) return bankCompare
  return String(a.last4_no || '').localeCompare(String(b.last4_no || ''))
}))

const selectedCard = computed(() => cardOptions.value.find((card) => card.id === selectedCardId.value))
const selectedCardLabel = computed(() => {
  if (!selectedCardId.value) return '全部卡片'
  const card = selectedCard.value
  return card ? formatCardLabel(card) : '当前卡片'
})

const formatTime = (value) => {
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) return value || ''
  const d = new Date(ms)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

const displayValue = (value) => {
  if (value === '' || value === null || value === undefined) return '未设置'
  return String(value)
}

const loadData = async (reset = false) => {
  if (reset) {
    page.value = 1
    finished.value = false
    list.value = []
  }
  loading.value = true
  try {
    const res = await getCardLogs({
      cardId: selectedCardId.value || undefined,
      keyword: keyword.value.trim() || undefined,
      page: page.value,
      pageSize
    })
    const data = res.data || {}
    const rows = data.list || []
    list.value = reset ? rows : list.value.concat(rows)
    const total = Number(data.total) || 0
    finished.value = list.value.length >= total || rows.length < pageSize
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

let keywordTimer = null
const onKeywordInput = () => {
  clearTimeout(keywordTimer)
  keywordTimer = setTimeout(() => loadData(true), 300)
}
const onSearch = () => {
  clearTimeout(keywordTimer)
  loadData(true)
}

const selectCard = (id) => {
  selectedCardId.value = id || ''
  showCardPicker.value = false
  const query = { ...route.query }
  if (selectedCardId.value) {
    query.cardId = selectedCardId.value
  } else {
    delete query.cardId
  }
  router.replace({ path: '/card/logs', query })
  loadData(true)
}

const loadCardOptions = async () => {
  try {
    const res = await getCardList({ includeInactive: 1 })
    cardOptions.value = Array.isArray(res.data) ? res.data : []
  } catch (error) {
    cardOptions.value = []
  }
}

onMounted(() => {
  loadCardOptions()
  loadData(true)
})
</script>

<style scoped>
.page-card-logs {
  min-height: 100vh;
  background: var(--theme-bg-primary);
  padding-bottom: 30px;
}

.log-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px 2px;
}
.card-select {
  flex-shrink: 0;
  max-width: 45%;
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  background: var(--theme-bg-secondary);
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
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
  flex-shrink: 0;
}
.search-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 8px;
  border-radius: 8px;
  background: var(--theme-bg-secondary);
  display: flex;
  align-items: center;
}
.search-input :deep(.van-cell) {
  padding: 0;
  background: transparent;
}
.search-input :deep(.van-field__left-icon) {
  margin-right: 4px;
}
.search-input :deep(.van-field__control) {
  font-size: 13px;
}

.log-card {
  margin: 10px 16px 0;
  padding: 12px;
  border-radius: 10px;
  background: var(--theme-bg-secondary);
}
.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.log-type {
  font-size: 13px;
  font-weight: 500;
  color: var(--theme-text-primary);
}
.log-time {
  font-size: 11px;
  color: var(--theme-text-tertiary);
}
.log-card-name {
  margin-top: 4px;
  font-size: 12px;
  color: var(--theme-text-secondary);
}
.log-changes {
  margin-top: 8px;
  border-top: 1px solid var(--theme-border);
  padding-top: 6px;
}
.change-line {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
}
.change-field {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--theme-text-secondary);
}
.change-value {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  justify-content: flex-end;
  font-size: 12px;
  text-align: right;
  word-break: break-all;
}
.change-old {
  color: var(--theme-text-secondary);
  text-decoration: line-through;
}
.change-arrow {
  font-size: 10px;
  color: var(--theme-text-tertiary);
}
.change-new {
  color: var(--theme-text-primary);
  font-weight: 500;
}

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
.picker-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.picker-name {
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
</style>
