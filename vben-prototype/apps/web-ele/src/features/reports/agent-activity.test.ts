import type { ActivityMemberRecord } from './agent-activity-types';

import { describe, expect, it } from 'vitest';

import {
  buildAgentActivityCsv,
  buildAgentActivityRows,
  formatCsvDuration,
  formatPageDuration,
  resolveActivityRange,
} from './agent-activity-metrics';

const HOUR_MS = 3_600_000;
const OFFSET_UTC8 = 480; // UTC+08:00
// Fixed reference: 2026-12-22 10:00:00 UTC+08:00
const NOW_MS = Date.parse('2026-12-22T02:00:00.000Z');
const TODAY_START = Date.parse('2026-12-21T16:00:00.000Z'); // 2026-12-22 00:00 UTC+8
const YESTERDAY_START = TODAY_START - 24 * HOUR_MS;
const LAUNCHED_AT = TODAY_START - 30 * 24 * HOUR_MS;

describe('客服活动核心计算与导出规则', () => {
  it('页面时长与 CSV 时长格式化满足 PRD 3.1.4 / 3.1.7 边界（AT-18 / AT-32）', () => {
    expect(formatPageDuration(0)).toBe('0s');
    expect(formatPageDuration(35)).toBe('35s');
    expect(formatPageDuration(60)).toBe('1m');
    expect(formatPageDuration(320)).toBe('5m 20s');
    expect(formatPageDuration(1800)).toBe('30m');
    expect(formatPageDuration(2 * 3600 + 30 * 60 + 20)).toBe('2h 30m');
    expect(formatPageDuration(52 * 3600 + 30 * 60)).toBe('52h 30m');
    expect(formatPageDuration(168 * 3600)).toBe('168h');

    expect(formatCsvDuration(0)).toBe('00:00:00');
    expect(formatCsvDuration(24 * 3600)).toBe('24:00:00');
    expect(formatCsvDuration(25 * 3600 + 65)).toBe('25:01:05');
  });

  it('日期范围校验：支持同日及 365 天，拒绝 366 天、倒置与未来日期（AT-03）', () => {
    const single = resolveActivityRange('2026-12-22', '2026-12-22', OFFSET_UTC8, NOW_MS);
    expect(single?.isSingleDay).toBe(true);
    expect(single?.includesToday).toBe(true);

    const maxValid = resolveActivityRange('2025-12-23', '2026-12-22', OFFSET_UTC8, NOW_MS);
    expect(maxValid?.days.length).toBe(365);

    expect(resolveActivityRange('2025-12-22', '2026-12-22', OFFSET_UTC8, NOW_MS)).toBeUndefined(); // 366 days
    expect(resolveActivityRange('2026-12-22', '2026-12-21', OFFSET_UTC8, NOW_MS)).toBeUndefined(); // reversed
    expect(resolveActivityRange('2026-12-22', '2026-12-23', OFFSET_UTC8, NOW_MS)).toBeUndefined(); // future
  });

  it('持续时长与累计时长分开计算，且团队归属交集不重复累计（AT-17 / AT-23）', () => {
    const range = resolveActivityRange('2026-12-22', '2026-12-22', OFFSET_UTC8, NOW_MS)!;
    const member: ActivityMemberRecord = {
      createdAt: LAUNCHED_AT,
      currentStateSince: YESTERDAY_START + 22 * HOUR_MS, // yesterday 22:00
      currentStatus: 'online',
      id: 'm1',
      kind: 'human',
      memberships: [
        { start: TODAY_START + 6 * HOUR_MS, teamId: 'A' }, // joined A at 06:00 -> 4h until 10:00
        { start: LAUNCHED_AT, teamId: 'B' }, // all day in B -> 10h
      ],
      name: 'Alan',
      segments: [{ end: NOW_MS, start: TODAY_START, status: 'online' }],
      username: 'alan@example.com',
    };

    const allTeams = buildAgentActivityRows({
      allMembers: [member],
      featureLaunchedAt: LAUNCHED_AT,
      hideInactive: false,
      now: NOW_MS,
      range,
      selectedMemberIds: [],
      selectedTeamIds: [],
    });
    expect(allTeams[0]!.currentDurationSeconds).toBe(12 * 3600);
    expect(allTeams[0]!.onlineSeconds).toBe(10 * 3600);

    const onlyA = buildAgentActivityRows({
      allMembers: [member],
      featureLaunchedAt: LAUNCHED_AT,
      hideInactive: false,
      now: NOW_MS,
      range,
      selectedMemberIds: [],
      selectedTeamIds: ['A'],
    });
    expect(onlyA[0]!.onlineSeconds).toBe(4 * 3600);

    const bothAB = buildAgentActivityRows({
      allMembers: [member],
      featureLaunchedAt: LAUNCHED_AT,
      hideInactive: false,
      now: NOW_MS,
      range,
      selectedMemberIds: [],
      selectedTeamIds: ['A', 'B'],
    });
    expect(bothAB[0]!.onlineSeconds).toBe(10 * 3600);
  });

  it('隐藏未活跃成员：人类登录后离线算活跃，全天未登录隐藏；AI 仅曾在线算活跃（AT-05）', () => {
    const range = resolveActivityRange('2026-12-21', '2026-12-21', OFFSET_UTC8, NOW_MS)!;
    const members: ActivityMemberRecord[] = [
      {
        createdAt: LAUNCHED_AT,
        currentStateSince: YESTERDAY_START,
        currentStatus: 'logged_out',
        id: 'h-inactive',
        kind: 'human',
        memberships: [{ start: LAUNCHED_AT, teamId: 'T1' }],
        name: '未登录人类',
        segments: [{ end: TODAY_START, start: YESTERDAY_START, status: 'logged_out' }],
        username: 'h1',
      },
      {
        createdAt: LAUNCHED_AT,
        currentStateSince: YESTERDAY_START,
        currentStatus: 'offline',
        id: 'h-offline',
        kind: 'human',
        memberships: [{ start: LAUNCHED_AT, teamId: 'T1' }],
        name: '离线人类',
        segments: [{ end: TODAY_START, start: YESTERDAY_START, status: 'offline' }],
        username: 'h2',
      },
      {
        createdAt: LAUNCHED_AT,
        currentStateSince: YESTERDAY_START,
        currentStatus: 'offline',
        id: 'ai-offline',
        kind: 'ai',
        memberships: [{ start: LAUNCHED_AT, teamId: 'T1' }],
        name: '离线AI',
        segments: [{ end: TODAY_START, start: YESTERDAY_START, status: 'offline' }],
      },
      {
        createdAt: LAUNCHED_AT,
        currentStateSince: YESTERDAY_START,
        currentStatus: 'online',
        id: 'ai-online',
        kind: 'ai',
        memberships: [{ start: LAUNCHED_AT, teamId: 'T1' }],
        name: '在线AI',
        segments: [{ end: TODAY_START, start: YESTERDAY_START, status: 'online' }],
      },
    ];

    const filtered = buildAgentActivityRows({
      allMembers: members,
      featureLaunchedAt: LAUNCHED_AT,
      hideInactive: true,
      now: NOW_MS,
      range,
      selectedMemberIds: [],
      selectedTeamIds: [],
    });
    expect(filtered.map((r) => r.member.id)).toEqual(['h-offline', 'ai-online']);

    // CSV formatting check (AT-30 ~ AT-32)
    const allRows = buildAgentActivityRows({
      allMembers: members,
      featureLaunchedAt: LAUNCHED_AT,
      hideInactive: false,
      now: NOW_MS,
      range,
      selectedMemberIds: [],
      selectedTeamIds: [],
    });
    const csv = buildAgentActivityCsv({ locale: 'zh-CN', range, rows: allRows });
    expect(csv.fileName).toBe('客服活动_2026-12-21.csv');
    expect(csv.content.startsWith('\uFEFF昵称,用户名,日期,在线时长,挂起时长,离线时长')).toBe(true);
    expect(csv.content).toContain('未登录人类,h1,2026-12-21,00:00:00,00:00:00,00:00:00');
    expect(csv.content).toContain('离线AI,-,2026-12-21,00:00:00,-,24:00:00');
  });
});
