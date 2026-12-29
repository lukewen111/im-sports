import type {
  AiMemberOption,
  AiPerformanceChange,
  AiPerformanceResult,
  AiPerformanceRow,
  AiPerformanceSession,
  AiPerformanceSummary,
} from './ai-performance-types';
import type { ReportGranularity, ReportRange, TimeBucket } from '#/utils/report-time';

import {
  addDays,
  addZonedMonths,
  bucketKey,
  buildTimeBuckets,
  formatZonedDate,
  formatZonedTime,
  parseZonedDate,
  resolveReportRange,
  startOfZonedDay,
  startOfZonedMonth,
} from '#/utils/report-time';
import { AI_PERFORMANCE_LAUNCH_DATE } from './ai-performance-seed';

const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, '0');

export interface AiPerformanceQuery {
  aiMemberIds: string[];
  channelIds: string[];
  endDate: string;
  launchDate?: string;
  now: number;
  offset: number;
  sessions: AiPerformanceSession[];
  startDate: string;
  teamIds: string[];
}

export function formatAiRate(rate: null | number): string {
  if (rate === null || !Number.isFinite(rate)) return '—';
  return `${rate.toFixed(1)}%`;
}

export function formatAiCountChange(
  current: number,
  previous: number,
  incomplete: boolean,
): AiPerformanceChange {
  if (incomplete || previous <= 0) return { direction: 'none', text: '—' };
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 0.05) return { direction: 'flat', text: '0.0%' };
  return {
    direction: pct > 0 ? 'up' : 'down',
    text: `${pct > 0 ? '↑' : '↓'} ${Math.abs(pct).toFixed(1)}%`,
  };
}

export function formatAiPpChange(
  current: null | number,
  previous: null | number,
  incomplete: boolean,
): AiPerformanceChange {
  if (incomplete || current === null || previous === null) return { direction: 'none', text: '—' };
  const diff = current - previous;
  if (Math.abs(diff) < 0.05) return { direction: 'flat', text: '0.0 p.p.' };
  return {
    direction: diff > 0 ? 'up' : 'down',
    text: `${diff > 0 ? '↑' : '↓'} ${Math.abs(diff).toFixed(1)} p.p.`,
  };
}

export function summarizeAiSessions(sessions: AiPerformanceSession[]): AiPerformanceSummary {
  let valid = 0;
  let invalid = 0;
  let resolved = 0;
  let unresolved = 0;
  let transferred = 0;

  for (const session of sessions) {
    if (session.validity === 'invalid') {
      invalid += 1;
      continue;
    }
    valid += 1;
    if (session.outcome === 'transferred') transferred += 1;
    else if (session.outcome === 'resolved') resolved += 1;
    else unresolved += 1;
  }

  return {
    invalid,
    resolutionRate: valid > 0 ? (resolved / valid) * 100 : null,
    resolved,
    total: valid + invalid,
    transferRate: valid > 0 ? (transferred / valid) * 100 : null,
    transferred,
    unresolved,
    valid,
  };
}

export function formatAiBucketTimeText(
  bucket: TimeBucket,
  granularity: ReportGranularity,
  offset: number,
  rangeEnd: number,
): string {
  if (granularity === 'day') return formatZonedDate(bucket.start, offset);
  if (granularity === 'hour') {
    const startDate = formatZonedDate(bucket.start, offset);
    const startClock = formatZonedTime(bucket.start, offset).slice(0, 5);
    const isTruncatedToday = bucket.end === rangeEnd && (bucket.end - bucket.start) < 3_599_000;
    const endClock = isTruncatedToday
      ? formatZonedTime(bucket.end, offset).slice(0, 5)
      : `${pad((new Date(bucket.start + offset * 60_000).getUTCHours() + 1) % 24)}:00`;
    return `${startDate} ${startClock}~${endClock}`;
  }
  if (granularity === 'week') {
    return `${formatZonedDate(bucket.start, offset)} ~ ${formatZonedDate(bucket.end, offset)}`;
  }
  const monthStart = startOfZonedMonth(bucket.start, offset);
  const nextMonthStart = addZonedMonths(monthStart, 1, offset);
  const isFullMonth = bucket.start === monthStart && bucket.end >= nextMonthStart - 1_000;
  if (isFullMonth) return formatZonedDate(bucket.start, offset).slice(0, 7);
  return `${formatZonedDate(bucket.start, offset)} ~ ${formatZonedDate(bucket.end, offset)}`;
}

/**
 * PRD 3.1.1 AI 成员候选联动：
 * - 全部团队：当前全部 AI 成员 + 所选期间有接待记录的已删除成员
 * - 指定团队：当前配置在这些团队的 AI 成员 + 所选期间接待过这些团队会话的历史成员（含已删除）
 */
export function buildAiMemberOptions(input: {
  currentMembers: Array<{ id: string; nickname: string; teamIds: string[] }>;
  endMs: number;
  sessions: AiPerformanceSession[];
  startMs: number;
  teamIds: string[];
}): AiMemberOption[] {
  const currentMap = new Map(input.currentMembers.map((m) => [m.id, m]));
  const teamSet = new Set(input.teamIds);
  const filterByTeam = teamSet.size > 0;
  const result = new Map<string, AiMemberOption>();

  for (const member of input.currentMembers) {
    if (!filterByTeam || member.teamIds.some((id) => teamSet.has(id))) {
      result.set(member.id, { deleted: false, id: member.id, nickname: member.nickname });
    }
  }

  for (const session of input.sessions) {
    if (!session.judged) continue;
    if (session.createdAt < input.startMs || session.createdAt > input.endMs) continue;
    if (filterByTeam && !teamSet.has(session.teamId)) continue;
    if (result.has(session.aiMemberId)) continue;
    const current = currentMap.get(session.aiMemberId);
    if (current) {
      result.set(current.id, { deleted: false, id: current.id, nickname: current.nickname });
    } else {
      result.set(session.aiMemberId, {
        deleted: true,
        id: session.aiMemberId,
        nickname: session.aiMemberNickname,
      });
    }
  }

  return [...result.values()].toSorted((left, right) => {
    if (Boolean(left.deleted) !== Boolean(right.deleted)) return left.deleted ? 1 : -1;
    return left.nickname.localeCompare(right.nickname, 'zh-CN') || left.id.localeCompare(right.id, 'en');
  });
}

function dedupeAndFilterSessions(
  sessions: AiPerformanceSession[],
  rangeStart: number,
  rangeEnd: number,
  teamSet: Set<string>,
  channelSet: Set<string>,
  memberSet: Set<string>,
  endedBefore?: number,
): AiPerformanceSession[] {
  const seen = new Set<string>();
  const matched: AiPerformanceSession[] = [];
  for (const session of sessions) {
    if (!session.judged) continue;
    if (seen.has(session.id)) continue;
    if (session.createdAt < rangeStart || session.createdAt > rangeEnd) continue;
    if (endedBefore !== undefined && session.endedAt > endedBefore) continue;
    if (teamSet.size > 0 && !teamSet.has(session.teamId)) continue;
    if (channelSet.size > 0 && !channelSet.has(session.channelId)) continue;
    if (memberSet.size > 0 && !memberSet.has(session.aiMemberId)) continue;
    seen.add(session.id);
    matched.push(session);
  }
  return matched;
}

export function buildAiPerformanceReport(query: AiPerformanceQuery): AiPerformanceResult | undefined {
  const range: ReportRange | undefined = resolveReportRange('custom', query.offset, query.now, query.startDate, query.endDate);
  if (!range) return undefined;

  const launchDate = query.launchDate || AI_PERFORMANCE_LAUNCH_DATE;
  const launchStart = parseZonedDate(launchDate, query.offset) ?? range.start;
  const todayStart = startOfZonedDay(query.now, query.offset);
  const endDayStart = parseZonedDate(query.endDate, query.offset)!;
  const includesToday = endDayStart === todayStart;
  const dayCount = Math.round((endDayStart - range.start) / DAY_MS) + 1;

  // 上期区间：紧邻本期之前的等长自然日；本期含今天时上期末日截到相同当地时刻（PRD 3.1.3 & AT-19）
  const prevStart = addDays(range.start, -dayCount);
  const prevEndDayStart = addDays(range.start, -1);
  const elapsedTodayMs = Math.max(0, query.now - todayStart);
  const prevEnd = includesToday ? prevEndDayStart + elapsedTodayMs : range.start - 1;
  const prevIncomplete = prevStart < launchStart;

  const teamSet = new Set(query.teamIds);
  const channelSet = new Set(query.channelIds);
  const memberSet = new Set(query.aiMemberIds);

  // 起算点截断：起算前不补零（PRD 3.1.2 & AT-32）
  const effectiveStart = Math.max(range.start, launchStart);
  const hasCoveredRange = effectiveStart <= range.end;
  const effectiveRange: ReportRange = { ...range, start: effectiveStart };

  const currentSessions = hasCoveredRange
    ? dedupeAndFilterSessions(query.sessions, effectiveStart, range.end, teamSet, channelSet, memberSet)
    : [];

  const previousSessions = prevIncomplete
    ? []
    : dedupeAndFilterSessions(
        query.sessions,
        prevStart,
        prevEnd,
        teamSet,
        channelSet,
        memberSet,
        includesToday ? prevEnd : undefined,
      );

  const current = summarizeAiSessions(currentSessions);
  const previous = summarizeAiSessions(previousSessions);

  const buckets = hasCoveredRange ? buildTimeBuckets(effectiveRange, query.offset) : [];
  const grouped = new Map<number, AiPerformanceSession[]>();
  for (const session of currentSessions) {
    const key = bucketKey(session.createdAt, effectiveRange.granularity, query.offset);
    const list = grouped.get(key) ?? [];
    list.push(session);
    grouped.set(key, list);
  }

  const chartPoints: AiPerformanceRow[] = buckets.map((bucket) => {
    const items = grouped.get(bucket.key) ?? [];
    const summary = summarizeAiSessions(items);
    return {
      end: bucket.end,
      invalid: summary.invalid,
      key: bucket.key,
      label: bucket.label,
      resolutionRate: summary.resolutionRate,
      resolved: summary.resolved,
      sessionIds: items.map((item) => item.id),
      start: bucket.start,
      timeText: formatAiBucketTimeText(bucket, effectiveRange.granularity, query.offset, effectiveRange.end),
      total: summary.total,
      transferRate: summary.transferRate,
      transferred: summary.transferred,
      unresolved: summary.unresolved,
      valid: summary.valid,
    };
  });

  const rows = [...chartPoints].reverse();
  const sortedSessions = [...currentSessions].toSorted((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id, 'en'));

  return {
    changes: {
      resolutionRate: formatAiPpChange(current.resolutionRate, previous.resolutionRate, prevIncomplete),
      total: formatAiCountChange(current.total, previous.total, prevIncomplete),
      transferRate: formatAiPpChange(current.transferRate, previous.transferRate, prevIncomplete),
    },
    chartPoints,
    current,
    effectiveStart,
    endDate: query.endDate,
    granularity: effectiveRange.granularity,
    launchDate,
    previous,
    previousRange: {
      end: prevEnd,
      incomplete: prevIncomplete,
      start: prevStart,
    },
    range: effectiveRange,
    rows,
    sessions: sortedSessions,
    startDate: query.startDate,
  };
}
