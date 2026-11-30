import type { Channel } from './channel-data';

/** Messenger 连接状态：启用状态独立展示，这里只反映接入结果 */
export type MessengerListStatus = 'connected' | 'disconnected' | 'error';

export type MessengerAction = 'delete' | 'disconnect' | 'reconnect' | 'team';

export const messengerStatusMeta: Record<MessengerListStatus, { dot: string; label: string; tag: string }> = {
  connected: { dot: 'is-success', label: '已连接', tag: 'is-soft is-success' },
  disconnected: { dot: 'is-muted', label: '未连接', tag: 'is-neutral' },
  error: { dot: 'is-danger', label: '异常', tag: 'is-soft is-danger' },
};

export function messengerListStatus(page: Channel): MessengerListStatus {
  if (!page.messengerFirstConnected || page.connectionStatus === 'disconnected') return 'disconnected';
  if (page.connectionStatus === 'error') return 'error';
  return 'connected';
}

/** 首次连接尚未成功的主页：接待团队列与启用状态列显示「-」，仅保留重新连接与删除 */
export function isMessengerFirstConnection(page: Channel) {
  return !page.messengerFirstConnected;
}

export function messengerMenuActions(page: Channel): MessengerAction[] {
  const status = messengerListStatus(page);
  if (status === 'disconnected' && isMessengerFirstConnection(page)) return ['reconnect', 'delete'];
  if (status === 'disconnected') return ['reconnect', 'team', 'delete'];
  /* 异常主页允许主动断开连接（演示口径，PRD 1.6.1 异常矩阵仅列重新连接/修改团队/删除） */
  if (status === 'error') return ['reconnect', 'team', 'disconnect', 'delete'];
  return ['team', 'disconnect', 'delete'];
}

/** 渠道总览已连接数量：未删除实例，含停用/断开/异常，排除尚未首次连接成功的主页 */
export function messengerConnectedCount(channels: Channel[]) {
  return channels.filter((channel) => channel.type === 'messenger' && channel.messengerFirstConnected).length;
}
