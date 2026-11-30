import { formatChatTime } from '#/utils/chat-time';

import accountAvatar from '#/assets/messenger/account-avatar.jpg';
import pageOfficial from '#/assets/messenger/page-official.jpg';
import pageSea from '#/assets/messenger/page-sea.jpg';
import pageTaiwan from '#/assets/messenger/page-taiwan.jpg';
import pageJapan from '#/assets/messenger/page-japan.jpg';

import { DEFAULT_TEAM_ID, normalizeTeamId } from '../team/team-constants';

/** Messenger 演示头像：官方 / 东南亚 / 台湾 / 日本主页有图，玩家社区与售后支持保留默认图标 */
export const messengerAvatars = { japan: pageJapan, official: pageOfficial, sea: pageSea, taiwan: pageTaiwan };
/** 已绑定 Facebook 演示账号头像（虚构人物） */
export const messengerAccountAvatar = accountAvatar;

export type ChannelType = 'chat-page' | 'messenger' | 'telegram' | 'web-widget';
export type MessengerConnectionStatus = 'connected' | 'disconnected' | 'error';
export type WidgetPosition = 'bottom-left' | 'bottom-right';
export type WidgetIcon = 'custom' | 'message' | 'message-dark' | 'message-line';

export interface Team { accepting: boolean; avatar?: string; color?: string; id: string; name: string; status: 'active' | 'invalid' }
export interface Channel {
  allowedDomains: string[]; botToken?: string; brandAvatar?: string; brandName: string;
  brandSignature: string; browserPushEnabled: boolean; chatPageUrl?: string; createdAt: string; enabled: boolean; id: string; installCode?: string;
  installCheckedAt?: string; installStatus?: 'success' | 'unchecked'; language: string; name: string; soundEnabled: boolean; teamId?: string;
  telegramBotId?: string; themeColor: string; type: ChannelType; updatedAt: string; websiteDomain?: string; widgetCustomIcon?: string;
  widgetDesktopVisible: boolean; widgetIcon: WidgetIcon; widgetMobileOffsetX: number; widgetMobileOffsetY: number;
  widgetMobilePosition: WidgetPosition; widgetMobileVisible: boolean; widgetOffsetX: number; widgetOffsetY: number;
  widgetPosition: WidgetPosition;
  /** Messenger 主页唯一标识（只读） */
  messengerPageId?: string;
  /** Messenger 主页头像；缺失时展示默认头像 */
  messengerAvatar?: string;
  /** Messenger 主页会话链接 */
  messengerLink?: string;
  /** 连接状态：记录实际接入结果，与启停状态相互独立 */
  connectionStatus?: MessengerConnectionStatus;
  /** 是否完成过首次成功连接；未完成的主页仅保留未连接记录 */
  messengerFirstConnected?: boolean;
}
export const channelMeta: Record<ChannelType, { addLabel: string; description: string; label: string }> = {
  'web-widget': { addLabel: '添加网站', description: '在客户浏览网站时，与他们实时聊天。', label: '网站小部件' },
  messenger: { addLabel: '连接 Facebook 账号', description: '接收并回复 Facebook 主页私信。', label: 'Messenger' },
  telegram: { addLabel: '添加新连接', description: 'Telegram 消息会以会话形式进入你的收件箱。', label: 'Telegram' },
  'chat-page': { addLabel: '添加新连接', description: '向客户分享聊天链接，让他们可以随时发起咨询。', label: '聊天页面' },
};
/** 渠道模块展示顺序：Messenger 排在其他渠道之后 */
export const channelTypes: ChannelType[] = ['web-widget', 'telegram', 'chat-page', 'messenger'];
/** 活动模块仍只覆盖原有三类渠道，Messenger 不进入活动 */
export const standardChannelTypes: ChannelType[] = ['web-widget', 'telegram', 'chat-page'];
export const languages = ['自动', '简体中文', '繁体中文', '英语', '越南语', '泰语', '高棉语', '缅甸语', '老挝语', '西班牙语'];
export const teams: Team[] = [
  { accepting: true, id: DEFAULT_TEAM_ID, name: '通用团队', status: 'active' },
  { accepting: true, id: '100002', name: '售前服务团队', status: 'active' },
  { accepting: false, id: '100003', name: '售后服务团队', status: 'active' },
  { accepting: false, id: '199999', name: '历史失效团队', status: 'invalid' },
];

const now = () => new Date().toISOString();
const defaults = (type: ChannelType, id: string): Omit<Channel, 'createdAt' | 'id' | 'name' | 'type' | 'updatedAt'> => ({
  allowedDomains: [], brandName: 'IM Support', brandSignature: '有问题？我们随时为您提供帮助。', browserPushEnabled: false, enabled: true, teamId: DEFAULT_TEAM_ID,
  installCode: type === 'web-widget' ? `<script src="https://cdn.example.com/widget.js" data-channel="${id}" async></script>` : undefined,
  installStatus: type === 'web-widget' ? 'unchecked' : undefined, language: '自动', soundEnabled: true, themeColor: '#1c1f26',
  widgetDesktopVisible: true, widgetIcon: 'message', widgetMobileOffsetX: 24, widgetMobileOffsetY: 24,
  widgetMobilePosition: 'bottom-right', widgetMobileVisible: true, widgetOffsetX: 24, widgetOffsetY: 24, widgetPosition: 'bottom-right',
});
const extraSeedChannels: Channel[] = [
  { ...defaults('telegram', 'channel-telegram-sales'), botToken: '223456789:mock_telegram_sales_bot', createdAt: '2026-10-18T11:05:00.000Z', id: 'channel-telegram-sales', name: 'TG 售前咨询', teamId: '100002', telegramBotId: '223456789', type: 'telegram', updatedAt: now() },
  { ...defaults('telegram', 'channel-telegram-support'), botToken: '323456789:mock_telegram_support_bot', createdAt: '2026-10-17T09:40:00.000Z', id: 'channel-telegram-support', name: 'TG 官网客服', teamId: DEFAULT_TEAM_ID, telegramBotId: '323456789', type: 'telegram', updatedAt: now() },
  { ...defaults('telegram', 'channel-telegram-campaign'), botToken: '423456789:mock_telegram_campaign_bot', createdAt: '2026-10-16T16:22:00.000Z', id: 'channel-telegram-campaign', name: 'TG 活动通知', teamId: '100003', telegramBotId: '423456789', type: 'telegram', updatedAt: now() },
  { ...defaults('telegram', 'channel-telegram-global'), botToken: '523456789:mock_telegram_global_bot', createdAt: '2026-10-15T08:12:00.000Z', id: 'channel-telegram-global', name: 'TG 海外支持', teamId: '100002', telegramBotId: '523456789', type: 'telegram', updatedAt: now() },
  { ...defaults('chat-page', 'channel-chat-page-sales'), brandSignature: '售前咨询在线', chatPageUrl: '/chat/100002', createdAt: '2026-10-18T10:20:00.000Z', id: 'channel-chat-page-sales', name: '售前咨询聊天页', teamId: '100002', type: 'chat-page', updatedAt: now() },
  { ...defaults('chat-page', 'channel-chat-page-after-sales'), brandSignature: '售后服务在线', chatPageUrl: '/chat/100003', createdAt: '2026-10-17T14:36:00.000Z', id: 'channel-chat-page-after-sales', name: '售后支持聊天页', teamId: '100003', type: 'chat-page', updatedAt: now() },
  { ...defaults('chat-page', 'channel-chat-page-member'), brandSignature: '会员服务在线', chatPageUrl: `/chat/${DEFAULT_TEAM_ID}`, createdAt: '2026-10-16T11:48:00.000Z', id: 'channel-chat-page-member', name: '会员服务聊天页', teamId: DEFAULT_TEAM_ID, type: 'chat-page', updatedAt: now() },
  { ...defaults('chat-page', 'channel-chat-page-campaign'), brandSignature: '活动咨询在线', chatPageUrl: '/chat/100002', createdAt: '2026-10-15T17:05:00.000Z', id: 'channel-chat-page-campaign', name: '活动咨询聊天页', teamId: '100002', type: 'chat-page', updatedAt: now() },
];
/** Messenger 主页实例种子：与 Facebook 授权账号解耦，账号解绑后记录仍保留 */
export const seedMessengerPages: Channel[] = [
  {
    ...defaults('messenger', 'channel-messenger-imsports'), connectionStatus: 'connected', createdAt: '2026-11-25T09:10:00.000Z',
    id: 'channel-messenger-imsports', messengerAvatar: messengerAvatars.official, messengerFirstConnected: true, messengerLink: 'https://m.me/1029384756', messengerPageId: '1029384756',
    name: 'IM Sports 官方主页', type: 'messenger', updatedAt: now(),
  },
  {
    ...defaults('messenger', 'channel-messenger-sea'), connectionStatus: 'connected', createdAt: '2026-11-24T14:26:00.000Z', enabled: false,
    id: 'channel-messenger-sea', messengerAvatar: messengerAvatars.sea, messengerFirstConnected: true, messengerLink: 'https://m.me/2048573921', messengerPageId: '2048573921',
    name: 'IM Sports 东南亚', teamId: '100002', type: 'messenger', updatedAt: now(),
  },
  {
    ...defaults('messenger', 'channel-messenger-community'), connectionStatus: 'disconnected', createdAt: '2026-11-26T10:02:00.000Z',
    id: 'channel-messenger-community', messengerFirstConnected: false, messengerLink: 'https://m.me/3057482910', messengerPageId: '3057482910',
    name: 'IM Sports 玩家社区', type: 'messenger', updatedAt: now(),
  },
  {
    /* 已有正式渠道实例、主动断开 → 未连接，启用状态保留可恢复 */
    ...defaults('messenger', 'channel-messenger-brazil'), connectionStatus: 'disconnected', createdAt: '2026-11-22T11:15:00.000Z',
    id: 'channel-messenger-brazil', messengerFirstConnected: true, messengerLink: 'https://m.me/5273648190', messengerPageId: '5273648190',
    name: 'IM Sports 巴西玩家', teamId: '100002', type: 'messenger', updatedAt: now(),
  },
  {
    ...defaults('messenger', 'channel-messenger-support'), connectionStatus: 'error', createdAt: '2026-11-23T16:40:00.000Z',
    id: 'channel-messenger-support', messengerFirstConnected: true, messengerLink: 'https://m.me/4067583021', messengerPageId: '4067583021',
    name: 'IM Sports 售后支持', teamId: '100003', type: 'messenger', updatedAt: now(),
  },
];
const seedChannels: Channel[] = [
  { ...defaults('web-widget', 'channel-web-widget-main'), browserPushEnabled: true, createdAt: '2026-10-21T10:30:00.000Z', id: 'channel-web-widget-main', installCheckedAt: '2026-10-21T10:12:00.000Z', installStatus: 'success', name: '官网网站小部件', type: 'web-widget', updatedAt: now(), websiteDomain: 'support.example.com', widgetMobileOffsetX: 16, widgetMobileOffsetY: 16 },
  { ...defaults('telegram', 'channel-telegram-payment'), botToken: '123456789:mock_telegram_payment_bot', createdAt: '2026-10-20T15:18:00.000Z', id: 'channel-telegram-payment', name: 'TG 充值渠道', teamId: '100002', telegramBotId: '123456789', type: 'telegram', updatedAt: now() },
  { ...defaults('chat-page', 'channel-chat-page-support'), brandSignature: '在线客户服务', browserPushEnabled: true, chatPageUrl: `/chat/${DEFAULT_TEAM_ID}`, createdAt: '2026-10-19T09:42:00.000Z', id: 'channel-chat-page-support', name: '客户服务聊天页面', type: 'chat-page', updatedAt: now() },
  ...extraSeedChannels,
  ...seedMessengerPages,
];
export const STORAGE_KEY = 'im-support-vben:channels-v4';
const EXTRA_SEED_KEY = 'im-support-vben:channels-extra-seeded-v1';
const MESSENGER_SEED_KEY = 'im-support-vben:messenger-pages-seeded-v1';
const MESSENGER_EXTRA_KEY = 'im-support-vben:messenger-extra-seeded-v1';
const MESSENGER_AVATAR_KEY = 'im-support-vben:messenger-avatars-seeded-v1';

export function normalizeChannel(input: Partial<Channel> & { id: string; name: string; type: ChannelType }): Channel {
  const base = defaults(input.type, input.id);
  const teamId = normalizeTeamId(input.teamId);
  const value = { ...base, createdAt: input.createdAt || now(), updatedAt: input.updatedAt || input.createdAt || now(), ...input, teamId } as Channel;
  if (value.type === 'chat-page') value.chatPageUrl = `/chat/${teamId}`;
  if (value.type === 'messenger') value.connectionStatus = value.connectionStatus || 'connected';
  return value;
}
export function loadChannels(): Channel[] {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value) {
      const channels = (JSON.parse(value) as Channel[]).map((item) => normalizeChannel(item));
      if (!localStorage.getItem(EXTRA_SEED_KEY)) {
        const ids = new Set(channels.map((channel) => channel.id));
        extraSeedChannels.forEach((channel) => {
          if (!ids.has(channel.id)) channels.push(structuredClone(channel));
        });
        localStorage.setItem(EXTRA_SEED_KEY, '1');
      }
      if (!localStorage.getItem(MESSENGER_SEED_KEY)) {
        const ids = new Set(channels.map((channel) => channel.id));
        seedMessengerPages.forEach((channel) => {
          if (!ids.has(channel.id)) channels.push(structuredClone(channel));
        });
        localStorage.setItem(MESSENGER_SEED_KEY, '1');
      }
      if (!localStorage.getItem(MESSENGER_EXTRA_KEY)) {
        /* 新增演示主页：仅补这一条，历史已删除的其他主页不重新插回 */
        const extra = seedMessengerPages.find((page) => page.id === 'channel-messenger-brazil');
        if (extra && !channels.some((channel) => channel.id === extra.id)) channels.push(structuredClone(extra));
        localStorage.setItem(MESSENGER_EXTRA_KEY, '1');
      }
      if (!localStorage.getItem(MESSENGER_AVATAR_KEY)) {
        /* 老数据补头像：只补缺失头像的种子主页，不覆盖用户修改过的名称、状态或删除结果 */
        const avatarById = new Map(seedMessengerPages.map((page) => [page.id, page.messengerAvatar]));
        channels.forEach((channel) => {
          if (channel.type !== 'messenger' || channel.messengerAvatar) return;
          const avatar = avatarById.get(channel.id);
          if (avatar) channel.messengerAvatar = avatar;
        });
        localStorage.setItem(MESSENGER_AVATAR_KEY, '1');
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(channels));
      return channels;
    }
  } catch { /* use mock */ }
  return structuredClone(seedChannels);
}
export function persistChannels(channels: Channel[]) { localStorage.setItem(STORAGE_KEY, JSON.stringify(channels)); }
export const saveChannels = persistChannels;
export function createChannelDraft(type: ChannelType): Channel { const id = `channel-${type}-${Date.now()}`; const channel = normalizeChannel({ id, name: '', type }); if (type === 'chat-page') channel.chatPageUrl = `/chat/${channel.teamId}`; return channel; }
export function formatDate(value: string) { return formatChatTime(value); }
export function countVisibleCharacters(value = '') {
  if (typeof Intl.Segmenter === 'function') return [...new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }).segment(value)].length;
  return [...value].length;
}
export function truncateVisibleCharacters(value: string, limit: number) {
  if (countVisibleCharacters(value) <= limit) return value;
  if (typeof Intl.Segmenter === 'function') return [...new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }).segment(value)].slice(0, limit).map((item) => item.segment).join('');
  return [...value].slice(0, limit).join('');
}
export function parseDomain(value: string): { domain?: string; error?: string } {
  const raw = value.trim();
  if (!raw) return { error: '请输入网站域名' };
  if (/^http:\/\//i.test(raw)) return { error: '仅支持 HTTPS 网站，请勿使用 http://' };
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(raw) && !/^https:\/\//i.test(raw)) return { error: '仅支持 HTTPS 根地址' };
  let parsed: URL;
  try { parsed = new URL(/^https:\/\//i.test(raw) ? raw : `https://${raw}`); }
  catch { return { error: '请输入有效域名' }; }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return { error: '仅支持 HTTPS 根地址，不可包含端口、账号、路径、参数或片段' };
  }
  const domain = parsed.hostname.replace(/\.$/, '').toLowerCase();
  if (domain.length > 253) return { error: '域名不能超过 253 个字符' };
  if (/[/?#:@\s]/.test(domain) || /^\d{1,3}(\.\d{1,3}){3}$/.test(domain) || domain.includes('*') || domain.startsWith('[')) return { error: '请输入有效域名，不支持 IP 或通配符' };
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some((label) => !label || label.length > 63 || !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label))) return { error: '请输入有效域名' };
  return { domain };
}
export function domainsEquivalent(left: string, right: string) {
  const normalized = (value: string) => value.toLowerCase().replace(/^www\./, '');
  return normalized(left) === normalized(right);
}
export function foregroundForTheme(hex: string) {
  const value = hex.replace('#', ''); if (!/^[0-9a-f]{6}$/i.test(value)) return '#ffffff';
  const channels = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16) / 255)
    .map((channel) => channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = (channels[0] ?? 0) * 0.2126 + (channels[1] ?? 0) * 0.7152 + (channels[2] ?? 0) * 0.0722;
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.05;
  return whiteContrast >= darkContrast ? '#ffffff' : '#0c0d0e';
}
