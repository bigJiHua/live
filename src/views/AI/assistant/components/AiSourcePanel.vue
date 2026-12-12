<template>
  <!-- P2（chat-demo 模式④）：来源面板（移动端底部半屏 VanPopup 规范；桌面同款统一交互）。
       内容只来自服务端 done 回执已清洗的 sources，前端不再拼接任何字段。 -->
  <van-popup :show="show" position="bottom" round close-on-popstate safe-area-inset-bottom
    class="ai-source-popup" @update:show="emit('update:show', $event)">
    <div class="source-head">
      <strong>来源 · {{ sources.length }}</strong>
      <button type="button" class="source-close" aria-label="关闭来源面板" @click="emit('update:show', false)"><van-icon name="cross" /></button>
    </div>
    <ul ref="listRef" class="source-list">
      <li v-for="(source, index) in sources" :key="index" :ref="el => setItemRef(el, index)" :class="{ active: activeIndex === index }">
        <span class="source-n" aria-hidden="true">{{ index + 1 }}</span>
        <div class="source-main">
          <p class="source-title">{{ source.title || source.url }}</p>
          <p class="source-meta">{{ host(source.url) }}<template v-if="source.date"> · {{ source.date }}</template></p>
          <p v-if="source.snippet" class="source-snippet">{{ source.snippet }}</p>
          <a :href="source.url" target="_blank" rel="noopener noreferrer" class="source-open">打开网页<van-icon name="arrow" /></a>
        </div>
      </li>
    </ul>
  </van-popup>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';

const props = defineProps({
  show: { type: Boolean, default: false },
  sources: { type: Array, default: () => [] },
  activeIndex: { type: Number, default: -1 },
});
const emit = defineEmits(['update:show']);

const listRef = ref(null);
const itemRefs = [];
function setItemRef(el, index) { itemRefs[index] = el; }
function host(url) {
  try { return new URL(url).host || url; } catch (_) { return url; }
}
// 角标唤起时定位到对应来源项（activeIndex=-1 为入口打开，不定位）。
watch(() => [props.show, props.activeIndex], ([show, index]) => {
  if (!show || index < 0) return;
  nextTick(() => itemRefs[index]?.scrollIntoView?.({ block: 'center' }));
});
</script>

<style scoped>
.source-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 8px;font-size:14px}
.source-close{display:grid;place-items:center;min-width:40px;min-height:40px;border:0;background:none;color:var(--theme-text-secondary);font-size:16px;cursor:pointer}
.source-list{list-style:none;margin:0;padding:0 16px 24px;display:flex;flex-direction:column;gap:12px;max-height:52vh;overflow-y:auto}
.source-list li{display:flex;gap:10px;padding:10px 12px;border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-secondary)}
.source-list li.active{border-color:rgba(var(--theme-primary-rgb,58,102,224),.45)}
.source-n{flex-shrink:0;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--van-primary-color-light);color:var(--van-primary-color);font-size:11px;font-variant-numeric:tabular-nums}
.source-main{min-width:0;flex:1}
.source-title{margin:0;font-size:12.5px;line-height:1.6;font-weight:600;overflow-wrap:anywhere}
.source-meta{margin:2px 0 0;font-size:10px;color:var(--theme-text-tertiary);overflow-wrap:anywhere}
.source-snippet{margin:4px 0 0;font-size:11px;line-height:1.7;color:var(--theme-text-secondary);overflow-wrap:anywhere}
.source-open{display:inline-flex;align-items:center;gap:3px;margin-top:6px;min-height:30px;font-size:11px;color:var(--van-primary-color);text-decoration:none}
.source-open .van-icon{font-size:11px}
@media(prefers-reduced-motion:reduce){.source-list li.active{transition:none}}
</style>