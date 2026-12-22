import { createApp } from 'vue'
import './styles/main.css'
import { bootstrapRosterFromCache } from './data/roster'

void (async () => {
  // 先把上次缓存到本机的远端名册应用到响应式角色表（只读 localStorage，不等待网络），
  // 再加载依赖角色数据的 store / App，这样首屏就能直接用上新角色，网络请求在后台进行。
  bootstrapRosterFromCache()
  const { default: App } = await import('./App.vue')
  createApp(App).mount('#app')
})()
