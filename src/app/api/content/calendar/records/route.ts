import { queryDb } from '@/lib/db';
import { eventAccess } from '@/lib/event-access';
import { getBeijingDate } from '@/lib/date';
import { ArticleConflictError, ArticleNotFoundError, mutateArticles, mutateManualArticle } from '@/lib/manual-articles';
import { parsePublicationEdits, publicationMonthRange, publicationTarget } from '@/lib/publication';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  if (await eventAccess() !== 'admin') return Response.json({ error: '仅管理员可查看发布登记' }, { status: 403, headers });
  try {
    const params = new URL(request.url).searchParams;
    const search = params.get('search')?.trim() ?? '';
    if (search.length > 200) throw new RangeError('搜索词不能超过 200 字');
    const range = search ? null : publicationMonthRange(params.get('month') ?? '');
    const limit = 300;
    const result = await queryDb(`
      SELECT a.id, COALESCE(NULLIF(a.published_date,''),a.date) AS date,
        a.platform, a.article_title AS title, a.article_url AS url, p.title AS plan_title,
        a.publication_plan_id AS "planId", a.independent_article, a.content_category, a.content_source, a.views, a.xmin::text AS revision
      FROM article_details a
      LEFT JOIN content_publication_plans p ON p.id=a.publication_plan_id
      WHERE ${range ? "COALESCE(NULLIF(a.published_date,''),a.date) BETWEEN $1 AND $2"
        : 'strpos(lower(a.article_title), lower($1)) > 0 OR strpos(a.article_url, $1) > 0'}
      ORDER BY date DESC, a.id DESC
      ${range ? '' : 'LIMIT $2'}
    `, range ? [range.start, range.end] : [search, limit + 1]);
    const truncated = !range && result.rows.length > limit;
    return Response.json({ records: truncated ? result.rows.slice(0, limit) : result.rows, truncated }, { headers });
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400, headers });
    console.error('Publication records:', error);
    return Response.json({ error: '发布记录加载失败，请重试' }, { status: 500, headers });
  }
}

async function write(request: Request, remove: boolean) {
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
  if (await eventAccess() !== 'admin') return fail('仅管理员可修改发布登记', 403);
  try {
    const body = await request.json();
    if (remove) await mutateManualArticle({ type: 'delete', ...publicationTarget(body) });
    else await mutateArticles(parsePublicationEdits(body, getBeijingDate()));
    return Response.json({ success: true }, { headers });
  } catch (error) {
    if (error instanceof RangeError) return fail(error.message, 400);
    if (error instanceof SyntaxError) return fail('请求格式无效', 400);
    if (error instanceof ArticleNotFoundError) return fail(error.message, 404);
    if (error instanceof ArticleConflictError) return fail(error.message, 409);
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === '23505') return fail('该渠道已登记过相同链接、文章或排期，本次修改均未保存。', 409);
      if (error.code === '23503') return fail('关联排期已不存在，请重新选择。', 409);
    }
    console.error('Publication record mutation:', error);
    return fail('发布记录操作失败，请刷新后重试', 500);
  }
}

export function PATCH(request: Request) {
  return write(request, false);
}

export function DELETE(request: Request) {
  return write(request, true);
}
