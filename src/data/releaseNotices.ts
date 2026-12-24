/** 版本更新公告（按版本只展示一次）。
 *
 * 发版时：
 * 1. 更新 package.json 的 version；
 * 2. 在下面的列表里新增 version 为 `v` + package.json 版本号的条目；
 * 3. 同步 CHANGELOG.md 与 README.md 的版本说明。
 *
 * 公告已读记录单独存放在 localStorage，不写入存档 / 方案 / 分享数据。
 */

export interface ReleaseNoticeItem {
  /** 条目右上角的小主题标签，例如「阵容」「赐福」 */
  readonly tag: string
  readonly title: string
  readonly description: string
}

export interface ReleaseNotice {
  /** 与 __APP_VERSION__ 完全一致，包含开头的小写 v */
  readonly version: string
  /** 展示用日期，格式 YYYY.MM.DD */
  readonly date: string
  readonly title: string
  readonly subtitle: string
  readonly items: readonly ReleaseNoticeItem[]
}

/** 最新的公告放最前；版本按精确匹配，方便以后一个版本写一条。 */
const V020_ITEMS: readonly ReleaseNoticeItem[] = [
  {
    tag: '阵容',
    title: '八队集结，32 位满编',
    description: '配队上限提升至 32 位角色（8 队 × 4 人），保存、分享与导出也同步扩展。',
  },
  {
    tag: '赐福',
    title: '吉星赐福，24 位即可发车',
    description: '24 位获得第 1 次吉星赐福，之后每多编入 4 位 +1，最多 3 次；次数会实时显示在星途进度中。',
  },
  {
    tag: '定位',
    title: '输出 · 辅助 · 生存，一筛即得',
    description: '每位角色都有定位标签，星穹名册与选人弹窗均支持按定位筛选，还能与命途、属性、星级组合使用。',
  },
]

/** 最新一期的公告沿用 v0.2.0 的三条更新并追加第四条；v0.2.0 的历史公告保持原样。 */
export const RELEASE_NOTICES: readonly ReleaseNotice[] = [
  {
    version: 'v0.2.1',
    date: '2026.12.25',
    title: '星轨新章',
    subtitle: '四份新的星意，已随列车抵达。',
    items: [
      ...V020_ITEMS,
      {
        tag: '焕新',
        title: '字里星辉，落笔焕新',
        description: '修改部分文字样式：页脚与导出图里的 @TelethaW 署名换上星金徽记，更新公告的文案排版也更舒展。',
      },
    ],
  },
  {
    version: 'v0.2.0',
    date: '2026.12.25',
    title: '星轨新章',
    subtitle: '三份新的星意，已随列车抵达。',
    items: V020_ITEMS,
  },
]

export function releaseNoticeFor(version: string): ReleaseNotice | null {
  return RELEASE_NOTICES.find((notice) => notice.version === version) ?? null
}
