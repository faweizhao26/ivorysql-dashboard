export const PLATFORM_LABELS: Record<string, string> = {
  wechat: '公众号',
  official: '官网',
  csdn: 'CSDN',
  juejin: '掘金',
  modb: '墨天轮',
  oschina: '开源中国',
  sf: '思否',
  ctoutiao: '51CTO',
  itpub: 'ITPUB',
  toutiao: '头条号',
  zhihu: '知乎',
  cnblogs: '博客园',
  ifclub: 'IFCLUB',
  shipinhao: '视频号',
  twitter: 'Twitter',
  bilibili: 'B站',
  youtube: 'YouTube',
  github: 'GitHub',
  events: '官网活动',
};

export function getPlatformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] || platform;
}
