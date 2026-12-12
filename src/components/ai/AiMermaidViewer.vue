<template>
  <Teleport to="body">
    <!-- 全屏是观察窗口：柱状/折线按完整内容画布显示，双指缩放、单指平移。 -->
    <div v-if="open" class="amv-page" role="dialog" aria-modal="true" :aria-label="title || '图表查看器'">
      <header class="amv-top">
        <p class="amv-title">{{ title || '图表' }}</p>
        <div class="amv-tabs" role="tablist" aria-label="图表视图切换">
          <button type="button" :class="{ on: tab === 'preview' }" :aria-pressed="tab === 'preview'" @click="tab = 'preview'">预览</button>
          <button type="button" :class="{ on: tab === 'data' }" :aria-pressed="tab === 'data'" @click="tab = 'data'">数据</button>
        </div>
        <button type="button" class="amv-close" aria-label="关闭图表查看器" @click="emit('close')"><van-icon name="cross" /></button>
      </header>
      <div v-show="tab === 'preview'" ref="stageRef" class="amv-stage" @touchstart="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchCancel" @wheel="onWheel" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerEnd" @pointercancel="onPointerEnd" @lostpointercapture="onPointerEnd">
        <div class="amv-zoom" :class="{ 'amv-content': contentChart }" :style="zoomStyle" v-html="svg"></div>
        <p v-if="!svg" class="amv-note" role="status">{{ failed ? '图表渲染失败：图表代码或数据不完整，请在数据页查看原始内容' : '正在渲染…' }}</p>
      </div>
      <div v-show="tab === 'data'" class="amv-data">
        <table v-if="table" class="amv-table">
          <thead><tr><th v-for="(col, i) in table.columns" :key="i">{{ col }}</th></tr></thead>
          <tbody><tr v-for="(row, i) in table.rows" :key="i"><td v-for="(cell, j) in row" :key="j">{{ cell }}</td></tr></tbody>
        </table>
        <pre v-else class="amv-raw"><code>{{ code }}</code></pre>
      </div>
    </div>
  </Teleport>
</template>
<script setup>
// 查看器与消息内嵌图独立：柱状/折线按内容重绘，窗口只负责查看与导航。
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { extractChartTitle, parseChartTable, parseMermaidDiagramType, renderMermaidSvg } from '@/utils/aiMermaid';

const props = defineProps({
  open: { type: Boolean, default: false },
  code: { type: String, default: '' },
});
const emit = defineEmits(['close']);

const tab = ref('preview');
const svg = ref('');
const failed = ref(false);
const stageRef = ref(null);
// 1 只是初始大小，不是下限；松手和切换 tab 都保留缩放/平移。
const SCALE_MIN = 0.4;
const SCALE_MAX = 5;
const scale = ref(1);
const tx = ref(0);
const ty = ref(0);
let gesture = null;
let renderRevision = 0;
let resizeObserver = null;
let renderedSize = null;
let initialPosition = true;
let mousePan = null;
const canvasSize = ref(null);
const contentChart = computed(() => parseMermaidDiagramType(props.code) === 'xychart');
const zoomStyle = computed(() => ({
  transform: `translate(${tx.value}px, ${ty.value}px) scale(${scale.value})`,
  ...(contentChart.value && canvasSize.value ? { width: `${canvasSize.value.width}px`, height: `${canvasSize.value.height}px` } : {}),
}));
const title = computed(() => extractChartTitle(props.code));
const table = computed(() => parseChartTable(props.code));

function readCanvasSize(rendered) {
  const doc = new DOMParser().parseFromString(rendered, 'image/svg+xml');
  const viewBox = doc.querySelector('svg')?.getAttribute('viewBox')?.trim().split(/\s+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || !viewBox.every(Number.isFinite) || viewBox[2] <= 0 || viewBox[3] <= 0) return null;
  return { width: viewBox[2], height: viewBox[3] };
}
async function renderStage() {
  if (!props.open || tab.value !== 'preview') return;
  const rect = stageRef.value?.getBoundingClientRect();
  if (!rect || rect.width <= 0 || rect.height <= 0) return;
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const content = contentChart.value;
  if (renderedSize && (content || (renderedSize.width === width && renderedSize.height === height))) return;
  const revision = ++renderRevision;
  const code = props.code;
  renderedSize = { width, height };
  const rendered = await renderMermaidSvg(code, content ? { sizing: 'content', legend: true } : { width, height });
  if (revision !== renderRevision || !props.open || code !== props.code) return;
  const size = content && rendered ? readCanvasSize(rendered) : null;
  svg.value = content && !size ? '' : rendered;
  canvasSize.value = size;
  failed.value = !svg.value;
  if (content && size && initialPosition) {
    const viewport = stageRef.value?.getBoundingClientRect();
    tx.value = Math.max(0, ((viewport?.width || width) - size.width) / 2);
    ty.value = Math.max(0, ((viewport?.height || height) - size.height) / 2);
  }
  initialPosition = false;
}
watch(() => [props.open, props.code], async ([open]) => {
  const revision = ++renderRevision;
  resizeObserver?.disconnect();
  resizeObserver = null;
  renderedSize = null;
  canvasSize.value = null;
  initialPosition = true;
  gesture = null;
  mousePan = null;
  if (!open) return;
  tab.value = 'preview';
  svg.value = '';
  failed.value = false;
  scale.value = 1; tx.value = 0; ty.value = 0;
  await nextTick();
  if (revision !== renderRevision || !props.open) return;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => { void renderStage(); });
    if (stageRef.value) resizeObserver.observe(stageRef.value);
  }
  void renderStage();
}, { immediate: true, flush: 'post' });
watch(tab, async value => {
  if (value === 'preview') { await nextTick(); void renderStage(); }
});
onBeforeUnmount(() => {
  renderRevision += 1;
  resizeObserver?.disconnect();
});

function stagePoint(clientX, clientY) {
  const rect = stageRef.value?.getBoundingClientRect();
  return { x: clientX - (rect?.left || 0), y: clientY - (rect?.top || 0) };
}
function pinchAt(cx, cy, nextScale, nextCx = cx, nextCy = cy) {
  const clamped = Math.min(SCALE_MAX, Math.max(SCALE_MIN, nextScale));
  const ratio = clamped / scale.value;
  tx.value = nextCx - (cx - tx.value) * ratio;
  ty.value = nextCy - (cy - ty.value) * ratio;
  scale.value = clamped;
}
function startGesture(touches) {
  if (touches.length === 2) {
    const [a, b] = touches;
    const center = stagePoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    gesture = { mode: 'pinch', dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), ...center };
  } else if (touches.length === 1) {
    gesture = { mode: 'pan', x: touches[0].clientX, y: touches[0].clientY };
  } else gesture = null;
}
function onTouchStart(event) {
  startGesture(event.touches);
}
function onTouchMove(event) {
  if (!gesture) return;
  event.preventDefault();
  if (gesture.mode === 'pinch' && event.touches.length === 2) {
    const [a, b] = event.touches;
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const center = stagePoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    if (gesture.dist > 0) pinchAt(gesture.x, gesture.y, scale.value * (dist / gesture.dist), center.x, center.y);
    gesture = { mode: 'pinch', dist, ...center };
  } else if (gesture.mode === 'pan' && event.touches.length === 1) {
    tx.value += event.touches[0].clientX - gesture.x;
    ty.value += event.touches[0].clientY - gesture.y;
    gesture.x = event.touches[0].clientX;
    gesture.y = event.touches[0].clientY;
  } else startGesture(event.touches);
}
function onTouchEnd(event) {
  startGesture(event.touches);
}
function onTouchCancel() {
  gesture = null;
}
// 大画布在桌面也必须能到达右端/底部；触摸仍交给上面的单指/双指事件。
function onPointerDown(event) {
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  mousePan = { id: event.pointerId, x: event.clientX, y: event.clientY };
  event.currentTarget.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}
function onPointerMove(event) {
  if (!mousePan || event.pointerId !== mousePan.id) return;
  tx.value += event.clientX - mousePan.x;
  ty.value += event.clientY - mousePan.y;
  mousePan.x = event.clientX;
  mousePan.y = event.clientY;
}
function onPointerEnd(event) {
  if (event.pointerId === mousePan?.id) mousePan = null;
}
// 桌面滚轮与双指采用同一缩放规则，以鼠标位置为锚点。
function onWheel(event) {
  event.preventDefault();
  if (!event.deltaY) return;
  const point = stagePoint(event.clientX, event.clientY);
  pinchAt(point.x, point.y, scale.value * (event.deltaY < 0 ? 1.15 : 1 / 1.15));
}
</script>
<style scoped>
/* 固定白底：查看器是数据阅读场景，不随深色主题翻转 */
.amv-page{position:fixed;inset:0;z-index:3200;background:#fff;color:#111;display:flex;flex-direction:column}
.amv-top{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e5e7eb;flex-shrink:0}
.amv-title{margin:0;font-size:15px;font-weight:600;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amv-tabs{display:flex;gap:4px;background:#f3f4f6;border-radius:999px;padding:3px}
.amv-tabs button{border:0;background:transparent;color:#6b7280;font-size:13px;padding:5px 16px;border-radius:999px;cursor:pointer}
.amv-tabs button.on{background:#fff;color:#111;font-weight:600;box-shadow:0 1px 4px rgba(0,0,0,.12)}
.amv-close{justify-self:end;width:34px;height:34px;border:0;background:#f3f4f6;border-radius:50%;color:#374151;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center}
.amv-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none;background:#fff;cursor:grab}
.amv-stage:active{cursor:grabbing}
.amv-zoom{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;transform-origin:0 0}
.amv-zoom :deep(svg){width:100%;height:100%;display:block}
.amv-content{inset:auto;left:0;top:0;display:block}
.amv-content :deep(svg){width:inherit;height:inherit;max-width:none !important;display:block;flex-shrink:0}
.amv-note{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:13px;color:#6b7280;margin:0}
.amv-data{flex:1;min-height:0;overflow:auto;padding:12px;background:#fff}
.amv-table{width:100%;border-collapse:collapse;font-size:13px}
.amv-table th,.amv-table td{border:1px solid #e5e7eb;padding:8px 10px;text-align:left}
.amv-table th{background:#f9fafb;font-weight:600}
.amv-raw{margin:0;padding:12px;background:#f9fafb;border-radius:8px;font-size:12px;line-height:1.6;overflow:auto;white-space:pre-wrap;word-break:break-all}
</style>
