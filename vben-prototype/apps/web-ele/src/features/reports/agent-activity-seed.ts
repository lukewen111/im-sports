import type { TeamMember } from '../team/team-store';
import type { ActivityInterval, ActivityMemberRecord } from './agent-activity-types';

import { DEFAULT_TEAM_ID } from '../team/team-constants';
import { addDays, startOfZonedDay } from '#/utils/report-time';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const SECOND_MS = 1000;
const DAY_MS = 86_400_000;

/** Simulated feature launch date: 90 days ago so recent 30d/7d/yesterday/today all have full history */
export function getFeatureLaunchedAt(now: number, offsetMinutes: number): number {
  return addDays(startOfZonedDay(now, offsetMinutes), -90);
}

interface DayPattern {
  /** Segments expressed as [startHourFloat, endHourFloat, status] */
  slots: Array<[number, number, ActivityInterval['status']]>;
}

function buildDailySegments(
  dayStart: number,
  capEnd: number,
  pattern: DayPattern,
): ActivityInterval[] {
  const list: ActivityInterval[] = [];
  for (const [sh, eh, status] of pattern.slots) {
    const start = Math.round(dayStart + sh * HOUR_MS);
    const end = Math.min(Math.round(dayStart + eh * HOUR_MS), capEnd);
    if (end > start) {
      list.push({ end, start, status });
    }
  }
  return list;
}

/**
 * Generate realistic, deterministic mock activity data for all current workspace members
 * plus two historical lifecycle members (deleted / disabled) without missing-data anomalies.
 */
export function buildAgentActivityFixtures(
  roster: TeamMember[],
  now: number,
  offsetMinutes: number,
): ActivityMemberRecord[] {
  const todayStart = startOfZonedDay(now, offsetMinutes);
  const launchedAt = getFeatureLaunchedAt(now, offsetMinutes);
  const elapsedHours = Math.max(0.25, (now - todayStart) / HOUR_MS);

  const historyDays = 32;
  const records: ActivityMemberRecord[] = [];

  for (const member of roster) {
    const segments: ActivityInterval[] = [];
    let currentStatus: ActivityInterval['status'] = member.online ? 'online' : 'offline';
    let currentStateSince = todayStart;

    if (member.kind === 'human') {
      if (member.id === 'member-owner') {
        // Owner (卢森堡): cross-midnight continuous online from yesterday 22:00 -> now (demonstrates AT-17!)
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          if (d === 1) {
            segments.push(
              ...buildDailySegments(ds, ds + DAY_MS, {
                slots: [
                  [0, 8.5, 'logged_out'],
                  [8.5, 8.75, 'offline'],
                  [8.75, 12.25, 'online'],
                  [12.25, 13.5, 'suspended'],
                  [13.5, 18.5, 'online'],
                  [18.5, 22, 'logged_out'],
                  [22, 24, 'online'],
                ],
              }),
            );
          } else {
            segments.push(
              ...buildDailySegments(ds, ds + DAY_MS, {
                slots: [
                  [0, 9, 'logged_out'],
                  [9, 12, 'online'],
                  [12, 13, 'suspended'],
                  [13, 18.5, 'online'],
                  [18.5, 19, 'offline'],
                  [19, 24, 'logged_out'],
                ],
              }),
            );
          }
        }
        segments.push({ end: now, start: todayStart, status: 'online' });
        currentStatus = 'online';
        currentStateSince = addDays(todayStart, -1) + 22 * HOUR_MS;
      } else if (member.id === 'member-sophie') {
        // Admin (苏菲): multi-segment day with online + short 35s suspended + offline + resume
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          segments.push(
            ...buildDailySegments(ds, ds + DAY_MS, {
              slots: [
                [0, 8.5, 'logged_out'],
                [8.5, 9, 'offline'],
                [9, 11.5, 'online'],
                [11.5, 12, 'suspended'],
                [12, 17.5, 'online'],
                [17.5, 18.25, 'offline'],
                [18.25, 24, 'logged_out'],
              ],
            }),
          );
        }
        // Today's rich trajectory scaled neatly up to current time
        const loginAt = todayStart + Math.min(8.5, Math.max(0.2, elapsedHours * 0.25)) * HOUR_MS;
        const online1At = loginAt + 15 * MINUTE_MS;
        const shortSuspStart = Math.min(online1At + 75 * MINUTE_MS, now - 40 * MINUTE_MS);
        const shortSuspEnd = shortSuspStart + 35 * SECOND_MS; // exact 35s short segment!
        const susp2Start = Math.min(shortSuspEnd + 20 * MINUTE_MS, now - 25 * MINUTE_MS);
        const susp2End = Math.min(susp2Start + 20 * MINUTE_MS, now - 5 * MINUTE_MS);

        if (loginAt > todayStart) segments.push({ end: loginAt, start: todayStart, status: 'logged_out' });
        if (online1At > loginAt && online1At < now) segments.push({ end: online1At, start: loginAt, status: 'offline' });
        if (shortSuspStart > online1At && shortSuspEnd < now) {
          segments.push({ end: shortSuspStart, start: online1At, status: 'online' });
          segments.push({ end: shortSuspEnd, start: shortSuspStart, status: 'suspended' });
          if (susp2Start > shortSuspEnd) segments.push({ end: susp2Start, start: shortSuspEnd, status: 'online' });
          if (susp2End > susp2Start) segments.push({ end: susp2End, start: susp2Start, status: 'suspended' });
          segments.push({ end: now, start: susp2End, status: 'online' });
          currentStateSince = susp2End;
        } else {
          segments.push({ end: now, start: Math.min(online1At, now - 5 * MINUTE_MS), status: 'online' });
          currentStateSince = Math.min(online1At, now - 5 * MINUTE_MS);
        }
        currentStatus = 'online';
      } else if (member.id === 'member-chenyi') {
        // Human agent (陈一): currently suspended (orange) to showcase all human live states;
        // also demonstrates joining team 100001 mid-day while belonging to 100002 all day
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          segments.push(
            ...buildDailySegments(ds, ds + DAY_MS, {
              slots: [
                [0, 9, 'logged_out'],
                [9, 12, 'online'],
                [12, 13.5, 'suspended'],
                [13.5, 18, 'online'],
                [18, 24, 'logged_out'],
              ],
            }),
          );
        }
        const loginAt = todayStart + Math.min(9, elapsedHours * 0.3) * HOUR_MS;
        const suspStart = Math.max(loginAt + 30 * MINUTE_MS, now - 18 * MINUTE_MS);
        if (loginAt > todayStart) segments.push({ end: loginAt, start: todayStart, status: 'logged_out' });
        if (suspStart > loginAt) segments.push({ end: suspStart, start: loginAt, status: 'online' });
        segments.push({ end: now, start: Math.min(suspStart, now - 5 * MINUTE_MS), status: 'suspended' });
        currentStatus = 'suspended';
        currentStateSince = Math.min(suspStart, now - 5 * MINUTE_MS);
      } else if (member.id === 'member-mika') {
        // Human agent (米卡): logged in today but remained offline (demonstrates active human even when offline!)
        // and completely logged out yesterday
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          if (d === 1) {
            segments.push({ end: ds + DAY_MS, start: ds, status: 'logged_out' });
          } else {
            segments.push(
              ...buildDailySegments(ds, ds + DAY_MS, {
                slots: [
                  [0, 10, 'logged_out'],
                  [10, 14, 'online'],
                  [14, 15, 'offline'],
                  [15, 24, 'logged_out'],
                ],
              }),
            );
          }
        }
        const loginAt = Math.max(todayStart + 10 * MINUTE_MS, now - 95 * MINUTE_MS);
        segments.push({ end: loginAt, start: todayStart, status: 'logged_out' });
        segments.push({ end: now, start: loginAt, status: 'offline' });
        currentStatus = 'offline';
        currentStateSince = loginAt;
      } else {
        // Any custom added human member
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          segments.push(
            ...buildDailySegments(ds, ds + DAY_MS, {
              slots: [
                [0, 9.5, 'logged_out'],
                [9.5, 17.5, 'online'],
                [17.5, 24, 'logged_out'],
              ],
            }),
          );
        }
        const loginAt = todayStart + Math.min(9, elapsedHours * 0.4) * HOUR_MS;
        segments.push({ end: loginAt, start: todayStart, status: 'logged_out' });
        segments.push({ end: now, start: loginAt, status: member.online ? 'online' : 'offline' });
        currentStatus = member.online ? 'online' : 'offline';
        currentStateSince = loginAt;
      }

      const memberships = member.teamIds.map((teamId) => ({ start: launchedAt, teamId }));
      // Give 陈一 a mid-day join into DEFAULT_TEAM_ID to demonstrate team-span clipping (AT-23)
      if (member.id === 'member-chenyi' && !member.teamIds.includes(DEFAULT_TEAM_ID)) {
        memberships.push({
          start: todayStart + Math.min(10, Math.max(1, elapsedHours * 0.5)) * HOUR_MS,
          teamId: DEFAULT_TEAM_ID,
        });
      }

      records.push({
        avatar: member.avatar,
        createdAt: launchedAt,
        currentStateSince,
        currentStatus,
        id: member.id,
        kind: 'human',
        memberships,
        name: member.name,
        segments,
        username: member.account || member.id,
      });
    } else {
      // AI Members: only online or offline, never suspended or logged_out
      if (member.id === 'member-ai-after-sales') {
        // 小橙: manually offline across entire recent 35 days -> always hidden when "Hide Inactive" is ON (today/7d/30d)
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          segments.push({ end: ds + DAY_MS, start: ds, status: 'offline' });
        }
        segments.push({ end: now, start: todayStart, status: 'offline' });
        currentStatus = 'offline';
        currentStateSince = addDays(todayStart, -historyDays);
      } else {
        // 小麦 / 小星: mostly online 24/7 with an occasional maintenance offline window in history
        for (let d = historyDays; d >= 1; d -= 1) {
          const ds = addDays(todayStart, -d);
          if (d === 3) {
            segments.push(
              ...buildDailySegments(ds, ds + DAY_MS, {
                slots: [
                  [0, 14, 'online'],
                  [14, 15.5, 'offline'],
                  [15.5, 24, 'online'],
                ],
              }),
            );
          } else {
            segments.push({ end: ds + DAY_MS, start: ds, status: 'online' });
          }
        }
        segments.push({ end: now, start: todayStart, status: 'online' });
        currentStatus = 'online';
        currentStateSince = addDays(todayStart, -3) + 15.5 * HOUR_MS;
      }

      records.push({
        avatar: member.avatar,
        createdAt: launchedAt,
        currentStateSince,
        currentStatus,
        id: member.id,
        kind: 'ai',
        memberships: member.teamIds.map((teamId) => ({ start: launchedAt, teamId })),
        name: member.name,
        segments,
        username: undefined,
      });
    }
  }

  // Inactive human #1 (周明, 售后服务团队): never logged in during entire 32-day window -> hidden in today/yesterday/7d/30d
  const zhoumingSegments: ActivityInterval[] = [];
  for (let d = historyDays; d >= 1; d -= 1) {
    const ds = addDays(todayStart, -d);
    zhoumingSegments.push({ end: ds + DAY_MS, start: ds, status: 'logged_out' });
  }
  zhoumingSegments.push({ end: now, start: todayStart, status: 'logged_out' });
  records.push({
    createdAt: launchedAt,
    currentStateSince: addDays(todayStart, -historyDays),
    currentStatus: 'logged_out',
    id: 'member-demo-zhouming',
    kind: 'human',
    memberships: [{ start: launchedAt, teamId: '100003' }],
    name: '周明',
    segments: zhoumingSegments,
    username: 'zhouming@imsports.com',
  });

  // Inactive human #2 (韩雪, 通用团队): never logged in during entire 32-day window -> hidden in today/yesterday/7d/30d
  const hanxueSegments: ActivityInterval[] = [];
  for (let d = historyDays; d >= 1; d -= 1) {
    const ds = addDays(todayStart, -d);
    hanxueSegments.push({ end: ds + DAY_MS, start: ds, status: 'logged_out' });
  }
  hanxueSegments.push({ end: now, start: todayStart, status: 'logged_out' });
  records.push({
    createdAt: launchedAt,
    currentStateSince: addDays(todayStart, -historyDays),
    currentStatus: 'logged_out',
    id: 'member-demo-hanxue',
    kind: 'human',
    memberships: [{ start: launchedAt, teamId: DEFAULT_TEAM_ID }],
    name: '韩雪',
    segments: hanxueSegments,
    username: 'hanxue@imsports.com',
  });

  // Inactive human #3 (赵雷, 售前服务团队): inactive across recent 7 days, had login 10+ days ago (demonstrates AT-06 across 7d vs 30d)
  const zhaoleiSegments: ActivityInterval[] = [];
  for (let d = historyDays; d >= 1; d -= 1) {
    const ds = addDays(todayStart, -d);
    if (d >= 10 && d <= 14) {
      zhaoleiSegments.push(
        ...buildDailySegments(ds, ds + DAY_MS, {
          slots: [
            [0, 9.5, 'logged_out'],
            [9.5, 16.5, 'online'],
            [16.5, 24, 'logged_out'],
          ],
        }),
      );
    } else {
      zhaoleiSegments.push({ end: ds + DAY_MS, start: ds, status: 'logged_out' });
    }
  }
  zhaoleiSegments.push({ end: now, start: todayStart, status: 'logged_out' });
  records.push({
    createdAt: launchedAt,
    currentStateSince: addDays(todayStart, -9),
    currentStatus: 'logged_out',
    id: 'member-demo-zhaolei',
    kind: 'human',
    memberships: [{ start: launchedAt, teamId: '100002' }],
    name: '赵雷',
    segments: zhaoleiSegments,
    username: 'zhaolei@imsports.com',
  });

  // Add a historical deleted human member (deleted yesterday 18:00 -> appears only in All Members for historical ranges)
  const deletedAt = addDays(todayStart, -1) + 18 * HOUR_MS;
  const deletedSegments: ActivityInterval[] = [];
  for (let d = historyDays; d >= 1; d -= 1) {
    const ds = addDays(todayStart, -d);
    deletedSegments.push(
      ...buildDailySegments(ds, Math.min(ds + DAY_MS, deletedAt), {
        slots: [
          [0, 9, 'logged_out'],
          [9, 13, 'online'],
          [13, 14, 'suspended'],
          [14, 18, 'online'],
        ],
      }),
    );
  }
  records.push({
    createdAt: launchedAt,
    currentStateSince: deletedAt,
    currentStatus: 'logged_out',
    deletedAt,
    id: 'member-demo-deleted-linan',
    kind: 'human',
    memberships: [{ end: deletedAt, start: launchedAt, teamId: DEFAULT_TEAM_ID }],
    name: '林安',
    segments: deletedSegments,
    username: 'linan@imsports.com',
  });

  return records;
}
