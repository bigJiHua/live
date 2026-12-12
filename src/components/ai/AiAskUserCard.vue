<template>
  <section class="ask-user-card" aria-label="助手澄清提问">
    <div class="heading"><strong>{{ open ? '需要你确认' : '澄清提问' }}</strong><span>{{ open ? '选择后继续处理' : '不自动提交' }}</span></div>
    <p class="question">{{ ask.question }}</p>
    <template v-if="open">
      <div class="options" role="listbox" aria-label="澄清选项">
        <button v-for="option in ask.options" :key="option.id" type="button" class="option" role="option"
          :aria-selected="false" :disabled="disabled" @click="select(option)">
          <span class="option-id" aria-hidden="true">{{ option.id }}</span>
          <span class="option-body"><strong>{{ option.label }}</strong>
            <em v-if="option.detail">{{ option.detail }}</em></span>
          <van-icon name="arrow" aria-hidden="true" />
        </button>
      </div>
      <div v-if="ask.allowFreeText" class="free-text">
        <input v-model="freeText" type="text" maxlength="300" :disabled="disabled"
          enterkeyhint="send" placeholder="都不合适？直接输入你的回答" @keydown.enter.prevent="submitFreeText" />
        <button type="button" class="free-send" :disabled="disabled || !freeText.trim()"
          aria-label="发送自定义回答" @click="submitFreeText"><van-icon name="arrow" aria-hidden="true" /></button>
      </div>
    </template>
    <p v-else class="notice" role="status">
      {{ ask.status === 'expired' ? '这个澄清问题已过期，请重新说明你的任务。'
        : ask.status === 'resolved' ? '已回答，见下方回复。'
        : '已在后续消息中继续；如仍需补充，可直接回复这条问题。' }}
    </p>
  </section>
</template>

<script setup>
// 澄清反问卡（PLAN_AI_CLARIFY_20261121）：展示态由父层 deriveAskUser 重派生后传入；
// open 态提供 ABCD 选项与可选自由文本，点选 emit('resolve')，是否可发由父层 artifacts.resolveAskUser 复核。
import { computed, ref } from 'vue';
const props = defineProps({
  ask: { type: Object, required: true },
  conversationId: String,
  disabled: Boolean,
});
const emit = defineEmits(['resolve']);
const freeText = ref('');
const open = computed(() => props.ask.status === 'open');
function select(option) {
  if (props.disabled) return;
  emit('resolve', { optionId: option.id });
}
function submitFreeText() {
  const text = freeText.value.trim();
  if (props.disabled || !text) return;
  freeText.value = '';
  emit('resolve', { freeText: text });
}
</script>

<style scoped>
.ask-user-card{margin-top:var(--ai-card-gap,6px);padding:var(--ai-card-padding,10px);border:1px solid var(--theme-border);border-radius:10px;background:var(--theme-bg-secondary);font-size:var(--ai-body-size,12px);line-height:1.5;min-width:0}
.heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.heading>span{color:var(--theme-text-secondary);font-size:var(--ai-label-size,11px)}
.question{margin:5px 0;overflow-wrap:anywhere;font-weight:600}
.options{display:grid;gap:6px}
.option{display:flex;align-items:center;gap:8px;width:100%;min-height:34px;padding:6px 9px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;text-align:left;cursor:pointer}
.option:disabled{opacity:.5;cursor:default}
.option:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
.option-id{flex-shrink:0;display:grid;place-items:center;width:20px;height:20px;border-radius:6px;background:var(--van-primary-color-light);color:var(--van-primary-color);font-size:11px;font-weight:600}
.option-body{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.option-body strong{overflow-wrap:anywhere}
.option-body em{font-style:normal;color:var(--theme-text-secondary);font-size:var(--ai-label-size,11px);overflow-wrap:anywhere}
.option .van-icon{flex-shrink:0;color:var(--van-primary-color);font-size:12px}
.free-text{display:flex;align-items:center;gap:6px;margin-top:6px}
.free-text input{flex:1;min-width:0;min-height:34px;padding:5px 9px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit;font-size:var(--ai-body-size,12px)}
.free-text input:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:1px}
.free-send{flex-shrink:0;display:grid;place-items:center;width:34px;height:34px;border:0;border-radius:8px;background:var(--van-primary-color);color:#fff;font-size:13px;cursor:pointer}
.free-send:disabled{opacity:.5;cursor:default}
.notice{margin:5px 0 0;color:var(--theme-text-secondary);font-size:var(--ai-label-size,11px);overflow-wrap:anywhere}
@media(max-width:600px){.option{min-height:40px}}
button:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
</style>
