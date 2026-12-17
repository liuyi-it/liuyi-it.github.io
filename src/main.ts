import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import Home from './views/Home.vue'
import Search from './views/Search.vue'
import Collection from './views/Collection.vue'
import Me from './views/Me.vue'
import Watch from './views/Watch.vue'
import { initLibrary, persistenceError } from './storage/library'
import { navigate } from './navigation'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/search', component: Search },
    { path: '/favorites', component: Collection },
    { path: '/history', component: Collection },
    { path: '/me', component: Me },
    { path: '/watch/:site/:id', name: 'watch', component: Watch, props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(_, __, saved) {
    return saved ?? { top: 0 }
  },
})

async function start() {
  try {
    await initLibrary()
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    persistenceError.value = '此浏览器无法打开 IndexedDB，请允许网站存储后重新加载。'
  }
  window.addEventListener('keydown', navigate)
  createApp(App).use(router).mount('#app')
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js')
      .catch((error) => console.warn('无法启用离线应用资源', error))
  }
}
void start()
