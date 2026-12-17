<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  FileJson,
  Link2,
  ChevronRight,
  ShieldCheck,
  Smartphone,
  BookOpen,
  History,
  Play,
} from '@lucide/vue'
import { panel, explain } from '../ui'
import { active, library } from '../storage/library'
import { categories, type Category } from '../api/media'
import { clock } from '../player/playlist'
import Catalog from '../components/Catalog.vue'

const guides = [
  { title: '配置说明', note: '查看支持的媒体源格式', icon: BookOpen, panel: 'format' },
  { title: '添加到桌面', note: '从手机主屏幕快速打开', icon: Smartphone, panel: 'install' },
  { title: '隐私与数据', note: '了解本地存储和网络访问', icon: ShieldCheck, panel: 'privacy' },
] as const
const options = ref<Category[]>([])
const category = ref('')
const warning = ref('')
watch(
  [() => active.value?.id, () => active.value?.api],
  async (_, __, cleanup) => {
    options.value = []
    category.value = ''
    warning.value = ''
    if (!active.value) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const data = await categories(active.value, controller.signal)
      if (!controller.signal.aborted) options.value = data
    } catch (e) {
      if (!controller.signal.aborted) warning.value = '分类读取失败 · ' + explain(e)
    }
  },
  { immediate: true },
)
</script>
<template>
  <div v-if="!active" class="landing">
    <section class="hero">
      <div class="intro">
        <div class="eyebrow"><i></i>私人媒体库</div>
        <h1>开启你的私人影院</h1>
        <p>导入本地配置或添加订阅，<br class="compact" />开始浏览和播放。</p>
        <div class="row wrap actions">
          <button class="accent" @click="panel = 'file'"><FileJson />导入 JSON 文件</button>
          <button @click="panel = 'subscription'"><Link2 />添加订阅地址</button>
        </div>
      </div>
    </section>
    <h2 class="guide-title">使用指南</h2>
    <div class="guides">
      <button v-for="guide of guides" :key="guide.panel" @click="panel = guide.panel">
        <span class="tile"><component :is="guide.icon" /></span>
        <span
          >{{ guide.title }}<small>{{ guide.note }}</small></span
        >
        <ChevronRight />
      </button>
    </div>
    <footer>请仅导入可信且有授权的媒体源</footer>
  </div>
  <div v-else>
    <div v-if="library.history.length" class="resume">
      <RouterLink
        class="row"
        :to="{
          name: 'watch',
          params: { site: library.history[0].site, id: library.history[0].id },
        }"
      >
        <span class="tile"><Play /></span>
        <span
          >继续观看 · {{ library.history[0].title
          }}<small
            >{{ library.history[0].episode }} · {{ clock(library.history[0].position) }}</small
          ></span
        >
      </RouterLink>
      <RouterLink class="row" to="/history"><History />历史</RouterLink>
    </div>
    <h1>最近更新</h1>
    <div v-if="options.length" class="row chips">
      <button :aria-pressed="!category" @click="category = ''">全部</button>
      <button
        v-for="item of options"
        :key="item.id"
        :aria-pressed="item.id === category"
        @click="category = item.id"
      >
        {{ item.name }}
      </button>
    </div>
    <p v-if="warning">{{ warning }}</p>
    <Catalog :sites="[active]" :category="category" />
  </div>
</template>
