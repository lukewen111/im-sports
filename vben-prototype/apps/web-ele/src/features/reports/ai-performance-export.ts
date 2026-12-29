import type { AiPerformanceResult } from './ai-performance-types';
import type { ReportGranularity } from '#/utils/report-time';

import { formatZonedDate, formatZonedTime } from '#/utils/report-time';
import { formatAiRate } from './ai-performance-metrics';
import { serializeCsv } from './report-export';

const GRANULARITY_ZH: Record<ReportGranularity, string> = {
  day: '天',
  hour: '小时',
  month: '月',
  week: '周',
};

const GRANULARITY_EN: Record<ReportGranularity, string> = {
  day: 'Day',
  hour: 'Hour',
  month: 'Month',
  week: 'Week',
};

export interface BuildAiPerformanceCsvInput {
  aiMemberNicknames: string[];
  channelLabels: string[];
  locale: 'en-US' | 'zh-CN';
  offset: number;
  report: AiPerformanceResult;
  teamLabels: string[];
  timezoneLabel: string;
}

/** 防止电子表格公式注入（AT-48） */
function safeText(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

export function buildAiPerformanceCsv(input: BuildAiPerformanceCsvInput): { content: string; filename: string } {
  const isEn = input.locale === 'en-US';
  const reportTitle = isEn ? 'AI Performance' : 'AI表现';
  const allWord = isEn ? 'All' : '全部';
  const sep = isEn ? ', ' : '、';

  const teamText = input.teamLabels.length ? input.teamLabels.map(safeText).join(sep) : allWord;
  const channelText = input.channelLabels.length ? input.channelLabels.map(safeText).join(sep) : allWord;
  const memberText = input.aiMemberNicknames.length ? [...new Set(input.aiMemberNicknames)].map(safeText).join(sep) : allWord;
  const granText = isEn ? GRANULARITY_EN[input.report.granularity] : GRANULARITY_ZH[input.report.granularity];

  const todayStr = formatZonedDate(Date.now(), input.offset);
  const includesToday = input.report.endDate === todayStr;
  const startStr = formatZonedDate(input.report.range.start, input.offset);
  const rangeDesc = includesToday
    ? (isEn
        ? `${startStr} 00:00 to ${formatZonedDate(input.report.range.end, input.offset)} ${formatZonedTime(input.report.range.end, input.offset).slice(0, 5)}`
        : `${startStr} 00:00 至 ${formatZonedDate(input.report.range.end, input.offset)} ${formatZonedTime(input.report.range.end, input.offset).slice(0, 5)}`)
    : (isEn
        ? `${startStr} 00:00 to ${formatZonedDate(input.report.range.end + 1_000, input.offset)} 00:00 (exclusive)`
        : `${startStr} 00:00 至 ${formatZonedDate(input.report.range.end + 1_000, input.offset)} 00:00（不含结束时刻）`);

  const row1 = isEn
    ? `Report: ${reportTitle} | Teams: ${teamText} | Channels: ${channelText} | AI members: ${memberText} | Interval: ${granText}`
    : `报告名称：${reportTitle}｜团队：${teamText}｜渠道：${channelText}｜AI 成员：${memberText}｜统计粒度：${granText}`;

  const row2 = isEn
    ? `Time range: ${rangeDesc} | Time zone: ${input.timezoneLabel}`
    : `时间范围：${rangeDesc}｜时区：${input.timezoneLabel}`;

  const headerRow = isEn
    ? ['Time', 'Conversations', 'Valid conversations', 'Invalid conversations', 'Resolved by AI', 'Unresolved conversations', 'AI resolution rate', 'Transfers to human agents', 'Transfer rate']
    : ['时间', '会话数', '有效会话', '无效会话', 'AI 解决数', '未解决数', 'AI 解决率', '转人工数', '转人工率'];

  const dataRows = input.report.rows.map((row) => [
    row.timeText,
    row.total,
    row.valid,
    row.invalid,
    row.resolved,
    row.unresolved,
    formatAiRate(row.resolutionRate),
    row.transferred,
    formatAiRate(row.transferRate),
  ]);

  const rows: Array<Array<number | string>> = [
    [row1, '', '', '', '', '', '', '', ''],
    [row2, '', '', '', '', '', '', '', ''],
    headerRow,
    ...dataRows,
  ];

  const filename = input.report.startDate === input.report.endDate
    ? `${reportTitle}_${input.report.startDate}.csv`
    : `${reportTitle}_${input.report.startDate}_${input.report.endDate}.csv`;

  return {
    content: serializeCsv(rows),
    filename,
  };
}
