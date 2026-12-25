// Keep persisted keys stable for existing records, filters and task templates.
export const OFFICIAL_EVENT_TYPES = [
  { value: 'campus', label: '校园行', aliases: ['Campus Tour'] },
  { value: 'hackathon', label: '赛事挑战', aliases: ['Competition'] },
  { value: 'conference', label: '大会', aliases: ['Summit'] },
  { value: 'meetup', label: '技术交流', aliases: [] },
  { value: 'campaign', label: '社区计划', aliases: ['Program'] },
  { value: 'webinar', label: '技术直播', aliases: [] },
];
export const LOCAL_EVENT_TYPES = [
  { value: 'workshop', label: '工作坊', aliases: [] },
  { value: 'other', label: '其他', aliases: [] },
];
export const EVENT_TYPES = [...OFFICIAL_EVENT_TYPES, ...LOCAL_EVENT_TYPES];
export const MATERIAL_LABELS: Record<string, string> = {
  poster: '海报', photo: '照片', ppt: 'PPT', video: '视频', article: '文章', other: '其他资料',
};
export interface EventFiltersValue { year: string; type: string; search: string }
export function buildEventQuery(filters: EventFiltersValue, page: number) {
  const params = new URLSearchParams({ page: String(page), pageSize: '12' });
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim());
  return params;
}
export function describeMaterials(counts: Record<string, number>) {
  return Object.entries(MATERIAL_LABELS).filter(([key]) => counts[key] > 0)
    .map(([key, label]) => `${label} ${counts[key]}`).join(' · ') || '暂无资料';
}
