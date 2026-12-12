<template>
  <div class="embed-bridge-page">
    <p>正在返回…</p>
  </div>
</template>

<script setup>
import { onMounted } from 'vue';

// Assistant.vue 的返回箭头 router-link 到 /finance：
// 离线包里没有账本页，直接桥接回原生（AiWebScreen 收到后 popBackStack）。
defineOptions({ name: 'EmbedBack' });
onMounted(() => {
  try { window.AndroidBridge?.goBack(); } catch (e) { /* 桌面调试无桥 */ }
});
</script>

<style scoped>
.embed-bridge-page{height:100vh;display:grid;place-items:center;background:var(--theme-bg-primary);color:var(--theme-text-secondary);font-size:13px}
</style>