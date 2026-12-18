<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, computed, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { X, Check, Trash2, RefreshCw, FileJson, Link2, ChevronDown } from '@lucide/vue'
import {
  library,
  change,
  removeSite,
  addSites,
  rankSites,
  restore,
  type Library,
  persistenceError,
} from '../storage/library'
import {
  type Candidate,
  measureSites,
  readConfig,
  fetchJson,
  parseJson,
  secureUrl,
} from '../api/media'
import { panel, toast, explain } from '../ui'

const router = useRouter()
const modal = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const address = ref('')
const error = ref('')
const busy = ref(false)
const measuring = ref(false)
const showAddress = ref(panel.value === 'subscription')
const preview = ref<Candidate[]>([])
const checked = ref<string[]>([])
const skipped = ref(0)
const backup = shallowRef<Library>()
const subscriptionAbort = new AbortController()
const titles = {
  sources: '管理媒体源',
  file: '导入媒体源',
  subscription: '添加订阅',
  restore: '恢复备份',
  format: '支持的配置',
  install: '添加到桌面',
  privacy: '隐私与数据',
  '': '',
}
const isRestore = panel.value === 'restore'
const groups = computed(() => [
  ...new Set(library.value.sites.map((site) => site.subscription).filter((s): s is string => !!s)),
])
function host(url: string) {
  return new URL(url).hostname
}
onMounted(() => {
  modal.value!.showModal()
  if (panel.value === 'file' || isRestore) input.value?.click()
})
onBeforeUnmount(() => {
  subscriptionAbort.abort()
  modal.value?.close()
})

function inspect(value: unknown, subscription?: string) {
  if (isRestore) {
    backup.value = restore(value)
    return
  }
  const result = readConfig(value, subscription)
  preview.value = result.sites
  skipped.value = result.skipped
  checked.value = result.sites.map((site) => site.api)
}

async function loadFile() {
  const file = input.value?.files?.[0]
  if (!file) return
  input.value!.value = ''
  error.value = ''
  busy.value = true
  try {
    inspect(parseJson(await file.text()))
  } catch (e) {
    error.value = explain(e)
  } finally {
    busy.value = false
  }
}

async function loadSubscription(value: string) {
  const url = secureUrl(value)
  if (!url) {
    error.value = '请输入有效的 HTTPS 订阅地址'
    return
  }
  error.value = ''
  busy.value = true
  try {
    inspect(await fetchJson(url, subscriptionAbort.signal), url)
  } catch (e) {
    if (!subscriptionAbort.signal.aborted) error.value = explain(e)
  } finally {
    busy.value = false
  }
}

function reset() {
  preview.value = []
  backup.value = undefined
  error.value = ''
}

async function saveAndRank(retest = false) {
  const list = retest
    ? library.value.sites
    : preview.value.filter((item) => checked.value.includes(item.api))
  if (!list.length || busy.value) return
  busy.value = true
  measuring.value = true
  try {
    const signal = subscriptionAbort.signal
    const targets = [
      ...list,
      ...library.value.sites.filter(
        (site) => !retest && !preview.value.some((row) => row.api === site.api),
      ),
    ]
    const times =
      targets.length > 1 ? await measureSites(targets, signal) : new Map<string, number | null>()
    if (signal.aborted) return
    const saved = await change((data) => {
      if (!retest) addSites(data, list)
      if (times.size) rankSites(data, times)
    })
    if (!saved) return
    if (!retest) {
      panel.value = ''
      await router.push('/')
    }
    toast(
      times.size && [...times.values()].every((t) => t === null)
        ? '测速未成功，已保留原顺序'
        : retest
          ? '已按响应时间排序'
          : '已保存 ' + list.length + ' 个媒体源',
    )
  } finally {
    busy.value = false
    measuring.value = false
  }
}

async function applyBackup() {
  const saved = backup.value
  if (!saved || !confirm('确定以备份替换所有本地配置、收藏和历史记录吗？')) return
  if (await change((data) => Object.assign(data, saved))) {
    panel.value = ''
    toast('已恢复备份')
    await router.push('/')
  }
}

async function choose(id: string) {
  if (
    await change((data) => {
      data.selected = id
    })
  ) {
    panel.value = ''
    await router.push('/')
  }
}
async function remove(id: string) {
  if (!confirm('移除媒体源会同时删除它的收藏和观看历史，继续吗？')) return
  if (await change((data) => removeSite(data, id))) {
    if (router.currentRoute.value.params.site === id) await router.replace('/')
    toast('媒体源已移除')
  }
}
</script>
<template>
  <dialog
    ref="modal"
    aria-labelledby="dialog-title"
    @cancel.prevent="panel = ''"
    @click.self="panel = ''"
  >
    <div class="modal-body">
      <div class="between">
        <h2 id="dialog-title">{{ titles[panel] }}</h2>
        <button class="icon" aria-label="关闭" @click="panel = ''"><X /></button>
      </div>
      <template v-if="panel === 'format'">
        <p>
          导入 UTF-8 编码的 JSON 文件，或填写能直接返回 JSON 的 HTTPS 订阅地址。配置中的 sites
          数组需要包含 type 为 1 的接口。
        </p>
        <pre>{{
          JSON.stringify(
            { sites: [{ name: '我的媒体库', type: 1, api: 'https://example.invalid/api' }] },
            null,
            2,
          )
        }}</pre>
        <p>
          示例使用无效域名。请换成你有权使用的接口。站点和订阅需允许浏览器跨域访问。不执行脚本、JAR
          或网页解析。
        </p>
        <button class="accent" @click="panel = 'sources'">管理媒体源</button>
      </template>
      <template v-else-if="panel === 'install'">
        <p>
          在支持安装的手机浏览器中打开本站，找到菜单中的「添加到桌面」或「安装应用」。在 Safari
          中请使用分享菜单。
        </p>
        <p>
          安装后可从桌面启动。离线时能打开应用、查看本地收藏和记录，获取影片与播放仍需网络。不同浏览器或独立窗口的存储可能隔离，可用「我的」中的备份功能迁移。
        </p>
      </template>
      <template v-else-if="panel === 'privacy'">
        <p>
          配置、搜索、收藏和观看进度保存在当前浏览器的
          IndexedDB。片屿没有账号系统，不上传这些记录。清除网站数据或结束无痕浏览可能丢失记录。
        </p>
        <p>
          加载站点时会访问 GitHub
          Pages。导入订阅、浏览、搜索和播放会直接请求你选择的服务及其图片、视频地址。对方会收到网络请求，包括
          IP 地址和相关查询内容。
        </p>
        <p>请只使用可信、合法授权的媒体源。备份含未加密的接口地址和记录，请妥善保管。</p>
      </template>
      <template v-else>
        <input type="file" accept=".json,application/json" ref="input" hidden @change="loadFile" />
        <template v-if="preview.length || backup">
          <p v-if="backup">
            备份包含 {{ backup.sites.length }} 个媒体源、{{ backup.favorites.length }} 个收藏、{{
              backup.history.length
            }}
            条观看历史。恢复将替换本地数据。
          </p>
          <template v-else>
            <p>
              确认导入后将请求勾选源及其他已保存源的首页，默认选择响应最快的源。相同接口将更新名称及配置，其余已存接口保留。
            </p>
            <p v-if="skipped">已跳过 {{ skipped }} 个重复或不兼容的接口。</p>
            <button
              class="text"
              :disabled="busy"
              @click="checked = checked.length === preview.length ? [] : preview.map((s) => s.api)"
            >
              {{ checked.length === preview.length ? '取消全选' : '全选' }}
            </button>
          </template>
          <div class="checks">
            <label class="item" v-for="site in backup?.sites || preview" :key="site.api">
              <input
                v-if="!backup"
                type="checkbox"
                :disabled="busy"
                v-model="checked"
                :value="site.api"
              />
              <span
                >{{ site.name }}<small>{{ host(site.api) }}</small></span
              >
            </label>
          </div>
          <div class="row wrap">
            <button :disabled="busy" @click="reset">返回</button>
            <button v-if="backup" class="accent" @click="applyBackup">恢复备份</button>
            <button
              v-else
              class="accent"
              :disabled="busy || !checked.length"
              @click="saveAndRank()"
            >
              确认导入 ({{ checked.length }})
            </button>
          </div>
        </template>
        <template v-else-if="isRestore">
          <p>请选择从片屿导出的备份文件。</p>
          <button @click="input?.click()" :disabled="busy">选择备份文件</button>
        </template>
        <template v-else>
          <button
            v-if="library.sites.length > 1"
            class="text"
            :disabled="busy"
            @click="saveAndRank(true)"
          >
            <RefreshCw />重新测速并选最快源
          </button>
          <div v-for="site in library.sites" :key="site.id" class="item">
            <button class="site-name" :disabled="busy" @click="choose(site.id)">
              <Check v-if="library.selected === site.id" /><span
                >{{ site.name
                }}<small
                  >{{ host(site.api)
                  }}<template v-if="site.latency !== undefined">
                    · {{ site.latency === null ? '测速失败' : site.latency + ' ms' }}</template
                  ></small
                ></span
              >
            </button>
            <button
              class="icon"
              :aria-label="'删除 ' + site.name"
              :disabled="busy"
              @click="remove(site.id)"
            >
              <Trash2 />
            </button>
          </div>
          <div v-for="(url, i) in groups" :key="url" class="item">
            <button class="text" :disabled="busy" @click="loadSubscription(url)">
              <RefreshCw />更新订阅 {{ i + 1 }} · {{ host(url) }}
            </button>
          </div>
          <p>仅导入可信且有授权的 HTTPS 媒体源。支持含 type 1 接口的 JSON 配置。</p>
          <div class="row wrap">
            <button :disabled="busy" @click="input?.click()"><FileJson />选择 JSON 文件</button>
            <button :disabled="busy" @click="showAddress = !showAddress">
              <Link2 />订阅地址<ChevronDown />
            </button>
          </div>
          <form v-if="showAddress" class="row field" @submit.prevent="loadSubscription(address)">
            <input
              type="url"
              aria-label="订阅地址"
              placeholder="https://…"
              required
              v-model.trim="address"
              autocomplete="off"
            />
            <button class="accent" :disabled="busy">读取</button>
          </form>
        </template>
        <p v-if="busy" role="status">{{ measuring ? '正在测试首页响应时间…' : '正在读取配置…' }}</p>
        <p v-if="error || persistenceError" class="error" role="alert">
          {{ error || persistenceError }}
        </p>
      </template>
    </div>
  </dialog>
</template>
