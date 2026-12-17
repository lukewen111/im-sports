import type { TeamMember } from '../team/team-store';
import type { DemoMessage, DemoSession } from './demo-store';

import { describe, expect, it } from 'vitest';

import { memberCandidates, memberSessions, reconcileMemberSelection } from './member-filter';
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
});
