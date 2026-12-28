import { NextResponse } from 'next/server';
import { getBeijingDate, shiftDate } from '@/lib/date';
import { 
  getAllArticleDetailsByPlatform,
  getArticleDetailsByDateRange,
  getArticleDetailsForDate,
  getLatestArticleDetails,
  getAllArticleDetailsPlatforms,
  ArticleDetails
} from '@/lib/db';
import { parseArticleInput, parseArticleId } from '@/lib/article-input';
import { mutateManualArticle, ArticleNotFoundError } from '@/lib/manual-articles';

export function parseArticleDetailsInput(body: unknown): ArticleDetails {
  return parseArticleInput(body);
}

function mutationError(error: unknown) {
  if (error instanceof RangeError || error instanceof SyntaxError) return NextResponse.json({ error: error.message }, { status: 400 });
  if (error instanceof ArticleNotFoundError) return NextResponse.json({ error: error.message }, { status: 404 });
  if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
    const constraint = 'constraint' in error ? error.constraint : '';
    const message = constraint === 'idx_article_details_platform_url_unique'
      ? '该平台已有文章使用这个链接，请核对链接或编辑原记录。'
      : constraint === 'idx_article_details_fallback_unique'
        ? '该平台当天已有同名且未填链接的文章，请编辑原记录。'
        : constraint === 'idx_article_publication_plan_channel'
          ? '此排期已在该平台登记，请核对关联排期。'
          : '文章记录冲突，未保存更改。请刷新后核对原记录。';
    return NextResponse.json({ error: message }, { status: 409 });
  }
  console.error('Article mutation failed:', error);
  return NextResponse.json({ error: '文章操作失败，未保存任何更改，请重试' }, { status: 500 });
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  
  const endDate = searchParams.get('end') || getBeijingDate();
  const startDateParam = searchParams.get('start');
  if (!ISO_DATE_RE.test(endDate) || (startDateParam !== null && !ISO_DATE_RE.test(startDateParam))) {
    return NextResponse.json({ error: 'Invalid date format, expected YYYY-MM-DD' }, { status: 400 });
  }
  
  let startDate: string;
  if (startDateParam) {
    startDate = startDateParam;
  } else {
    const rawDays = searchParams.get('days');
    const days = rawDays === null ? 30 : Number(rawDays);
    if (!Number.isInteger(days) || days < 0 || days > 3650) {
      return NextResponse.json({ error: 'Invalid days parameter' }, { status: 400 });
    }
    startDate = shiftDate(endDate, -days);
  }

  const platform = searchParams.get('platform');
  const fetchAll = searchParams.get('all') === 'true';
  const isSingleDay = startDate === endDate && startDateParam !== null;

  try {
    if (platform) {
      if (fetchAll) {
        const data = await getAllArticleDetailsByPlatform(platform);
        return NextResponse.json({ 
          platform, 
          data,
          isArchive: false
        });
      }
      if (isSingleDay) {
        const data = (await getArticleDetailsForDate(startDate)).filter(d => d.platform === platform);
        const latest = await getLatestArticleDetails(platform);
        return NextResponse.json({ 
          platform, 
          data,
          latest,
          isArchive: isSingleDay,
          archiveDate: startDate
        });
      }
      const data = await getArticleDetailsByDateRange(startDate, endDate);
      const filtered = data.filter((d) => d.platform === platform && d.date >= startDate && d.date <= endDate);
      return NextResponse.json({ platform, data: filtered });
    }

    const [platforms, rows] = await Promise.all([
      getAllArticleDetailsPlatforms(),
      getArticleDetailsByDateRange(startDate, endDate),
    ]);
    const allData: Record<string, ArticleDetails[]> = {};
    for (const row of rows) {
      if (!allData[row.platform]) allData[row.platform] = [];
      allData[row.platform].push(row);
    }

    return NextResponse.json({
      platforms,
      articles: allData
    });
  } catch (error) {
    console.error('Error fetching article details:', error);
    return NextResponse.json({ error: 'Failed to fetch data' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const article = parseArticleDetailsInput(body);
    await mutateManualArticle({ type: 'create', article });

    return NextResponse.json({ success: true });
  } catch (error) {
    return mutationError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const id = parseArticleId(body?.id);
    const article = parseArticleInput(body, true);
    await mutateManualArticle({ type: 'update', id, article });

    return NextResponse.json({ success: true });
  } catch (error) {
    return mutationError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = parseArticleId(searchParams.get('id'));
    await mutateManualArticle({ type: 'delete', id });
    
    return NextResponse.json({ success: true });
  } catch (error) {
    return mutationError(error);
  }
}
