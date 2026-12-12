<template>
  <section class="business-continuation-card" aria-label="预算分项选择">
    <div class="heading"><strong>{{ terminal ? '预算分项已结束' : '逐项准备预算' }}</strong><span>不自动提交</span></div>
    <p class="notice" role="status">{{ terminal ? '这组续接已取消、完成或过期，请重新提供分项。' : prepared ? '请先核对原预算草稿；确认结束后再选择下一项。' : '本轮只准备一张待核对草稿，请选择具体分项。' }}</p>
    <div v-if="!terminal" class="choice-strip" tabindex="0" aria-label="左右滑动选择预算分项">
      <div v-for="item in choices" :key="item.itemId" class="choice-item">
        <div class="item-heading"><strong>{{ item.fields.title }}</strong><span>{{ item.index + 1 }}</span></div>
        <p class="amount">{{ item.fields.budgetAmount == null ? '金额待补充' : `${item.fields.budgetAmount} 元` }}</p>
        <p class="metadata">{{ item.fields.cycle ? `${item.fields.cycle}周期` : '周期待补' }} · {{ item.fields.planDate || '日期待补' }}</p>
        <p v-if="item.missingFields.length" class="missing">待补：{{ item.missingFields.join('、') }}</p>
        <button type="button" :disabled="disabled || unavailable || (prepared && item.status !== 'prepared')"
          @click="select(item)">{{ item.status === 'prepared' ? '查看原草稿' : item.missingFields.length ? '补充这一项' : '准备这一项' }}<van-icon name="arrow" aria-hidden="true" /></button>
      </div>
    </div>
    <p v-if="unavailable" class="notice" role="status">状态尚未读取确认，选择已暂停；请重新打开聊天或读取状态。</p>
  </section>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { sanitizeAiBusinessContinuation, validateAiBusinessContinuationSelection } from '@/utils/aiBusinessContinuation';
const props = defineProps({ task: { type: Object, required: true }, conversationId: String, disabled: Boolean, unavailable: Boolean });
const emit = defineEmits(['select']);
const clock = ref(Date.now());
const task = computed(() => sanitizeAiBusinessContinuation(props.task, { conversationId: props.conversationId }));
const terminal = computed(() => ['cleared', 'completed', 'expired'].includes(task.value.status) || task.value.expiresAt <= clock.value);
const choices = computed(() => task.value.items.filter(item => ['remaining', 'needs_input', 'prepared'].includes(item.status)));
const prepared = computed(() => choices.value.some(item => item.status === 'prepared'));
let active = true, timer;
function select(item) {
  if (!active || props.disabled || props.unavailable || terminal.value || prepared.value && item.status !== 'prepared') return;
  emit('select', validateAiBusinessContinuationSelection({ taskId: task.value.taskId, revision: task.value.revision, itemId: item.itemId }));
}
onMounted(() => { timer = setInterval(() => { clock.value = Date.now(); }, 15000); });
onBeforeUnmount(() => { active = false; clearInterval(timer); });
</script>

<style scoped>
.business-continuation-card{margin-top:var(--ai-card-gap,6px);padding:var(--ai-card-padding,10px);border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-secondary);font-size:var(--ai-body-size,12px);line-height:1.5;min-width:0}
.heading,.item-heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.heading>span,.item-heading>span,.metadata,.notice{color:var(--theme-text-secondary);font-size:var(--ai-label-size,11px)}
.notice{margin:5px 0;overflow-wrap:anywhere}.choice-strip{display:flex;gap:8px;overflow-x:auto;overscroll-behavior-inline:contain;scroll-snap-type:x proximity;padding:3px 1px 5px}.choice-strip:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.choice-item{flex:0 0 180px;max-width:80vw;min-width:0;scroll-snap-align:start;padding:8px;border:1px solid var(--theme-border);border-radius:8px}.item-heading strong{overflow-wrap:anywhere}.amount{margin:5px 0;font-weight:600;font-variant-numeric:tabular-nums}.metadata,.missing{margin:4px 0;overflow-wrap:anywhere}.missing{font-size:var(--ai-label-size,11px)}
button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:34px;margin-top:6px;padding:6px 9px;border:0;border-radius:7px;background:var(--van-primary-color);color:#fff;font:inherit;cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
</style>
