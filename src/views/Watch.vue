<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Heart, ArrowUpDown, ArrowUpRight, SkipForward } from '@lucide/vue'
import { detail, type Detail } from '../api/media'
import { library, change, asCard, same, bookmark } from '../storage/library'
import { preferred, alternative, clock } from '../player/playlist'
import VideoPlayer from '../player/VideoPlayer.vue'
import { explain, toast } from '../ui'

const props = defineProps<{ site: string; id: string }>()
const router = useRouter()
const source = computed(() => library.value.sites.find((s) => s.id === props.site))
const favorite = computed(() => library.value.favorites.some((item) => same(item, props)))
const movie = ref<Detail>()
const player = ref<InstanceType<typeof VideoPlayer>>()
const line = ref(0)
const index = ref(0)
const current = computed(() => movie.value?.lines[line.value])
const episode = computed(() => current.value?.episodes[index.value])
const reversed = ref(false)
const episodes = computed(() => {
  const entries = current.value?.episodes.map((e, i) => ({ name: e.name, i })) || []
  return reversed.value ? entries.reverse() : entries
})
const hasNext = computed(() => index.value + 1 < episodes.value.length)
const error = ref('')
const playbackError = ref('')
const resume = ref(0)
const rate = ref(library.value.preferences.rate)
const autoplay = ref(false)
const tried = new Set<number>()
const controller = new AbortController()
function back() {
  if (window.history.state?.back) router.back()
  else void router.replace('/')
}
async function open() {
  error.value = ''
  if (!source.value) {
    error.value = '本地没有对应的媒体源'
    return
  }
  try {
    movie.value = await detail(source.value, props.id, controller.signal)
    const saved = library.value.history.find((item) => same(item, props))
    const initial = preferred(movie.value.lines, saved)
    line.value = initial.line
    index.value = initial.episode
    if (saved && episode.value?.name === saved.episode) resume.value = saved.position
  } catch (e) {
    if (!controller.signal.aborted) error.value = explain(e)
  }
}
function toggle() {
  const card = asCard(movie.value!)
  void change((data) => {
    if (data.favorites.some((item) => same(item, card)))
      data.favorites = data.favorites.filter((item) => !same(item, card))
    else data.favorites.unshift(card)
  })
}
function save(line: string, episode: string, position: number, duration: number) {
  const item = { ...asCard(movie.value!), line, episode, position, duration, updated: Date.now() }
  void change((data) => bookmark(data, item))
}
function select(l: number, i: number, position = 0, automatic = false) {
  if (!automatic) tried.clear()
  line.value = l
  index.value = i
  resume.value = position
  playbackError.value = ''
  autoplay.value = true
}
function switchLine(l: number) {
  if (l === line.value) return
  const sameIndex = movie.value!.lines[l].episodes.findIndex((e) => e.name === episode.value?.name)
  const position = player.value?.position() ?? resume.value
  select(l, Math.max(0, sameIndex), sameIndex === -1 ? 0 : position)
}
function next() {
  if (hasNext.value) select(line.value, index.value + 1)
}
function failed(reason: string, position: number) {
  tried.add(line.value)
  const fallback =
    library.value.preferences.fallback &&
    alternative(movie.value!.lines, episode.value!.name, tried)
  if (fallback) {
    select(fallback.line, fallback.episode, position, true)
    toast('播放失败，已切换到 ' + current.value?.name)
  } else {
    playbackError.value = reason
    resume.value = position
  }
}

onMounted(open)
onBeforeUnmount(() => controller.abort())
</script>
<template>
  <div>
    <button class="text back" @click="back"><ArrowLeft />返回</button>
    <div v-if="error" class="center">
      <p class="error">{{ error }}</p>
      <button v-if="source" @click="open">重新加载</button>
    </div>
    <div v-else-if="!movie" class="center" role="status">正在读取影片…</div>
    <div v-else class="watch">
      <div class="watch-main">
        <div v-if="!episode || !current" class="screen center">暂无兼容的 HTTPS 播放地址</div>
        <div v-else-if="episode.kind === 'page'" class="screen center">
          <p>此线路提供播放网页或未识别的地址。可切换直连线路，或在新窗口打开原地址。</p>
          <a class="link row" target="_blank" rel="noopener noreferrer" :href="episode.url"
            >打开原地址<ArrowUpRight
          /></a>
        </div>
        <div v-else-if="playbackError" class="screen center">
          <p class="error">{{ playbackError }}</p>
          <button @click="select(line, index, resume)">重试</button>
        </div>
        <VideoPlayer
          ref="player"
          v-else
          :key="line + '-' + index"
          :line="current.name"
          :episode="episode"
          :resume="resume"
          :rate="rate"
          :autoplay="autoplay"
          @speed="rate = $event"
          @failed="failed"
          @save="save"
          @ended="library.preferences.next && next()"
        >
          <button v-if="hasNext" class="text" @click="next"><SkipForward />下一集</button>
        </VideoPlayer>
        <div class="between">
          <h1>{{ movie.title }}</h1>
          <button @click="toggle" :aria-pressed="favorite">
            <Heart :fill="favorite ? 'currentColor' : 'none'" />{{ favorite ? '已收藏' : '收藏' }}
          </button>
        </div>
        <small>{{
          [source?.name, movie.year, movie.area, movie.genre, movie.remark]
            .filter(Boolean)
            .join(' · ')
        }}</small>
        <p v-if="episode">
          {{ episode.name }} {{ resume ? '· 从 ' + clock(resume) + ' 继续' : '' }}
        </p>
      </div>
      <aside v-if="current">
        <h2>播放线路</h2>
        <div class="row wrap">
          <button
            v-for="(item, i) in movie.lines"
            :key="i"
            :aria-pressed="i === line"
            @click="switchLine(i)"
          >
            {{ item.name }}
          </button>
        </div>
        <div class="between">
          <h2>选集 · {{ episodes.length }}</h2>
          <button class="text" @click="reversed = !reversed">
            <ArrowUpDown />{{ reversed ? '正序' : '倒序' }}
          </button>
        </div>
        <div class="episodes">
          <button
            v-for="item in episodes"
            :key="item.i"
            :aria-pressed="item.i === index"
            @click="select(line, item.i)"
          >
            {{ item.name }}
          </button>
        </div>
      </aside>
      <section class="synopsis">
        <img
          v-if="movie.poster"
          :src="movie.poster"
          alt=""
          @error="($event.target as HTMLImageElement).hidden = true"
        />
        <h2>影片详情</h2>
        <p v-if="movie.director">导演 · {{ movie.director }}</p>
        <p v-if="movie.actors">主演 · {{ movie.actors }}</p>
        <p>{{ movie.intro || '暂无简介' }}</p>
      </section>
    </div>
  </div>
</template>
