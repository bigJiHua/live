import { getCurrentScope, onScopeDispose, ref, watch } from 'vue';

// P1-③（借鉴 chat-demo useThrottleMarkdownRender 模式）：reveal 逐字动画每 40ms 推一次
// 文本，分段+lexer+渲染随之高频重算。本 composable 把活跃期内的文本更新合并到 ~80ms
// 一次；非活跃（终态/切换消息/出错）立即直通，终态 HTML 与不节流逐字节一致。
export function useThrottledText(source, isActive, { interval = 80, schedule, cancelSchedule } = {}) {
  const throttled = ref(typeof source.value === 'string' ? source.value : '');
  const setTimeoutFn = schedule || ((callback, delay) => setTimeout(callback, delay));
  const clearTimeoutFn = cancelSchedule || (timer => clearTimeout(timer));
  let timer = null;
  function flush() {
    if (timer != null) { clearTimeoutFn(timer); timer = null; }
    throttled.value = source.value;
  }
  const stop = watch([source, isActive], ([text, active]) => {
    if (!active) { flush(); return; }
    if (timer != null) return;
    timer = setTimeoutFn(() => { timer = null; throttled.value = source.value; }, interval);
    timer?.unref?.();
  }, { immediate: true });
  function dispose() {
    stop();
    if (timer != null) { clearTimeoutFn(timer); timer = null; }
  }
  if (getCurrentScope()) onScopeDispose(dispose);
  return { throttled, flush, dispose };
}