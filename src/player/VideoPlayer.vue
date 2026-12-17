<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { Cast, PictureInPicture2, Subtitles } from '@lucide/vue'
import type Hls from 'hls.js'
import type { Episode } from '../api/media'
import { library, rates } from '../storage/library'
import { clock, startPosition } from './playlist'
import { toast } from '../ui'

const props = defineProps<{
  line: string
  episode: Episode
  resume: number
  rate: number
  autoplay: boolean
}>()
const emit = defineEmits<{
  save: [line: string, episode: string, position: number, duration: number]
  ended: []
  failed: [message: string, position: number]
  speed: [rate: number]
}>()
const player = ref<HTMLVideoElement>()
const subtitle = ref<HTMLInputElement>()
const subtitleUrl = ref('')
const pip = ref(false)
const cast = ref(false)
defineExpose({ position: () => player.value?.currentTime })
const hint = ref('')
let hls: Hls | undefined
let nativeHlsPending = false
let resumePlay = false
let disposed = false
let failed = false
let completed = false
let started = false
let lastSave = 0

function fail(reason: string) {
  if (disposed || failed) return
  failed = true
  emit('failed', reason, player.value?.currentTime || props.resume)
}

async function attachHls(video: HTMLVideoElement) {
  let Hls
  try {
    Hls = (await import('hls.js')).default
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    fail('播放器加载失败，请联网刷新后重试')
    return
  }
  if (disposed) return
  if (!Hls.isSupported()) {
    fail('此浏览器不支持 HLS 播放')
    return
  }
  // MSE 的 blob 链接不能直接传给远端设备。
  cast.value = false
  hls = new Hls({ maxBufferLength: 30 })
  hls.on(Hls.Events.ERROR, (_, data) => {
    if (data.fatal) fail('HLS 加载失败，请检查视频格式、网络及分片跨域权限')
  })
  hls.loadSource(props.episode.url)
  hls.attachMedia(video)
}

function attach() {
  const video = player.value!
  video.defaultPlaybackRate = props.rate
  video.playbackRate = props.rate
  cast.value = typeof video.remote?.prompt === 'function'
  pip.value = !!document.pictureInPictureEnabled && !!video.requestPictureInPicture
  if (props.episode.kind === 'hls') {
    if (!video.canPlayType('application/vnd.apple.mpegurl')) return attachHls(video)
    nativeHlsPending = true
  }
  video.src = props.episode.url
}

function mediaError() {
  const video = player.value
  if (!video || disposed || failed) return
  // Edge 可能返回 maybe，却在读取首个 TS 分片时拒绝媒体。仅在原生加载阶段换一次解码路径。
  if (nativeHlsPending && video.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
    nativeHlsPending = false
    resumePlay = !video.paused
    video.removeAttribute('src')
    video.load()
    return attachHls(video)
  }
  fail('无法播放，请检查链接、编码或媒体源访问限制')
}

function ready() {
  nativeHlsPending = false
  const video = player.value!
  const start = startPosition(video.duration, props.resume, library.value.preferences.intro)
  if (start > 0) video.currentTime = start
  video.playbackRate = props.rate
  if (props.autoplay || resumePlay)
    video.play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError') toast('浏览器限制自动播放，请点击播放')
      else if (error.name !== 'AbortError') fail('浏览器无法播放此视频')
    })
}

function save() {
  const video = player.value
  if (!video || !started || !Number.isFinite(video.duration)) return
  lastSave = Date.now()
  emit('save', props.line, props.episode.name, completed ? 0 : video.currentTime, video.duration)
}
function end() {
  if (completed) return
  completed = true
  player.value?.pause()
  save()
  emit('ended')
}
function timeUpdate() {
  const video = player.value!
  if (!started || video.paused || video.seeking) return
  const { outro, intro } = library.value.preferences
  if (outro && video.duration > intro + outro + 1 && video.duration - video.currentTime <= outro) {
    end()
    return
  }
  if (Date.now() - lastSave > 5000) save()
}
function play() {
  if (completed) player.value!.currentTime = 0
  started = true
  completed = false
}
function changeRate(event: Event) {
  const rate = Number((event.target as HTMLSelectElement).value)
  player.value!.playbackRate = rate
  emit('speed', rate)
}
function visibility() {
  if (document.hidden) save()
}
async function requestCast() {
  try {
    await player.value!.remote.prompt()
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    if (error.name !== 'NotAllowedError' && error.name !== 'AbortError')
      toast('未发现可用的投屏设备或当前格式不受支持')
  }
}
async function togglePip() {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture()
    else await player.value!.requestPictureInPicture()
  } catch (e) {
    if (!(e instanceof DOMException)) throw e
    toast('请在视频开始播放后重试画中画')
  }
}
function loadSubtitle() {
  const file = subtitle.value?.files?.[0]
  if (!file) return
  if (subtitleUrl.value) URL.revokeObjectURL(subtitleUrl.value)
  subtitleUrl.value = URL.createObjectURL(new Blob([file], { type: 'text/vtt' }))
  subtitle.value!.value = ''
}

// 手势只处理明显的横向滑动。底部留给浏览器原生播放控件。
let gesture: { x: number; y: number; time: number } | undefined
let seek: number | undefined
function touchStart(event: TouchEvent) {
  const video = player.value!
  const touch = event.touches[0]
  if (
    event.touches.length !== 1 ||
    touch.clientY > video.getBoundingClientRect().bottom - 56 ||
    !Number.isFinite(video.duration)
  )
    return
  gesture = { x: touch.clientX, y: touch.clientY, time: video.currentTime }
}
function touchMove(event: TouchEvent) {
  if (!gesture || event.touches.length !== 1) return
  const touch = event.touches[0]
  const dx = touch.clientX - gesture.x
  if (Math.abs(dx) < 18 || Math.abs(dx) < Math.abs(touch.clientY - gesture.y) * 1.5) return
  if (event.cancelable) event.preventDefault()
  const video = player.value!
  seek = Math.max(0, Math.min(video.duration, gesture.time + (dx / video.clientWidth) * 90))
  hint.value = clock(seek) + ' / ' + clock(video.duration)
}
function touchEnd(apply: boolean) {
  if (apply && seek !== undefined) player.value!.currentTime = seek
  seek = gesture = undefined
  hint.value = ''
}
onMounted(() => {
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', visibility)
  return attach()
})
onBeforeUnmount(() => {
  disposed = true
  save()
  window.removeEventListener('pagehide', save)
  document.removeEventListener('visibilitychange', visibility)
  hls?.destroy()
  if (subtitleUrl.value) URL.revokeObjectURL(subtitleUrl.value)
  const video = player.value!
  video.pause()
  video.removeAttribute('src')
  video.load()
})
</script>
<template>
  <div class="screen">
    <video
      ref="player"
      controls
      playsinline
      preload="auto"
      @loadedmetadata.once="ready"
      @playing="play"
      @pause="save"
      @timeupdate="timeUpdate"
      @ended="end"
      @error="mediaError"
      @touchstart="touchStart"
      @touchmove="touchMove"
      @touchend="touchEnd(true)"
      @touchcancel="touchEnd(false)"
    >
      <track
        v-if="subtitleUrl"
        :key="subtitleUrl"
        :src="subtitleUrl"
        kind="subtitles"
        label="本地字幕"
        default
        @error="toast('字幕加载失败，请使用 WebVTT 文件')"
      />
    </video>
    <strong v-if="hint">{{ hint }}</strong>
  </div>
  <div class="row wrap player-tools">
    <select :value="rate" aria-label="倍速" @change="changeRate">
      <option v-for="speed in rates" :key="speed" :value="speed">{{ speed }}×</option>
    </select>
    <input ref="subtitle" hidden type="file" accept=".vtt,text/vtt" @change="loadSubtitle" />
    <button class="text" @click="subtitle?.click()"><Subtitles />字幕</button>
    <button class="text" v-if="pip" @click="togglePip"><PictureInPicture2 />画中画</button>
    <button class="text" v-if="cast" @click="requestCast"><Cast />投屏</button>
    <slot />
  </div>
</template>
