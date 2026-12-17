<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Search, Trash2 } from '@lucide/vue'
import { library, active, change } from '../storage/library'
import { panel } from '../ui'
import Catalog from '../components/Catalog.vue'

const input = ref('')
const keyword = ref('')
const all = ref(false)
const available = computed(() => library.value.sites.filter((site) => site.searchable))
const targets = computed(() =>
  all.value ? available.value : available.value.filter((s) => s.id === active.value?.id),
)
watch(
  // 切换或更新媒体源时作废上次提交，避免把旧关键词发送到新接口。
  () =>
    JSON.stringify([library.value.selected, available.value.map((site) => [site.id, site.api])]),
  () => {
    input.value = keyword.value = ''
    all.value = false
  },
)
function submit(value: string) {
  const word = value.trim()
  if (!word || !targets.value.length) return
  input.value = keyword.value = word
  void change((data) => {
    data.searches = [word, ...data.searches.filter((s) => s !== word)].slice(0, 15)
  })
}
</script>
<template>
  <div>
    <h1>搜索</h1>
    <form class="row field" @submit.prevent="submit(input)">
      <input
        type="search"
        placeholder="搜索片名"
        aria-label="搜索片名"
        v-model="input"
        maxlength="100"
        @input="keyword = ''"
        required
      />
      <button class="accent" :disabled="!targets.length"><Search />搜索</button>
    </form>
    <label
      class="row option"
      v-if="available.length > 1 || (!active?.searchable && available.length)"
    >
      <input type="checkbox" v-model="all" @change="keyword = ''" />发送到全部可搜索的媒体源（{{
        available.length
      }}
      个）
    </label>
    <div v-if="!targets.length" class="center">
      <p>{{ active ? '当前媒体源不支持搜索' : '请先添加媒体源' }}</p>
      <button @click="panel = 'sources'">管理媒体源</button>
    </div>
    <Catalog v-else-if="keyword" :sites="targets" :keyword="keyword" />
    <template v-else-if="library.searches.length">
      <div class="between">
        <h2>搜索历史</h2>
        <button
          class="icon"
          aria-label="清空搜索历史"
          @click="change((data) => (data.searches = []))"
        >
          <Trash2 />
        </button>
      </div>
      <div class="row wrap">
        <button v-for="word in library.searches" :key="word" @click="submit(word)">
          {{ word }}
        </button>
      </div>
    </template>
  </div>
</template>
