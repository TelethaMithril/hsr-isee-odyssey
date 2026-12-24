/** 单独记录已经关闭过公告的版本；版本变化后会再次提示，不影响用户存档和方案。 */
export const RELEASE_SEEN_KEY = 'hsr_journey_update_seen_v1'

export function readSeenReleaseVersion(): string {
  try {
    return localStorage.getItem(RELEASE_SEEN_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function hasSeenReleaseVersion(version: string): boolean {
  return readSeenReleaseVersion() === version
}

/** 存储不可用时仍然允许关闭本次弹窗；下次打开会重新提示。 */
export function markReleaseVersionSeen(version: string): void {
  try {
    localStorage.setItem(RELEASE_SEEN_KEY, version)
  } catch {
    /* 无痕模式 / 存储写满时忽略：公告不应阻断配队模拟器 */
  }
}
