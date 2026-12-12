<template>
  <!-- 白名单外/未激活/渲染失败一律回退原始代码块（与无 mermaid 时的展示一致，不吞内容）；
       svg 已渲染时用户可在代码与图表间切换（P3-A 第三批⑦：chat-demo CodeBlock 双态开关）。 -->
  <div v-if="shown === 'code'" class="ai-mermaid-code-wrap">
    <pre class="ai-mermaid-code"><code>{{ code }}</code></pre>
    <button v-if="svg" type="button" class="ai-mermaid-toggle" aria-label="查看图表" @click="toggle">查看图表</button>
  </div>
  <!-- svg 内容已由 renderMermaidSvg → sanitizeMermaidSvg（utils/sanitize.js 唯一入口）消毒 -->
  <figure v-else class="ai-mermaid">
    <figcaption v-if="dataChart">AI 正文图表</figcaption>
    <div role="img" :aria-label="dataChart ? 'AI 正文图表' : 'Mermaid 结构图'" v-html="svg"></div>
    <!-- 放大查看器不在本组件挂载：emit 上抛由页面层单例驱动，多图共用一个查看器实例 -->
    <button type="button" class="ai-mermaid-expand" aria-label="放大查看图表" @click="emit('expand')"><van-icon name="enlarge" /></button>
    <button type="button" class="ai-mermaid-toggle" aria-label="查看代码" @click="toggle">查看代码</button>
  </figure>
</template>
<script setup>
// AI 正文 mermaid 图表渲染，与业务 AiChart 卡片独立并存。
// messageSegments 每次组件重渲染都会重新求值（activityClock 每秒 tick），渲染结果落在
// ref + utils/aiMermaid 模块缓存里，重渲染不会重复画图。
import { computed, ref, watch } from 'vue';
import { parseMermaidDiagramType, renderMermaidSvg } from '@/utils/aiMermaid';

const props = defineProps({
  code: { type: String, required: true },
  // 流式期间（轮次未 done）只显示代码；done 后（含历史恢复）才渲染
  active: { type: Boolean, default: true },
});
const emit = defineEmits(['expand']);
const shown = ref('code');
const svg = ref('');
const dataChart = computed(() => ['xychart', 'pie'].includes(parseMermaidDiagramType(props.code)));
let renderRevision = 0;

watch(() => [props.code, props.active], async ([code, active]) => {
  const revision = ++renderRevision;
  shown.value = 'code';
  svg.value = '';
  if (!active || !parseMermaidDiagramType(code)) return;
  const rendered = await renderMermaidSvg(code);
  // 重生成或回到 pending 后，旧的异步结果不能盖过当前正文。
  if (rendered && revision === renderRevision && props.code === code && props.active) {
    svg.value = rendered;
    shown.value = 'diagram';
  }
  }, { immediate: true });
  // P3-A 第三批：用户双态切换。仅 svg 已渲染时可切（渲染失败/流式期无图可看）；
  // code/active 变化触发新渲染时强制回图态（新内容优先），同内容下用户选择不被覆盖。
  function toggle() { if (svg.value) shown.value = shown.value === 'diagram' ? 'code' : 'diagram'; }

</script>
<style scoped>
.ai-mermaid-code{margin:0;padding:10px 12px;border-radius:8px;background:var(--theme-bg-secondary);overflow-x:auto;font-size:12px;line-height:1.6}
.ai-mermaid-code-wrap{position:relative;margin:6px 0 8px}
.ai-mermaid-toggle{position:absolute;top:8px;right:8px;min-height:28px;padding:2px 10px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-secondary);font:inherit;font-size:10px;cursor:pointer;z-index:2}
.ai-mermaid .ai-mermaid-toggle{background:rgba(255,255,255,.92);color:#111;right:48px}
.ai-mermaid-toggle:active{background:var(--theme-bg-tertiary,var(--theme-bg-secondary))}
.ai-mermaid-code code{padding:0;background:none;font-size:inherit}
.ai-mermaid{margin:6px 0 8px;padding:6px 8px;border:1px solid var(--theme-border);border-radius:12px;background:var(--theme-bg-secondary);overflow-x:auto;position:relative}
.ai-mermaid figcaption{margin:0 0 6px;font-size:11px;color:var(--theme-text-secondary)}
.ai-mermaid > div{background:#fff;border-radius:6px}
.ai-mermaid :deep(svg){max-width:100%;height:auto;display:block;margin:0 auto}
/* 放大入口：右上角，白底保证在白色图区上可见 */
.ai-mermaid-expand{position:absolute;top:8px;right:8px;width:32px;height:32px;border:1px solid var(--theme-border);border-radius:8px;background:rgba(255,255,255,.92);color:#111;display:flex;align-items:center;justify-content:center;font-size:15px;cursor:pointer;z-index:2}
.ai-mermaid-expand:active{background:#f3f4f6}
</style>
