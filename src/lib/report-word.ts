import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  deriveReportKpis,
  hasReportNotes,
  reportGeneratedAt,
  type ReportDocument,
  type ReportLine,
  type ReportManualNotes,
  type ReportTable,
} from './operations-report';

const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'D8E0EA' };
const tableBorders = {
  top: cellBorder,
  bottom: cellBorder,
  left: cellBorder,
  right: cellBorder,
  insideHorizontal: cellBorder,
  insideVertical: cellBorder,
};

function wordTable(table: ReportTable) {
  const colCount = Math.max(2, table.columns.length);
  const firstColWidth = colCount <= 4 ? 2600 : 2800;
  const restWidth = Math.floor((9000 - firstColWidth) / (colCount - 1));
  const widths = table.columns.map((_, i) => (i === 0 ? firstColWidth : restWidth));
  return new Table({
    width: { size: 9000, type: WidthType.DXA },
    columnWidths: widths,
    borders: tableBorders,
    margins: { top: 110, bottom: 110, left: 140, right: 140 },
    rows: [table.columns, ...table.rows].map((row, i) =>
      new TableRow({
        tableHeader: i === 0,
        cantSplit: true,
        children: row.map((text, j) =>
          new TableCell({
            width: { size: widths[j], type: WidthType.DXA },
            ...(i === 0
              ? { shading: { fill: 'EAF3F0' } }
              : i % 2 === 0
                ? { shading: { fill: 'F8FAFC' } }
                : {}),
            children: [
              new Paragraph({
                spacing: { after: 0 },
                alignment: j === 0 ? AlignmentType.LEFT : AlignmentType.RIGHT,
                children: [new TextRun({ text, bold: i === 0, size: 20 })],
              }),
            ],
          }),
        ),
      }),
    ),
  });
}

export function reportWord(report: ReportDocument, notes?: Partial<ReportManualNotes> | null) {
  const heading = (text: string) =>
    new Paragraph({
      text,
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 280, after: 120 },
    });
  const subheading = (text: string) =>
    new Paragraph({
      text,
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 180, after: 80 },
    });
  const paragraph = (row: ReportLine) =>
    new Paragraph({
      bullet: { level: 0 },
      children: [
        new TextRun(row.text),
        ...(row.links ?? []).map(
          link =>
            new ExternalHyperlink({
              link: link.url,
              children: [new TextRun({ text: '  ' + link.label, style: 'Hyperlink' })],
            }),
        ),
      ],
    });
  const multilineParagraphs = (content: string) =>
    content
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean)
      .map(text => new Paragraph({ text }));

  const kpis = deriveReportKpis(report);
  const kpiTable: ReportTable = {
    columns: ['核心指标', '本期数据', '环比变化', '说明'],
    rows: kpis.map(k => [k.label, k.value, k.delta || '—', k.sub]),
  };

  const manualNotesChildren: (Paragraph | Table)[] = [];
  if (hasReportNotes(notes)) {
    manualNotesChildren.push(heading('运营补充点评'));
    if (notes?.highlights?.trim()) {
      manualNotesChildren.push(subheading('本期亮点'), ...multilineParagraphs(notes.highlights));
    }
    if (notes?.commentary?.trim()) {
      manualNotesChildren.push(subheading('补充说明'), ...multilineParagraphs(notes.commentary));
    }
    if (notes?.nextFocus?.trim()) {
      manualNotesChildren.push(subheading('下期重点推进'), ...multilineParagraphs(notes.nextFocus));
    }
  }

  return Packer.toBlob(
    new Document({
      title: `IvorySQL 社区运营报告 · ${report.period.label}`,
      styles: {
        default: {
          document: {
            run: { font: { ascii: 'Arial', eastAsia: 'Microsoft YaHei' }, size: 22 },
            paragraph: { spacing: { after: 100, line: 320 } },
          },
        },
      },
      sections: [
        {
          children: [
            new Paragraph({ text: 'IvorySQL 社区运营报告', heading: HeadingLevel.TITLE, spacing: { after: 80 } }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `${report.period.label} · ${report.period.start} 至 ${report.period.end}${report.period.closed ? '' : '（周期尚未结束）'}`,
                  bold: true,
                }),
              ],
            }),
            new Paragraph({
              children: [new TextRun({ text: '生成于：' + reportGeneratedAt(report.generatedAt), color: '64748B', size: 20 })],
              spacing: { after: 200 },
            }),
            heading('核心指标概览'),
            wordTable(kpiTable),
            ...manualNotesChildren,
            heading('运营摘要'),
            ...report.summary.map(text => new Paragraph({ bullet: { level: 0 }, text })),
            ...report.sections.flatMap(section => [
              heading(section.title),
              ...section.lines.map(paragraph),
              ...(section.table ? [wordTable(section.table)] : []),
              ...(section.appendix?.length
                ? [
                    subheading('明细（' + section.appendix.length + ' 条）'),
                    ...section.appendix.map(paragraph),
                  ]
                : []),
            ]),
          ],
        },
      ],
    }),
  );
}
