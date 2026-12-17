// 用方向键在可见控件间移动，保留输入框、下拉框和视频的原生按键行为。
export function navigate(event: KeyboardEvent) {
  if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return
  const key = event.key
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return
  const current = document.activeElement
  if (
    !(current instanceof HTMLElement) ||
    current.matches('input:not([type=checkbox]),select,textarea,video')
  )
    return
  const root = document.querySelector('dialog[open]') ?? document
  const targets = Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href],button:enabled,input:enabled,select:enabled,video[controls]',
    ),
  ).filter((node) => node.getClientRects().length)
  if (!targets.includes(current)) {
    targets[0]?.focus()
    return
  }
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
  const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
  const origin = current.getBoundingClientRect()
  let best: HTMLElement | undefined
  let score = Infinity
  for (const target of targets) {
    const rect = target.getBoundingClientRect()
    const dx = rect.left + rect.width / 2 - origin.left - origin.width / 2
    const dy = rect.top + rect.height / 2 - origin.top - origin.height / 2
    const distance = (horizontal ? dx : dy) * sign
    if (distance <= 1) continue
    const offset = Math.abs(horizontal ? dy : dx)
    const rank = distance + offset * 3
    if (rank < score) {
      best = target
      score = rank
    }
  }
  if (best) {
    event.preventDefault()
    best.focus()
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}
