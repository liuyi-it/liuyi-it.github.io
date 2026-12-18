import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const config = { sites: [{ type: 1, api: 'https://library.invalid/api', name: '测试片库' }] }
const second = { type: 1, name: '其他片库', api: 'https://library.invalid/other' }
const videoHost = 'https://media.invalid/'
const film = {
  vod_id: 42,
  vod_name: '海边的风',
  type_name: '短片',
  vod_year: 2026,
  vod_remarks: '共两集',
  vod_content: '<p>测试片简介</p>',
  vod_play_from: '网页$$$直连$$$分片$$$故障',
  vod_play_url: [
    '第一集$' + videoHost + 'page',
    '第一集$' + videoHost + 'test.mp4#第二集$' + videoHost + 'test.mp4?ep=2',
    '第一集$' + videoHost + 'test.m3u8',
    '第一集$' + videoHost + 'missing.mp4',
  ].join('$$$'),
}
const jsonFile = (data: unknown) => ({
  name: 'config.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
})
const headers = { 'access-control-allow-origin': '*' }
let folder: string
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'pianyu-media-'))
  const run = (...args: string[]) =>
    execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', ...args], { cwd: folder })
  run(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=24:duration=24',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=350:duration=24',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-b:v',
    '170k',
    '-g',
    '48',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '32k',
    '-movflags',
    '+faststart',
    'test.mp4',
  )
  run('-i', 'test.mp4', '-c', 'copy', '-hls_time', '2', '-hls_list_size', '0', 'test.m3u8')
})
test.afterAll(() => {
  if (folder) rmSync(folder, { recursive: true, force: true })
})
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.route('https://library.invalid/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/config')
      return route.fulfill({ headers, json: { sites: [...config.sites, second] } })
    const other = url.pathname === '/other'
    // 固定两个模拟源的快慢关系，让依赖默认选中项的用例不受调度影响。
    if (other) await new Promise((resolve) => setTimeout(resolve, 100))
    const p = url.searchParams
    const title = other
      ? '第二片库'
      : p.get('pg') === '2'
        ? '下一页测试'
        : p.has('t')
          ? '分类测试'
          : film.vod_name
    return route.fulfill({
      headers,
      json: {
        class: [{ type_id: 2, type_name: '纪录片' }],
        pagecount: 2,
        list: [{ ...film, vod_id: p.get('pg') === '2' ? 43 : 42, vod_name: title }],
      },
    })
  })
  await page.route(videoHost + '**', (route) => {
    const request = route.request()
    const name = new URL(request.url()).pathname.slice(1)
    if (!/^test(\.mp4|\.m3u8|\d+\.ts)$/.test(name)) return route.fulfill({ status: 404, headers })
    const data = readFileSync(join(folder, name))
    const contentType = name.endsWith('.mp4')
      ? 'video/mp4'
      : name.endsWith('.ts')
        ? 'video/mp2t'
        : 'application/vnd.apple.mpegurl'
    const range = request.headers().range?.match(/bytes=(\d+)-(\d*)/)
    if (!range) return route.fulfill({ headers, contentType, body: data })
    const start = Number(range[1]),
      end = Math.min(Number(range[2] || data.length - 1), data.length - 1)
    return route.fulfill({
      status: 206,
      contentType,
      headers: {
        ...headers,
        'accept-ranges': 'bytes',
        'content-range': 'bytes ' + start + '-' + end + '/' + data.length,
      },
      body: data.subarray(start, end + 1),
    })
  })
  await page.goto('/')
})
function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}
async function file(page: Page, name: string, data: unknown) {
  const chooser = page.waitForEvent('filechooser')
  await button(page, name).click()
  await (await chooser).setFiles(jsonFile(data))
}
async function load(page: Page) {
  await file(page, '导入 JSON 文件', config)
  await button(page, '确认导入 (1)').click()
  await expect(page.getByText('海边的风')).toBeVisible()
}

test('空库只请求本站，离线可启动并查看使用说明', async ({ page, context, browserName }) => {
  await expect(page.getByRole('heading', { name: '开启你的私人影院' })).toBeVisible()
  await expect(page.getByText('媒体源', { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((e) => !e.name.startsWith(location.origin + '/'))
        .map((e) => e.name),
    ),
  ).toEqual([])
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  if (browserName === 'chromium') {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await context.setOffline(true)
    await page.reload()
  }
  await page.getByText('配置说明').click()
  await expect(page.getByRole('dialog')).toContainText('type')
})

test('导入不执行脚本，切换分类、分页、搜索、收藏和删除', async ({ page }) => {
  await file(page, '导入 JSON 文件', { sites: [{ type: 3, api: 'javascript:alert(1)' }] })
  await expect(page.getByRole('alert')).toContainText('没有可用接口')
  await button(page, '关闭').click()
  await load(page)
  await button(page, '纪录片').click()
  await expect(page.getByText('分类测试')).toBeVisible()
  await button(page, '加载更多').click()
  await expect(page.getByText('下一页测试')).toBeVisible()
  await page.getByRole('link', { name: '搜索' }).click()
  await page.getByRole('searchbox').fill('海边')
  await button(page, '搜索').click()
  await page.getByText('海边的风').click()
  await expect(page.getByText('测试片简介')).toBeVisible()
  await button(page, '收藏').click()
  await expect(button(page, '已收藏')).toBeVisible()
  await page.reload()
  await page.getByRole('link', { name: '收藏' }).click()
  await expect(page.getByText('海边的风')).toBeVisible()
  await button(page, '管理').click()
  await button(page, '移除 海边的风').click()
  await expect(page.getByText('还没有收藏的影片')).toBeVisible()
  await page.getByRole('link', { name: '搜索' }).click()
  await expect(button(page, '海边')).toBeVisible()
})

test('订阅预览与更新、多源搜索、导出及恢复备份', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())
  await button(page, '添加订阅地址').click()
  await page.getByRole('textbox').fill('https://library.invalid/config')
  await button(page, '读取').click()
  await button(page, '确认导入 (2)').click()
  await button(page, '管理媒体源').click()
  await page.getByText('更新订阅', { exact: false }).click()
  await button(page, '确认导入 (2)').click()
  await page.getByRole('link', { name: '搜索' }).click()
  await page.getByRole('checkbox').check()
  await page.getByRole('searchbox').fill('测试')
  await button(page, '搜索').click()
  await expect(page.locator('article')).toHaveCount(2)
  await page.getByRole('link', { name: '我的' }).click()
  const download = page.waitForEvent('download')
  await button(page, '导出备份').click()
  const saved = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  await button(page, '清空全部本地数据').click()
  await expect(page.getByText('媒体源', { exact: true })).toBeVisible()
  await file(page, '恢复备份', saved)
  await page.getByRole('dialog').getByRole('button', { name: '恢复备份', exact: true }).click()
  await expect(page.getByText('海边的风')).toBeVisible()
  await button(page, '管理媒体源').click()
  await page
    .getByRole('button', { name: /其他片库/ })
    .first()
    .click()
  await expect(page.getByText('第二片库')).toBeVisible()
  await button(page, '管理媒体源').click()
  await button(page, '删除 其他片库').click()
  await expect(button(page, '删除 其他片库')).toHaveCount(0)
})

test('真实 MP4 解码、倍速、续播、自动下一集和历史删除', async ({ page }) => {
  await load(page)
  await page.getByText('海边的风').click()
  const video = page.locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2)
  await page.getByLabel('倍速', { exact: true }).selectOption('1.5')
  expect(await video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.5)
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true
    await v.play()
    v.currentTime = 8
  })
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(8.1)
  await video.evaluate((v: HTMLVideoElement) => v.pause())
  await page.getByRole('link', { name: '首页' }).click()
  await page.getByText(/继续观看/).click()
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(8)
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true
    await v.play()
    v.currentTime = v.duration - 0.3
  })
  await expect(button(page, '第二集')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: '我的' }).click()
  await page.getByText('观看历史').click()
  await button(page, '管理').click()
  await button(page, '移除 海边的风').click()
  await expect(page.getByText('还没有观看记录')).toBeVisible()
})

test('故障线路回退、网页隔离与真实 HLS 解码', async ({ page }) => {
  await load(page)
  await page.getByText('海边的风').click()
  await button(page, '故障').click()
  await expect(page.getByText('播放失败，已切换到 直连')).toBeVisible()
  await button(page, '网页').click()
  await expect(page.getByRole('link', { name: '打开原地址' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  )
  await expect(page.locator('iframe')).toHaveCount(0)
  await button(page, '分片').click()
  const video = page.locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2)
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true
    await v.play()
  })
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.1)
  await expect(button(page, '分片')).toHaveAttribute('aria-pressed', 'true')
})

test('切换媒体源不会把上次搜索发送给新接口', async ({ page }) => {
  const keywords: string[] = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname === '/other' && url.searchParams.has('wd'))
      keywords.push(url.searchParams.get('wd')!)
  })
  await file(page, '导入 JSON 文件', { sites: [...config.sites, second] })
  await button(page, '确认导入 (2)').click()
  await page.getByRole('link', { name: '搜索' }).click()
  await page.getByRole('searchbox').fill('仅限当前源')
  await button(page, '搜索').click()
  await expect(page.getByText('海边的风')).toBeVisible()
  await button(page, '管理媒体源').click()
  await page
    .getByRole('button', { name: /其他片库/ })
    .first()
    .click()
  await expect(page.getByText('第二片库')).toBeVisible()
  await page.getByRole('link', { name: '搜索' }).click()
  await expect(page.getByRole('searchbox')).toHaveValue('')
  expect(keywords).toEqual([])
})

test('方向键导航、播放偏好和本地字幕', async ({ page }) => {
  await button(page, '导入 JSON 文件').focus()
  await page.keyboard.press('ArrowRight')
  await expect(button(page, '添加订阅地址')).toBeFocused()
  await load(page)
  await page.getByRole('link', { name: '我的' }).click()
  await page.getByLabel('默认倍速').selectOption('1.25')
  await page.getByLabel('跳过片头').fill('4')
  await page.getByRole('heading', { name: '播放偏好' }).click()
  await page.getByRole('link', { name: '首页' }).click()
  await page.getByText('海边的风').click()
  const video = page.locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(3.9)
  expect(await video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.25)
  await page.locator('.player-tools input[type=file]').setInputFiles({
    name: 'sub.vtt',
    mimeType: 'text/vtt',
    buffer: Buffer.from('WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n字幕测试\n'),
  })
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0]?.cues?.length))
    .toBe(1)
})

test('分片横向滑动定位、刷新恢复进度与线路', async ({ page }) => {
  await load(page)
  await page.getByText('海边的风').click()
  await button(page, '分片').click()
  const video = page.locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2)
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true
    await v.play()
    const rect = v.getBoundingClientRect()
    function swipe(type: string, delta: number) {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'touches', {
        value: [{ clientX: rect.left + 20 + delta, clientY: rect.top + 20 }],
      })
      v.dispatchEvent(event)
    }
    swipe('touchstart', 0)
    swipe('touchmove', v.clientWidth / 9)
    swipe('touchend', 0)
  })
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(10)
  await video.evaluate((v: HTMLVideoElement) => v.pause())
  await page.getByRole('link', { name: '首页' }).click()
  await expect(page.getByText(/第一集 · 00:1/)).toBeVisible()
  await page.reload()
  await page.getByText(/继续观看/).click()
  await expect(button(page, '分片')).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThanOrEqual(10)
})

test('原生 HLS 宣称支持却拒绝媒体时，在原线路使用 HLS.js 解码', async ({ page }) => {
  await load(page)
  await page.getByText('海边的风').click()
  await page.evaluate(() => {
    const canPlay = HTMLMediaElement.prototype.canPlayType
    HTMLMediaElement.prototype.canPlayType = function (type) {
      return type === 'application/vnd.apple.mpegurl' ? 'maybe' : canPlay.call(this, type)
    }
  })
  // 让原生请求触发真实的 MEDIA_ERR_SRC_NOT_SUPPORTED，JS 读取相同 URL 时提供正常分片。
  let nativeRequests = 0
  let jsRequests = 0
  await page.route(videoHost + 'test.m3u8', (route) => {
    if (!['xhr', 'fetch'].includes(route.request().resourceType())) {
      nativeRequests++
      return route.fulfill({
        headers,
        status: 404,
        contentType: 'text/plain',
        body: 'Not Found',
      })
    }
    jsRequests++
    return route.fallback()
  })
  await button(page, '分片').click()
  const video = page.locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.1)
  await expect(button(page, '分片')).toHaveAttribute('aria-pressed', 'true')
  expect(nativeRequests).toBe(1)
  expect(jsRequests).toBe(1)
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentSrc.startsWith('blob:'))).toBe(true)
})

test('确认导入后测速，快源优先，失效源保留，未勾选源不连接', async ({ page }) => {
  const urls: string[] = []
  page.on('request', (request) => {
    if (request.url().startsWith('https://library.invalid/')) urls.push(request.url())
  })
  await page.route('https://library.invalid/broken**', (route) =>
    route.fulfill({ status: 503, headers }),
  )
  await file(page, '导入 JSON 文件', {
    sites: [
      second,
      { ...second, name: '失败', api: 'https://library.invalid/broken' },
      ...config.sites,
      { ...second, name: '跳过', api: 'https://library.invalid/skip' },
    ],
  })
  await page.getByRole('checkbox', { name: /跳过/ }).uncheck()
  expect(urls).toEqual([])
  await button(page, '确认导入 (3)').click()
  await expect(page.getByText('海边的风')).toBeVisible()
  await page.reload()
  await button(page, '管理媒体源').click()
  await expect(page.locator('.site-name')).toHaveText([
    /测试片库.*ms/,
    /其他片库.*ms/,
    /失败.*测速失败/,
  ])
  await page.route('https://library.invalid/api**', (route) =>
    route.fulfill({ headers, json: { list: [] } }),
  )
  await button(page, '重新测速并选最快源').click()
  await expect(page.locator('.site-name').first()).toContainText('其他片库')
  await button(page, '关闭').click()
  await expect(page.getByText('第二片库')).toBeVisible()
  expect(urls.some((url) => url.includes('/skip') || url.includes('wd='))).toBe(false)
})
