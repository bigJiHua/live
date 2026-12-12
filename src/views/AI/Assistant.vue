<template>
  <div class="chat-page">
    <header class="chat-header">
      <div class="header-inner">
        <router-link to="/finance" class="back-link" aria-label="返回账本"><van-icon name="arrow-left" /></router-link>
        <div class="chat-title">
          <strong>财务助手</strong>
          <span class="provider-tag" :title="connectionLabel">{{ connectionLabel }}</span>
        </div>
        <nav class="header-actions" aria-label="对话操作">
          <button type="button" class="new-chat" :disabled="busy" aria-label="新对话" @click="newConversation"><van-icon name="plus" /><span class="btn-text">新对话</span></button>
          <button type="button" class="history-button" aria-label="历史记录" aria-haspopup="dialog" :aria-expanded="historyOpen" :disabled="historyLoading" @click="openHistory"><van-icon name="clock-o" /><span class="btn-text">历史</span></button>
          <button type="button" class="settings-button" aria-label="设置" aria-haspopup="dialog" @click="sessionSettingsOpen = true"><van-icon name="setting-o" /></button>
        </nav>
      </div>
    </header>

    <div ref="scrollArea" class="chat-scroll" role="log" aria-label="聊天记录" :aria-live="chatActivity ? 'off' : 'polite'" :aria-busy="chatActivity" @scroll="onScrollAreaScroll">
      <div class="chat-content">
        <section v-if="!messages.length" class="welcome" aria-labelledby="ai-welcome-title">
          <div class="welcome-intro">
            <div class="welcome-icon"><van-icon name="chat-o" /></div>
            <h1 id="ai-welcome-title">今天想处理什么？</h1>
            <p>说说你要查什么、记什么。涉及入账时，先看草稿，再由你确认。</p>
          </div>
          <div class="starter-head"><h2>从一个示例开始</h2><p id="ai-starter-note">{{ hasOtherInput ? '已保留你输入的内容' : '只填入输入框，不会自动发送' }}</p></div>
          <div class="suggestions">
            <button v-for="starter in starters" :key="starter.label" type="button"
              :disabled="starterDisabled" aria-describedby="ai-starter-note" @click="useStarter(starter)">
              <span class="starter-icon"><van-icon :name="starter.icon" aria-hidden="true" /></span>
              <span class="starter-copy"><strong>{{ starter.label }}</strong><span>{{ starter.prompt }}</span></span>
              <van-icon class="starter-arrow" name="arrow" aria-hidden="true" />
            </button>
          </div>
        </section>
        <AssistantMessage v-for="item in captureBatches.visible" :key="item.id" :item="item"
          :capture-batch="captureBatches.members.get(item)"
          :busy="busy" :transfer-busy="transferBusy" :activity-clock="activityClock"
          :can-regenerate="canRegenerate(item)" :can-reask="canReask(item)"
          :conversation-id="conversationId" :financial-input-open="financialInputOpen(item)" :financial-choices="financialChoices(item)"
          :pending-task-visible="pendingTaskVisible(item)" :business-continuation-visible="businessContinuationVisible(item)"
          :ask-user-visible="askUserVisible(item)" :ask-user-card="deriveAskUser(item)"
          :capture-card-visible="captureCardVisible(item)"
          :capture-card-progress="item.captureCard ? captureCardProgress(item) : null"
          @toggle-activities="toggleActivities" @preview-image="previewImage"
          @retry-turn="retryTurn" @recover-reply="recoverReply" @open-grant-dialog="openGrantDialog"
          @reject-authorization="rejectAuthorization" @regenerate="regenerate" @reask-turn="reaskTurn"
          @update-proposal="updateProposal" @update-draft="updateDraft" @card-working="setCardWorking"
          @apply-financial-check="applyFinancialCheck" @create-financial-draft="createFinancialDraft"
          @cancel-financial-candidate="cancelFinancialCandidate" @recover-financial-candidate="recoverFinancialCandidate"
          @resume-pending-task="resumePendingTask" @select-business-continuation="selectBusinessContinuation"
          @resolve-ask-user="resolveAskUser" @confirm-capture="confirmCapture"
          @update-pending-draft="updatePendingDraft"
          @reveal-progress="revealProgress" @reveal-complete="revealComplete" @expand-chart="openChartViewer" />
      </div>
    </div>

    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ replyAnnouncement }}</p>
    <AssistantComposer ref="composerRef" v-model="input" :capability="capability"
      :initializing="initializing" :connection-error="connectionError" :settings-notice="settingsNotice"
      :image-attachment="imageAttachment" :image-busy="imageBusy" :image-error="imageError"
      :ask-pending="askPending"
      v-model:image-consent="imageConsent" v-model:image-consent-remembered="imageConsentRemembered"
      :provider-name="providerName" :busy="busy" :transfer-busy="transferBusy" :can-send="canSend"
      :streaming-active="streamingActive" :request-active="requestActive" :is-narrow="isNarrow"
      v-model:model-picker-open="modelPickerOpen" :model-label="modelLabel" :model-options="modelOptions"
      :model-loading="modelLoading" :model-error="modelError" :current-model="currentModel" :settings-busy="settingsBusy"
      :thinking-supported="thinkingSupported" :thinking-required="thinkingRequired" :thinking-enabled="thinkingEnabled"
      :web-search-available="webSearchAvailable" :web-search-enabled="webSearchEnabled" :usage-stats="usageStats" :conversation-id="conversationId"
      :jump-visible="pendingJumpVisible" :jump-pending="chatActivity"
      @send="send()" @stop="stopStream" @preview-image="previewImage" @clear-image="clearImage" @select-image="selectImage"
      @open-model-picker="openModelPicker" @switch-model="switchModel" @toggle-thinking="toggleThinking" @toggle-web-search="toggleWebSearch"
      @open-settings="openModelSettings" @jump="bottom" />
    <AiSessionSettingsDialog v-model:show="sessionSettingsOpen" :busy="settingsUiBusy" :provider-label="providerName" :business-enabled="businessEnabled" :auth-granted="authGranted" :grant-expires-at="authGranted ? grant?.expiresAt ?? null : null" :thinking-enabled="thinkingEnabled" :thinking-supported="thinkingSupported" :thinking-required="thinkingRequired" :web-search-enabled="webSearchEnabled" :web-search-available="webSearchAvailable" @manage-auth="openGrantDialog()" @open-model-settings="openModelSettingsFromSession" @open-budget-settings="openBudgetSettingsFromSession" @open-personalization="openPersonalizationFromSession" @toggle-thinking="toggleThinking" @toggle-web-search="toggleWebSearch" />

    <AiAuthDialog :show="authDialogOpen" :busy="transferBusy" :error="authError" :access="authorizationAccess"
      :reason="pendingGrantEntry?.authorizationRequest?.reason || pendingGrantEntry?.reason" :mode="authDialogMode" :saved-lifetime="grant?.lifetime"
      :provider-label="pendingGrantEntry?.authorizationRequest?.providerHost || capability?.provider || providerName"
      :continuation="authorizationContinuation" :request-block="authorizationBlock"
      @save="grantAuth" @revoke="revokeAuth" @reject="rejectAuthorization(pendingGrantEntry)" @close="closeGrantDialog" />
    <AssistantHistory v-model:show="historyOpen" :is-narrow="isNarrow" :list="historyList"
      :loading="historyLoading" :error="historyError" :current-conversation-id="conversationId" :busy="busy"
      @new-conversation="newConversation" @resume="resumeConversation" @remove="removeConversation" @retry="openHistory" />
    <!-- 图表放大查看器：全屏白色界面，AiMermaid 点击右上角放大后经 AssistantMessage 上抛到这里 -->
    <AiMermaidViewer :open="!!chartViewerCode" :code="chartViewerCode" @close="openChartViewer('')" />
  </div>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { projectAiCaptureBatches } from '@/utils/aiMessages';

import AiSessionSettingsDialog from '@/components/ai/AiSessionSettingsDialog.vue';
import AiAuthDialog from '@/components/ai/AiCapabilityAuthorizationDialog.vue';
import AiMermaidViewer from '@/components/ai/AiMermaidViewer.vue';
import AssistantMessage from './assistant/components/AssistantMessage.vue';
import AssistantComposer from './assistant/components/AssistantComposer.vue';
import AssistantHistory from './assistant/components/AssistantHistory.vue';
import { assistantServices } from './assistant/assistantServices.js';
import { useAssistantController } from './assistant/useAssistantController.js';

defineOptions({ name: 'AiAssistant' });
const route = useRoute();
const assistant = useAssistantController({ services: assistantServices, route, router: useRouter() });
const {
  capability, initializing, connectionError, messages, conversationId, input,
  busy, transferBusy, settingsUiBusy, businessEnabled, canSend,
  sessionSettingsOpen, settingsBusy, settingsNotice,
  grant, authGranted, authDialogOpen, authDialogMode, authError, pendingGrantEntry,
  imageAttachment, imageConsent, imageConsentRemembered, imageBusy, imageError,
  streamingActive, requestActive, activityClock, scrollArea, composerRef, isNarrow,
  chatActivity, replyAnnouncement, pendingJumpVisible,
  providerName, currentModel, modelLabel, modelPickerOpen, modelOptions, modelLoading, modelError,
  thinkingEnabled, thinkingSupported, thinkingRequired, webSearchEnabled, webSearchAvailable, toggleWebSearch,
  historyOpen, historyList, historyLoading, historyError,
  send, stopStream, canRegenerate, regenerate, canReask, reaskTurn, retryTurn, recoverReply,
  updateProposal, updateDraft, setCardWorking, financialInputOpen, financialChoices, applyFinancialCheck,
  createFinancialDraft, cancelFinancialCandidate, recoverFinancialCandidate,
  pendingTaskVisible, resumePendingTask, businessContinuationVisible, selectBusinessContinuation,
  deriveAskUser, askUserVisible, resolveAskUser, captureCardVisible, captureCardProgress, confirmCapture, updatePendingDraft,
  grantAuth, revokeAuth, openGrantDialog, closeGrantDialog, rejectAuthorization, authorizationAccess, authorizationBlock,
  clearImage, selectImage, previewImage, toggleActivities, bottom, onScrollAreaScroll, revealProgress, revealComplete,
  openModelPicker, switchModel, toggleThinking, openModelSettings, openModelSettingsFromSession, openPersonalizationFromSession, openBudgetSettingsFromSession,
  settingsChanged, newConversation, openHistory, resumeConversation, removeConversation,
} = assistant;

const captureBatches = computed(() => projectAiCaptureBatches(messages.value, conversationId.value));

const starters = [
  { label: '记一笔', icon: 'edit', prompt: '今天午饭花了 28 元' },
  { label: '查收支', icon: 'chart-trending-o', prompt: '这个月的钱主要花在哪？' },
  { label: '设预算', icon: 'balance-list-o', prompt: '设一个每月 600 元的餐饮预算' },
  { label: '加提醒', icon: 'clock-o', prompt: '明天下午三点提醒我拿快递' },
];
const selectedStarter = ref('');
watch(conversationId, () => { selectedStarter.value = ''; });
watch(input, value => { if (value !== selectedStarter.value) selectedStarter.value = ''; });
const hasOtherInput = computed(() => Boolean(imageAttachment.value || (input.value.trim() && input.value !== selectedStarter.value)));
const starterDisabled = computed(() => busy.value || !capability.value?.enabled || !businessEnabled.value || hasOtherInput.value);
const connectionLabel = computed(() => initializing.value ? '正在连接…' : capability.value?.enabled ? providerName.value : 'AI 未启用');
const authorizationContinuation = computed(() => pendingGrantEntry.value?.retryAction ? '授权后只会重试生成草稿，不会入账。'
  : pendingGrantEntry.value?.turn ? '授权成功后会继续刚才的请求。' : '');
function useStarter(starter) {
  if (starterDisabled.value) return;
  selectedStarter.value = starter.prompt;
  input.value = starter.prompt;
  composerRef.value?.focusInput();
}

// 2026-11-17：最近一轮的模型消耗（tokens + 上下文规模），供输入框下方的消耗入口展示。
// 2026-11-17：图表放大查看器（AiMermaid emit 上抛、页面层单例挂载，多图共用一个实例）。
const chartViewerCode = ref('');
function openChartViewer(code) { chartViewerCode.value = code || ''; }
// 澄清卡待答时输入框引导（PLAN_AI_CLARIFY_20261121）：最新一张 open 卡之后没有用户消息才引导。
const askPending = computed(() => {
  const list = Array.isArray(messages.value) ? messages.value : [];
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const entry = list[index];
    if (entry?.role === 'user') return false;
    if (entry?.role === 'assistant' && entry.askUser)
      return Boolean(askUserVisible(entry) && deriveAskUser(entry)?.status === 'open');
  }
  return false;
});
// 取最近一条带用量的助手消息；没有用量时不显示入口。
const usageStats = computed(() => {
  const list = Array.isArray(messages.value) ? messages.value : [];
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const entry = list[index];
    if (entry?.role !== 'assistant') continue;
    if (!entry.usage && !entry.context) continue;
    return { usage: entry.usage || null, context: entry.context || null, model: entry.turn?.model || null };
  }
  return null;
});

onMounted(assistant.initialize);
onBeforeUnmount(assistant.dispose);
</script>

<style scoped>
.chat-page {
  --ai-layout-width: 800px; --ai-layout-gutter: 20px;
  --ai-body-size: 14px; --ai-label-size: 11px; --ai-title-size: 13px;
  --ai-money-size: 24px; --ai-card-padding: 12px; --ai-card-gap: 8px;
  --van-popover-background: var(--theme-bg-secondary);
  --van-popover-arrow-color: var(--theme-bg-secondary); --van-popover-radius: 12px;
  height: 100%; display: flex; flex-direction: column; overflow: hidden;
  color: var(--theme-text-primary); background: var(--theme-bg-primary);
}
button { font: inherit; cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible, .back-link:focus-visible { outline: 2px solid var(--van-primary-color); outline-offset: 2px; }
.chat-header { flex-shrink: 0; border-bottom: 1px solid var(--theme-border); }
.header-inner {
  box-sizing: border-box; max-width: var(--ai-layout-width); margin: auto; display: flex; align-items: center; gap: 10px;
  padding: calc(env(safe-area-inset-top, 0px) + 6px) var(--ai-layout-gutter) 6px;
}
.back-link, .header-actions button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; border: 0; border-radius: 10px; background: transparent;
  color: var(--theme-text-secondary); padding: 0 10px; white-space: nowrap;
}
.back-link, .settings-button { min-width: 44px; }
.back-link { box-sizing: border-box; flex-shrink: 0; width: 44px; padding: 0; }
.back-link, .header-actions .van-icon { font-size: 18px; }
.header-actions { margin-left: auto; display: flex; gap: 4px; flex-shrink: 0; }
.header-actions button { font-size: 13px; }
.header-actions .new-chat { color: var(--van-primary-color); background: var(--van-primary-color-light); }
.chat-title { display: grid; gap: 2px; min-width: 0; }
.chat-title strong { overflow: hidden; text-overflow: ellipsis; font-size: 16px; white-space: nowrap; }
.provider-tag { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--theme-text-secondary); font-size: 11px; }
.chat-scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.chat-content { box-sizing: border-box; max-width: var(--ai-layout-width); margin: auto; padding: 24px var(--ai-layout-gutter); }
.welcome { max-width: 640px; margin: 28px auto; }
.welcome-intro {
  padding: 26px; border: 1px solid var(--theme-border); border-radius: 22px;
  background: var(--theme-bg-secondary);
  background: linear-gradient(115deg, var(--van-primary-color-light), var(--theme-bg-secondary) 72%);
}
.welcome-icon {
  display: grid; place-items: center; width: 46px; height: 46px; border-radius: 15px;
  background: var(--theme-bg-secondary); color: var(--van-primary-color); font-size: 23px;
}
.welcome h1 { font-size: 29px; letter-spacing: -.035em; margin: 14px 0 6px; }
.welcome p { font-size: 13px; line-height: 1.65; color: var(--theme-text-secondary); margin: 0; }
.starter-head { display: flex; align-items: baseline; gap: 6px 14px; flex-wrap: wrap; margin: 22px 0 10px; }
.starter-head h2 { font-size: 14px; margin: 0; }
.starter-head p { font-size: 11px; }
.suggestions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.suggestions button {
  display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 68px;
  padding: 10px 12px; text-align: left; border: 1px solid var(--theme-border); border-radius: 14px;
  background: var(--theme-bg-secondary); color: var(--theme-text-primary);
}
.starter-icon {
  display: grid; place-items: center; flex-shrink: 0; width: 34px; height: 34px;
  border-radius: 10px; background: var(--van-primary-color-light); color: var(--van-primary-color); font-size: 16px;
}
.starter-copy { display: grid; gap: 3px; min-width: 0; line-height: 1.45; overflow-wrap: anywhere; }
.starter-copy strong { font-size: 13px; }
.starter-copy > span { font-size: 12px; color: var(--theme-text-secondary); }
.starter-arrow { margin-left: auto; color: var(--theme-text-tertiary); }
@media (hover: hover) {
  .back-link:hover, .header-actions button:not(:disabled):hover { background: var(--theme-bg-tertiary); }
  .suggestions button:not(:disabled):hover { border-color: var(--van-primary-color); }
}
@media (max-width: 600px) {
  .chat-page { --ai-layout-gutter: 12px; --ai-body-size: 13px; --ai-title-size: 12px; --ai-money-size: 22px; --ai-card-padding: 10px; --ai-card-gap: 6px; }
  .header-inner { gap: 2px; padding-right: 6px; padding-left: 6px; }
  .chat-title strong { font-size: 14px; }
  .provider-tag { font-size: 10px; }
  .header-actions { gap: 2px; }
  .header-actions button { min-width: 44px; padding: 0; }
  .btn-text { display: none; }
  .chat-content { padding-block: 12px 16px; }
  .welcome { margin: 4px auto 16px; }
  .welcome-intro { padding: 16px; border-radius: 17px; }
  .welcome-icon { width: 36px; height: 36px; font-size: 18px; border-radius: 11px; }
  .welcome h1 { font-size: 22px; margin-top: 10px; }
  .starter-head { margin-top: 16px; }
  .suggestions { gap: 8px; }
  .suggestions button { gap: 7px; padding: 8px; }
  .starter-icon { width: 28px; height: 28px; }
  .starter-arrow { display: none; }
}
@media (max-width: 340px) { .suggestions { grid-template-columns: minmax(0, 1fr); } }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
</style>
