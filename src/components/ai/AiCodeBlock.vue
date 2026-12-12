<template>
  <!-- P3-A 第三批（chat-demo 模式⑦）：正文代码块标题栏（语言名+一键复制）。
       代码内容用 textContent 插值（自动转义），不经 v-html，零注入面。 -->
  <div class="ai-code-block">
    <div class="ai-code-head">
      <span class="ai-code-lang">{{ langLabel }}</span>
      <button type="button" class="ai-code-copy" @click="copy">{{ copied ? '已复制' : '复制' }}</button>
    </div>
    <pre class="ai-code-body"><code>{{ code }}</code></pre>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { copyText } from '@/utils/clipboard';

const props = defineProps({
  code: { type: String, required: true },
  lang: { type: String, default: '' },
});
const copied = ref(false);
const langLabel = computed(() => props.lang || '代码');
let copiedTimer = null;
async function copy() {
  await copyText(props.code, '代码已复制');
  copied.value = true;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { copied.value = false; }, 1500);
}
onBeforeUnmount(() => clearTimeout(copiedTimer));
</script>

<style scoped>
.ai-code-block{margin:6px 0;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-secondary);overflow:hidden}
.ai-code-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 10px;border-bottom:1px solid var(--theme-border);background:var(--theme-bg-tertiary,var(--theme-bg-primary))}
.ai-code-lang{font-size:10px;color:var(--theme-text-tertiary);overflow-wrap:anywhere}
.ai-code-copy{flex-shrink:0;min-height:26px;padding:2px 8px;border:0;background:none;color:var(--theme-text-secondary);font:inherit;font-size:10px;cursor:pointer;border-radius:4px}
.ai-code-copy:hover,.ai-code-copy:focus-visible{color:var(--van-primary-color);background:var(--theme-bg-secondary)}
.ai-code-body{margin:0;padding:10px 12px;border-radius:0;overflow-x:auto;font-size:12px;line-height:1.6}
.ai-code-body code{padding:0;background:none;font-size:inherit}
@media(max-width:600px){.ai-code-copy{min-height:32px}}
@media(prefers-reduced-motion:reduce){.ai-code-copy{transition:none}}
</style>