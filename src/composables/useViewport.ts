import { ref } from 'vue'

export const isNarrow = ref(typeof window !== 'undefined' ? window.innerWidth <= 980 : false)

if (typeof window !== 'undefined') {
  window.addEventListener(
    'resize',
    () => {
      isNarrow.value = window.innerWidth <= 980
    },
    { passive: true },
  )
}
