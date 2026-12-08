import type { Channel, LineConnectionStatus } from './channel-data';

/** LINE 连接状态展示元数据：与启用状态相互独立 */
export const lineStatusMeta: Record<LineConnectionStatus, { dot: string; label: string; tag: string }> = {
  connected: { dot: 'is-success', label: '已接入', tag: 'is-soft is-success' },
  error: { dot: 'is-danger', label: '接入异常', tag: 'is-soft is-danger' },
  pending: { dot: 'is-muted', label: '待接入', tag: 'is-neutral' },
};

export const LINE_DUPLICATE_MESSAGE = '该 LINE 账号已被绑定，请勿重复绑定。';

/** 模拟其他租户已绑定的 Channel ID，用于演示跨租户重复绑定拦截 */
export const RESERVED_LINE_CHANNEL_IDS = new Set(['2006000001', '2006000002']);

export type LineDetectionKind = 'fail' | 'success' | 'timeout';

export interface LineDetectionResult {
  kind: LineDetectionKind;
  reason?: string;
}

export function lineStatusOf(channel: Channel): LineConnectionStatus {
  return channel.lineConnectionStatus || 'pending';
}

export function buildLineWebhookUrl(channelId: string) {
  return `https://api.chatscale-demo.com/webhook/line/${channelId}`;
}

export function maskLineSecret(secret?: string) {
  return secret ? '••••••••••••' : '';
}

/** Mock 校验：LINE Channel ID 为 10 位数字 */
export function isValidLineChannelId(value: string) {
  return /^\d{10}$/.test(value.trim());
}

/** Mock 校验：Secret 仅做长度兜底，真实有效性由后台校验 */
export function isValidLineSecret(value: string) {
  const length = value.trim().length;
  return length >= 8 && length <= 128;
}

export function lineChannelIdTaken(value: string, channels: Channel[], exceptId?: string) {
  const id = value.trim();
  if (RESERVED_LINE_CHANNEL_IDS.has(id)) return true;
  return channels.some((channel) => channel.type === 'line' && channel.id !== exceptId && channel.lineChannelId === id);
}

/**
 * 原型检测规则：由 Secret 内容确定性触发结果，便于评审覆盖全部状态。
 * 真实产品由后台检测凭证、Webhook URL、Use webhook 与连通性。
 */
export function evaluateLineDetection(secret?: string): LineDetectionResult {
  const value = secret?.toLowerCase() || '';
  if (value.includes('timeout')) return { kind: 'timeout', reason: '网络超时，未能完成连接检测，请稍后重试。' };
  if (value.includes('invalid')) return { kind: 'fail', reason: 'Channel Secret 无效，请检查凭证后重试。' };
  if (value.includes('mismatch')) return { kind: 'fail', reason: 'Webhook URL 与系统提供地址不一致。' };
  if (value.includes('disabled')) return { kind: 'fail', reason: 'LINE 侧 Use webhook 未启用。' };
  return { kind: 'success' };
}

/** 状态流转：超时保留原状态；明确失败时已接入 → 接入异常；成功统一回已接入 */
export function nextLineStatus(current: LineConnectionStatus, kind: LineDetectionKind): LineConnectionStatus {
  if (kind === 'success') return 'connected';
  if (kind === 'timeout') return current;
  return current === 'connected' ? 'error' : current === 'error' ? 'error' : 'pending';
}
