<template>
  <div class="embed-bridge-page">
    <div class="embed-bridge-card">
      <van-icon :name="is429 ? 'clock-o' : 'warning-o'" class="bridge-icon" />
      <h1>{{ is429 ? '请求过于频繁' : '登录已失效' }}</h1>
      <p>{{ is429 ? 'AI 请求触发限流，请稍后再试。' : 'APP 登录态已过期，请返回 APP 重新登录。' }}</p>
      <app-button type="primary" round @click="goBack">返回 APP</app-button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';

// 请求层 forceLogin 硬跳 /login、限流硬跳 /429 的兜底页：
// 离线包没有主站登录页，这里只提示 + 桥接回原生。
defineOptions({ name: 'EmbedSessionExpired' });
const route = useRoute();
const is429 = computed(() => route.path === '/429');
function goBack() {
  try { window.AndroidBridge?.goBack(); } catch (e) { /* 桌面调试无桥 */ }
}
</script>

<style scoped>
.embed-bridge-page{height:100vh;display:grid;place-items:center;background:var(--theme-bg-primary);color:var(--theme-text-primary);padding:24px}
.embed-bridge-card{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;max-width:300px}
.bridge-icon{font-size:40px;color:var(--van-primary-color)}
h1{font-size:17px;margin:0}
p{font-size:13px;line-height:1.7;color:var(--theme-text-secondary);margin:0 0 8px}
</style>