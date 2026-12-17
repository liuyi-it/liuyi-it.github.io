import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import {
  emptyLibrary,
  initLibrary,
  library,
  addSites,
  change,
  backup,
  restore,
  removeSite,
  bookmark,
} from '../../src/storage/library'
const candidate = { api: 'https://example.invalid/a', name: '测试', searchable: true }
function fixture() {
  const data = emptyLibrary()
  addSites(data, [candidate, { ...candidate, api: 'https://example.invalid/b' }])
  for (const site of data.sites) {
    const card = {
      site: site.id,
      id: '1',
      title: '测试',
      poster: '',
      remark: '',
      year: '',
      genre: '',
    }
    data.favorites.push(card)
    bookmark(data, {
      ...card,
      line: '线路',
      episode: '01',
      position: 55,
      duration: 100,
      updated: 1,
    })
  }
  return data
}
it('重复导入保留标识，删除单个源只清理对应记录', () => {
  const data = fixture()
  const id = data.selected
  addSites(data, [{ ...candidate, name: '更新' }])
  expect(data.selected).toBe(id)
  expect(data.sites).toHaveLength(2)
  expect(data.sites[0].name).toBe('更新')
  removeSite(data, id)
  expect(data.selected).toBe(data.sites[0].id)
  expect(data.favorites.map((c) => c.site)).toEqual([data.selected])
  expect(data.history.map((c) => c.site)).toEqual([data.selected])
})
it('同片进度只保留最新记录，备份可恢复', () => {
  const data = fixture()
  bookmark(data, { ...data.history[1], position: 77 })
  expect(data.history.map((h) => h.position)).toEqual([77, 55])
  expect(restore(JSON.parse(backup(data)))).toEqual(data)
})
it('拒绝不安全地址、悬空记录与越界偏好', () => {
  const data = fixture()
  data.preferences.outro = 310
  expect(() => restore({ pianyu: 1, library: data })).toThrow()
  data.preferences.outro = 20
  data.sites[0].api = 'javascript:bad'
  expect(() => restore({ pianyu: 1, library: data })).toThrow()
  data.sites[0].api = candidate.api
  data.history[0].site = 'removed'
  expect(() => restore({ pianyu: 1, library: data })).toThrow()
})
it('并发写入在 IndexedDB 中串行合并，重新打开可恢复', async () => {
  await initLibrary()
  await Promise.all([
    change((data) => addSites(data, [candidate])),
    change((data) => data.searches.push('搜索')),
  ])
  await initLibrary()
  expect(library.value.sites[0].name).toBe('测试')
  expect(library.value.searches).toEqual(['搜索'])
})
