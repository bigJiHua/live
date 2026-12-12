<template>
  <van-popup :show="show" round teleport="body" :close-on-click-overlay="!busy" class="capability-auth"
    aria-modal="true" aria-labelledby="capability-auth-title" @update:show="!$event && close()"
    @open="rememberTrigger" @opened="focusDialog" @closed="restoreTrigger" @keydown.esc.stop.prevent="close" @keydown.tab="keepFocus">
    <section ref="dialogContent" tabindex="-1">
      <div class="heading">
        <div><p class="eyebrow">仅限当前会话</p><h2 id="capability-auth-title">{{ mode === 'edit' ? '管理会话授权' : '是否允许这项能力？' }}</h2></div>
        <button type="button" :disabled="busy" aria-label="关闭授权" @click="close"><van-icon name="cross" /></button>
      </div>
      <p v-if="reason && selectedAccess !== 'web_search'" class="reason">{{ reason }}</p>
      <div class="scope">
        <p v-if="providerLabel" class="provider"><span>接入商</span><strong>{{ providerLabel }}</strong></p>
        <label v-if="mode === 'edit' && selectedAccess !== 'web_search'">授权范围
          <select v-model="selectedAccess" :disabled="busy"><option value="read">读取数据并分析</option><option value="operate">准备操作草稿及保存记忆</option></select>
        </label>
        <p v-else class="scope-title">{{ scope.title }}</p>
        <p class="note" :class="{ danger: selectedAccess === 'web_search' }">{{ scope.detail }}</p>
      </div>
      <label class="duration">有效期
        <select v-model="lifetime" :aria-describedby="durationNoteId" :disabled="busy || !!requestBlock">
          <option v-for="(label, key) in lifetimes" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <p :id="durationNoteId" class="note duration-note">{{ durationNote }}</p>
      <p v-if="requestBlock || error" class="error" role="alert">{{ requestBlock || error }}</p>
      <p v-else-if="continuation" class="next-step">{{ continuation }}</p>
      <div class="actions">
        <button v-if="mode === 'edit'" type="button" :disabled="busy || !!requestBlock" @click="$emit('revoke')">撤回会话授权</button>
        <button v-else type="button" :disabled="busy" @click="continuation ? $emit('reject') : close()">{{ continuation ? '拒绝本次' : '取消' }}</button>
        <button type="button" class="primary" :disabled="busy || !!requestBlock" @click="save">{{ busy ? '处理中…' : mode === 'edit' ? '更新授权' : continuation ? '同意并继续' : '同意授权' }}</button>
      </div>
    </section>
  </van-popup>
</template>
<script setup>
import { computed, ref, useId, watch } from 'vue';
const props = defineProps({
  show: Boolean, busy: Boolean, error: String, reason: String, mode: String,
  access: { type: String, default: 'read' }, savedLifetime: String,
  providerLabel: String, continuation: String, requestBlock: String,
});
const emit = defineEmits(['save', 'reject', 'revoke', 'close']);
const lifetime = ref('conversation'), selectedAccess = ref('read');
const durationNoteId = useId();
const lifetimes = { conversation: '当前会话', '15m': '15 分钟', '1h': '1 小时', '24h': '24 小时' };
const durationNote = computed(() => {
  const scope = '只对这段对话生效。';
  const period = lifetime.value === 'conversation' ? '' : `从${props.mode === 'edit' ? '更新' : '授权'}成功起 ${lifetimes[lifetime.value]}。`;
  return `${scope}${period}${props.mode === 'edit' ? '撤回不删除已有记录。' : '更换接入商或撤回后需重新授权。'}`;
});
const dialogContent = ref(null);
let trigger;
const scopes = {
  read: { title: '读取数据并分析', detail: '按需读取脱敏业务数据，不会生成操作草稿或入账。' },
  operate: { title: '准备操作草稿及保存记忆', detail: '可读取数据、准备操作草稿，并保存你要求记住的信息。正式入账仍需你核对并确认。' },
  web_search: { title: '联网搜索（可能额外收费）', detail: '搜索费用由当前接入商计费，具体以其规则为准；这不是账本数据授权。' },
};
const scope = computed(() => scopes[selectedAccess.value] || scopes.read);
watch(() => props.show, show => {
  if (show) {
    selectedAccess.value = props.access;
    lifetime.value = props.mode === 'edit' ? props.savedLifetime || 'conversation' : 'conversation';
  }
}, { immediate: true });
function close() { if (!props.busy) emit('close'); }
function save() { if (!props.busy && !props.requestBlock) emit('save', { access: selectedAccess.value, lifetime: lifetime.value }); }
function rememberTrigger() { trigger = document.activeElement; }
function focusDialog() { if (props.show) dialogContent.value?.focus({ preventScroll: true }); }
function restoreTrigger() {
  if (props.show) return;
  if (trigger?.isConnected && (document.activeElement === document.body || dialogContent.value?.parentElement?.contains(document.activeElement))) {
    trigger.focus({ preventScroll: true });
  }
  trigger = null;
}
function keepFocus(event) {
  const items = dialogContent.value?.querySelectorAll('button:not(:disabled), select:not(:disabled)');
  if (!items?.length) { event.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey ? active === first || !Array.from(items).includes(active) : active === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
</script>
<style scoped>
.capability-auth{width:min(440px,calc(100vw - 24px));max-height:calc(var(--embed-vh,100vh) * .92);overflow:auto;box-sizing:border-box;background:var(--theme-bg-primary);color:var(--theme-text-primary)}
section{padding:20px;outline:none}.heading{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:14px}
h2{margin:0;font-size:18px}.eyebrow{margin:0 0 4px;color:var(--theme-text-secondary);font-size:11px}
p,label{font-size:13px;line-height:1.6}.reason{margin:0 0 10px}.scope{padding:12px;border:1px solid var(--theme-border);border-radius:12px;background:var(--theme-bg-secondary)}
.provider{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 8px;color:var(--theme-text-secondary)}.provider span{flex-shrink:0}.provider strong{text-align:right;overflow-wrap:anywhere;color:var(--theme-text-primary)}
.scope-title{font-weight:650;margin:0}.scope .note{margin:6px 0 0}.duration{display:block;margin-top:12px}
select{display:block;width:100%;min-height:44px;box-sizing:border-box;padding:7px 10px;margin-top:5px;border:1px solid var(--theme-border);border-radius:8px;background:var(--theme-bg-primary);color:var(--theme-text-primary);font:inherit}
.note{font-size:12px;color:var(--theme-text-secondary);margin:6px 0 0}.danger,.error{color:var(--van-danger-color)}.danger{font-weight:600}.next-step,.error{margin:12px 0 0}
.actions{display:flex;gap:8px;margin-top:14px}.actions button{flex:1;min-height:44px}.heading button{min-width:44px;min-height:44px;padding:0;background:transparent;border:0}
button{padding:8px 10px;border:1px solid var(--theme-border);border-radius:9px;background:var(--theme-bg-secondary);color:var(--theme-text-primary);font:inherit;font-size:13px;cursor:pointer}
.primary{background:var(--van-primary-color);color:var(--theme-button-primary-text,#fff);border-color:var(--van-primary-color)}button:disabled{opacity:.5;cursor:default}button:focus-visible,select:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
@media(max-width:600px){section{padding:15px}select{font-size:16px}h2{font-size:16px}}
</style>
