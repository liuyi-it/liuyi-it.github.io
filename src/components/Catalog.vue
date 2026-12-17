<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { browse, type Site, type Card } from '../api/media'
import { explain } from '../ui'
import Grid from './Grid.vue'

const props = defineProps<{ sites: Site[]; keyword?: string; category?: string }>()
interface Results {
  site: Site
  page: number
  more: boolean
  cards: Card[]
  error: string
}
const results = ref<Results[]>([])
const loading = ref(false)
const items = computed(() => results.value.flatMap((result) => result.cards))
let controller: AbortController
async function load(pending: Results[]) {
  const signal = controller.signal
  loading.value = true
  const queue = pending.slice()
  async function worker() {
    while (!signal.aborted && queue.length) {
      const result = queue.shift()!
      result.error = ''
      try {
        const response = await browse(
          result.site,
          result.page + 1,
          props.category || '',
          props.keyword || '',
          signal,
        )
        if (signal.aborted) return
        const ids = new Set(result.cards.map((c) => c.id))
        const fresh = response.cards.filter((c) => !ids.has(c.id) && ids.add(c.id))
        result.cards.push(...fresh)
        result.page++
        result.more = response.more && fresh.length > 0
      } catch (e) {
        if (!signal.aborted) result.error = explain(e)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker))
  if (!signal.aborted) loading.value = false
}
watch(
  () => JSON.stringify([props.keyword, props.category, props.sites.map((s) => [s.id, s.api])]),
  () => {
    controller?.abort()
    controller = new AbortController()
    results.value = props.sites.map((site) => ({ site, page: 0, more: true, cards: [], error: '' }))
    void load(results.value)
  },
  { immediate: true },
)
onBeforeUnmount(() => controller.abort())
</script>
<template>
  <div v-for="result in results.filter((r) => r.error)" :key="result.site.id" class="error">
    {{ result.site.name }} · {{ result.error }}
    <button class="text" :disabled="loading" @click="load([result])">重试</button>
  </div>
  <Grid :items="items" :with-source="!!keyword" />
  <div v-if="loading" class="center" role="status">正在加载…</div>
  <div v-else-if="results.some((r) => r.more && !r.error)" class="center">
    <button @click="load(results.filter((r) => r.more && !r.error))">加载更多</button>
  </div>
  <p v-else-if="!items.length && !results.some((r) => r.error)" class="center">
    {{ keyword ? '没有找到匹配的影片' : '当前分类暂无影片' }}
  </p>
</template>
