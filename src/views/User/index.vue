<template>
  <div class="page-user">
    <div class="profile-card" @click="handleEditProfile">
      <van-image
        round
        width="64"
        height="64"
        :src="userData.avatar"
        class="profile-avatar"
      />
      <div class="profile-info">
        <div class="nickname-row">
          <span class="nickname">{{ userData.username }}</span>
        </div>
        <div class="user-id">邮箱： {{ userData.email }}</div>
      </div>
      <van-icon name="arrow" color="#969799" size="16" />
    </div>

    <div class="menu-sections">
      <div class="section-title">安全与隐私</div>
      <van-cell-group inset class="app-card">
        <app-cell title="PIN 码访问锁定" label="进入系统需二次验证" center>
          <template #right-icon>
            <van-switch
              v-model="userStore.pinEnabled"
              size="22px"
              @change="onPinSwitch"
            />
          </template>
        </app-cell>
        <app-cell title="PIN 码管理" is-link center @click="goToPinManage" />

        <!-- TODO 注释 -->
        <div v-if="showDemoInfo"
          style="
            padding: 12px 16px;
            font-size: 13px;
            color: var(--van-green, #07c160);
            background: var(--van-green-bg, #f0f9eb);
          "
        >
          当前 PIN 码为 123456
        </div>
      </van-cell-group>

      <div class="section-title">系统管理</div>
      <van-cell-group inset class="app-card">
        <app-cell
          title="应用设置"
          icon="setting-o"
          is-link
          @click="$router.push('/user/app-settings')"
        />
        <app-cell
          title="文件资源管理"
          icon="photograph"
          is-link
          @click="$router.push('/user/resource-manage')"
        />
        <!-- 2026-11-21：AI 站点总开关（kill switch，动态免重启）。旗标存 ai_config.mode；
             关闭=前端 AI 入口隐藏 + 后端 /ai 链路 503（在途回复自然跑完），数据全保留，重开即恢复。
             env.AI_MODE=disabled 的部署不受此开关控制（硬总闸在环境层）。 -->
        <app-cell :border="false">
          <template #icon><van-icon name="chat-o" /></template>
          <div class="ai-switch-row">
            <div class="ai-switch-text">
              <div class="ai-switch-title">AI 助手（全站开关）</div>
              <div class="ai-switch-label">{{ aiSite.envLocked
                ? '当前部署未启用 AI（环境配置），开关不可用'
                : aiSite.enabled === undefined ? '读取状态中…' : aiSite.enabled
                  ? '已开启：AI 财经入口与对话可用' : '已关闭：AI 入口隐藏，进行中的回复自然完成' }}</div>
            </div>
            <van-switch :model-value="aiSite.enabled" size="22"
              :disabled="aiSite.busy || aiSite.loading || aiSite.envLocked"
              @update:model-value="setAiSiteMode" />
          </div>
        </app-cell>
      </van-cell-group>
    </div>

    <div class="logout-wrapper">
      <app-button block round type="danger" plain @click="onLogout"
        >退出当前登录</app-button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive } from "vue";
import { useRouter } from "vue-router";
import { showConfirmDialog } from 'vant';
import { showToast } from '@/utils/toast';
import { clearSession } from '@/utils/session';
import { useUserStore } from "@/stores/user";
import { authApi } from "@/utils/api/auth";
import { getAiCapabilities, putAiSiteMode } from "@/utils/api/ai";
import { securityApi } from "@/utils/api/security";

const router = useRouter();
const userStore = useUserStore();

const security = reactive({ hasPinSet: false });
const showDemoInfo = import.meta.env.VITE_APP_DEMO === 'true'

// 检查 PIN 设置状态（后端 + 本地双校验，首次加载时调用）
const checkPinStatus = async () => {
  try {
    const res = await securityApi.checkPin();
    // 200 = 已设置 PIN
    if (res.status === 200) {
      security.hasPinSet = true;
    } else {
      security.hasPinSet = false;
    }
  } catch (err) {
    // 400 或其他错误 = 未设置 PIN
    security.hasPinSet = false;
  }
  // 静默保存到 store，避免切换界面闪烁
  userStore.setPinState(security.hasPinSet, security.hasPinSet);
};

// 计算属性显示用户信息
const userData = computed(() => ({
  username: userStore.username,
  email: userStore.email,
  avatar: userStore.actualAvatar,
}));

// 获取用户信息（优先使用缓存，手动触发或刷新时获取最新数据）
const getUserInfo = async () => {
  // 如果不是强制刷新且已有缓存，则跳过
  if (userStore.hasUserInfo) return;

  try {
    const res = await authApi.getUserinfo();
    // 使用后端返回的完整用户数据更新 store
    userStore.setUserInfo(res.data);
  } catch (err) {
    console.error("获取用户信息失败:", err);
  }
};

// PIN码开关
const onPinSwitch = (checked) => {
  if (checked && !security.hasPinSet) {
    showToast("请先设置 PIN 码");
    userStore.pinEnabled = false;
  } else {
    userStore.pinEnabled = true;
    showToast("请到设置PIN码页面修改");
  }
};
// 跳转个人资料编辑页面
const handleEditProfile = () => {
  router.push("/profile-edit");
};
// 管理PIN码跳转
const goToPinManage = () => {
  router.push("/user/pin-manage");
};
// 退出登录
// 2026-11-21：AI 站点总开关（我的 → 系统管理）。enabled 取能力接口生效态；
// envLocked = 部署级 AI_MODE=disabled（旗标为空且能力关闭）时锁死开关。
const aiSite = reactive({ loading: false, busy: false, enabled: undefined, siteMode: null, envLocked: false });
async function loadAiSite() {
  if (aiSite.loading || aiSite.busy) return;
  aiSite.loading = true;
  try {
    const caps = await getAiCapabilities();
    aiSite.siteMode = caps.siteMode ?? null;
    aiSite.envLocked = caps.mode === "disabled" && aiSite.siteMode === null;
    aiSite.enabled = aiSite.envLocked ? false : aiSite.siteMode === "disabled" ? false : caps.enabled === true;
  } catch (_) { aiSite.enabled = undefined; }
  finally { aiSite.loading = false; }
}
async function setAiSiteMode(value) {
  if (aiSite.busy) return;
  const enabled = value === true;
  if (!enabled) {
    try { await showConfirmDialog({ title: "关闭 AI 助手", message: "关闭后 AI 入口隐藏、新对话拒绝；进行中的回复会自然完成，数据与历史保留。确定关闭？", confirmButtonText: "关闭", cancelButtonText: "取消" }); }
    catch { return; }
  }
  aiSite.busy = true;
  const previous = aiSite.enabled, previousMode = aiSite.siteMode;
  try {
    const result = await putAiSiteMode(enabled);
    aiSite.siteMode = result.siteMode;
    aiSite.enabled = result.enabled;
    showToast(enabled ? "AI 助手已开启" : "AI 助手已关闭");
  } catch (error) {
    aiSite.enabled = previous; aiSite.siteMode = previousMode;
    showToast(error?.message || "站点开关保存失败");
  } finally { aiSite.busy = false; }
}
const onLogout = async () => {
  showConfirmDialog({ title: "提醒", message: "确定退出登录？" }).then(
    async () => {
      // 🔒 安全整改 P1-17：统一清理会话痕迹。
      //    ① 先调后端 /auth/logout 清 httpOnly Cookie（JS 删不掉它）
      //    ② 再清登录标记、遗留 token、AES 会话密钥、API 响应缓存
      await clearSession();
      router.push("/login");
      showToast("已安全退出");
    }
  );
};

onMounted(() => {
  loadAiSite();
  getUserInfo();
  checkPinStatus();
});
</script>

<style scoped>
.page-user {
  background: var(--theme-bg-primary);
  height: 100vh;
  overflow-y: auto;
  padding-bottom: 30px;
}

.profile-card {
  background: var(--theme-bg-secondary);
  padding: 50px 20px 30px;
  display: flex;
  align-items: center;
  transition: background 0.2s;
}

.profile-card:active {
  background: var(--theme-bg-tertiary);
}

.profile-avatar {
  margin-right: 16px;
  border: 1px solid var(--theme-border);
}

.profile-info {
  flex: 1;
}

.nickname-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.nickname {
  font-size: 20px;
  font-weight: bold;
  color: var(--theme-text-primary);
}

.user-id {
  font-size: 13px;
  color: var(--theme-text-tertiary);
}

.section-title {
  padding: 20px 20px 10px;
  font-size: 13px;
  color: var(--theme-text-tertiary);
  font-weight: 500;
}

.app-card {
  border-radius: 12px;
  overflow: hidden;
}

.logout-wrapper {
  margin: 40px 24px;
}
.ai-switch-row{display:flex;align-items:center;gap:10px;width:100%}
.ai-switch-text{flex:1;min-width:0}
.ai-switch-title{color:var(--theme-text-primary)}
.ai-switch-label{margin-top:4px;font-size:12px;color:var(--theme-text-tertiary);line-height:1.4}
</style>
