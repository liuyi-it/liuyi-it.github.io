<script setup lang="ts">
import {
  History,
  Layers3,
  ChevronRight,
  Download,
  Upload,
  ShieldCheck,
  Smartphone,
} from '@lucide/vue'
import { library, change, emptyLibrary, backup, rates } from '../storage/library'
import { toast, panel } from '../ui'

const switches = [
  { key: 'next', label: '自动播放下一集' },
  { key: 'fallback', label: '播放失败时尝试同集的其他线路' },
] as const
const skip = [
  { key: 'intro', label: '跳过片头' },
  { key: 'outro', label: '跳过片尾' },
] as const

function exportFile() {
  if (!confirm('备份包含未加密的订阅地址、接口和个人记录，请勿公开分享。继续导出吗？')) return
  const url = URL.createObjectURL(new Blob([backup(library.value)], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'pianyu-' + new Date().toISOString().slice(0, 10) + '.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
async function clear() {
  if (!confirm('将移除这台设备上片屿的全部媒体源、收藏、历史记录和偏好设置，确定清空吗？')) return
  if (await change((data) => Object.assign(data, emptyLibrary()))) toast('本地数据已清空')
}
function setSkip(key: 'intro' | 'outro', event: Event) {
  const input = event.target as HTMLInputElement
  const seconds = Math.min(300, Math.max(0, Math.round(Number(input.value) || 0)))
  input.value = String(seconds)
  void change((data) => (data.preferences[key] = seconds))
}
</script>
<template>
  <div class="settings">
    <h1>我的</h1>
    <section>
      <RouterLink class="item" to="/history"
        ><History />观看历史<span>{{ library.history.length }}</span
        ><ChevronRight
      /></RouterLink>
      <button class="item" @click="panel = 'sources'">
        <Layers3 />管理媒体源<span>{{ library.sites.length }}</span
        ><ChevronRight />
      </button>
    </section>
    <h2>播放偏好</h2>
    <section>
      <label class="item"
        >默认倍速<select
          :value="library.preferences.rate"
          @change="
            change(
              (data) =>
                (data.preferences.rate = Number(($event.target as HTMLSelectElement).value)),
            )
          "
        >
          <option v-for="rate in rates" :key="rate" :value="rate">{{ rate }}×</option>
        </select></label
      >
      <label class="item" v-for="item of switches" :key="item.key"
        >{{ item.label }}
        <input
          type="checkbox"
          :checked="library.preferences[item.key]"
          @change="change((data) => (data.preferences[item.key] = !data.preferences[item.key]))"
        />
      </label>
      <label class="item" v-for="item of skip" :key="item.key"
        >{{ item.label }}
        <input
          type="number"
          min="0"
          max="300"
          :value="library.preferences[item.key]"
          @change="setSkip(item.key, $event)"
        />秒
      </label>
    </section>
    <h2>数据与帮助</h2>
    <section>
      <button class="item" @click="exportFile"><Download />导出备份</button>
      <button class="item" @click="panel = 'restore'"><Upload />恢复备份</button>
      <button class="item" @click="panel = 'install'"><Smartphone />添加到桌面</button>
      <button class="item" @click="panel = 'privacy'"><ShieldCheck />隐私与数据</button>
      <button class="item danger" @click="clear">清空全部本地数据</button>
    </section>
  </div>
</template>
