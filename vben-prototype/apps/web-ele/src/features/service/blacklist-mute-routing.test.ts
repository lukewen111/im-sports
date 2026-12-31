import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { useChannelStore } from '../channels/channel-store';
import { useTeamStore } from '../team/team-store';
import { useDemoServiceStore } from './demo-store';

function resetStorage() {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      clear: () => map.clear(),
      getItem: (key: string) => map.get(key) ?? null,
      key: (index: number) => [...map.keys()][index] ?? null,
      get length() { return map.size; },
      removeItem: (key: string) => { map.delete(key); },
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
    },
  });
}

describe('客户黑名单、会话静音与 AI 成员优先接待（PRD 3.1--3.3）', () => {
  beforeEach(() => {
    resetStorage();
    setActivePinia(createPinia());
  });

  it('黑名单按渠道实例+客户生效，从历史会话拉黑会结束同渠道进行中会话并仅在该会话写拉黑消息（AT-04/05/08/15）', () => {
    const store = useDemoServiceStore();
    // customer-10001 在 WEB 上有进行中会话 session-20261104001 和历史会话 session-20260215001
    const activeWeb = store.sessionById('session-20261104001')!;
    const endedWeb = store.sessionById('session-20260215001')!;
    const endedWebLenBefore = endedWeb.messages.length;

    // 从历史会话 A 拉黑客户 -> 结束同渠道进行中会话 B，仅 B 写拉黑系统消息，A 保持不变
    const res = store.blacklistCustomer(endedWeb.id, 'member-owner', 'Amy');
    expect(res.changed).toBe(true);
    expect(res.endedSessionId).toBe(activeWeb.id);
    expect(store.isBlacklisted(activeWeb.channelId, activeWeb.customerId)).toBe(true);
    // 同一客户另一渠道实例不受影响（AT-05）
    expect(store.isBlacklisted('channel-telegram-sales', activeWeb.customerId)).toBe(false);
    expect(activeWeb.status).toBe('ended');
    expect(activeWeb.endedReason).toBe('客户被拉黑');
    expect(activeWeb.messages.at(-1)?.eventType).toBe('blacklisted');
    expect(activeWeb.messages.at(-1)?.content).toBe('客户被 Amy 拉黑');
    expect(endedWeb.messages.length).toBe(endedWebLenBefore);

    // 重复提交拉黑仅生效一次（AT-04）
    expect(store.blacklistCustomer(endedWeb.id, 'member-owner', 'Amy').changed).toBe(false);

    // 拉黑后会话静音自动失效（AT-23）
    expect(store.isSessionMuted(activeWeb.id, 'member-owner')).toBe(false);

    // 移出黑名单仅在发起操作会话写一条移出消息（AT-15）
    const unRes = store.unblacklistCustomer(endedWeb.id, 'member-owner', 'Amy');
    expect(unRes.changed).toBe(true);
    expect(store.isBlacklisted(activeWeb.channelId, activeWeb.customerId)).toBe(false);
    expect(endedWeb.messages.at(-1)?.eventType).toBe('unblacklisted');
    expect(endedWeb.messages.at(-1)?.content).toBe('客户被 Amy 移出黑名单');
  });

  it('仅有已结束会话时拉黑不新建会话且仅在操作会话记录，黑名单期间拦截客户进线（AT-09/12）', () => {
    const store = useDemoServiceStore();
    const endedOnly = store.sessionById('session-20261104006')!;
    const countBefore = store.sessions.length;
    const origReason = endedOnly.endedReason;

    expect(store.blacklistCustomer(endedOnly.id, 'member-owner', 'Amy').changed).toBe(true);
    expect(store.sessions.length).toBe(countBefore);
    expect(endedOnly.endedReason).toBe(origReason);
    expect(endedOnly.messages.at(-1)?.eventType).toBe('blacklisted');

    // 拉黑期间客户消息被静默拦截
    const blocked = store.ingestCustomerMessage({
      channelId: endedOnly.channelId,
      content: 'hello',
      identityId: endedOnly.customerId.replace(/^customer-/, ''),
      sessionId: 'new-blocked-session',
      teamId: endedOnly.teamId,
    });
    expect(blocked).toBeUndefined();
    expect(store.sessionById('new-blocked-session')).toBeUndefined();
  });

  it('会话静音仅对当前成员生效、屏蔽通知但不影响未读、会话结束自动失效（AT-18~23）', () => {
    const store = useDemoServiceStore();
    const active = store.sessionById('session-20261104001')!;
    // 种子中 member-owner 默认已静音，其他成员未静音
    expect(store.isSessionMuted(active.id, 'member-owner')).toBe(true);
    expect(store.isSessionMuted(active.id, 'member-chenyi')).toBe(false);
    // 静音期间屏蔽通知触发
    expect(store.triggerNotification(active.id)).toBeUndefined();

    // 取消静音后恢复通知
    const off = store.toggleSessionMute(active.id, 'member-owner');
    expect(off.muted).toBe(false);
    expect(store.triggerNotification(active.id)).toBeDefined();

    // 重新静音后结束会话 -> 自动失效，且已结束会话不可再静音
    expect(store.toggleSessionMute(active.id, 'member-owner').muted).toBe(true);
    store.end(active.id, '人工结束');
    expect(store.isSessionMuted(active.id, 'member-owner')).toBe(false);
    expect(store.toggleSessionMute(active.id, 'member-owner').error).toBeDefined();
  });

  it('渠道 AI 优先接待关闭时不分给 AI，开启后仅将首次排队会话按等待时长从长到短分给 AI（AT-28/29/31/33）', () => {
    const channels = useChannelStore();
    const team = useTeamStore();
    const store = useDemoServiceStore();

    // 关闭团队 100002 所有人工在线，保留 AI 小麦在线
    team.humans.filter((h) => h.teamIds.includes('100002')).forEach((h) => { h.online = false; });
    const aiSales = team.aiMembers.find((a) => a.id === 'member-ai-sales')!;
    aiSales.online = true;
    aiSales.exception = undefined;

    // channel-telegram-sales 默认 aiPriorityReception = false（AT-29）
    const ch = channels.channels.find((c) => c.id === 'channel-telegram-sales')!;
    ch.aiPriorityReception = false;
    ch.teamId = '100002';

    const sOld = store.ingestCustomerMessage({
      channelId: ch.id, content: 'first', identityId: 'wait-old', sessionId: 'pend-old', teamId: '100002',
    })!;
    sOld.queueEnteredAt = new Date(Date.now() - 10 * 60_000).toISOString();

    const sNew = store.ingestCustomerMessage({
      channelId: ch.id, content: 'second', identityId: 'wait-new', sessionId: 'pend-new', teamId: '100002',
    })!;
    sNew.queueEnteredAt = new Date(Date.now() - 2 * 60_000).toISOString();

    // 退回待分配（everAssigned = true）不应重新交 AI（AT-33）
    const sReturned = store.ingestCustomerMessage({
      channelId: ch.id, content: 'returned', identityId: 'wait-ret', sessionId: 'pend-ret', teamId: '100002',
    })!;
    sReturned.everAssigned = true;

    expect(sOld.status).toBe('pending');
    expect(sNew.status).toBe('pending');

    // 开启开关 -> 仅首次排队会话按等待从长到短分给 AI
    ch.aiPriorityReception = true;
    const assigned = store.reassignEligiblePendingSessions({ channelId: ch.id });
    expect(assigned).toEqual(['pend-old', 'pend-new']);
    expect(sOld.assigneeId).toBe(aiSales.id);
    expect(sNew.assigneeId).toBe(aiSales.id);
    expect(sReturned.status).toBe('pending');
  });
});
