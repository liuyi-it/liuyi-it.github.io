import { ref } from 'vue'
export const panel = ref<
  '' | 'sources' | 'file' | 'subscription' | 'restore' | 'format' | 'install' | 'privacy'
>('')
export const message = ref('')
let timer: number
export function toast(text: string) {
  message.value = text
  clearTimeout(timer)
  timer = window.setTimeout(() => (message.value = ''), 3200)
}
export function explain(error: unknown) {
  if (error instanceof Error) return error.message
  throw error
}
