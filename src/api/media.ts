export interface Site {
  id: string
  name: string
  api: string
  searchable: boolean
  subscription?: string
}
export type Candidate = Omit<Site, 'id'>
export interface Card {
  site: string
  id: string
  title: string
  poster: string
  remark: string
  year: string
  genre: string
}
export type Category = { id: string; name: string }
export type Episode = { name: string; url: string; kind: 'hls' | 'video' | 'page' }
export type Line = { name: string; episodes: Episode[] }
export interface Detail extends Card {
  actors: string
  director: string
  area: string
  intro: string
  lines: Line[]
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function secureUrl(value: unknown, base?: string): string {
  if (typeof value !== 'string' || !value.trim()) return ''
  let url: URL
  try {
    url = new URL(value.trim(), base)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:' || url.username || url.password) return ''
  url.hash = ''
  return url.href
}

export function readConfig(data: unknown, subscription?: string) {
  if (!record(data) || !Array.isArray(data.sites)) throw new Error('配置缺少 sites 数组')
  const unique = new Map<string, Candidate>()
  for (const row of data.sites) {
    if (!record(row) || (row.type !== 1 && row.type !== '1')) continue
    const api = secureUrl(row.api, subscription)
    if (!api || unique.has(api)) continue
    unique.set(api, {
      name: plain(row.name) || new URL(api).hostname,
      api,
      searchable: row.searchable !== 0 && row.searchable !== '0' && row.searchable !== false,
      subscription,
    })
  }
  if (!unique.size) throw new Error('没有可用接口。请检查是否包含 HTTPS 的 type 1 媒体源。')
  return { sites: [...unique.values()], skipped: data.sites.length - unique.size }
}

export function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('内容不是有效的 JSON，请检查文件或地址')
  }
}

// 对配置和媒体接口统一禁用凭据、缓存及来源页信息，不执行脚本或 JSONP。
export async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const request = new AbortController()
  const abort = () => request.abort()
  if (signal?.aborted) abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 15000)
  try {
    const response = await fetch(url, {
      signal: request.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw new Error('请求失败（HTTP ' + response.status + '）')
    return parseJson(await response.text())
  } catch (error) {
    if (signal?.aborted) throw error
    if (request.signal.aborted) throw new Error('连接超时，请检查网络或更换媒体源')
    if (error instanceof TypeError)
      throw new Error('连接失败，请检查网络、HTTPS 和接口跨域授权（CORS）')
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

function plain(value: unknown) {
  if (typeof value === 'number') return String(value)
  return typeof value === 'string'
    ? value
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : ''
}

export function parseLines(from: unknown, urls: unknown, base: string): Line[] {
  const names = plain(from).split('$$$')
  if (typeof urls !== 'string') return []
  return urls
    .split('$$$')
    .map((group, i) => {
      const episodes: Episode[] = []
      for (const entry of group.split('#')) {
        const separator = /^https?:\/\//i.test(entry.trim()) ? -1 : entry.indexOf('$')
        const url = secureUrl(entry.slice(separator + 1), base)
        if (!url) continue
        const name =
          (separator > 0 && plain(entry.slice(0, separator))) ||
          '第 ' + (episodes.length + 1) + ' 集'
        const path = new URL(url).pathname
        const kind = /\.m3u8$/i.test(path)
          ? 'hls'
          : /\.(mp4|webm|m4v|mov)$/i.test(path)
            ? 'video'
            : 'page'
        episodes.push({ name, url, kind })
      }
      return { name: names[i]?.trim() || '线路 ' + (i + 1), episodes }
    })
    .filter((line) => line.episodes.length)
}

function card(site: Site, row: Record<string, unknown>): Card {
  return {
    site: site.id,
    id: plain(row.vod_id),
    title: plain(row.vod_name),
    poster: secureUrl(row.vod_pic, site.api),
    remark: plain(row.vod_remarks),
    year: plain(row.vod_year),
    genre: plain(row.type_name),
  }
}

async function query(site: Site, params: Record<string, string>, signal: AbortSignal) {
  const url = new URL(site.api)
  for (const key of ['ac', 'pg', 'wd', 't', 'ids']) url.searchParams.delete(key)
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value)
  const data = await fetchJson(url.href, signal)
  if (!record(data)) throw new Error('媒体源返回格式不兼容')
  return data
}

export async function categories(site: Site, signal: AbortSignal) {
  const data = await query(site, { ac: 'list' }, signal)
  if (!Array.isArray(data.class)) return []
  return data.class
    .filter(record)
    .map((item) => ({ id: plain(item.type_id), name: plain(item.type_name) }))
    .filter((item) => item.id && item.name)
}

export async function browse(
  site: Site,
  page: number,
  category: string,
  keyword: string,
  signal: AbortSignal,
) {
  const data = await query(
    site,
    { ac: 'detail', pg: String(page), t: category, wd: keyword },
    signal,
  )
  if (!Array.isArray(data.list)) throw new Error('媒体源未返回影片列表，请检查接口类型')
  const cards = data.list
    .filter(record)
    .map((item) => card(site, item))
    .filter((item) => item.title && item.id)
  return { cards, more: cards.length > 0 && page < Number(data.pagecount) }
}

export async function detail(site: Site, id: string, signal: AbortSignal): Promise<Detail> {
  const data = await query(site, { ac: 'detail', ids: id }, signal)
  const row = Array.isArray(data.list) && data.list.find((r) => record(r) && plain(r.vod_id) === id)
  if (!record(row)) throw new Error('影片已下架或媒体源未返回详情')
  return {
    ...card(site, row),
    actors: plain(row.vod_actor),
    director: plain(row.vod_director),
    area: plain(row.vod_area),
    intro: plain(row.vod_content) || plain(row.vod_blurb),
    lines: parseLines(row.vod_play_from, row.vod_play_url, site.api),
  }
}
