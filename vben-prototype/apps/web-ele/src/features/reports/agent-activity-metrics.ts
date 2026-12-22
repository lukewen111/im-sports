import type {
  ActivityInterval,
  ActivityMemberRecord,
  ActivityQueryRange,
  ClippedSegment,
  DailyActivityTotals,
  MemberActivityRow,
} from './agent-activity-types';

import {
  addDays,
  formatZonedDate,
  formatZonedTime,
  parseZonedDate,
  startOfZonedDay,
  zonedDayCount,
} from '#/utils/report-time';

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 365;

export interface TimeSpan {
  end: number;
  start: number;
}

/** Merge overlapping or adjacent time spans and return sorted disjoint union */
export function mergeSpans(spans: TimeSpan[]): TimeSpan[] {
  const valid = spans
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  if (valid.length === 0) return [];
  const merged: TimeSpan[] = [{ ...valid[0]! }];
  for (let i = 1; i < valid.length; i += 1) {
    const curr = valid[i]!;
    const last = merged[merged.length - 1]!;
    if (curr.start <= last.end) {
      last.end = Math.max(last.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/** Intersect two sorted lists of disjoint time spans */
export function intersectSpanLists(a: TimeSpan[], b: TimeSpan[]): TimeSpan[] {
  const result: TimeSpan[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i]!.start, b[j]!.start);
    const end = Math.min(a[i]!.end, b[j]!.end);
    if (end > start) {
      result.push({ end, start });
    }
    if (a[i]!.end < b[j]!.end) i += 1;
    else j += 1;
  }
  return result;
}

/** Subtract sorted disjoint exclusion spans from base spans */
export function subtractSpans(base: TimeSpan[], exclusions: TimeSpan[]): TimeSpan[] {
  if (exclusions.length === 0) return base;
  const result: TimeSpan[] = [];
  for (const span of base) {
    let cursor = span.start;
    for (const ex of exclusions) {
      if (ex.end <= cursor) continue;
      if (ex.start >= span.end) break;
      if (ex.start > cursor) {
        result.push({ end: ex.start, start: cursor });
      }
      cursor = Math.max(cursor, ex.end);
      if (cursor >= span.end) break;
    }
    if (cursor < span.end) {
      result.push({ end: span.end, start: cursor });
    }
  }
  return result;
}

/** Resolve date range [startDate, endDate] in viewer timezone (max 365 natural days, no future dates) */
export function resolveActivityRange(
  startDate: string,
  endDate: string,
  offsetMinutes: number,
  now: number,
): ActivityQueryRange | undefined {
  const startDay = parseZonedDate(startDate, offsetMinutes);
  const endDay = parseZonedDate(endDate, offsetMinutes);
  if (startDay === undefined || endDay === undefined) return undefined;

  const todayStart = startOfZonedDay(now, offsetMinutes);
  if (endDay < startDay || endDay > todayStart) return undefined;

  const count = zonedDayCount(startDay, endDay);
  if (count < 1 || count > MAX_RANGE_DAYS) return undefined;

  const includesToday = endDay === todayStart;
  const days: Array<{ date: string; end: number; start: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const ds = addDays(startDay, i);
    const nextDs = addDays(startDay, i + 1);
    const de = ds === todayStart ? Math.min(now, nextDs) : nextDs;
    days.push({
      date: formatZonedDate(ds, offsetMinutes),
      end: de,
      start: ds,
    });
  }

  return {
    days,
    end: includesToday ? now : addDays(endDay, 1),
    endDate,
    includesToday,
    isSingleDay: count === 1,
    start: startDay,
    startDate,
  };
}

/** Compute member's valid effective windows within [windowStart, windowEnd] considering launch, lifecycle & selected teams */
export function memberEffectiveWindows(
  member: ActivityMemberRecord,
  windowStart: number,
  windowEnd: number,
  featureLaunchedAt: number,
  selectedTeamIds: string[],
): TimeSpan[] {
  const minStart = Math.max(windowStart, featureLaunchedAt, member.createdAt);
  const maxEnd = Math.min(windowEnd, member.deletedAt ?? windowEnd);
  if (maxEnd <= minStart) return [];

  let activeSpans: TimeSpan[] = [{ end: maxEnd, start: minStart }];

  if (member.disabledSpans && member.disabledSpans.length > 0) {
    const disabled = mergeSpans(
      member.disabledSpans.map((s) => ({
        end: s.end ?? windowEnd,
        start: s.start,
      })),
    );
    activeSpans = subtractSpans(activeSpans, disabled);
  }

  if (selectedTeamIds.length > 0) {
    const teamSet = new Set(selectedTeamIds);
    const teamSpans = mergeSpans(
      member.memberships
        .filter((m) => teamSet.has(m.teamId))
        .map((m) => ({ end: m.end ?? windowEnd, start: m.start })),
    );
    activeSpans = intersectSpanLists(activeSpans, teamSpans);
  }

  return activeSpans;
}

/** Clip raw member status segments against valid windows */
export function clipSegmentsToWindows(
  segments: ActivityInterval[],
  windows: TimeSpan[],
): ClippedSegment[] {
  if (windows.length === 0 || segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const clipped: ClippedSegment[] = [];

  for (const win of windows) {
    for (const seg of sorted) {
      if (seg.end <= win.start) continue;
      if (seg.start >= win.end) break;
      const start = Math.max(seg.start, win.start);
      const end = Math.min(seg.end, win.end);
      if (end > start) {
        clipped.push({
          durationSeconds: Math.floor((end - start) / 1000),
          end,
          start,
          status: seg.status,
        });
      }
    }
  }
  return clipped;
}

/** Check if member is candidate for selected teams & date range (deleted members excluded from dropdown per PRD 3.1.5) */
export function filterCandidateMembers(
  allMembers: ActivityMemberRecord[],
  range: ActivityQueryRange,
  featureLaunchedAt: number,
  selectedTeamIds: string[],
): ActivityMemberRecord[] {
  return allMembers
    .filter((member) => {
      if (member.deletedAt) return false;
      const windows = memberEffectiveWindows(
        member,
        range.start,
        range.end,
        featureLaunchedAt,
        selectedTeamIds,
      );
      return windows.length > 0;
    })
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'human' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
}

/** Build full activity rows according to PRD 3.1.1 ~ 3.1.5 */
export function buildAgentActivityRows(params: {
  allMembers: ActivityMemberRecord[];
  featureLaunchedAt: number;
  hideInactive: boolean;
  now: number;
  range: ActivityQueryRange;
  selectedMemberIds: string[];
  selectedTeamIds: string[];
}): MemberActivityRow[] {
  const {
    allMembers,
    featureLaunchedAt,
    hideInactive,
    now,
    range,
    selectedMemberIds,
    selectedTeamIds,
  } = params;

  const memberFilterSet = selectedMemberIds.length > 0 ? new Set(selectedMemberIds) : null;
  const seenIds = new Set<string>();
  const rows: MemberActivityRow[] = [];

  for (const member of allMembers) {
    if (seenIds.has(member.id)) continue;
    seenIds.add(member.id);

    // Deleted members only appear under "all members" view (PRD 3.1.5)
    if (memberFilterSet && !memberFilterSet.has(member.id)) continue;

    const fullWindows = memberEffectiveWindows(
      member,
      range.start,
      range.end,
      featureLaunchedAt,
      selectedTeamIds,
    );
    if (fullWindows.length === 0) continue;

    const days: DailyActivityTotals[] = [];
    const allClipped: ClippedSegment[] = [];
    let onlineMs = 0;
    let suspendedMs = 0;
    let offlineMs = 0;
    let hasMissing = false;
    let activeInRange = false;

    for (const day of range.days) {
      const dayWindows = intersectSpanLists(fullWindows, [{ end: day.end, start: day.start }]);
      const daySegments = clipSegmentsToWindows(member.segments, dayWindows);

      let dOnlineMs = 0;
      let dSuspendedMs = 0;
      let dOfflineMs = 0;
      let dLoggedOutMs = 0;
      let dMissing = false;

      for (const seg of daySegments) {
        const ms = seg.end - seg.start;
        allClipped.push(seg);
        if (seg.status === 'online') {
          dOnlineMs += ms;
          onlineMs += ms;
          activeInRange = true;
        } else if (seg.status === 'suspended' && member.kind === 'human') {
          dSuspendedMs += ms;
          suspendedMs += ms;
          activeInRange = true;
        } else if (seg.status === 'offline') {
          dOfflineMs += ms;
          offlineMs += ms;
          if (member.kind === 'human') activeInRange = true;
        } else if (seg.status === 'logged_out' && member.kind === 'human') {
          dLoggedOutMs += ms;
        } else if (seg.status === 'missing') {
          dMissing = true;
          hasMissing = true;
        }
      }

      days.push({
        date: day.date,
        dayEnd: day.end,
        dayStart: day.start,
        hasMissing: dMissing,
        hasValidWindow: dayWindows.length > 0,
        loggedOutSeconds: Math.floor(dLoggedOutMs / 1000),
        offlineSeconds: Math.floor(dOfflineMs / 1000),
        onlineSeconds: Math.floor(dOnlineMs / 1000),
        segments: daySegments,
        suspendedSeconds: Math.floor(dSuspendedMs / 1000),
      });
    }

    if (hideInactive && !activeInRange) continue;

    // Determine if live current status should be shown (PRD 3.1.2)
    const isDeleted = Boolean(member.deletedAt && member.deletedAt <= now);
    const isDisabledNow = Boolean(
      member.disabledSpans?.some((s) => s.start <= now && (s.end === undefined || s.end > now)),
    );
    const inSelectedTeamNow =
      selectedTeamIds.length === 0 ||
      member.memberships.some(
        (m) => selectedTeamIds.includes(m.teamId) && m.start <= now && (m.end === undefined || m.end > now),
      );
    const showLive = range.includesToday && !isDeleted && !isDisabledNow && inSelectedTeamNow;

    const currentStart = Math.max(member.currentStateSince, featureLaunchedAt, member.createdAt);
    const currentDurationSeconds = showLive ? Math.max(0, Math.floor((now - currentStart) / 1000)) : null;

    rows.push({
      activeInRange,
      currentDurationSeconds,
      currentStatus: showLive ? member.currentStatus : null,
      days,
      hasMissing,
      isDeleted,
      isDisabledNow,
      member,
      offlineSeconds: Math.floor(offlineMs / 1000),
      onlineSeconds: Math.floor(onlineMs / 1000),
      segments: allClipped,
      suspendedSeconds: member.kind === 'ai' ? 0 : Math.floor(suspendedMs / 1000),
    });
  }

  // Sort: human first, then AI; ascending by nickname within each kind (PRD 3.1.2)
  rows.sort((a, b) => {
    if (a.member.kind !== b.member.kind) return a.member.kind === 'human' ? -1 : 1;
    const byName = a.member.name.localeCompare(b.member.name, 'zh-CN');
    return byName !== 0 ? byName : a.member.id.localeCompare(b.member.id);
  });

  return rows;
}

/**
 * Page duration formatting strictly per PRD 3.1.4 & AT-18:
 * - < 1m: 0s / 35s
 * - 1m ~ <1h: 5m 20s / 30m (omit 0s)
 * - >= 1h: 2h 30m / 52h 30m / 168h (omit seconds and 0m; do not convert to days)
 */
export function formatPageDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return `${safe}s`;
  if (safe < 3600) {
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/** Exact duration with seconds for hover tooltips (PRD 3.1.3 rule 3) */
export function formatExactDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    const parts = [`${hours}h`];
    if (mins > 0) parts.push(`${mins}m`);
    if (secs > 0) parts.push(`${secs}s`);
    return parts.join(' ');
  }
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}

/** CSV HH:mm:ss formatting without 24h wrap-around (PRD 3.1.7, e.g. 24:00:00) */
export function formatCsvDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}`;
}

/** Format timestamp for tooltip: HH:mm:ss if same day, YYYY-MM-DD HH:mm:ss if cross-day */
export function formatTooltipRange(startMs: number, endMs: number, offsetMinutes: number): string {
  const startDate = formatZonedDate(startMs, offsetMinutes);
  const endDate = formatZonedDate(endMs, offsetMinutes);
  const startTime = formatZonedTime(startMs, offsetMinutes);
  const endTime = formatZonedTime(endMs, offsetMinutes);
  if (startDate === endDate) {
    return `${startDate} ${startTime} ~ ${endTime}`;
  }
  return `${startDate} ${startTime} ~ ${endDate} ${endTime}`;
}

function escapeCsvCell(raw: string): string {
  const value = raw ?? '';
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function buildAgentActivityCsv(params: {
  locale?: 'en-US' | 'zh-CN';
  range: ActivityQueryRange;
  rows: MemberActivityRow[];
}): { content: string; fileName: string; rowCount: number } {
  const { locale = 'zh-CN', range, rows } = params;
  const isEn = locale === 'en-US';
  const prefix = isEn ? 'Agent Activity' : '客服活动';
  const fileName = range.isSingleDay
    ? `${prefix}_${range.startDate}.csv`
    : `${prefix}_${range.startDate}_${range.endDate}.csv`;

  const headers = isEn
    ? ['Nickname', 'Username', 'Date', 'Online Duration', 'Suspended Duration', 'Offline Duration']
    : ['昵称', '用户名', '日期', '在线时长', '挂起时长', '离线时长'];

  const lines: string[][] = [headers];
  const missingLabel = isEn ? 'Data Missing' : '数据缺失';

  for (const row of rows) {
    const nickname = row.member.name;
    const username = row.member.username?.trim() || '-';
    for (const day of row.days) {
      if (!day.hasValidWindow) continue;
      const onlineCell = day.hasMissing ? missingLabel : formatCsvDuration(day.onlineSeconds);
      const suspendedCell =
        row.member.kind === 'ai'
          ? '-'
          : day.hasMissing
            ? missingLabel
            : formatCsvDuration(day.suspendedSeconds);
      const offlineCell = day.hasMissing ? missingLabel : formatCsvDuration(day.offlineSeconds);

      lines.push([nickname, username, day.date, onlineCell, suspendedCell, offlineCell]);
    }
  }

  const content = `\uFEFF${lines.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n')}`;
  return { content, fileName, rowCount: lines.length - 1 };
}

export const DAY_MS_CONST = DAY_MS;
