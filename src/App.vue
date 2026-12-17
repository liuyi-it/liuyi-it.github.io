<script setup lang="ts">
import { House, Search, Heart, UserRound, Layers3, ChevronDown } from '@lucide/vue'
import { active, persistenceError } from './storage/library'
import { message, panel } from './ui'
import SourceDialog from './components/SourceDialog.vue'

const tabs = [
  { to: '/', name: '首页', icon: House },
  { to: '/search', name: '搜索', icon: Search },
  { to: '/favorites', name: '收藏', icon: Heart },
  { to: '/me', name: '我的', icon: UserRound },
]
</script>

<template>
  <header class="mast">
    <div class="frame row">
      <RouterLink class="brand row" to="/"
        ><img width="37" height="37" alt="" src="/icon.svg" />片屿</RouterLink
      >
      <nav class="row" aria-label="主导航">
        <RouterLink v-for="tab of tabs" :key="tab.to" :to="tab.to" class="row"
          ><component :is="tab.icon" />{{ tab.name }}</RouterLink
        >
      </nav>
      <button class="source-switch" aria-label="管理媒体源" @click="panel = 'sources'">
        <Layers3 /><span>{{ active?.name || '媒体源' }}</span
        ><ChevronDown :size="15" />
      </button>
    </div>
  </header>
  <main class="frame">
    <p v-if="persistenceError" class="error" role="alert">{{ persistenceError }}</p>
    <RouterView v-slot="{ Component, route }">
      <KeepAlive include="Home,Search"><component :is="Component" :key="route.path" /></KeepAlive>
    </RouterView>
  </main>
  <SourceDialog v-if="panel" :key="panel" />
  <div role="status" class="toast" v-if="message">{{ message }}</div>
</template>
