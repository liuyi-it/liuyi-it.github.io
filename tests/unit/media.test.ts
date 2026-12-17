import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  secureUrl,
  readConfig,
  parseJson,
  parseLines,
  browse,
  categories,
  detail,
  fetchJson,
} from '../../src/api/media'
import { preferred, alternative, startPosition, clock } from '../../src/player/playlist'

const api = 'https://media.invalid/api'
const signal = new AbortController().signal
const site = { id: 'a', api: api + '?format=json&wd=old&pg=4', name: '测试', searchable: true }
afterEach(() => vi.unstubAllGlobals())
describe('导入与地址校验', () => {
  it.each([
    'http://media.invalid/api',
    'javascript:alert(1)',
    'data:text/html,x',
    'file:///tmp/test',
    'https://me:pw@media.invalid/',
    'blob:https://media.invalid/id',
    '/relative',
    '',
  ])('拦截 %s', (url) => expect(secureUrl(url)).toBe(''))
  it('按接口去重，忽略爬虫、脚本和非安全接口', () => {
    const data = readConfig(
      {
        sites: [
          { api, type: '1', name: 'A', searchable: 0 },
          { api, type: 1, name: 'B' },
          { api: '/feed', type: 1 },
          { api: 'jar', type: 3 },
          { api: 'http://media.invalid', type: 1 },
          null,
        ],
      },
      'https://host.invalid/list',
    )
    expect(data.skipped).toBe(4)
    expect(data.sites.map((s) => s.api)).toEqual([api, 'https://host.invalid/feed'])
    expect(data.sites[0].searchable).toBe(false)
  })
  it('接受 BOM 并报告无效配置', () => {
    expect(parseJson('\uFEFF{}')).toEqual({})
    expect(() => parseJson('fn({})')).toThrow('JSON')
    expect(() => readConfig({ sites: [{ type: 3 }] })).toThrow('type 1')
    expect(() => readConfig({})).toThrow('sites')
  })
})
describe('媒体接口', () => {
  it('保留自定义参数，清除旧筛选并隔离浏览器凭据', async () => {
    const mock = vi.fn().mockResolvedValue(
      Response.json({
        list: [{ vod_id: 2, vod_name: '<em>测试</em>', vod_pic: '/poster' }],
        pagecount: '2',
      }),
    )
    vi.stubGlobal('fetch', mock)
    const result = await browse(site, 1, '3', '问 号&', signal)
    const [url, options] = mock.mock.calls[0]
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      format: 'json',
      ac: 'detail',
      pg: '1',
      t: '3',
      wd: '问 号&',
    })
    expect(options).toMatchObject({
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
    expect(result.more).toBe(true)
    expect(result.cards[0]).toMatchObject({
      site: 'a',
      poster: 'https://media.invalid/poster',
      title: '测试',
      id: '2',
    })
  })
  it('解析数字分类与详情，拒绝错配 ID', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json({
            class: [{ type_id: 2, type_name: '电影' }],
            list: [
              {
                vod_id: 1,
                vod_name: '片名',
                vod_content: '<p>简介</p>',
                vod_play_url: '正片$/a.mp4',
              },
            ],
          }),
        ),
      ),
    )
    expect(await categories(site, signal)).toEqual([{ id: '2', name: '电影' }])
    expect(await detail(site, '1', signal)).toMatchObject({ intro: '简介', title: '片名' })
    await expect(detail(site, '22', signal)).rejects.toThrow('详情')
  })
  it('区分网络失败、HTTP 错误和数据异常', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError())
        .mockResolvedValueOnce(new Response('', { status: 404 }))
        .mockResolvedValueOnce(Response.json({})),
    )
    await expect(fetchJson(api)).rejects.toThrow('CORS')
    await expect(fetchJson(api)).rejects.toThrow('404')
    await expect(browse(site, 1, '', '', signal)).rejects.toThrow('列表')
  })
})
describe('视频线路', () => {
  const lines = parseLines(
    '网页$$$主线$$$备用',
    '甲$/page$$$甲$/a.M3U8?token=a$b#乙$/b.mp4$$$乙$/other.mp4#甲$/fallback.mp4#坏$javascript:bad',
    api,
  )
  it('支持多线路、相对路径及带签名参数的直接链接', () => {
    expect(lines[0].episodes[0].kind).toBe('page')
    expect(lines[1].episodes[0]).toMatchObject({
      kind: 'hls',
      url: 'https://media.invalid/a.M3U8?token=a$b',
    })
    expect(lines[2].episodes).toHaveLength(2)
    expect(parseLines('', api + '.mp4?q=$value', api)[0].episodes[0].kind).toBe('video')
  })
  it('优先直连，恢复上次线路，失败只选同一集且不循环', () => {
    expect(preferred(lines)).toEqual({ line: 1, episode: 0 })
    expect(preferred(lines, { line: '备用', episode: '甲' })).toEqual({ line: 2, episode: 1 })
    expect(alternative(lines, '甲', new Set([1]))).toEqual({ line: 2, episode: 1 })
    expect(alternative(lines, '甲', new Set([1, 2]))).toBeUndefined()
    expect(preferred(lines, { line: '已失效', episode: '乙' })).toEqual({ line: 1, episode: 1 })
  })
  it('续播优先于跳片头，短片和直播不越界', () => {
    expect(clock(3791.8)).toBe('1:03:11')
    expect(startPosition(50, 6, 10)).toBe(6)
    expect(startPosition(50, 50, 10)).toBe(10)
    expect(startPosition(12, 0, 20)).toBe(0)
    expect(startPosition(Infinity, 24, 4)).toBe(0)
  })
})
