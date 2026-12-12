<template>
  <van-popup :show="show" position="right" teleport="body" class="session-settings-popup" :style="{ width: '100%', height: '100%' }" @update:show="close">
    <!-- 2026-11-11：只优化移动端，全屏面板为唯一形态（不做桌面窄抽屉分支） -->
    <section role="dialog" aria-modal="true" aria-labelledby="ai-session-settings-title" class="session-sheet" @keydown.esc.prevent="close">
      <div class="sheet-head">
        <div><h2 id="ai-session-settings-title">设置</h2><p>{{ providerLabel }}</p></div>
        <button aria-label="关闭设置" @click="close"><van-icon name="cross" /></button>
      </div>
      <div class="sheet-body">
        <!-- 2026-12-12：闲聊 / 分析 / 操作三种对话模式已合并为一种（固定按操作口径），不再提供模式选择。 -->
        <template v-if="businessEnabled">
          <p class="group-label"><span>能力授权</span></p>
          <div class="row-card">
            <button type="button" class="row-line" :disabled="busy" @click="emit('manageAuth')">
              <van-icon name="shield-o" class="rl-icon" />
              <span class="rl-main"><strong class="rl-title">本会话授权</strong><span class="rl-sub">查看、更新或撤回当前会话的授权。</span></span>
              <span class="pill" :class="{ off: !authGranted }">{{ authStateLabel }}</span>
              <van-icon name="arrow" class="rl-arrow" />
            </button>
          </div>
        </template>
        <p class="group-label"><span>个性化</span></p>
        <div class="row-card">
          <button type="button" class="row-line" :disabled="busy" @click="emit('openPersonalization')">
            <van-icon name="user-o" class="rl-icon" />
            <span class="rl-main"><strong class="rl-title">AI 个性化</strong><span class="rl-sub">查看和编辑记忆、用户画像与自定义规则。</span></span>
            <van-icon name="arrow" class="rl-arrow" />
          </button>
        </div>
        <p class="group-label"><span>模型</span></p>
        <div class="row-card">
          <button type="button" class="row-line" :disabled="busy" @click="emit('openModelSettings')">
            <van-icon name="setting-o" class="rl-icon" />
            <span class="rl-main"><strong class="rl-title">模型设置</strong><span class="rl-sub">接入商、API Key 与模型切换。</span></span>
            <van-icon name="arrow" class="rl-arrow" />
          </button>
          <button type="button" class="row-line budget-settings-entry" :disabled="busy" @click="emit('openBudgetSettings')">
            <van-icon name="balance-list-o" class="rl-icon" />
            <span class="rl-main"><strong class="rl-title">额度与超时</strong><span class="rl-sub">调整调用额度、Token 上限与等待时间。</span></span>
            <van-icon name="arrow" class="rl-arrow" />
          </button>
          <div class="thinking-line">
            <van-icon name="bulb-o" class="rl-icon" />
            <span class="rl-main"><strong class="rl-title">深度思考</strong><span class="rl-sub">{{ thinkingHint }}</span></span>
            <van-switch :model-value="thinkingEnabled" size="22" :disabled="busy || !thinkingSupported || thinkingRequired" @update:model-value="emit('toggleThinking')" />
          </div>
          <div class="thinking-line web-line">
            <van-icon name="search" class="rl-icon" />
            <span class="rl-main"><strong class="rl-title">联网搜索</strong><span class="rl-sub">{{ webSearchAvailable ? '开启后 AI 可检索公开网页并标注来源' : '站点尚未配置联网搜索源；改用 DeepSeek 或智谱接入商即可使用' }}</span></span>
            <van-switch :model-value="webSearchEnabled" size="22" :disabled="busy || !webSearchAvailable" @update:model-value="emit('toggleWebSearch')" />
          </div>
          <p class="web-billing-danger">联网搜索功能收费，具体参照供应商；一般而言该项为单独收费功能。</p>
        </div>
        <!-- 2026-11-11：全局审计日志唯一入口收在会话设置（全局枢纽），从接入商表单撤出；样式与行卡统一 -->
        <p class="group-label"><span>诊断</span></p>
        <div class="row-card">
          <button type="button" class="row-line" :disabled="busy" @click="traceOpen = true">
            <van-icon name="records-o" class="rl-icon" />
            <span class="rl-main"><strong class="rl-title">调用与错误日志</strong><span class="rl-sub">全链路审计：思考 / 调用 / 工具 / 门控。</span></span>
            <van-icon name="arrow" class="rl-arrow" />
          </button>
        </div>
      </div>
    </section>
    <AiTraceLogDrawer v-model:show="traceOpen" />
  </van-popup>
</template>
<script setup>
import { computed, ref } from 'vue';
import AiTraceLogDrawer from './AiTraceLogDrawer.vue';
import { useDialogBackGuard } from '@/composables/useDialogBackGuard';
const props = defineProps({
  show: Boolean,
  busy: Boolean,
  providerLabel: { type: String, default: '' },
  businessEnabled: Boolean,
  authGranted: Boolean,
  grantExpiresAt: { type: Number, default: null },
  thinkingEnabled: Boolean,
  thinkingSupported: Boolean,
  thinkingRequired: Boolean,
  webSearchEnabled: Boolean,
  webSearchAvailable: Boolean,
});
const emit = defineEmits(['update:show', 'manageAuth', 'openModelSettings', 'openBudgetSettings', 'openPersonalization', 'toggleThinking', 'toggleWebSearch']);
const traceOpen = ref(false);
function close() { emit('update:show', false); }
// 返回拦截：设置面板开着时按返回只关面板、路由留在聊天界面（不退 /ai 回主页）
useDialogBackGuard(() => props.show, close);
const authStateLabel = computed(() => {
  if (!props.authGranted) return '未授权';
  const date = props.grantExpiresAt ? new Date(props.grantExpiresAt) : null;
  return date && !isNaN(date) ? `已授权 · 至 ${date.getMonth() + 1}/${date.getDate()}` : '已授权';
});
const thinkingHint = computed(() => props.thinkingRequired ? '当前模型始终启用思考' : props.thinkingSupported ? '开启后回答更深入，耗时和用量增加' : '当前模型不支持思考开关');
</script>
<style scoped>
.session-settings-popup{background:var(--theme-bg-primary);color:var(--theme-text-primary)}
.session-sheet{display:flex;flex-direction:column;height:100%;box-sizing:border-box}
.sheet-head{flex-shrink:0;width:100%;max-width:560px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 14px) 16px 12px;border-bottom:1px solid var(--theme-border);box-sizing:border-box}
.sheet-head h2{font-size:17px;margin:0}
.sheet-head p{font-size:11px;color:var(--theme-text-secondary);margin:4px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sheet-head button{border:0;background:none;color:var(--theme-text-secondary);padding:6px;font-size:17px;cursor:pointer}
.sheet-body{flex:1;overflow-y:auto;width:100%;max-width:560px;margin:0 auto;padding:12px 16px 28px;box-sizing:border-box}
.group-label{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--theme-text-tertiary);margin:16px 2px 8px}
.group-label:first-child{margin-top:4px}
.row-card{border:1px solid var(--theme-border);border-radius:12px;background:var(--theme-bg-secondary);overflow:hidden}
.row-line{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:12px 14px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;box-sizing:border-box}
.row-line:disabled{opacity:.5;cursor:default}
.budget-settings-entry{border-top:1px solid var(--theme-border)}
.rl-icon{flex-shrink:0;width:20px;font-size:16px;color:var(--theme-text-secondary)}
.rl-main{flex:1;min-width:0}
.rl-title{display:block;font-size:13.5px;font-weight:500;color:var(--theme-text-primary)}
.rl-sub{display:block;font-size:11px;line-height:1.5;color:var(--theme-text-secondary);margin-top:2px}
.pill{flex-shrink:0;font-size:10.5px;line-height:1;padding:3px 8px;border-radius:999px;color:var(--van-success-color,#07c160);background:rgba(7,193,96,.12);white-space:nowrap}
.pill.off{color:var(--theme-text-secondary);background:var(--theme-bg-tertiary)}
.rl-arrow{flex-shrink:0;color:var(--theme-text-tertiary);font-size:13px}
.thinking-line{display:flex;align-items:center;gap:10px;padding:12px 14px;border-top:1px solid var(--theme-border)}.web-billing-danger{margin:0;padding:0 14px 12px;font-size:12px;line-height:1.6;color:var(--van-danger-color);font-weight:600}
button:focus-visible{outline:2px solid var(--van-primary-color);outline-offset:2px}
@media(max-width:600px){
  .sheet-head{padding:calc(env(safe-area-inset-top,0px) + 12px) 14px 10px}
  .sheet-head h2{font-size:15px}
  .sheet-body{padding:10px 14px max(24px,env(safe-area-inset-bottom))}
  .row-line,.thinking-line{padding:11px 12px;min-height:48px}
}
</style>
