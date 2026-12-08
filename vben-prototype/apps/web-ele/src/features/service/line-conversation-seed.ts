import type { DemoCustomer, DemoMessage, DemoSession } from './demo-store';

import disconnectCover from '../../assets/demo-media/disconnect-cover.jpg';
import disconnectVideo from '../../assets/demo-media/disconnect.mp4';
import gameErrorShot from '../../assets/demo-media/game-error.jpg';
import lineVoice from '../../assets/demo-media/line-voice.wav';
import rechargeOrderShot from '../../assets/demo-media/recharge-order.jpg';
import { DEFAULT_TEAM_ID } from '../team/team-constants';

export const LINE_SERVICE_SEED_KEY = 'im-support-vben:line-conversations-seeded-v1';

const now = () => new Date();
const at = (minutesAgo: number) => new Date(now().getTime() - minutesAgo * 60_000).toISOString();
const dayAgo = (days: number, hour: number, minute: number) => {
  const date = new Date(now());
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

const systemStart = (id: string, sentAt: string): DemoMessage => ({
  content: '会话开始',
  eventType: 'session-start',
  id,
  kind: 'system',
  role: 'system',
  sentAt,
  success: true,
});

const systemPending = (id: string, sentAt: string): DemoMessage => ({
  content: '客户进入排队',
  eventType: 'pending',
  id,
  kind: 'system',
  role: 'system',
  sentAt,
  success: true,
});

const systemEnded = (id: string, sentAt: string): DemoMessage => ({
  content: '会话结束',
  endedAt: sentAt,
  eventType: 'ended',
  id,
  kind: 'system',
  role: 'system',
  sentAt,
  success: true,
});

const customerMessage = (
  sessionId: string,
  index: number,
  sentAt: string,
  content: string,
  extra: Partial<DemoMessage> = {},
): DemoMessage => ({
  content,
  id: `${sessionId}-m${index}`,
  kind: 'text',
  role: 'customer',
  sentAt,
  success: true,
  ...extra,
});

const agentMessage = (
  sessionId: string,
  index: number,
  sentAt: string,
  content: string,
  senderId: string,
  senderName: string,
  role: 'agent' | 'ai' = 'agent',
): DemoMessage => ({
  content,
  id: `${sessionId}-m${index}`,
  kind: 'text',
  role,
  senderId,
  senderName,
  sentAt,
  status: 'sent',
  success: true,
});

export const lineSeedCustomers: DemoCustomer[] = [
  {
    email: '',
    id: 'customer-line-nicha',
    language: 'th',
    lastActive: at(6),
    lineUserId: 'U4af4980629c1d21f9ce0b8a6f1e3d7b2',
    name: 'Nicha',
    phone: '',
    region: '泰国·曼谷',
    remark: 'LINE 官方客服 · 礼包未到账',
    sourceChannelId: 'channel-line-official',
    sourceChannelType: 'line',
  },
  {
    email: '',
    id: 'customer-line-sato',
    language: 'ja',
    lastActive: at(28),
    lineUserId: 'U1b7c2d9e4f6a8b0c3d5e7f9a1b3c5d7e',
    name: '佐藤 健',
    phone: '',
    region: '日本·东京',
    remark: 'LINE 私信 · 账号无法登录',
    sourceChannelId: 'channel-line-official',
    sourceChannelType: 'line',
  },
  {
    email: '',
    id: 'customer-line-aisyah',
    language: 'ms',
    lastActive: dayAgo(1, 16, 42),
    lineUserId: 'U9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a',
    name: 'Aisyah',
    phone: '',
    region: '马来西亚·吉隆坡',
    remark: 'LINE 东南亚支持 · 充值问题已解决',
    sourceChannelId: 'channel-line-sea',
    sourceChannelType: 'line',
  },
  {
    email: '',
    id: 'customer-line-chen',
    language: 'zh',
    lastActive: at(12),
    lineUserId: 'U3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b',
    name: '陈先生',
    phone: '',
    region: '中国·台北',
    remark: 'LINE 日本咨询 · 活动奖励咨询',
    sourceChannelId: 'channel-line-jp',
    sourceChannelType: 'line',
  },
];

export function lineSeedSessions(): DemoSession[] {
  return [
    {
      assigneeId: 'member-ai-general',
      assigneeKind: 'ai',
      channelId: 'channel-line-official',
      channelType: 'line',
      createdAt: at(56),
      customerId: 'customer-line-nicha',
      everAssigned: true,
      firstResponseAt: at(53),
      id: 'line-session-nicha',
      messages: [
        systemStart('line-session-nicha-sys', at(56)),
        customerMessage('line-session-nicha', 1, at(53), 'สวัสดีค่ะ ฉันซื้อแพ็กเกจแล้วแต่ยังไม่ได้รับไอเท็ม', {
          originalLanguage: '泰语',
          translations: { 简体中文: { generated: false, sourceLanguage: '泰语', targetLanguage: '简体中文', text: '你好，我买了礼包但还没有收到道具。', translatedAt: at(53) } },
        }),
        agentMessage('line-session-nicha', 2, at(51), '您好，请提供订单号，我帮您查询。', 'member-ai-general', '小星', 'ai'),
        customerMessage('line-session-nicha', 3, at(48), '', {
          attachment: { kind: 'image', name: 'game-error.jpg', size: 52_491, type: 'image/jpeg', url: gameErrorShot },
          kind: 'image',
        }),
        agentMessage('line-session-nicha', 4, at(46), '已收到截图，正在为您核实，请稍候。', 'member-ai-general', '小星', 'ai'),
        customerMessage('line-session-nicha', 5, at(40), '', {
          kind: 'location',
          location: { address: '暹罗天地 4 楼 412 号', latitude: 13.7466, longitude: 100.5347, title: 'ICONSIAM' },
        }),
        customerMessage('line-session-nicha', 6, at(36), '[贴图]', { kind: 'sticker' }),
        agentMessage('line-session-nicha', 7, at(34), '礼包将在 10 分钟内补发，请您留意游戏邮箱。', 'member-ai-general', '小星', 'ai'),
      ],
      originChannelId: 'channel-line-official',
      participants: ['member-ai-general'],
      startedAt: at(56),
      status: 'active',
      teamId: DEFAULT_TEAM_ID,
      unread: 2,
    },
    {
      channelId: 'channel-line-official',
      channelType: 'line',
      createdAt: at(30),
      customerId: 'customer-line-sato',
      everAssigned: false,
      id: 'line-session-sato',
      messages: [
        systemStart('line-session-sato-sys', at(30)),
        customerMessage('line-session-sato', 1, at(28), 'こんにちは。アカウントにログインできません。', {
          originalLanguage: '日语',
          translations: { 简体中文: { generated: false, sourceLanguage: '日语', targetLanguage: '简体中文', text: '你好，我无法登录账号。', translatedAt: at(28) } },
        }),
        customerMessage('line-session-sato', 2, at(26), '', {
          attachment: { durationSec: 23, kind: 'audio', name: '语音消息', size: 38_444, type: 'audio/wav', url: lineVoice },
          kind: 'audio',
        }),
        customerMessage('line-session-sato', 3, at(24), '', {
          attachment: { name: 'diagnostic-report.pdf', size: 186_320, type: 'application/pdf' },
          kind: 'attachment',
        }),
        systemPending('line-session-sato-sys-pending', at(24)),
      ],
      originChannelId: 'channel-line-official',
      participants: [],
      queueEnteredAt: at(24),
      startedAt: at(30),
      status: 'pending',
      teamId: DEFAULT_TEAM_ID,
      unread: 3,
    },
    {
      assigneeId: 'member-sophie',
      assigneeKind: 'human',
      channelId: 'channel-line-sea',
      channelType: 'line',
      createdAt: at(1_510),
      customerId: 'customer-line-aisyah',
      endedAt: dayAgo(1, 16, 42),
      endedReason: '客户确认问题已解决',
      everAssigned: true,
      firstResponseAt: at(1_500),
      id: 'line-session-aisyah',
      messages: [
        systemStart('line-session-aisyah-sys', at(1_510)),
        customerMessage('line-session-aisyah', 1, at(1_505), 'Hi, saya top up semalam tetapi diamond belum masuk.', {
          originalLanguage: '马来语',
          translations: { 简体中文: { generated: false, sourceLanguage: '马来语', targetLanguage: '简体中文', text: '你好，我昨晚充值了但是钻石还没到账。', translatedAt: at(1_505) } },
        }),
        agentMessage('line-session-aisyah', 2, at(1_500), '您好，请提供充值订单号，我马上为您核查。', 'member-sophie', '苏菲'),
        customerMessage('line-session-aisyah', 3, at(1_492), '', {
          attachment: { coverUrl: disconnectCover, durationSec: 18, kind: 'video', name: '充值录屏.mp4', size: 238_754, type: 'video/mp4', url: disconnectVideo },
          kind: 'video',
        }),
        customerMessage('line-session-aisyah', 4, at(1_486), '', {
          attachment: { durationSec: 12, kind: 'audio', name: '语音消息', size: 38_444, type: 'audio/wav', url: lineVoice },
          kind: 'audio',
        }),
        customerMessage('line-session-aisyah', 5, at(1_480), '', {
          kind: 'location',
          location: { address: 'Suria KLCC, Kuala Lumpur', latitude: 3.1579, longitude: 101.7116, title: 'Suria KLCC' },
        }),
        agentMessage('line-session-aisyah', 6, at(1_472), '已为您补发 1,200 钻石，请重新登录游戏查看。', 'member-sophie', '苏菲'),
        customerMessage('line-session-aisyah', 7, at(1_468), 'Terima kasih, sudah masuk.', {
          originalLanguage: '马来语',
          translations: { 简体中文: { generated: false, sourceLanguage: '马来语', targetLanguage: '简体中文', text: '谢谢，已经到账了。', translatedAt: at(1_468) } },
        }),
        systemEnded('line-session-aisyah-sys-ended', dayAgo(1, 16, 42)),
      ],
      originChannelId: 'channel-line-sea',
      participants: ['member-sophie'],
      startedAt: at(1_510),
      status: 'ended',
      teamId: '100002',
      unread: 0,
    },
    {
      assigneeId: 'member-mika',
      assigneeKind: 'human',
      channelId: 'channel-line-jp',
      channelType: 'line',
      createdAt: at(44),
      customerId: 'customer-line-chen',
      everAssigned: true,
      firstResponseAt: at(40),
      id: 'line-session-chen',
      messages: [
        systemStart('line-session-chen-sys', at(44)),
        customerMessage('line-session-chen', 1, at(41), '请问周末活动的奖励什么时候发放？', { originalLanguage: '简体中文' }),
        customerMessage('line-session-chen', 2, at(39), '', {
          attachment: { kind: 'image', name: 'recharge-order.jpg', size: 50_374, type: 'image/jpeg', url: rechargeOrderShot },
          kind: 'image',
        }),
        customerMessage('line-session-chen', 3, at(36), '', { kind: 'text', recalled: true }),
        agentMessage('line-session-chen', 4, at(33), '活动奖励会在结束后 24 小时内统一发放，请耐心等待。', 'member-mika', '米卡'),
        customerMessage('line-session-chen', 5, at(12), '好的，我再等等，谢谢。', { originalLanguage: '简体中文' }),
      ],
      originChannelId: 'channel-line-jp',
      participants: ['member-mika'],
      startedAt: at(44),
      status: 'active',
      teamId: '100003',
      unread: 1,
    },
  ];
}
