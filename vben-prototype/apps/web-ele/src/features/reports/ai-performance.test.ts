import type { AiPerformanceSession } from './ai-performance-types';

import { describe, expect, it } from 'vitest';

import { buildAiPerformanceCsv } from './ai-performance-export';
import {
  buildAiMemberOptions,
  buildAiPerformanceReport,
  formatAiCountChange,
  formatAiPpChange,
  formatAiRate,
} from './ai-performance-metrics';

function makeSession(overrides: Partial<AiPerformanceSession> = {}): AiPerformanceSession {
  const createdAt = overrides.createdAt ?? Date.UTC(2026, 11, 28, 4, 0, 0); // 2026-12-28 12:00 UTC+08
  return {
    aiMemberId: 'ai-1',
    aiMemberNickname: '小安',
    channelId: 'ch-1',
    createdAt,
    customerName: '夜风',
    endedAt: overrides.endedAt ?? createdAt + 10 * 60_000,
    id: overrides.id ?? `s-${Math.random()}`,
    judged: true,
    messages: [],
    outcome: 'resolved',
    teamId: 't-1',
    teamName: 'TH AI',
    validity: 'valid',
    ...overrides,
  };
}

describe('报告 AI 表现统计与 CSV 导出（PRD 3.1）', () => {
  const offset = 480; // UTC+08:00
  const now = Date.UTC(2026, 11, 29, 7, 0, 0); // 2026-12-29 15:00:00 UTC+08:00

  it('核心指标比率、零值、百分点变化与上期同当地时刻截断（AT-16/17/18/19/20）', () => {
    // 2026-12-29 15:00 查近7天：本期 12-23~12-29 15:00，上期 12-16 00:00 ~ 12-22 15:00
    const sessions: AiPerformanceSession[] = [
      // 本期：有效 3（2 解决、1 转人工）+ 无效 1 = 4，解决率 66.7%，转人工率 33.3%
      makeSession({ id: 'c1', createdAt: Date.UTC(2026, 11, 28, 2, 0, 0), outcome: 'resolved' }),
      makeSession({ id: 'c2', createdAt: Date.UTC(2026, 11, 28, 3, 0, 0), outcome: 'resolved' }),
      makeSession({ id: 'c3', createdAt: Date.UTC(2026, 11, 28, 4, 0, 0), outcome: 'transferred' }),
      makeSession({ id: 'c4', createdAt: Date.UTC(2026, 11, 28, 5, 0, 0), validity: 'invalid', outcome: undefined }),
      // 未判定完成排除（3.1.2）
      makeSession({ id: 'c-unjudged', createdAt: Date.UTC(2026, 11, 28, 6, 0, 0), judged: false }),
      // 上期：12-22 14:00 结束（纳入）+ 12-22 16:00 结束（晚于 15:00，AT-19 不纳入）
      makeSession({
        id: 'p1',
        createdAt: Date.UTC(2026, 11, 22, 5, 0, 0), // 13:00
        endedAt: Date.UTC(2026, 11, 22, 6, 0, 0), // 14:00
        outcome: 'resolved',
      }),
      makeSession({
        id: 'p2-late-end',
        createdAt: Date.UTC(2026, 11, 22, 6, 30, 0), // 14:30
        endedAt: Date.UTC(2026, 11, 22, 8, 0, 0), // 16:00 (> 15:00)
        outcome: 'transferred',
      }),
    ];

    const report = buildAiPerformanceReport({
      aiMemberIds: [],
      channelIds: [],
      endDate: '2026-12-29',
      launchDate: '2026-10-01',
      now,
      offset,
      sessions,
      startDate: '2026-12-23',
      teamIds: [],
    });

    expect(report).toBeDefined();
    expect(report!.current.total).toBe(4);
    expect(report!.current.valid).toBe(3);
    expect(report!.current.invalid).toBe(1);
    expect(formatAiRate(report!.current.resolutionRate)).toBe('66.7%');
    expect(formatAiRate(report!.current.transferRate)).toBe('33.3%');
    // 上期仅计入 p1（1 场已解决，100.0% 解决率，0.0% 转人工率）
    expect(report!.previous.total).toBe(1);
    expect(report!.changes.total.text).toBe('↑ 300.0%');
    expect(report!.changes.resolutionRate.text).toBe('↓ 33.3 p.p.');
    expect(report!.changes.transferRate.text).toBe('↑ 33.3 p.p.');

    // 边界：AT-17 / AT-18 / AT-20
    expect(formatAiRate(null)).toBe('—');
    expect(formatAiRate(0)).toBe('0.0%');
    expect(formatAiCountChange(1000, 800, false).text).toBe('↑ 25.0%');
    expect(formatAiPpChange(85, 75, false).text).toBe('↑ 10.0 p.p.');
    expect(formatAiPpChange(12, 20, false).text).toBe('↓ 8.0 p.p.');
    expect(formatAiPpChange(50, 50, false).text).toBe('0.0 p.p.');
    expect(formatAiPpChange(50, 40, true).text).toBe('—');
  });

  it('起算日期截断与上期不完整时变化显示「—」（AT-20 / AT-32）', () => {
    const sessions = [
      makeSession({ id: 'before-launch', createdAt: Date.UTC(2026, 8, 25, 4, 0, 0) }), // 2026-09-25
      makeSession({ id: 'after-launch', createdAt: Date.UTC(2026, 9, 5, 4, 0, 0) }), // 2026-10-05
    ];
    const report = buildAiPerformanceReport({
      aiMemberIds: [],
      channelIds: [],
      endDate: '2026-10-10',
      launchDate: '2026-10-01',
      now,
      offset,
      sessions,
      startDate: '2026-09-20',
      teamIds: [],
    });
    expect(report).toBeDefined();
    expect(report!.current.total).toBe(1);
    expect(report!.previousRange.incomplete).toBe(true);
    expect(report!.changes.total.text).toBe('—');
    expect(report!.changes.resolutionRate.text).toBe('—');
    // 2026-09-20 ~ 2026-09-30 起算前不补零，明细从 2026-10-01 开始
    expect(report!.rows.at(-1)?.timeText).toBe('2026-10-01');
  });

  it('已删除历史 AI 成员仅在有接待记录的期间列出，且团队过滤正确（AT-04 / AT-55）', () => {
    const legacySession = makeSession({
      aiMemberDeleted: true,
      aiMemberId: 'ai-legacy',
      aiMemberNickname: '阿蓝',
      createdAt: Date.UTC(2026, 11, 10, 4, 0, 0), // 12-10
      id: 's-legacy',
      teamId: 't-1',
    });
    const currentMembers = [{ id: 'ai-1', nickname: '小安', teamIds: ['t-1'] }];

    const recent7 = buildAiMemberOptions({
      currentMembers,
      endMs: now,
      sessions: [legacySession],
      startMs: Date.UTC(2026, 11, 22, 16, 0, 0),
      teamIds: [],
    });
    expect(recent7.map((m) => m.id)).toEqual(['ai-1']);

    const fullMonth = buildAiMemberOptions({
      currentMembers,
      endMs: now,
      sessions: [legacySession],
      startMs: Date.UTC(2026, 11, 1, 0, 0, 0),
      teamIds: ['t-1'],
    });
    expect(fullMonth.map((m) => m.id)).toEqual(['ai-1', 'ai-legacy']);
    expect(fullMonth.find((m) => m.id === 'ai-legacy')?.deleted).toBe(true);
  });

  it('中英文 CSV 严格为 N+3 行、9 列无合计行，含特殊字符转义与无有效会话断线（AT-44~48 / AT-56）', () => {
    const sessions = [
      // 12-27: 2 有效（1 解决、1 转人工）
      makeSession({ id: 'd27-1', createdAt: Date.UTC(2026, 11, 27, 2, 0, 0), outcome: 'resolved' }),
      makeSession({ id: 'd27-2', createdAt: Date.UTC(2026, 11, 27, 3, 0, 0), outcome: 'transferred' }),
      // 12-26: 仅 1 无效会话（有效=0 -> 两率均为 null / —）
      makeSession({ id: 'd26-1', createdAt: Date.UTC(2026, 11, 26, 4, 0, 0), validity: 'invalid', outcome: undefined }),
    ];
    const report = buildAiPerformanceReport({
      aiMemberIds: [],
      channelIds: [],
      endDate: '2026-12-27',
      launchDate: '2026-10-01',
      now,
      offset,
      sessions,
      startDate: '2026-12-26',
      teamIds: [],
    })!;

    // 12-26 无有效会话 -> resolutionRate / transferRate 为 null（折线断开）
    const row26 = report.rows.find((r) => r.timeText === '2026-12-26')!;
    expect(row26.valid).toBe(0);
    expect(row26.resolutionRate).toBeNull();
    expect(row26.transferRate).toBeNull();

    const zhCsv = buildAiPerformanceCsv({
      aiMemberNicknames: ['小安'],
      channelLabels: ['Telegram - GOT777'],
      locale: 'zh-CN',
      offset,
      report,
      teamLabels: ['TH, AI'],
      timezoneLabel: 'UTC+08:00',
    });
    expect(zhCsv.filename).toBe('AI表现_2026-12-26_2026-12-27.csv');
    expect(zhCsv.content.startsWith('\uFEFF')).toBe(true);
    const zhLines = zhCsv.content.slice(1).split('\r\n');
    expect(zhLines).toHaveLength(report.rows.length + 3);
    expect(zhLines[2]).toBe('时间,会话数,有效会话,无效会话,AI 解决数,未解决数,AI 解决率,转人工数,转人工率');
    expect(zhLines[3]).toBe('2026-12-27,2,2,0,1,0,50.0%,1,50.0%');
    expect(zhLines[4]).toBe('2026-12-26,1,0,1,0,0,—,0,—');

    const enCsv = buildAiPerformanceCsv({
      aiMemberNicknames: [],
      channelLabels: [],
      locale: 'en-US',
      offset,
      report,
      teamLabels: [],
      timezoneLabel: 'UTC+08:00',
    });
    expect(enCsv.filename).toBe('AI Performance_2026-12-26_2026-12-27.csv');
    const enLines = enCsv.content.slice(1).split('\r\n');
    expect(enLines[0]).toContain('Report: AI Performance | Teams: All | Channels: All | AI members: All | Interval: Day');
    expect(enLines[2]).toBe('Time,Conversations,Valid conversations,Invalid conversations,Resolved by AI,Unresolved conversations,AI resolution rate,Transfers to human agents,Transfer rate');
  });
});
