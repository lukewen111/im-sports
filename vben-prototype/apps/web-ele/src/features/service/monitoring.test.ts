import type { TeamMember } from '../team/team-store';
import type { DemoMessage, DemoSession } from './demo-store';

import { describe, expect, it } from 'vitest';

import { memberCandidates, memberSessions, reconcileMemberSelection, resolveSessionAfterFilterChange } from './member-filter';
import { aggregateMemberMetrics, formatFirstResponse, formatOnlineDuration, formatSessionCount, onlineDurationMs, recordMonitoringAssignment, recordMonitoringMessage } from './monitoring-metrics';

const at = (seconds: number) => new Date(seconds * 1000).toISOString();
function session(id: string): DemoSession {
  return { assigneeId: 'a', assigneeKind: 'human', channelId: 'sdk', createdAt: at(0), customerId: id, id, messages: [], participants: [], status: 'active', teamId: 'A', unread: 0 };
}
function send(s: DemoSession, time: number, role: DemoMessage['role'], success = true) {
  const message: DemoMessage = { content: 'text', id: String(time), kind: role === 'customer' ? 'image' : 'text', role, senderId: s.assigneeId, sentAt: at(time), success };
  s.messages.push(message);
  recordMonitoringMessage(s, message);
}
describe('当前接待监控', () => {
  it('按当前归属去重，只平均已完成的有效首响', () => {
    const rows = [10, 20, 30, null, null].map((seconds, index) => {
      const s = session(String(index));
      send(s, 1, 'customer');
      recordMonitoringAssignment(s, 'a', at(2));
      if (seconds !== null) send(s, seconds + 2, 'agent');
      return s;
    });
    const metrics = () => aggregateMemberMetrics([...rows, rows[0]!], 'a');
    expect(metrics()).toMatchObject({ averageFirstResponseMs: 20_000, sessionCount: 5 });
    rows[0]!.status = 'ended';
    expect(metrics()).toMatchObject({ averageFirstResponseMs: 25_000, sessionCount: 4 });
    send(rows[3]!, 42, 'agent');
    expect(metrics().averageFirstResponseMs).toBe(30_000);
    rows[1]!.status = 'pending';
    rows[2]!.assigneeId = 'b';
    expect(metrics()).toMatchObject({ averageFirstResponseMs: 40_000, sessionCount: 2 });
  });
  it('主动消息、系统消息及失败回复不计，转回后复用首次记录', () => {
    const s = session('1');
    recordMonitoringAssignment(s, 'a', at(1));
    send(s, 2, 'agent');
    send(s, 3, 'customer');
    send(s, 4, 'system');
    send(s, 5, 'agent', false);
    expect(aggregateMemberMetrics([s], 'a').firstResponseState).toBe('empty');
    send(s, 13, 'agent');
    for (const id of ['b', 'a']) {
      recordMonitoringAssignment(s, id, at(15));
      s.assigneeId = id;
    }
    send(s, 16, 'customer');
    send(s, 76, 'agent');
    expect(aggregateMemberMetrics([s], 'a').averageFirstResponseMs).toBe(10_000);
    expect(aggregateMemberMetrics([s], 'b').sessionCount).toBe(0);
  });
  it('未首响时再次接手从新接手时刻起算', () => {
    const s = session('1');
    recordMonitoringAssignment(s, 'a', at(1));
    send(s, 2, 'customer');
    recordMonitoringAssignment(s, 'a', at(20));
    send(s, 20, 'agent');
    expect(aggregateMemberMetrics([s], 'a').averageFirstResponseMs).toBe(0);
  });
  it('团队候选补入跨团队离线接待人，同名按 ID 排序，排除本人和无权数据', () => {
    const make = (id: string, online: boolean, teamIds: string[]): TeamMember => ({ id, kind: 'human', name: 'Alex', online, role: '客服', teamIds, version: 1 });
    const members = [make('b', true, ['A', 'B']), make('a', false, ['B']), make('c', true, ['B']), make('me', true, ['A'])];
    const rows = [session('1')];
    const list = memberCandidates(members, rows, 'me', 'team', ['A'], 'human');
    expect(list.map(m => m.id)).toEqual(['a', 'b']);
    expect(memberCandidates(members, rows, 'me', 'self', ['A'], 'human')).toEqual([]);
    expect(memberSessions(rows, list, 'c')).toEqual([]);
    expect(reconcileMemberSelection('', list)).toBe('a');
    expect(reconcileMemberSelection('b', members)).toBe('b');
    expect(reconcileMemberSelection('deleted', members)).toBe('');
    expect(reconcileMemberSelection('deleted', [])).toBeNull();
  });
  it('零值、取整、跨日与未知状态', () => {
    expect(formatSessionCount(1234)).toBe('1,234');
    expect(formatOnlineDuration(130_800_999)).toBe('36h 20min');
    expect(formatOnlineDuration(999)).toBe('0min');
    expect(onlineDurationMs({ online: false, onlineSince: at(0) })).toBeNull();
    expect(onlineDurationMs({ online: true })).toBeNull();
    expect(formatFirstResponse(0)).toBe('0s');
    expect(formatFirstResponse(84_500)).toBe('1min 25s');
    expect(formatFirstResponse(null)).toBe('—');
    expect(aggregateMemberMetrics(null, 'a').firstResponseState).toBe('unavailable');
  });
  it('筛选对象主动切换与系统自动回退后统一同步默认选中会话', () => {
    const mkMember = (id: string, name: string, online: boolean): TeamMember => ({ id, kind: 'human', name, online, role: '客服', teamIds: ['A'], version: 1 });
    const amy = mkMember('amy', 'Amy', true);
    const ben = mkMember('ben', 'Ben', true);
    const jack = mkMember('jack', 'Jack', true);
    const sAmy1 = { ...session('s-amy-1'), assigneeId: 'amy' };
    const sAmy2 = { ...session('s-amy-2'), assigneeId: 'amy' };
    const sJack = { ...session('s-jack-1'), assigneeId: 'jack' };
    const allSessions = [sAmy1, sAmy2, sJack];

    // 场景 5：3 人降为 2 人（Ben 下线且无会话），隐藏「全部」并自动回退到排序首位 Amy
    const remaining = memberCandidates([jack, { ...ben, online: false }, amy], allSessions, 'me', 'all', ['A'], 'human');
    expect(remaining.map(m => m.id)).toEqual(['amy', 'jack']);
    const nextMember = reconcileMemberSelection('', remaining);
    expect(nextMember).toBe('amy');
    const amySessions = memberSessions(allSessions, remaining, nextMember);
    // 原 Jack 会话不命中 Amy 列表 -> 自动打开 Amy 第一条会话
    expect(resolveSessionAfterFilterChange('s-jack-1', amySessions)).toBe('s-amy-1');
    // 当前打开会话仍命中 Amy 列表 -> 保留当前会话
    expect(resolveSessionAfterFilterChange('s-amy-2', amySessions)).toBe('s-amy-2');
    // Amy 无会话 -> 清空展示空态
    expect(resolveSessionAfterFilterChange('s-jack-1', [])).toBe('');

    // 场景 4：选中成员下线消失 -> 剩 3 人优先回退「全部」，剩 1~2 人回退排序首位，剩 0 人回退 null
    expect(reconcileMemberSelection('deleted', [amy, ben, jack])).toBe('');
    expect(reconcileMemberSelection('deleted', [amy, jack])).toBe('amy');
    expect(reconcileMemberSelection('deleted', [])).toBeNull();

    // 场景 6：空分组恢复 1~2 人 -> 选中排序首位；一次恢复 ≥3 人 -> 选中「全部」；均自动打开首条
    expect(reconcileMemberSelection(null, [amy, jack])).toBe('amy');
    expect(reconcileMemberSelection(null, [amy, ben, jack])).toBe('');
    expect(resolveSessionAfterFilterChange('', amySessions)).toBe('s-amy-1');

    // 断线 / 异常态（stale）不误判为空列表
    expect(resolveSessionAfterFilterChange('s-jack-1', [], { stale: true })).toBe('s-jack-1');
  });
});
