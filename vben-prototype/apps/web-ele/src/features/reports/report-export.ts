import type { TrendResult } from './report-metrics';
import type { ServiceReportResult, ServiceRow } from './service-report-metrics';
import type { ReportGranularity, ReportRange, TimeBucket } from '#/utils/report-time';

import { addZonedMonths, formatZonedDate, formatZonedTime, startOfZonedMonth } from '#/utils/report-time';
import { formatDuration, formatEfficiency } from './service-report-format';

const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, '0');

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  // 防止公式注入的同时保持 CSV RFC 4180 合法转义
  if (/[",\r\n]/.test(raw)) return `"${raw.replaceAll('"', '""')}"`;
  return raw;
}

export function serializeCsv(rows: Array<Array<string | number>>): string {
  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}`;
}

export function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function formatReportFilename(prefix: string, startDate: string, endDate: string): string {
  return startDate === endDate ? `${prefix}_${startDate}.csv` : `${prefix}_${startDate}_${endDate}.csv`;
}

function formatRangeBoundary(ms: number, offset: number, isEndInclusiveToday: boolean): string {
  const dateStr = formatZonedDate(ms, offset);
  if (!isEndInclusiveToday) return `${dateStr} 00:00`;
  return `${dateStr} ${formatZonedTime(ms, offset).slice(0, 5)}`;
}

function formatTrendBucketLabel(bucket: TimeBucket, granularity: ReportGranularity, offset: number): string {
  if (granularity === 'day') return formatZonedDate(bucket.start, offset);
  if (granularity === 'hour') {
    const startDate = formatZonedDate(bucket.start, offset);
    const startH = new Date(bucket.start + offset * 60_000).getUTCHours();
    const endH = (startH + 1) % 24;
    return `${startDate} ${pad(startH)}:00~${pad(endH)}:00`;
  }
  if (granularity === 'week') {
    return `${formatZonedDate(bucket.start, offset)} ~ ${formatZonedDate(bucket.end, offset)}`;
  }
  // month: 完整自然月输出 YYYY-MM，否则输出实际起止日期
  const monthStart = startOfZonedMonth(bucket.start, offset);
  const nextMonthStart = addZonedMonths(monthStart, 1, offset);
  const isFullMonth = bucket.start === monthStart && bucket.end >= nextMonthStart - 1_000;
  if (isFullMonth) return formatZonedDate(bucket.start, offset).slice(0, 7);
  return `${formatZonedDate(bucket.start, offset)} ~ ${formatZonedDate(bucket.end, offset)}`;
}

const GRANULARITY_LABELS: Record<ReportGranularity, string> = {
  day: '天',
  hour: '小时',
  month: '月',
  week: '周',
};

export interface BuildTrendCsvInput {
  channelLabels: string[];
  endDate: string;
  memberLabels: string[];
  offset: number;
  range: ReportRange;
  result: TrendResult;
  startDate: string;
  teamLabels: string[];
  timezoneLabel: string;
}

export function buildTrendCsv(input: BuildTrendCsvInput): { content: string; filename: string } {
  const teamText = input.teamLabels.length ? input.teamLabels.join('、') : '全部';
  const memberText = input.memberLabels.length ? input.memberLabels.join('、') : '全部';
  const channelText = input.channelLabels.length ? input.channelLabels.join('、') : '全部';
  const granText = GRANULARITY_LABELS[input.result.granularity];

  const todayStr = formatZonedDate(Date.now(), input.offset);
  const includesToday = input.endDate === todayStr;
  const endDisplay = includesToday
    ? `${formatZonedDate(input.range.end, input.offset)} ${formatZonedTime(input.range.end, input.offset)}`
    : formatRangeBoundary(input.range.end + 1_000, input.offset, false);
  const rangeDesc = includesToday
    ? `${input.startDate} 00:00 至 ${endDisplay}`
    : `${input.startDate} 00:00 至 ${endDisplay}（不含结束时刻）`;

  const rows: Array<Array<string | number>> = [
    [`报告名称：会话趋势｜团队：${teamText}｜成员：${memberText}｜渠道：${channelText}｜统计粒度：${granText}`, ''],
    [`时间范围：${rangeDesc}｜时区：${input.timezoneLabel}`, ''],
    ['时间', '总会话数'],
    ['合计', input.result.total === null ? '—' : input.result.total],
    ...[...input.result.buckets].reverse().map((bucket) => [
      formatTrendBucketLabel(bucket, input.result.granularity, input.offset),
      bucket.count === null ? '—' : bucket.count,
    ]),
  ];

  return {
    content: serializeCsv(rows),
    filename: formatReportFilename('会话趋势', input.startDate, input.endDate),
  };
}

export interface BuildServiceCsvInput {
  channelLabels: string[];
  endDate: string;
  offset: number;
  report: ServiceReportResult;
  sortedRows: ServiceRow[];
  startDate: string;
  teamLabels: string[];
  timezoneLabel: string;
}

export function buildServiceCsv(input: BuildServiceCsvInput): { content: string; filename: string } {
  const teamText = input.teamLabels.length ? input.teamLabels.join('、') : '全部';
  const channelText = input.channelLabels.length ? input.channelLabels.join('、') : '全部';

  const todayStr = formatZonedDate(Date.now(), input.offset);
  const includesToday = input.endDate === todayStr;
  const endDisplay = includesToday
    ? `${formatZonedDate(input.report.range.current.end, input.offset)} ${formatZonedTime(input.report.range.current.end, input.offset)}`
    : `${formatZonedDate(input.report.range.current.end + DAY_MS - (input.report.range.current.end % DAY_MS === DAY_MS - 1 ? 0 : 0) + 1_000, input.offset)} 00:00`;
  const rangeDesc = includesToday
    ? `${input.startDate} 00:00 至 ${endDisplay}`
    : `${input.startDate} 00:00 至 ${formatZonedDate(input.report.range.current.end + 1_000, input.offset)} 00:00（不含结束时刻）`;

  const summary = input.report.summary;
  const totals = input.report.totals.current;
  const unavailable = input.report.memberHistoryIncomplete;

  const summaryRow: Array<string | number> = unavailable
    ? ['汇总', '—', '—', '—', '—', '—', '—', '—']
    : [
        '汇总',
        '—',
        summary.receivedSessions,
        summary.repliedSessions,
        formatDuration(totals.firstResponseSeconds),
        formatDuration(summary.chatSeconds),
        formatDuration(summary.acceptedSeconds),
        formatEfficiency(totals.efficiency),
      ];

  const dataRows: Array<Array<string | number>> = input.sortedRows.map((row) => {
    const username = row.member.kind === 'ai' ? 'AI 成员' : (row.member.account || '—');
    if (row.unavailable) {
      return [row.member.name, username, '—', '—', '—', '—', '—', '—'];
    }
    return [
      row.member.name,
      username,
      row.current.receivedSessions,
      row.current.repliedSessions,
      formatDuration(row.current.firstResponseSeconds),
      formatDuration(row.current.chatSeconds),
      formatDuration(row.current.acceptedSeconds),
      formatEfficiency(row.current.efficiency),
    ];
  });

  const rows: Array<Array<string | number>> = [
    [`报告名称：客服表现｜团队：${teamText}｜渠道：${channelText}`, '', '', '', '', '', '', ''],
    [`时间范围：${rangeDesc}｜时区：${input.timezoneLabel}`, '', '', '', '', '', '', ''],
    ['昵称', '用户名', '接待会话数', '已回复会话数', '平均首次响应时间', '聊天时间', '接受聊天时长', '平均效率'],
    summaryRow,
    ...dataRows,
  ];

  return {
    content: serializeCsv(rows),
    filename: formatReportFilename('客服表现', input.startDate, input.endDate),
  };
}
