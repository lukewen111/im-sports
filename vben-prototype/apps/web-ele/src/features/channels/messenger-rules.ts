import type { DemoMessage, DemoSession } from '../service/demo-store';

/** Messenger 标准回复窗口：从客户最后一条有效私信起算 24 小时 */
export const MESSENGER_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const messengerConnectionBrokenText = '渠道连接异常，暂时无法发送消息。';
export const messengerReplyExpiredText = '已超过 Messenger 的24小时回复时限，暂时无法发送消息。客户再次发送消息后即可恢复回复。';
export const messengerRecallConnectionText = '原渠道连接异常，无法发起回聊。';
export const messengerRecallExpiredText = '已超过 Messenger 的24小时回复时限，暂时无法发起回聊。';
export const messengerRecallDeletedText = '原渠道已删除，无法发起回聊。';

/** 客户最后一条有效业务消息：系统事件、失败消息与成员/AI 消息均不作为起算依据 */
export function lastCustomerBusinessMessage(session: DemoSession): DemoMessage | undefined {
  return [...session.messages]
    .reverse()
    .find((message) => message.role === 'customer' && message.success && message.kind !== 'system');
}

export function isMessengerWindowExpired(session: DemoSession, now = Date.now()) {
  const last = lastCustomerBusinessMessage(session);
  if (!last) return false;
  return now - new Date(last.sentAt).getTime() >= MESSENGER_REPLY_WINDOW_MS;
}
