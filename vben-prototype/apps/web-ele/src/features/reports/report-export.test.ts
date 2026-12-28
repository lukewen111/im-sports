import { describe, expect, it } from 'vitest';

import { formatChatMessageTime, formatChatTime } from '#/utils/chat-time';
import { buildTrendCsv, buildServiceCsv } from './report-export';
import { buildTrendSessions } from './report-metrics';
import { buildServiceReport } from './service-report-metrics';
import { formatEfficiency } from './service-report-format';

describe('报告渠道筛选与 CSV 导出（PRD 3.8）', () => {
  const offset = 480;
  const now = Date.UTC(2026, 11, 28, 6, 30, 0); // 2026-12-28 14:30:00 UTC+08:00

  it('概览会话趋势按渠道实例筛选并生成 4 行头 + 时间倒序 UTF-8 BOM CSV', () => {
    const all = buildTrendSessions([], { aiIds: [], customEnd: '2026-12-27', customStart: '2026-12-26', humanIds: [], mode: 'custom', teamIds: [] }, offset, now);
    const lineOnly = buildTrendSessions([], { aiIds: [], channelIds: ['channel-telegram-payment'], customEnd: '2026-12-27', customStart: '2026-12-26', humanIds: [], mode: 'custom', teamIds: [] }, offset, now);
    expect(all).toBeDefined();
    expect(lineOnly).toBeDefined();
    expect(all!.total!).toBeGreaterThan(lineOnly!.total!);

    const csv = buildTrendCsv({
      channelLabels: ['Telegram - 充值客服 Bot'],
      endDate: '2026-12-27',
      memberLabels: [],
      offset,
      range: lineOnly!.range,
      result: lineOnly!,
      startDate: '2026-12-26',
      teamLabels: [],
      timezoneLabel: 'UTC+08:00',
    });

    expect(csv.filename).toBe('会话趋势_2026-12-26_2026-12-27.csv');
    expect(csv.content.startsWith('\uFEFF')).toBe(true);
    const lines = csv.content.slice(1).split('\r\n');
    expect(lines[0]).toContain('报告名称：会话趋势｜团队：全部｜成员：全部｜渠道：Telegram - 充值客服 Bot｜统计粒度：天');
    expect(lines[1]).toContain('时间范围：2026-12-26 00:00 至 2026-12-28 00:00（不含结束时刻）｜时区：UTC+08:00');
    expect(lines[2]).toBe('时间,总会话数');
    expect(lines[3]).toBe(`合计,${lineOnly!.total}`);
    // 时间倒序：2026-12-27 在 2026-12-26 前
    expect(lines[4]!.startsWith('2026-12-27,')).toBe(true);
    expect(lines[5]!.startsWith('2026-12-26,')).toBe(true);
  });

  it('客服表现筛选渠道后接受聊天时长不变，效率按渠道已回复 / 完整可接待时长计算且保持纯两位小数不带单位', () => {
    const members = [
      { account: 'amy01', id: 'member-owner', kind: 'human' as const, name: 'Amy, Sr.', teamIds: ['100001'] },
      { id: 'member-ai-sales', kind: 'ai' as const, name: '小麦', teamIds: ['100001'] },
    ];
    const all = buildServiceReport({
      customEnd: '2026-12-27',
      customStart: '2026-12-26',
      members,
      mode: 'custom',
      now,
      offset,
    });
    const singleChannel = buildServiceReport({
      channelIds: ['channel-web-widget-main'],
      customEnd: '2026-12-27',
      customStart: '2026-12-26',
      members,
      mode: 'custom',
      now,
      offset,
    });

    expect(all).toBeDefined();
    expect(singleChannel).toBeDefined();
    // PRD 3.8.2：接受聊天时长不受渠道筛选影响
    expect(singleChannel!.rows[0]!.current.acceptedSeconds).toBe(all!.rows[0]!.current.acceptedSeconds);
    expect(singleChannel!.rows[0]!.current.repliedSessions).toBeLessThanOrEqual(all!.rows[0]!.current.repliedSessions);
    expect(formatEfficiency(0)).toBe('0.00');
    expect(formatEfficiency(null)).toBe('—');

    const csv = buildServiceCsv({
      channelLabels: ['网站小部件 - 官网客服'],
      endDate: '2026-12-27',
      offset,
      report: singleChannel!,
      sortedRows: singleChannel!.rows,
      startDate: '2026-12-26',
      teamLabels: [],
      timezoneLabel: 'UTC+08:00',
    });

    expect(csv.filename).toBe('客服表现_2026-12-26_2026-12-27.csv');
    expect(csv.content.startsWith('\uFEFF')).toBe(true);
    const lines = csv.content.slice(1).split('\r\n');
    expect(lines[2]).toBe('昵称,用户名,接待会话数,已回复会话数,平均首次响应时间,聊天时间,接受聊天时长,平均效率');
    expect(lines[3]!.startsWith('汇总,—,')).toBe(true);
    // 含逗号的昵称按 RFC 4180 转义，AI 用户名列输出 AI 成员
    expect(lines[4]!.startsWith('"Amy, Sr.",amy01,')).toBe(true);
    expect(lines[5]!.startsWith('小麦,AI 成员,')).toBe(true);
    expect(lines[5]).not.toContain('chats/h');
  });

  it('聊天消息时间精确到 HH:mm:ss，缺秒历史保留 HH:mm，列表时间保持不含秒（PRD 3.5）', () => {
    const sample = '2026-12-28T02:41:23.000Z'; // 10:41:23 UTC+08:00
    expect(formatChatMessageTime(sample, { offsetMinutes: 480 })).toContain('10:41:23');
    expect(formatChatMessageTime(sample, { hasSeconds: false, offsetMinutes: 480 })).toContain('10:41');
    expect(formatChatMessageTime(sample, { hasSeconds: false, offsetMinutes: 480 })).not.toContain('10:41:23');
    expect(formatChatTime(sample, 480)).not.toContain(':23');
  });
});
