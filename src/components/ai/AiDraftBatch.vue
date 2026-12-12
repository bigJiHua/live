<template>
  <div class="draft-batch">
    <AiDraftCard v-if="drafts.length === 1" :draft="drafts[0]" :disabled="disabled"
      @change="onChange" @working="emit('working', $event, drafts[0].id)" />
    <template v-else-if="drafts.length > 1">
      <div class="batch-head">
        <div class="bh-main">
          <strong>同一批次 · {{ drafts.length }} 笔草稿</strong>
          <span>逐笔核对，确认入账前不会改动账本</span>
        </div>
        <span class="bh-count" :class="{ all: committedCount === drafts.length }">已入账 {{ committedCount }}/{{ drafts.length }}</span>
      </div>
      <div class="batch-nav">
        <div class="draft-dots" role="group" aria-label="选择草稿笔次">
          <button v-for="(draft, index) in drafts" :key="draft.id" type="button"
            class="dot" :class="dotClass(draft, index)"
            :aria-label="`第 ${index + 1} 笔，${statusLabel(draft)}`"
            :aria-pressed="index === current" @click="current = index">{{ index + 1 }}</button>
        </div>
        <p class="batch-note" role="status">第 {{ current + 1 }} 笔 · {{ drafts[current] ? statusLabel(drafts[current]) : '' }}</p>
      </div>
      <div class="draft-swiper" role="group" aria-label="同批次记账草稿"
        @pointerdown="onPointerDown" @pointerup="onPointerUp" @pointercancel="resetPointer">
        <div class="draft-track" :style="trackStyle">
          <div v-for="(draft, index) in drafts" :key="draft.id" class="draft-slide"
            :aria-hidden="index === current ? undefined : 'true'" :inert="index === current ? null : ''">
            <AiDraftCard :draft="draft" :sequence="index + 1" :disabled="disabled"
              @change="onChange" @working="emit('working', $event, draft.id)" />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AiDraftCard from '@/components/ai/AiDraftCard.vue';
import { getAiDraftDisplay } from '@/utils/aiDraftState';

const props = defineProps({
  drafts: { type: Array, default: () => [] },
  disabled: Boolean,
});
const emit = defineEmits(['change', 'working']);

const current = ref(0);
const clock = ref(Date.now());
let timer;
const committedCount = computed(() => props.drafts.filter(draft => draft.status === 'committed').length);
const trackStyle = computed(() => ({ transform: `translateX(-${current.value * 100}%)` }));

function statusKey(draft) {
  if (draft.status === 'committed') return 'committed';
  if (draft.status === 'discarded') return 'discarded';
  const { expired } = getAiDraftDisplay(draft, clock.value);
  if (expired) return 'expired';
  return draft.status === 'reviewed' ? 'reviewed' : 'pending';
}
function statusLabel(draft) { return getAiDraftDisplay(draft, clock.value).statusLabel; }
function dotClass(draft, index) { return [`st-${statusKey(draft)}`, { on: index === current.value }]; }
function isTerminal(draft) { return draft.status === 'committed' || draft.status === 'discarded'; }

function onChange(updated) {
  if (!updated?.id) { emit('change', updated); return; }
  const from = props.drafts.findIndex(draft => draft.id === updated.id);
  emit('change', updated);
  if (from < 0 || !isTerminal(updated)) return;
  const open = index => index !== from && !isTerminal(props.drafts[index]);
  let next = props.drafts.findIndex((draft, index) => index > from && open(index));
  if (next < 0) next = props.drafts.findIndex((draft, index) => open(index));
  if (next >= 0) current.value = next;
}
watch(() => props.drafts.length, (length, previous) => {
  if (!length) { current.value = 0; return; }
  if (current.value >= length) current.value = length - 1;
  if (previous > 0 && length > previous) current.value = length - 1;
});

const SWIPE_THRESHOLD = 40;
let start = null;
function isInteractive(target) {
  return Boolean(target?.closest?.('button,a,input,select,textarea,label,summary,[role="button"]'));
}
function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) { start = null; return; }
  if (isInteractive(event.target)) { start = null; return; }
  start = { x: event.clientX, y: event.clientY };
}
function onPointerUp(event) {
  if (!start) { start = null; return; }
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  start = null;
  if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.2) return;
  if (dx < 0 && current.value < props.drafts.length - 1) current.value += 1;
  else if (dx > 0 && current.value > 0) current.value -= 1;
}
function resetPointer() { start = null; }

onMounted(() => { timer = setInterval(() => { clock.value = Date.now(); }, 15000); });
onBeforeUnmount(() => { clearInterval(timer); });
</script>

<style scoped>
.draft-batch{margin-top:var(--ai-card-gap,6px);min-width:0}
.draft-batch :deep(.draft-card){margin-top:0}
.batch-head{display:flex;justify-content:space-between;align-items:flex-end;gap:6px;padding:0 2px 6px}
.bh-main{min-width:0}
.bh-main strong{display:block;font-size:var(--ai-title-size,12px);line-height:1.5}
.bh-main span{display:block;font-size:var(--ai-label-size,10px);color:var(--theme-text-tertiary);line-height:1.5;margin-top:1px}
.bh-count{flex-shrink:0;padding:2px 7px;border-radius:999px;border:1px solid var(--theme-border);background:var(--theme-bg-primary);color:var(--theme-text-secondary);font-size:var(--ai-label-size,10px);line-height:1.6;white-space:nowrap;font-variant-numeric:tabular-nums}
.bh-count.all{border-color:rgba(7,193,96,.28);background:rgba(7,193,96,.08);color:var(--theme-success-text,#0a7a45)}
.draft-swiper{overflow:hidden;touch-action:pan-y}
.draft-track{display:flex;align-items:flex-start;transition:transform .26s cubic-bezier(.22,.8,.3,1)}
.draft-slide{flex:0 0 100%;min-width:0;display:flex;flex-direction:column}
.batch-nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;margin:0 2px 8px}
.draft-dots{display:flex;flex-wrap:wrap;gap:6px}
.draft-dots .dot{display:inline-flex;align-items:center;justify-content:center;min-width:36px;min-height:36px;padding:0 8px;border-radius:10px;border:1px solid var(--theme-border);background:var(--theme-bg-primary);color:var(--theme-text-secondary);font:inherit;font-size:12px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.draft-dots .dot:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.draft-dots .dot.st-reviewed{border-color:rgba(var(--theme-primary-rgb,58,102,224),.45);color:var(--van-primary-color)}
.draft-dots .dot.st-committed{border-color:rgba(7,193,96,.3);background:rgba(7,193,96,.08);color:var(--theme-success-text,#0a7a45)}
.draft-dots .dot.st-expired,.draft-dots .dot.st-discarded{color:var(--theme-text-tertiary)}
.draft-dots .dot.st-discarded{text-decoration:line-through}
.draft-dots .dot.on{background:var(--van-primary-color);border-color:var(--van-primary-color);color:#fff}
.draft-dots .dot.on.st-committed{background:var(--van-success-color,#07c160);border-color:var(--van-success-color,#07c160);color:#fff}
.batch-note{margin:0;font-size:12px;line-height:1.5;color:var(--theme-text-secondary)}
@media(max-width:600px){.draft-dots .dot{min-width:44px;min-height:44px}}
@media(prefers-reduced-motion:reduce){.draft-track,.draft-dots .dot{transition:none}}
</style>
