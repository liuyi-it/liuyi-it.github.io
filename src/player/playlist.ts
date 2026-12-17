import type { Line } from '../api/media'

export function clock(value: number) {
  const seconds = Math.floor(value)
  const hh = Math.floor(seconds / 3600)
  const mm = Math.floor(seconds / 60) % 60
  const ss = seconds % 60
  return (hh ? hh + ':' : '') + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0')
}

export function preferred(lines: Line[], saved?: { line: string; episode: string }) {
  if (saved) {
    const index = lines.findIndex(
      (l) => l.name === saved.line && l.episodes.some((e) => e.name === saved.episode),
    )
    if (index >= 0)
      return {
        line: index,
        episode: lines[index].episodes.findIndex((e) => e.name === saved.episode),
      }
  }
  // 更新后原线路可能消失，先在其他直连线路中恢复同一集。
  if (saved) {
    const match = alternative(lines, saved.episode, new Set())
    if (match) return match
  }
  const direct = lines.findIndex((l) => l.episodes[0]?.kind !== 'page')
  return { line: Math.max(0, direct), episode: 0 }
}

export function alternative(lines: Line[], name: string, tried: Set<number>) {
  for (const [line, source] of lines.entries()) {
    if (tried.has(line)) continue
    const episode = source.episodes.findIndex((e) => e.name === name && e.kind !== 'page')
    if (episode !== -1) return { line, episode }
  }
}

export function startPosition(duration: number, position: number, intro: number) {
  if (!Number.isFinite(duration) || duration <= 0) return 0
  if (position > 0 && position < duration - 1) return position
  return intro < duration - 1 ? intro : 0
}
