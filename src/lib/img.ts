/**
 * img 加载失败时隐藏自身，并给父容器加上 .img-broken，
 * 由各组件用 CSS 显示首字占位（远端新增角色暂无头像、或头像地址失效时使用）。
 */
export function markImgBroken(e: Event) {
  const el = e.currentTarget as HTMLImageElement | null
  if (!el) return
  el.parentElement?.classList.add('img-broken')
  el.style.visibility = 'hidden'
}
