<template>
  <section class="process-area" :class="{ 'process-active': active }" aria-label="AI 处理过程">
    <button type="button" class="process-head" :aria-expanded="open" :aria-label="open ? '收起处理过程' : '展开处理过程'" @click="toggle">
      <van-icon :name="headIcon" class="process-icon" />
      <span class="process-title" :class="{ shimmer: titleActive }">{{ title }}</span>
      <span v-if="subtitle" class="process-sub">{{ subtitle }}</span>
      <span v-if="duration" class="process-duration">{{ duration }}s</span>
      <!-- 2026-12-12（负责人拍板）：展开区的步骤流（AI 处理原话/核验授权/…）取消显示；
           activities 数据仍保留（标题阶段轮播/联网搜索判断/总耗时依赖），只剩思考内容可展开 -->
      <van-icon v-if="showThinking" :name="open ? 'arrow-up' : 'arrow-down'" class="process-chev" />
    </button>
    <div v-if="open && showThinking" class="process-body">
      <template v-if="showThinking">
        <p v-if="thinkingProvisional" class="process-note">{{ item.pending ? '思考内容正在生成，尚未最终核验。' : '中断前的思考内容，尚未最终核验。' }}</p>
        <div v-if="thinkingText" ref="thinkingTextRef" class="thinking-md markdown-body" @scroll="onThinkingScroll" v-html="thinkingHtml"></div>
        <p v-else class="process-note" role="status">{{ thinkingNotice }}</p>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { renderAiMarkdown } from '@/utils/aiMarkdown';

const props = defineProps({
  item: { type: Object, required: true },
  activityClock: { type: Number, default: () => Date.now() },
});
const emit = defineEmits(['toggleActivities']);

const open = ref(props.item.activitiesOpen === true);
let touched = false;
watch(() => props.item.requestId || props.item.id, () => {
  touched = false;
  open.value = props.item.activitiesOpen === true;
  thinkingFollowing = true; thinkingLastTop = 0;
});
watch(() => props.item.activitiesOpen, value => { open.value = value === true; });
function toggle() {
  touched = true;
  open.value = !open.value;
  emit('toggleActivities', props.item);
}

const thinkingState = computed(() => props.item.thinkingState || null);
const thinkingText = computed(() => props.item.thinkingLive || props.item.thinking || '');
const thinkingProvisional = computed(() => Boolean(props.item.thinkingLive));
// 思考是模型输出=不可信数据：与正文同一条 marked→sanitizeHtml 管道（utils/aiMarkdown 铁律）。
const thinkingHtml = computed(() => renderAiMarkdown(thinkingText.value));
const thinkingActive = computed(() => props.item.pending === true && ['started', 'working'].includes(thinkingState.value?.state));
const showThinking = computed(() => Boolean(thinkingText.value || thinkingState.value?.observedAny === true || thinkingState.value?.observed === true || props.item.pending && thinkingState.value));
const thinkingNotice = computed(() => thinkingState.value?.state === 'interrupted' ? '本轮思考已中断，请查看请求状态。'
  : thinkingActive.value ? '正在整理思路，完成后继续处理回复。'
    : props.item.pending ? '本轮思考已结束，正在继续处理结果。' : '本轮处理已完成。');

const thinkingTextRef = ref(null);
let thinkingFollowing = true, thinkingLastTop = 0;
watch(thinkingText, () => {
  const node = thinkingTextRef.value;
  if (!props.item.thinkingLive || !thinkingFollowing || node && node.scrollHeight - node.scrollTop - node.clientHeight > 24) return;
  const owner = props.item.requestId || props.item.id;
  nextTick(() => {
    if (!props.item.thinkingLive || !thinkingFollowing || owner !== (props.item.requestId || props.item.id)) return;
    const text = thinkingTextRef.value;
    if (text) { text.scrollTop = text.scrollHeight; thinkingLastTop = text.scrollTop; }
  });
});
function onThinkingScroll(event) {
  const node = event.target;
  if (node.scrollTop < thinkingLastTop - 3) thinkingFollowing = false;
  else if (node.scrollTop > thinkingLastTop + 3) thinkingFollowing = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
  thinkingLastTop = node.scrollTop;
}

const activitiesDone = computed(() => Boolean(props.item.activities?.length && props.item.activities.every(act => act.done)));
const active = computed(() => props.item.pending === true && !activitiesDone.value);
const titleActive = computed(() => active.value && !props.item.text);
const lastLiveActivity = computed(() => [...(props.item.activities || [])].reverse().find(act => !act.done) || null);
const searching = computed(() => active.value && /联网搜索/.test(lastLiveActivity.value?.label || ''));
const duration = computed(() => {
  const state = thinkingState.value;
  if (state && state.durationKnown !== false && (state.observedAny || state.observed)) {
    const stored = Number.isFinite(state.totalElapsedMs) ? Math.max(0, state.totalElapsedMs) : state.elapsedMs || 0;
    const live = thinkingActive.value && Number.isFinite(state.startedAt) ? Math.max(0, props.activityClock - state.startedAt) : 0;
    return (Math.max(stored, (state.completedElapsedMs || 0) + live) / 1000).toFixed(1);
  }
  if (!active.value && props.item.activitiesTotal) return String(props.item.activitiesTotal).replace(/s$/, '');
  return '';
});
const title = computed(() => {
  if (thinkingState.value?.state === 'interrupted') return '思考已中断';
  if (active.value) return searching.value ? '正在联网搜索' : thinkingActive.value ? '正在思考' : '正在处理';
  if (thinkingState.value?.state === 'completed' && (props.item.thinking || thinkingState.value.observedAny || thinkingState.value.observed)) return '已深度思考';
  if (showThinking.value) return '已深度思考';
  return '处理完成';
});
const headIcon = computed(() => searching.value ? 'search' : 'chat-o');

// 阶段词轮播：进行中每 2.5s 轮换最近的阶段标签（只播服务端真实下发的 activities，不造数据）。
const recentLabels = computed(() => {
  const labels = (props.item.activities || []).map(act => act.label).filter(Boolean);
  return [...new Set(labels)].slice(-4);
});
const labelIndex = ref(0);
let rotateTimer = null;
watch(active, value => {
  clearInterval(rotateTimer); rotateTimer = null;
  if (value) rotateTimer = setInterval(() => { labelIndex.value += 1; }, 2500);
}, { immediate: true });
onBeforeUnmount(() => clearInterval(rotateTimer));
const subtitle = computed(() => active.value && recentLabels.value.length > 1
  ? recentLabels.value[labelIndex.value % recentLabels.value.length] : '');

// 自动开合：思考开始自动展开；完成且用户未手动操作过则收起。
// 2026-12-12：步骤流取消显示后，纯步骤轮（无思考内容）不再自动展开——展开后没有可看的内容。
watch(() => [props.item.pending, props.item.thinkingLive, props.item.thinkingState], () => {
  if (touched) return;
  if (props.item.pending && (props.item.thinkingLive || props.item.thinkingState)) open.value = true;
  if (!props.item.pending && !props.item.thinkingLive) open.value = false;
}, { immediate: true });
</script>

<style scoped>
.process-area{margin:0 0 8px;border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-secondary);overflow:hidden}
.process-active{border-color:rgba(var(--theme-primary-rgb,58,102,224),.25)}
.process-head{display:flex;align-items:center;gap:6px;width:100%;min-height:32px;padding:7px 10px;border:0;background:none;font:inherit;font-size:10px;color:var(--theme-text-secondary);text-align:left;cursor:pointer}
.process-head:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:-2px}
.process-icon{flex-shrink:0;font-size:12px;color:var(--van-primary-color)}
.process-title{flex-shrink:0;font-size:10.5px}
.process-title.shimmer{background:linear-gradient(90deg,var(--theme-text-secondary) 35%,var(--van-primary-color) 50%,var(--theme-text-secondary) 65%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:process-shimmer 1.8s linear infinite}
@keyframes process-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}
.process-sub{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.7}
.process-duration{margin-left:auto;flex-shrink:0;font-variant-numeric:tabular-nums;opacity:.72}
.process-chev{flex-shrink:0;font-size:9px;opacity:.7}
.process-body{padding:0 10px 8px}
.process-note{margin:0;padding:2px 0 6px;font-size:11px;line-height:1.8;color:var(--theme-text-secondary)}
.thinking-md{max-height:220px;overflow-y:auto;padding:2px 0 6px;font-size:11px;line-height:1.8;color:var(--theme-text-secondary);overflow-wrap:anywhere}
.thinking-md :deep(p){margin:0 0 4px}.thinking-md :deep(p:last-child){margin-bottom:0}
.thinking-md :deep(ul),.thinking-md :deep(ol){margin:2px 0 4px;padding-left:16px}
.thinking-md :deep(li){margin:1px 0}
.thinking-md :deep(h1),.thinking-md :deep(h2),.thinking-md :deep(h3),.thinking-md :deep(h4){font-size:11.5px;margin:6px 0 3px}
.thinking-md :deep(code){font-size:10px;background:var(--theme-bg-primary);padding:1px 4px;border-radius:3px}
.thinking-md :deep(pre){margin:4px 0;padding:6px 8px;border-radius:6px;background:var(--theme-bg-primary);overflow-x:auto}
.thinking-md :deep(pre code){padding:0;background:none}
.thinking-md :deep(blockquote){margin:4px 0;padding:1px 8px;border-left:2px solid var(--theme-border)}
.thinking-md :deep(table){display:block;overflow-x:auto;border-collapse:collapse;margin:4px 0;font-size:10px;max-width:100%}
.thinking-md :deep(th),.thinking-md :deep(td){border:1px solid var(--theme-border);padding:2px 6px;text-align:left}

@media(max-width:600px){
  .process-head{min-height:40px}
}
@media(prefers-reduced-motion:reduce){.process-title.shimmer{animation:none;background:none;color:var(--theme-text-secondary)}}
</style>