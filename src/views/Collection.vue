<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { library, change, same } from '../storage/library'
import type { Card } from '../api/media'
import Grid from '../components/Grid.vue'
const route = useRoute()
const history = computed(() => route.path === '/history')
const key = computed(() => (history.value ? 'history' : 'favorites'))
const title = computed(() => (history.value ? '观看历史' : '我的收藏'))
const items = computed(() => library.value[key.value])
const edit = ref(false)
function remove(card: Card) {
  void change((data) => {
    if (history.value) data.history = data.history.filter((c) => !same(c, card))
    else data.favorites = data.favorites.filter((c) => !same(c, card))
  })
}
function clear() {
  if (confirm('确定清空' + title.value + '吗？')) void change((data) => (data[key.value] = []))
}
</script>
<template>
  <div class="between">
    <h1>{{ title }}</h1>
    <div class="row" v-if="items.length">
      <button v-if="edit" class="text danger" @click="clear">清空</button>
      <button @click="edit = !edit">{{ edit ? '完成' : '管理' }}</button>
    </div>
  </div>
  <Grid v-if="items.length" :items="items" with-source :removable="edit" @remove="remove" />
  <div class="center" v-else>
    <p>{{ history ? '还没有观看记录' : '还没有收藏的影片' }}</p>
    <RouterLink to="/" class="link">去首页看看</RouterLink>
  </div>
</template>
