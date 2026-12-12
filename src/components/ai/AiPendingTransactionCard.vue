<template>
  <section class="pending-transaction-card" aria-label="待补记账">
    <div class="batch-head">
      <div class="bh-main">
        <strong>{{ headTitle }}</strong>
        <span>{{ headNote }}</span>
      </div>
      <span class="bh-status" :class="{ done: !remainingItems.length }">{{ headingStatus }}</span>
    </div>
    <div v-if="task.items.length > 1" class="batch-progress" role="progressbar"
      :aria-valuenow="confirmedCount" aria-valuemin="0" :aria-valuemax="task.items.length"
      :aria-label="`已确认 ${confirmedCount}/${task.items.length} 笔`">
      <i :style="{ width: `${progressPercent}%` }" />
    </div>
    <p v-if="expired" class="notice">自动续接时间已过，确认原交易后可以继续补充。</p>
    <p v-else class="notice">保留已提供的信息，补齐缺项后再核对。</p>
    <div class="pending-swiper" @pointerdown="onPointerDown" @pointerup="onPointerUp" @pointercancel="resetPointer">
      <div class="swiper-track" :style="trackStyle">
        <div v-for="item in remainingItems" :key="item.index" class="pending-item">
          <div><strong>{{ item.fields.direction === 1 ? '收入' : '支出' }} {{ item.fields.amount == null ? '金额待补充' : `${formatAiMoney(item.fields.amount)} 元` }}</strong><span class="date">{{ item.fields.transDate }}</span></div>
          <p v-if="item.fields.remark" class="remark">{{ item.fields.remark }}</p>
          <p v-if="item.sourceText" class="remark">原话：{{ item.sourceText }}</p>
          <p class="missing">待补齐：{{ item.missingFields.join('、') }}</p>
          <p v-if="item.fields.amount == null" class="notice">{{ expired || needsConfirmation ? '请在聊天完整重述这笔交易和具体金额。' : '直接在聊天回复具体金额即可继续。' }}</p>
          <button v-else type="button" :disabled="disabled || unavailable" @click="resume(item)">{{ needsConfirmation ? '确认并继续这笔' : expired ? '继续补充这笔' : '补齐信息并核对' }}</button>
        </div>
      </div>
    </div>
    <div v-if="task.items.length > 1" class="pending-dots" role="tablist" aria-label="待确认笔次进度">
      <button v-for="(item, idx) in task.items" :key="item.index" type="button" class="dot"
        :class="dotClass(item.index)" :aria-label="`第 ${idx + 1} 笔，${dotLabel(item.index)}`"
        @click="jumpTo(item.index)">{{ idx + 1 }}</button>
    </div>
    <p v-if="unavailable" class="notice" role="status">待补状态暂时无法读取，请稍后重新打开聊天。</p>
    <p class="footnote">只核验本站数据；生成草稿后仍需你确认入账。</p>

    <!-- 核查卡以底部弹层承载：头部绑定当前笔次，弹层关闭仅隐藏不销毁（表单/核验状态保留） -->
    <van-popup :show="popupOpen" position="bottom" round teleport="body" closeable
      :close-on-click-overlay="false" class="resume-popup" @update:show="onPopupUpdate">
      <div class="popup-head">
        <strong>{{ popupTitle }}</strong>
        <span v-if="popupSummary">{{ popupSummary }}</span>
      </div>
      <div class="popup-body">
        <template v-if="financialOpen"><slot /></template>
        <p v-else-if="financialError" class="popup-state error" role="alert">{{ financialError }}</p>
        <p v-else class="popup-state" role="status">正在准备补齐…</p>
      </div>
    </van-popup>
  </section>
</template>

<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { formatAiMoney } from '@/utils/aiFinancialCheck';
const props = defineProps({ task: { type: Object, required: true }, completedIndices: { type: Array, default: () => [] },
  disabled: Boolean, unavailable: Boolean, financialOpen: Boolean, financialError: String });
const emit = defineEmits(['resume']);
const clock = ref(Date.now());
let active = true;
let timer;
const expired = computed(() => props.task.status === 'expired' || props.task.expiresAt <= clock.value);
const needsConfirmation = computed(() => props.task.status === 'awaiting_confirmation' || props.task.items.some(item => item.missingFields.includes('续接确认')));
const remainingItems = computed(() => props.task.items.filter(item => !props.completedIndices.includes(item.index)));
const confirmedCount = computed(() => props.task.items.length - remainingItems.value.length);
const progressPercent = computed(() => Math.round(confirmedCount.value / props.task.items.length * 100));
const headingStatus = computed(() => needsConfirmation ? '等待确认' : expired ? '需要重新核验' : '待补充');
const headTitle = computed(() => {
  const title = needsConfirmation.value ? '确认续接原交易' : '继续补充记账';
  return props.task.items.length > 1 ? `${title} · ${props.task.items.length} 笔` : title;
});
const headNote = computed(() => props.task.items.length > 1
  ? `已确认 ${confirmedCount.value}/${props.task.items.length} · 逐笔确认，确认后继续下一笔`
  : needsConfirmation.value ? '确认后在本卡内继续补齐并生成草稿' : '保留已提供的信息，补齐缺项后再核对');
const currentOriginalIndex = computed(() => remainingItems.value[current.value]?.index);
function isDone(index) { return props.completedIndices.includes(index); }
function dotClass(index) {
  return isDone(index) ? ['st-done'] : currentOriginalIndex.value === index ? ['st-wait', 'on'] : ['st-wait'];
}
function dotLabel(index) { return isDone(index) ? '已确认' : currentOriginalIndex.value === index ? '当前' : '待确认'; }
function jumpTo(index) {
  if (isDone(index)) return;
  const position = remainingItems.value.findIndex(item => item.index === index);
  if (position >= 0) current.value = position;
}

// 多笔单行滑动展示（与 AiDraftBatch 同形态）：一次看一笔，左右滑/点底部编号切换；
// closest() 交互元素判定 + 垂直位移判定避免竖向滚动误翻页。单笔不渲染滑动与进度。
const current = ref(0);
const trackStyle = computed(() => ({ transform: `translateX(-${current.value * 100}%)` }));
watch(() => remainingItems.value.length, length => {
  if (current.value >= length) current.value = Math.max(0, length - 1);
});
const SWIPE_THRESHOLD = 40;
let pointerStart = null;
function isInteractive(target) {
  return Boolean(target?.closest?.('button,a,input,select,textarea,label,summary,[role="button"]'));
}
function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) { pointerStart = null; return; }
  if (isInteractive(event.target)) { pointerStart = null; return; }
  pointerStart = { x: event.clientX, y: event.clientY };
}
function onPointerUp(event) {
  if (!pointerStart) { pointerStart = null; return; }
  const dx = event.clientX - pointerStart.x, dy = event.clientY - pointerStart.y;
  pointerStart = null;
  if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.2) return;
  if (dx < 0 && current.value < remainingItems.value.length - 1) current.value += 1;
  else if (dx > 0 && current.value > 0) current.value -= 1;
}
function resetPointer() { pointerStart = null; }

// 核查卡弹层：点击即乐观打开并绑定该笔；同一笔已激活时仅重新打开弹层，不重复请求续接。
const popupOpen = ref(false);
const activeResumeIndex = ref(null);
function resume(item) {
  if (props.disabled || props.unavailable || !active) return;
  if (props.financialOpen && activeResumeIndex.value === item.index) { popupOpen.value = true; return; }
  activeResumeIndex.value = item.index;
  popupOpen.value = true;
  emit('resume', item.index);
}
function onPopupUpdate(value) { if (!value) popupOpen.value = false; }
// 候选链路关闭（取消/全部完成）→ 收起弹层并解除笔次绑定；该笔生成草稿后 → 自动收起进入下一笔。
watch(() => props.financialOpen, value => {
  if (!value) { popupOpen.value = false; activeResumeIndex.value = null; }
});
watch(() => props.completedIndices, list => {
  if (activeResumeIndex.value == null) return;
  if (list.includes(activeResumeIndex.value)) { popupOpen.value = false; activeResumeIndex.value = null; }
});
const activeItem = computed(() => {
  const index = activeResumeIndex.value;
  return index == null ? null : props.task.items.find(item => item.index === index) || null;
});
const popupTitle = computed(() => {
  if (!activeItem.value || props.task.items.length === 1) return '补齐记账信息';
  const order = props.task.items.findIndex(item => item.index === activeItem.value.index) + 1;
  return `正在补第 ${order}/${props.task.items.length} 笔`;
});
const popupSummary = computed(() => {
  const item = activeItem.value;
  if (!item) return '';
  const amount = item.fields.amount == null ? '金额待补充' : `¥ ${formatAiMoney(item.fields.amount)}`;
  return `${item.fields.direction === 1 ? '收入' : '支出'} ${amount} · ${item.fields.transDate}`;
});
onMounted(() => { timer = setInterval(() => { clock.value = Date.now(); }, 15000); });
onBeforeUnmount(() => { active = false; clearInterval(timer); });
</script>

<style scoped>
.pending-transaction-card{margin-top:var(--ai-card-gap,6px);padding:var(--ai-card-padding,10px);border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-secondary);font-size:var(--ai-body-size,11px);line-height:1.55}
.batch-head{display:flex;justify-content:space-between;align-items:flex-end;gap:10px}
.pending-item>div{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.pending-item>div strong{font-size:15px;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.date,.footnote{color:var(--theme-text-secondary);font-size:var(--ai-label-size,10px)}
.bh-main{min-width:0}
.bh-main strong{font-size:var(--ai-title-size,13px)}
.bh-main span{display:block;font-size:var(--ai-label-size,10px);color:var(--theme-text-tertiary);margin-top:1px;line-height:1.5}
.bh-status{flex-shrink:0;padding:3px 7px;border-radius:6px;background:var(--theme-bg-tertiary);color:var(--theme-text-secondary);font-size:var(--ai-label-size,10px);white-space:nowrap}
.bh-status.done{background:rgba(7,193,96,.08);color:var(--theme-success-text,#0a7a45)}
.batch-progress{height:2px;margin-top:6px;border-radius:1px;background:var(--theme-bg-tertiary);overflow:hidden}
.batch-progress i{display:block;height:100%;border-radius:1px;background:var(--van-primary-color);transition:width .3s ease}
.notice,.missing,.remark,.footnote{margin:5px 0;overflow-wrap:anywhere}
.pending-item .remark{margin-top:3px;font-size:9px;color:var(--theme-text-tertiary)}
.pending-item .missing{margin-top:3px;font-size:9px;color:var(--theme-danger-text,#c0102a)}
.pending-swiper{overflow:hidden}
.swiper-track{display:flex;transition:transform .25s ease;touch-action:pan-y}
.pending-item{flex:0 0 100%;min-width:0;box-sizing:border-box;padding:8px 0}
.pending-item button{display:block;margin-left:auto;font:inherit;min-height:34px;padding:6px 14px;border:0;border-radius:7px;background:var(--van-primary-color);color:#fff;cursor:pointer}
.pending-item button:disabled{opacity:.5;cursor:default}
.pending-item button:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.pending-dots{display:flex;justify-content:center;gap:6px;margin-top:6px}
.pending-dots .dot{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 7px;border-radius:13px;border:1px solid var(--theme-border);background:var(--theme-bg-primary);color:var(--theme-text-secondary);font:inherit;font-size:var(--ai-label-size,10px);font-weight:600;line-height:1;font-variant-numeric:tabular-nums;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.pending-dots .dot.st-done{background:rgba(7,193,96,.08);border-color:rgba(7,193,96,.3);color:var(--theme-success-text,#0a7a45)}
.pending-dots .dot.on{background:var(--van-primary-color);border-color:var(--van-primary-color);color:#fff}
/* 底部弹层：头部绑定笔次信息，弹体内部滚动；核查卡视觉重置为贴合弹层的平铺表单 */
.resume-popup{max-height:86%;display:flex;flex-direction:column}
.popup-head{flex-shrink:0;display:flex;flex-direction:column;gap:2px;padding:14px 40px 10px 16px;border-bottom:1px solid var(--theme-border)}
.popup-head strong{font-size:var(--ai-title-size,13px);line-height:1.5}
.popup-head span{font-size:var(--ai-label-size,10px);color:var(--theme-text-secondary);line-height:1.5;font-variant-numeric:tabular-nums}
.popup-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 14px 16px}
.popup-body :deep(.financial-card){margin-top:0;padding:0;border:0;background:transparent}
.popup-state{margin:18px 0;text-align:center;color:var(--theme-text-secondary);font-size:var(--ai-body-size,11px)}
.popup-state.error{color:var(--van-danger-color)}
</style>
