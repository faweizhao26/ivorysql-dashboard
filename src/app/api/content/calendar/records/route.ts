import { queryDb } from '@/lib/db';
import { eventAccess } from '@/lib/event-access';
import { publicationMonthRange } from '@/lib/publication';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  if (await eventAccess() !== 'admin') return Response.json({ error: '仅管理员可查看发布登记' }, { status: 403, headers });
  try {
    const { start, end } = publicationMonthRange(new URL(request.url).searchParams.get('month') ?? '');
    const result = await queryDb(`
      SELECT a.id, COALESCE(NULLIF(a.published_date,''),a.date) AS date,
        a.platform, a.article_title AS title, a.article_url AS url, p.title AS plan_title
      FROM article_details a
      LEFT JOIN content_publication_plans p ON p.id=a.publication_plan_id
      WHERE COALESCE(NULLIF(a.published_date,''),a.date) BETWEEN $1 AND $2
      ORDER BY date DESC, a.id DESC
    `, [start, end]);
    return Response.json({ records: result.rows }, { headers });
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400, headers });
    console.error('Publication records:', error);
    return Response.json({ error: '发布记录加载失败，请重试' }, { status: 500, headers });
  }
}
