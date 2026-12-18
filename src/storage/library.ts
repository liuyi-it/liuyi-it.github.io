import { openDB, type DBSchema } from 'idb'
import { shallowRef, ref, computed } from 'vue'
import { record, secureUrl, type Card, type Site, type Candidate } from '../api/media'

export interface Bookmark extends Card {
  line: string
  episode: string
  position: number
  duration: number
  updated: number
}
export const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
export interface Library {
  sites: Site[]
  selected: string
  favorites: Card[]
  history: Bookmark[]
  searches: string[]
  preferences: { rate: number; next: boolean; fallback: boolean; intro: number; outro: number }
}

export function emptyLibrary(): Library {
  return {
    sites: [],
    selected: '',
    favorites: [],
    history: [],
    searches: [],
    preferences: { rate: 1, next: true, fallback: true, intro: 0, outro: 0 },
  }
}

interface Database extends DBSchema {
  library: { key: string; value: Library }
}
let connection: ReturnType<typeof openDB<Database>>
export const library = shallowRef(emptyLibrary())
export const active = computed(() =>
  library.value.sites.find((site) => site.id === library.value.selected),
)
export const persistenceError = ref('')

export async function initLibrary() {
  connection = openDB<Database>('pianyu', 1, {
    upgrade(db) {
      db.createObjectStore('library')
    },
  })
  const db = await connection
  library.value = (await db.get('library', 'local')) ?? emptyLibrary()
}

// 在读写事务里读取最新数据，避免多标签页同时写入时用旧进度覆盖新收藏。
export async function change(update: (data: Library) => void) {
  try {
    const db = await connection
    const tx = db.transaction('library', 'readwrite')
    const data = (await tx.store.get('local')) ?? emptyLibrary()
    update(data)
    await tx.store.put(data, 'local')
    await tx.done
    library.value = data
    persistenceError.value = ''
    return true
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    persistenceError.value = '无法保存，请检查浏览器是否允许本地存储，以及剩余空间。'
    return false
  }
}

export function same(a: Card, b: Pick<Card, 'site' | 'id'>) {
  return a.site === b.site && a.id === b.id
}

export function addSites(data: Library, sites: Candidate[]) {
  for (const candidate of sites) {
    const found = data.sites.find((item) => item.api === candidate.api)
    if (found) Object.assign(found, candidate)
    else data.sites.push({ ...candidate, id: crypto.randomUUID() })
  }
  data.selected = data.sites.find((item) => item.api === sites[0]?.api)?.id ?? data.selected
}

export function rankSites(data: Library, times: Map<string, number | null>) {
  for (const site of data.sites) {
    site.latency = times.get(site.api)
  }
  const score = (site: Site) => site.latency ?? Number.MAX_SAFE_INTEGER
  data.sites.sort((a, b) => score(a) - score(b))
  const fastest = data.sites.find((site) => site.latency != null)
  if (fastest) data.selected = fastest.id
}

export function removeSite(data: Library, id: string) {
  data.sites = data.sites.filter((site) => site.id !== id)
  data.history = data.history.filter((item) => item.site !== id)
  data.favorites = data.favorites.filter((item) => item.site !== id)
  if (data.selected === id) data.selected = data.sites[0]?.id ?? ''
}

export function asCard({ site, id, title, poster, year, remark, genre }: Card): Card {
  return { site, id, title, poster, year, remark, genre }
}

export function bookmark(data: Library, entry: Bookmark) {
  if (!data.sites.some((site) => site.id === entry.site)) return
  data.history = [entry, ...data.history.filter((old) => !same(old, entry))].slice(0, 200)
}

export function backup(data: Library) {
  return JSON.stringify({ pianyu: 1, library: data }, null, 2)
}

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error('备份无效或版本不兼容，未更改原有数据')
}
function str(value: unknown) {
  valid(typeof value === 'string')
  return value
}
function seconds(value: unknown, limit = Number.MAX_SAFE_INTEGER) {
  valid(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= limit)
  return value
}

// 备份和外部订阅同样不可信，恢复前重建白名单字段并重新校验地址。
export function restore(input: unknown): Library {
  valid(record(input) && input.pianyu === 1 && record(input.library))
  const { sites, selected, favorites, history, searches, preferences: p } = input.library
  valid(
    Array.isArray(sites) &&
      Array.isArray(favorites) &&
      Array.isArray(history) &&
      Array.isArray(searches) &&
      record(p),
  )
  const ids = new Set<string>()
  const data = emptyLibrary()
  data.sites = sites.map((site: unknown) => {
    valid(record(site) && secureUrl(site.api) && typeof site.searchable === 'boolean')
    const id = str(site.id)
    valid(/^[\w-]+$/.test(id) && !ids.has(id))
    ids.add(id)
    const subscription = secureUrl(site.subscription)
    valid(site.subscription === undefined || subscription)
    return {
      id,
      name: str(site.name),
      api: secureUrl(site.api),
      searchable: site.searchable,
      subscription: subscription || undefined,
    }
  })
  data.selected = str(selected)
  valid(ids.size ? ids.has(data.selected) : data.selected === '')
  function readCard(row: unknown): Card {
    valid(record(row) && ids.has(str(row.site)))
    return {
      site: str(row.site),
      id: str(row.id),
      title: str(row.title),
      poster: secureUrl(row.poster),
      year: str(row.year),
      remark: str(row.remark),
      genre: str(row.genre),
    }
  }
  data.favorites = favorites.map(readCard)
  data.history = history.slice(0, 200).map((row: unknown) => {
    valid(record(row))
    return {
      ...readCard(row),
      line: str(row.line),
      episode: str(row.episode),
      position: seconds(row.position),
      duration: seconds(row.duration),
      updated: seconds(row.updated),
    }
  })
  data.searches = searches.slice(0, 15).map(str)
  valid(
    typeof p.next === 'boolean' &&
      typeof p.fallback === 'boolean' &&
      rates.includes(seconds(p.rate)),
  )
  data.preferences = {
    rate: p.rate as number,
    next: p.next,
    fallback: p.fallback,
    intro: seconds(p.intro, 300),
    outro: seconds(p.outro, 300),
  }
  return data
}
