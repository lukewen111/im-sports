import type { ChannelType } from '../channels/channel-data';
import type { InterfaceLocale } from './interface-locale';
import type { MemberFirstResponse } from './monitoring-metrics';

import { ref, watch } from 'vue';

import { defineStore } from 'pinia';

import { useChannelStore } from '../channels/channel-store';
import {
  isMessengerWindowExpired, messengerConnectionBrokenText, messengerRecallConnectionText, messengerRecallExpiredText, messengerReplyExpiredText,
} from '../channels/messenger-rules';
import { DEFAULT_TEAM_ID } from '../team/team-constants';
import { useTeamStore } from '../team/team-store';
import { presetTranslations, seedCustomers, seedSessions } from './demo-seed';
import { LINE_SERVICE_SEED_KEY, lineSeedCustomers, lineSeedSessions } from './line-conversation-seed';
import { normalizeInterfaceLocale } from './interface-locale';
import { recordMonitoringAssignment, recordMonitoringMessage, replayMonitoringRecords } from './monitoring-metrics';
import { corpusTranslation } from './translation-corpus';

export type SessionStatus = 'active' | 'ended' | 'pending';
export type MessageRole = 'agent' | 'ai' | 'customer' | 'system';
export type MessageKind = 'attachment' | 'audio' | 'emoji' | 'image' | 'location' | 'sticker' | 'system' | 'text' | 'unsupported' | 'video';
export type MessageStatus = 'failed' | 'sending' | 'sent';
export type SystemEventType = 'assigned' | 'blacklisted' | 'ended' | 'native' | 'pending' | 'session-start' | 'unblacklisted';

export interface DemoTranslation {
  /** true 表示译文来自客服话术语料，false 表示命中预置词条；UI 据此保留翻译状态。 */
  generated?: boolean;
  sourceLanguage: string;
  targetLanguage: string;
  text: string;
  translatedAt: string;
}

export interface DemoAttachment {
  /** 媒体类型：图片、视频或音频 */
  kind?: 'audio' | 'image' | 'video';
  /** 视频封面，仅视频消息使用 */
  coverUrl?: string;
  /** 视频时长（秒），仅视频消息使用 */
  durationSec?: number;
  height?: number;
  name: string;
  size?: number;
  /** 消息摘要用的一句话描述，视频消息必填 */
  summary?: string;
  type: string;
  url?: string;
  width?: number;
}

export interface DemoLocation {
  address: string;
  latitude: number;
  longitude: number;
  title: string;
}

export type SessionEndKind = 'blacklist' | 'manual' | 'other' | 'timeout';

export interface DemoMessage {
  attachment?: DemoAttachment;
  /** 欢迎语、结束语及其他自动消息气泡：按气泡展示（已结束可翻译），不触发/停止等待计时与首响 */
  autoMessage?: boolean;
  content: string;
  endedAt?: string;
  endedByKind?: SessionEndKind;
  endedByName?: string;
  endedTimeoutLabel?: string;
  eventType?: SystemEventType;
  /** false 表示缺秒历史消息，展示时保留 HH:mm 原精度 */
  hasSeconds?: boolean;
  id: string;
  kind?: MessageKind;
  location?: DemoLocation;
  originalLanguage?: string;
  /** 客户撤回后仅保留占位，不保留原内容 */
  recalled?: boolean;
  role: MessageRole;
  senderId?: string;
  senderName?: string;
  sentAt: string;
  status?: MessageStatus;
  success: boolean;
  /** 按目标语言保存的多份译文缓存；缓存存在不等于自动展示。 */
  translations?: Record<string, DemoTranslation>;
  /** 触发过该消息翻译的成员，只有本人在列表里时才展示译文。 */
  translatedBy?: string[];
}

export interface DemoAccessInfo {
  browser: string;
  device: string;
  durationSeconds: number;
  ip: string;
  os: string;
  referrer: string;
}

export interface DemoCustomer {
  accessInfo?: DemoAccessInfo;
  avatar?: string;
  device?: string;
  email: string;
  firstVisitAt?: string;
  id: string;
  language?: string;
  lastActive: string;
  lastVisitAt?: string;
  lineUserId?: string;
  name: string;
  phone: string;
  region?: string;
  remark: string;
  sourceChannelId?: string;
  sourceChannelType?: ChannelType;
  visitCount?: number;
}

export interface DemoSession {
  accessInfo?: DemoAccessInfo;
  /** 最近一次成功分配或接管时刻 */
  assignedAt?: string;
  assigneeId?: string;
  assigneeKind?: 'ai' | 'human';
  channelId: string;
  channelType?: ChannelType;
  createdAt: string;
  customerId: string;
  endedAt?: string;
  endedByKind?: SessionEndKind;
  endedByName?: string;
  endedReason?: string;
  endedTimeoutLabel?: string;
  everAssigned?: boolean;
  firstResponseAt?: string;
  id: string;
  messages: DemoMessage[];
  memberFirstResponses?: Record<string, MemberFirstResponse>;
  originChannelId?: string;
  participants: string[];
  queueEnteredAt?: string;
  /** 按查看账号独立记录的已读截止时刻（ISO） */
  readAtByAccount?: Record<string, string>;
  startedAt?: string;
  startUrl?: string;
  status: SessionStatus;
  teamId: string;
  unread: number;
  /** 存量会话缺少个人已读记录时的未读统计下限（PRD 3.2.4 上线生效时刻） */
  unreadFloorByAccount?: Record<string, string>;
  /** 仅用于前端 Demo 演示 99+ 未读红标，打开会话后立即清零 */
  unreadSeedExtraByAccount?: Record<string, number>;
  /** 接待中等待当前接待人回复的起算时刻（ISO） */
  waitingReplySince?: string;
}

export type AutoMessageKey = 'assign' | 'close' | 'closing' | 'timeout' | 'welcome';

export interface AutoMessageLine {
  content: string;
  id: string;
  language: string;
}

export type AutoMessageSettings = Record<AutoMessageKey, AutoMessageLine[]>;

export interface ReceptionSettings {
  // 租户级会话时限
  firstResponseMinutes: number;
  inactiveCloseMinutes: number;
  // 回复超时预警阈值（分钟），仅用于界面配置展示，不参与任何业务计算
  alertRedMinutes: number;
  alertOrangeMinutes: number;
  alertYellowMinutes: number;
  alertBlueMinutes: number;
  // 兼容旧视图的租户级占位字段；成员级通知/翻译请使用 memberNotificationFor / memberTranslationFor
  browserNotification: boolean;
  receiveTranslation: boolean;
  sendTranslation: boolean;
  sound: boolean;
  titleBlink: boolean;
  visitorLanguage: string;
  workLanguage: string;
}

export interface MemberNotificationSettings {
  browserNotification: boolean;
  sound: boolean;
  titleBlink: boolean;
}

export interface NotificationTrigger {
  at: string;
  count: number;
  customerName: string;
  messageId: string;
  sessionId: string;
}

export interface MemberTranslationSettings {
  /** 接收消息译文展示方式：仅译文，或原文与译文双语对照。 */
  displayMode: 'bilingual' | 'translation-only';
  receiveTranslation: boolean;
  sendTranslation: boolean;
  visitorLanguage: string;
  workLanguage: string;
}

/** 演示环境预设登录密码，仅用于前端 Mock 校验，不连接真实登录服务。 */
export const DEMO_LOGIN_PASSWORD = 'ChatScale2026';

export interface PersonalSettings {
  accepting: boolean;
  avatar?: string;
  locale: InterfaceLocale;
  nickname: string;
  /** 仅演示环境使用，保存当前账号的 Mock 登录密码。 */
  password?: string;
  timezone: string;
}

export interface RecallResult {
  code?: 'channel-deleted' | 'member-unavailable' | 'unfinished-session';
  error?: string;
  session?: DemoSession;
}

export interface TakeoverCheck {
  allowed: boolean;
  reason?: string;
  session?: DemoSession;
}

export interface TranslationResult {
  error?: string;
  translation?: DemoTranslation;
}

export interface NotificationState extends MemberNotificationSettings {
  lastTrigger?: NotificationTrigger;
}

// v17 升级：新增客户黑名单（按渠道实例+客户）、个人会话静音与渠道 AI 成员优先接待演示状态。
const KEY = 'im-support-vben:service-demo-v17';
const LANGUAGES = ['简体中文', '繁体中文', '英语', '越南语', '泰语', '高棉语', '缅甸语', '老挝语', '西班牙语'];
const seedAutoMessages = (): AutoMessageSettings => ({
  assign: [{ content: 'Your session has been assigned to a customer service representative who will assist you shortly.', id: 'auto-assign-1', language: '英语' }],
  close: [{ content: 'Your session has been closed. Thank you for contacting us!', id: 'auto-close-1', language: '英语' }],
  closing: [{ content: "Thank you for your inquiry. We hope we've been helpful. Have a great day!", id: 'auto-closing-1', language: '英语' }],
  timeout: [{ content: 'Your session has been automatically closed due to inactivity. If you need further assistance, please start a new session.', id: 'auto-timeout-1', language: '英语' }],
  welcome: [{ content: 'Hello, I am your dedicated customer service representative. How can I assist you today?', id: 'auto-welcome-1', language: '英语' }],
});

const nowIso = () => new Date().toISOString();
const clone = <T>(value: T): T => structuredClone(value);
let eventSeed = 0;
const uid = (prefix: string) => `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${(eventSeed += 1)}`}`;

const systemEvent = (type: SystemEventType, sentAt: string, content: string, extra: Partial<DemoMessage> = {}): DemoMessage => ({
  content, eventType: type, id: uid('event'), kind: 'system', role: 'system', sentAt, success: true, ...extra,
});


const normalizeLanguage = (value?: string) => {
  const language = value?.trim() || '';
  if (['en', 'en-US', 'English', '英语'].includes(language)) return '英语';
  if (['zh', 'zh-CN', '简体中文'].includes(language)) return '简体中文';
  return language;
};

interface PersistedState {
  autoMessages: AutoMessageSettings;
  blacklistedKeys: string[];
  customers: DemoCustomer[];
  memberNotifications: Record<string, MemberNotificationSettings>;
  memberTranslations: Record<string, MemberTranslationSettings>;
  mutedSessionsByAccount: Record<string, string[]>;
  personal: Record<string, PersonalSettings>;
  reception: ReceptionSettings;
  runtimeNotifications: Record<string, NotificationTrigger>;
  sessions: DemoSession[];
}

function loadState(): Partial<PersistedState> {
  try {
    // Preserve older snapshots; monitoring must never clear existing local data.
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Partial<PersistedState>;
  } catch {
    // 回退到内置种子数据。
  }
  return {};
}

/**
 * 聊天页顶栏按「最近活跃 < 10 分钟」判定在线。种子只写死三位固定客户，
 * 每次加载把他们的活跃时间刷新到 10 分钟窗口内，保证刷新后在线/离线组合稳定，不使用随机数。
 */
const ONLINE_PRESENCE_MINUTES: Record<string, number> = {
  'customer-10001': 3,
  'customer-10002': 5,
  'customer-10006': 8,
};
const applyPresence = (list: DemoCustomer[]): DemoCustomer[] => list.map((customer) => {
  const minutesAgo = ONLINE_PRESENCE_MINUTES[customer.id];
  return minutesAgo === undefined
    ? customer
    : { ...customer, lastActive: new Date(Date.now() - minutesAgo * 60_000).toISOString() };
});

export const useDemoServiceStore = defineStore('demo-service', () => {
  const team = useTeamStore();
  const channels = useChannelStore();
  const saved = loadState();
  const customers = ref<DemoCustomer[]>(applyPresence(Array.isArray(saved.customers) && saved.customers.length > 0 ? saved.customers : clone(seedCustomers)));
  const scriptedSessions = seedSessions();
  const sessions = ref<DemoSession[]>(Array.isArray(saved.sessions) && saved.sessions.length > 0 ? saved.sessions : scriptedSessions);
  // LINE 会话单独补齐，避免升级服务端种子 key 清空已有演示数据
  const lineSessions = lineSeedSessions();
  if (!lineSessions.every((session) => sessions.value.some((item) => item.id === session.id))) {
    const customerIds = new Set(customers.value.map((customer) => customer.id));
    lineSeedCustomers.forEach((customer) => {
      if (!customerIds.has(customer.id)) customers.value.push(clone(customer));
    });
    const sessionIds = new Set(sessions.value.map((session) => session.id));
    lineSessions.forEach((session) => {
      if (sessionIds.has(session.id)) return;
      sessions.value.push(clone(session));
    });
    localStorage.setItem(LINE_SERVICE_SEED_KEY, '1');
  }
  // 默认值打底再合并已存配置，保证后续新增字段对历史数据也有默认值
  // 只为能匹配原始脚本的本地种子恢复模拟初始接待人，保留用户后续的转接记录。
  const scripts = new Map([...scriptedSessions, ...lineSessions].map(s => [s.id, s]));
  for (const session of sessions.value) {
    if (session.memberFirstResponses) continue;
    const script = scripts.get(session.id);
    const original = script && script.messages.every((m, i) => session.messages[i]?.id === m.id);
    const memberId = original && (script.messages.find(m => m.role === 'agent' || m.role === 'ai')?.senderId || script.assigneeId);
    session.memberFirstResponses = replayMonitoringRecords(session, memberId
      ? { assignedAt: session.createdAt, memberId } : undefined);
  }
  const reception = ref<ReceptionSettings>({
    alertBlueMinutes: 5, alertOrangeMinutes: 15, alertRedMinutes: 20, alertYellowMinutes: 10,
    browserNotification: false, firstResponseMinutes: 2, inactiveCloseMinutes: 10, receiveTranslation: false,
    sendTranslation: false, sound: true, titleBlink: true, visitorLanguage: '英语', workLanguage: '简体中文',
    ...saved.reception,
  });
  const autoMessages = ref<AutoMessageSettings>({ ...seedAutoMessages(), ...saved.autoMessages });
  const personal = ref<Record<string, PersonalSettings>>(saved.personal || {});
  const memberNotifications = ref<Record<string, MemberNotificationSettings>>(saved.memberNotifications || {});
  const memberTranslations = ref<Record<string, MemberTranslationSettings>>(saved.memberTranslations || {});
  const runtimeNotifications = ref<Record<string, NotificationTrigger>>(saved.runtimeNotifications || {});

  const blacklistKey = (channelId: string, customerId: string) => `${channelId}::${customerId}`;
  const defaultBlacklisted = (): string[] => {
    const sample = sessions.value.find((s) => s.id === 'session-20261104007');
    if (!sample) return [];
    const endEvt = [...sample.messages].reverse().find((m) => m.eventType === 'ended');
    if (endEvt) {
      endEvt.eventType = 'blacklisted';
      endEvt.content = '客户被 卢森堡 拉黑';
      endEvt.endedByKind = 'blacklist';
      endEvt.endedByName = '卢森堡';
    }
    sample.endedReason = '客户被拉黑';
    sample.endedByKind = 'blacklist';
    sample.endedByName = '卢森堡';
    return [blacklistKey(sample.channelId, sample.customerId)];
  };
  const blacklistedKeys = ref<string[]>(
    Array.isArray(saved.blacklistedKeys) ? saved.blacklistedKeys : defaultBlacklisted(),
  );
  const mutedSessionsByAccount = ref<Record<string, string[]>>(
    saved.mutedSessionsByAccount ?? { 'member-owner': ['session-20261104001'] },
  );

  let lastSerialized = '';
  watch([customers, sessions, reception, personal, memberNotifications, memberTranslations, runtimeNotifications, autoMessages, blacklistedKeys, mutedSessionsByAccount], () => {
    const serialized = JSON.stringify({
      autoMessages: autoMessages.value, blacklistedKeys: blacklistedKeys.value, customers: customers.value, sessions: sessions.value, reception: reception.value, personal: personal.value,
      memberNotifications: memberNotifications.value, memberTranslations: memberTranslations.value, mutedSessionsByAccount: mutedSessionsByAccount.value, runtimeNotifications: runtimeNotifications.value,
    });
    if (serialized === lastSerialized) return;
    lastSerialized = serialized;
    localStorage.setItem(KEY, serialized);
  }, { deep: true });

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key !== KEY || !event.newValue || event.newValue === lastSerialized) return;
      try {
        const next = JSON.parse(event.newValue) as Partial<PersistedState>;
        lastSerialized = event.newValue;
        if (Array.isArray(next.customers)) customers.value = next.customers;
        if (Array.isArray(next.sessions)) sessions.value = next.sessions;
        if (Array.isArray(next.blacklistedKeys)) blacklistedKeys.value = next.blacklistedKeys;
        if (next.mutedSessionsByAccount) mutedSessionsByAccount.value = next.mutedSessionsByAccount;
        if (next.runtimeNotifications) runtimeNotifications.value = next.runtimeNotifications;
      } catch {
        // 忽略非法跨标签快照
      }
    });
  }

  const isBlacklisted = (channelId?: string, customerId?: string) => Boolean(channelId && customerId && blacklistedKeys.value.includes(blacklistKey(channelId, customerId)));
  const isSessionMuted = (sessionId?: string, accountId?: string) => Boolean(sessionId && accountId && mutedSessionsByAccount.value[accountId]?.includes(sessionId));

  function clearMuteForSession(sessionId: string) {
    const next: Record<string, string[]> = {};
    for (const [accountId, list] of Object.entries(mutedSessionsByAccount.value)) {
      const filtered = list.filter((id) => id !== sessionId);
      if (filtered.length) next[accountId] = filtered;
    }
    mutedSessionsByAccount.value = next;
  }

  function toggleSessionMute(sessionId: string, accountId: string): { error?: string; muted: boolean } {
    const session = sessionById(sessionId);
    if (!session || session.status === 'ended') return { error: '已结束会话不可设置静音。', muted: false };
    if (isBlacklisted(session.channelId, session.customerId)) return { error: '已拉黑客户的会话不可设置静音。', muted: false };
    const list = mutedSessionsByAccount.value[accountId] || [];
    if (list.includes(sessionId)) {
      mutedSessionsByAccount.value = { ...mutedSessionsByAccount.value, [accountId]: list.filter((id) => id !== sessionId) };
      return { muted: false };
    }
    mutedSessionsByAccount.value = { ...mutedSessionsByAccount.value, [accountId]: [...list, sessionId] };
    return { muted: true };
  }

  /** PRD 3.1.2：拉黑客户（按渠道实例 + 客户身份生效，自动结束进行中/待分配会话并按归属写系统消息） */
  function blacklistCustomer(sessionId: string, operatorId: string, operatorName?: string): { changed: boolean; endedSessionId?: string; error?: string } {
    const source = sessionById(sessionId);
    if (!source) return { changed: false, error: '会话不存在。' };
    const key = blacklistKey(source.channelId, source.customerId);
    if (blacklistedKeys.value.includes(key)) return { changed: false };
    const actor = operatorName || team.memberById(operatorId)?.name || '管理员';
    const at = nowIso();
    blacklistedKeys.value = [...blacklistedKeys.value, key];

    const openSessions = sessions.value.filter(
      (item) => item.channelId === source.channelId && item.customerId === source.customerId && item.status !== 'ended',
    );
    if (openSessions.length > 0) {
      openSessions.forEach((openSession) => {
        openSession.status = 'ended';
        openSession.endedAt = at;
        openSession.endedReason = '客户被拉黑';
        openSession.endedByKind = 'blacklist';
        openSession.endedByName = actor;
        openSession.queueEnteredAt = undefined;
        openSession.waitingReplySince = undefined;
        openSession.unread = 0;
        clearMuteForSession(openSession.id);
        pushEvent(openSession, 'blacklisted', `客户被 ${actor} 拉黑`, at, { endedAt: at, endedByKind: 'blacklist', endedByName: actor });
      });
      return { changed: true, endedSessionId: openSessions[0]!.id };
    }

    pushEvent(source, 'blacklisted', `客户被 ${actor} 拉黑`, at, { endedByName: actor });
    return { changed: true };
  }

  /** PRD 3.1.2 & 3.1.4：移出黑名单（直接生效，仅在发起操作的会话记录一条移出系统消息） */
  function unblacklistCustomer(sessionId: string, operatorId: string, operatorName?: string): { changed: boolean; error?: string } {
    const source = sessionById(sessionId);
    if (!source) return { changed: false, error: '会话不存在。' };
    const key = blacklistKey(source.channelId, source.customerId);
    if (!blacklistedKeys.value.includes(key)) return { changed: false };
    const actor = operatorName || team.memberById(operatorId)?.name || '管理员';
    const at = nowIso();
    blacklistedKeys.value = blacklistedKeys.value.filter((item) => item !== key);
    pushEvent(source, 'unblacklisted', `客户被 ${actor} 移出黑名单`, at, { endedByName: actor });
    return { changed: true };
  }

  const customerById = (id?: string) => customers.value.find((item) => item.id === id);
  const sessionById = (id?: string) => sessions.value.find((item) => item.id === id);
  const channelById = (id?: string) => channels.channels.find((item) => item.id === id);
  const sessionChannel = (session: DemoSession) => channelById(session.channelId)
    || channels.deletedChannelSnapshots.find((item) => item.id === session.channelId);
  const sessionChannelType = (session?: DemoSession) => session
    ? session.channelType || channelById(session.channelId)?.type
      || channels.deletedChannelSnapshots.find((item) => item.id === session.channelId)?.type
    : undefined;
  const isSystemEvent = (message: DemoMessage) => message.role === 'system' || message.kind === 'system';
  const isCustomerBusinessMessage = (message: DemoMessage) => message.role === 'customer'
    && message.success === true
    && (!message.status || message.status === 'sent')
    && !isSystemEvent(message)
    && !message.recalled
    && message.kind !== 'unsupported';
  const isAssigneeBusinessReply = (message: DemoMessage, assigneeId?: string) => (message.role === 'agent' || message.role === 'ai')
    && !message.autoMessage
    && message.success === true
    && (!message.status || message.status === 'sent')
    && !isSystemEvent(message)
    && (!assigneeId || message.senderId === assigneeId);

  /** 按 PRD 3.2.2 推导或读取当前会话的等待起算时刻（待分配为入队时刻，接待中为等待当前接待人回复起算时刻） */
  function waitingSinceFor(session: DemoSession): string | undefined {
    if (session.status === 'ended') return undefined;
    if (session.status === 'pending') return session.queueEnteredAt || session.createdAt;
    if (session.waitingReplySince) return session.waitingReplySince;
    const chronological = session.messages
      .filter((message) => isCustomerBusinessMessage(message) || isAssigneeBusinessReply(message, session.assigneeId))
      .toSorted((left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt));
    const latest = chronological.at(-1);
    if (!latest || !isCustomerBusinessMessage(latest)) return undefined;
    const latestMs = Date.parse(latest.sentAt);
    const assignedMs = session.assignedAt ? Date.parse(session.assignedAt) : Number.NaN;
    if (Number.isFinite(assignedMs) && assignedMs > latestMs) return session.assignedAt;
    return latest.sentAt;
  }

  /** 按 PRD 3.2.3 & 3.2.4 计算指定账号在该会话的个人未读消息条数（去重、跨分组独立、互不影响） */
  function unreadCountFor(session: DemoSession, accountId: string): number {
    if (!accountId || session.status === 'ended') return 0;
    const readAt = session.readAtByAccount?.[accountId];
    const floorAt = session.unreadFloorByAccount?.[accountId];
    const readMs = readAt ? Date.parse(readAt) : Number.NaN;
    const floorMs = floorAt ? Date.parse(floorAt) : Number.NaN;
    let cutoff = Number.NEGATIVE_INFINITY;
    if (Number.isFinite(readMs)) cutoff = Math.max(cutoff, readMs);
    if (Number.isFinite(floorMs)) cutoff = Math.max(cutoff, floorMs);
    const seen = new Set<string>();
    let count = 0;
    for (const message of session.messages) {
      if (!isCustomerBusinessMessage(message) || seen.has(message.id)) continue;
      seen.add(message.id);
      const sentMs = Date.parse(message.sentAt);
      if (Number.isFinite(sentMs) && sentMs > cutoff) count += 1;
    }
    const extra = session.unreadSeedExtraByAccount?.[accountId] || 0;
    return count + extra;
  }

  const lastMessage = (session: DemoSession) => [...session.messages].reverse().find((message) => message.success && !isSystemEvent(message));
  const customerSessions = (customerId: string) => sessions.value
    .filter((session) => session.customerId === customerId)
    .sort((left, right) => +new Date(right.endedAt || right.createdAt) - +new Date(left.endedAt || left.createdAt));
  const recentSessions = (customerId: string, excludeId?: string, limit = 3) => customerSessions(customerId)
    .filter((session) => session.id !== excludeId)
    .sort((left, right) => +new Date(lastMessage(right)?.sentAt || right.createdAt) - +new Date(lastMessage(left)?.sentAt || left.createdAt))
    .slice(0, limit);

  const defaultNotification = (): MemberNotificationSettings => ({ browserNotification: false, sound: true, titleBlink: true });
  const defaultTranslation = (): MemberTranslationSettings => ({
    displayMode: 'translation-only', receiveTranslation: false, sendTranslation: false, visitorLanguage: '英语', workLanguage: '简体中文',
  });
  const memberNotificationFor = (memberId: string): MemberNotificationSettings => ({ ...defaultNotification(), ...memberNotifications.value[memberId] });
  const memberTranslationFor = (memberId: string): MemberTranslationSettings => ({ ...defaultTranslation(), ...memberTranslations.value[memberId] });
  const settingsFor = (memberId: string): PersonalSettings => ({
    accepting: Boolean(team.memberById(memberId)?.online), nickname: team.memberById(memberId)?.name || '',
    timezone: team.memberById(memberId)?.timezone || 'UTC+08:00',
    ...personal.value[memberId],
    locale: normalizeInterfaceLocale(personal.value[memberId]?.locale),
    password: personal.value[memberId]?.password || DEMO_LOGIN_PASSWORD,
  });

  const visitSummary = (customerId: string) => {
    const customer = customerById(customerId);
    if (!customer) return undefined;
    const sourceChannel = channelById(customer.sourceChannelId);
    const source = sourceChannel || channels.deletedChannelSnapshots.find((item) => item.id === customer.sourceChannelId);
    return {
      accessInfo: customer.accessInfo, device: customer.device || customer.accessInfo?.device, firstVisitAt: customer.firstVisitAt || customer.lastActive,
      lastActive: customer.lastActive, lastVisitAt: customer.lastVisitAt || customer.lastActive, region: customer.region,
      sourceChannelId: customer.sourceChannelId, sourceChannelName: source?.name, sourceChannelType: customer.sourceChannelType || source?.type,
      visitCount: customer.visitCount || 1,
    };
  };

  const sessionInfo = (sessionId: string) => {
    const session = sessionById(sessionId);
    if (!session) return undefined;
    const channel = channelById(session.channelId);
    const snapshot = channels.deletedChannelSnapshots.find((item) => item.id === session.channelId);
    return {
      accessInfo: session.accessInfo, assigneeId: session.assigneeId, assigneeName: team.memberById(session.assigneeId)?.name,
      channelEnabled: channel?.enabled ?? false, channelId: session.channelId, channelName: channel?.name || snapshot?.name,
      channelType: sessionChannelType(session), endedAt: session.endedAt, endedReason: session.endedReason, originChannelId: session.originChannelId,
      queueEnteredAt: session.queueEnteredAt, startedAt: session.startedAt || session.createdAt, startUrl: session.startUrl, status: session.status,
    };
  };

  function pushEvent(session: DemoSession, type: SystemEventType, content: string, sentAt = nowIso(), extra: Partial<DemoMessage> = {}) {
    const message = systemEvent(type, sentAt, content, extra);
    session.messages.push(message);
    return message;
  }

  function setPending(id: string) {
    const session = sessionById(id);
    if (!session) return '会话不存在。';
    if (session.status === 'ended') return '会话已结束，不能进入待分配。';
    const alreadyPending = session.status === 'pending' && !session.assigneeId;
    session.assigneeId = undefined;
    session.assigneeKind = undefined;
    session.status = 'pending';
    session.waitingReplySince = undefined;
    session.assignedAt = undefined;
    if (!alreadyPending) {
      session.queueEnteredAt = nowIso();
      pushEvent(session, 'pending', '进入待分配');
    }
    return undefined;
  }
  function assignSession(session: DemoSession, memberId: string): string | undefined {
    if (session.status === 'ended') return '会话已结束，不能分配。';
    const member = team.memberById(memberId);
    if (!member) return '成员不存在。';
    if (member.kind === 'human' ? !member.enabled : member.enabled === false) return '该成员已停用，不可接待此会话。';
    if (!member.online) return '该成员当前离线，不可接待此会话。';
    if (member.kind === 'human' && !member.teamIds.includes(session.teamId)) return '该成员当前不可接待此会话。';
    if (session.assigneeId === memberId) return '该会话已由该成员接待。';
    const wasAssigned = session.everAssigned === true;
    const assignedAt = nowIso();
    const lastBiz = session.messages
      .filter((message) => isCustomerBusinessMessage(message) || isAssigneeBusinessReply(message))
      .toSorted((left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt))
      .at(-1);
    recordMonitoringAssignment(session, memberId, assignedAt);
    session.assigneeId = memberId;
    session.assigneeKind = member.kind;
    session.status = 'active';
    session.queueEnteredAt = undefined;
    session.assignedAt = assignedAt;
    session.waitingReplySince = lastBiz && isCustomerBusinessMessage(lastBiz) ? assignedAt : undefined;
    session.participants = [...new Set([...session.participants, memberId])];
    session.everAssigned = true;
    if (wasAssigned) pushEvent(session, 'assigned', `已分配给 ${member.name}`, assignedAt, { senderId: member.id, senderName: member.name });
    return undefined;
  }

  function assign(id: string, memberId: string) {
    const session = sessionById(id);
    if (!session) return '会话不存在。';
    return assignSession(session, memberId);
  }

  function availableAiForTeam(teamId: string) {
    return team.aiMembers.find((member) => member.enabled !== false && member.online && !member.exception && member.teamIds.includes(teamId));
  }

  function autoAssign(session: DemoSession) {
    if (isBlacklisted(session.channelId, session.customerId)) return '客户已被拉黑。';
    const channel = channelById(session.channelId);
    const aiPriority = channel ? channel.aiPriorityReception !== false : true;
    if (aiPriority) {
      const ai = availableAiForTeam(session.teamId);
      if (ai) return assignSession(session, ai.id);
    }
    const humans = team.humans
      .filter((member) => member.enabled && member.online && member.teamIds.includes(session.teamId))
      .sort((left, right) => sessions.value.filter((item) => item.status === 'active' && item.assigneeId === left.id).length
        - sessions.value.filter((item) => item.status === 'active' && item.assigneeId === right.id).length);
    const candidate = humans[0];
    return candidate ? assignSession(session, candidate.id) : '当前没有可接待的成员。';
  }

  /**
   * PRD 3.3.3：渠道开启 AI 优先接待或团队变为有可用 AI 时，
   * 仅对本场从未由 AI 或人工接待过、仍在待分配、未拉黑的首次排队会话按等待时长从长到短重新分配。
   */
  function reassignEligiblePendingSessions(scope: { channelId?: string; teamId?: string }): string[] {
    const eligible = sessions.value
      .filter((session) => {
        if (session.status !== 'pending' || session.everAssigned || session.assigneeId) return false;
        if (isBlacklisted(session.channelId, session.customerId)) return false;
        if (scope.channelId && session.channelId !== scope.channelId) return false;
        if (scope.teamId && session.teamId !== scope.teamId) return false;
        const channel = channelById(session.channelId);
        if (channel && channel.aiPriorityReception === false) return false;
        return Boolean(availableAiForTeam(session.teamId));
      })
      .toSorted((left, right) => {
        const leftMs = Date.parse(left.queueEnteredAt || left.createdAt);
        const rightMs = Date.parse(right.queueEnteredAt || right.createdAt);
        return leftMs - rightMs;
      });
    const assignedIds: string[] = [];
    for (const session of eligible) {
      // 分配前再次校验会话状态（AT-35）
      if (session.status !== 'pending' || session.everAssigned || isBlacklisted(session.channelId, session.customerId)) continue;
      const err = autoAssign(session);
      if (!err) assignedIds.push(session.id);
    }
    return assignedIds;
  }

  watch(
    () => channels.channels.map((item) => `${item.id}:${item.aiPriorityReception !== false ? '1' : '0'}`),
    (nextList, prevList) => {
      if (!prevList) return;
      const prevMap = new Map(prevList.map((entry) => entry.split(':') as [string, string]));
      for (const entry of nextList) {
        const [channelId, flag] = entry.split(':') as [string, string];
        if (flag === '1' && prevMap.get(channelId) === '0') {
          reassignEligiblePendingSessions({ channelId });
        }
      }
    },
  );

  watch(
    () => team.teams.map((t) => `${t.id}:${availableAiForTeam(t.id) ? '1' : '0'}`),
    (nextList, prevList) => {
      if (!prevList) return;
      const prevMap = new Map(prevList.map((entry) => entry.split(':') as [string, string]));
      for (const entry of nextList) {
        const [teamId, flag] = entry.split(':') as [string, string];
        if (flag === '1' && prevMap.get(teamId) === '0') {
          reassignEligiblePendingSessions({ teamId });
        }
      }
    },
  );

  function takeoverCheck(id: string, memberId: string): TakeoverCheck {
    const session = sessionById(id);
    if (!session) return { allowed: false, reason: '会话不存在。' };
    if (session.status === 'ended') return { allowed: false, reason: '已结束会话不可接管。' };
    const member = team.memberById(memberId);
    if (!member || member.kind !== 'human') return { allowed: false, reason: '仅人类成员可接管会话。' };
    if (!member.enabled) return { allowed: false, reason: '该成员已停用，不能接管会话。' };
    if (!member.online) return { allowed: false, reason: '该成员当前离线，不能接管会话。' };
    if (session.assigneeId === memberId) return { allowed: false, reason: '你正在接待该会话，无需接管。' };
    if (!channelById(session.channelId)) {
      const snapshot = channels.deletedChannelSnapshots.find((item) => item.id === session.channelId);
      if (snapshot) return { allowed: false, reason: `渠道「${snapshot.name}」已删除，不能接管该会话。` };
    }
    return { allowed: true, session };
  }

  function takeover(id: string, memberId: string) {
    const check = takeoverCheck(id, memberId);
    if (!check.allowed || !check.session) return check.reason;
    const member = team.memberById(memberId)!;
    const session = check.session;
    const wasAssigned = session.everAssigned === true;
    const assignedAt = nowIso();
    const lastBiz = session.messages
      .filter((message) => isCustomerBusinessMessage(message) || isAssigneeBusinessReply(message))
      .toSorted((left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt))
      .at(-1);
    recordMonitoringAssignment(session, memberId, assignedAt);
    session.assigneeId = memberId;
    session.assigneeKind = 'human';
    session.status = 'active';
    session.queueEnteredAt = undefined;
    session.assignedAt = assignedAt;
    session.waitingReplySince = lastBiz && isCustomerBusinessMessage(lastBiz) ? assignedAt : undefined;
    session.participants = [...new Set([...session.participants, memberId])];
    session.everAssigned = true;
    // 首次接管等同首次分配，不写“已分配给”事件；从其他成员手里接管时才记录一条。
    if (wasAssigned) pushEvent(session, 'assigned', `已分配给 ${member.name}`, assignedAt, { senderId: member.id, senderName: member.name });
    return undefined;
  }

  function end(
    id: string,
    reasonOrOptions: string | { kind?: SessionEndKind; operatorId?: string; operatorName?: string; reason?: string; timeoutLabel?: string } = '人工结束',
  ) {
    const session = sessionById(id);
    if (!session) return '会话不存在。';
    if (session.status === 'ended') return '会话已结束。';
    const endedAt = nowIso();
    const opts = typeof reasonOrOptions === 'string' ? { reason: reasonOrOptions } : reasonOrOptions;
    const kind: SessionEndKind = opts.kind
      || (opts.reason === '渠道已删除' ? 'other' : opts.reason?.includes('超时') ? 'timeout' : 'manual');
    const operatorName = opts.operatorName || (opts.operatorId ? team.memberById(opts.operatorId)?.name : undefined);
    const timeoutLabel = opts.timeoutLabel || (kind === 'timeout' ? `${reception.value.inactiveCloseMinutes}分钟` : undefined);
    session.status = 'ended';
    session.endedAt = endedAt;
    session.endedReason = opts.reason || (kind === 'timeout' ? '客户超时未回复' : '人工结束');
    session.endedByKind = kind;
    session.endedByName = kind === 'manual' ? operatorName : undefined;
    session.endedTimeoutLabel = kind === 'timeout' ? timeoutLabel : undefined;
    session.queueEnteredAt = undefined;
    session.waitingReplySince = undefined;
    session.unread = 0;
    clearMuteForSession(session.id);
    pushEvent(session, 'ended', '会话结束', endedAt, {
      endedAt,
      endedByKind: kind,
      endedByName: session.endedByName,
      endedTimeoutLabel: session.endedTimeoutLabel,
    });
    return undefined;
  }

  /** 渠道删除时批量结束其下所有未结束会话：写入结束原因与时间，历史展示沿用渠道快照名称。 */
  function endSessionsByChannel(channelId: string, reason = '渠道已删除') {
    const affected = sessions.value.filter((session) => session.channelId === channelId && session.status !== 'ended');
    affected.forEach((session) => end(session.id, { kind: 'other', reason }));
    return affected.length;
  }

  function translateText(content: string, targetLanguage: string) {
    const language = normalizeLanguage(targetLanguage);
    if (!LANGUAGES.includes(language)) return { error: '该语言暂不可用。' };
    if (!content.trim()) return { error: '请输入要翻译的内容。' };
    const preset = presetTranslations[content]?.[language];
    if (preset) return { generated: false, language, text: preset };
    // 词条未命中时不再拼 `[English] 原文`，改从游戏客服语料池取一条同语气的句子。
    return { generated: true, language, text: corpusTranslation(content, language) };
  }

  /**
   * 翻译一条消息。缓存按「原消息 + 目标语言」多份保存；命中缓存时直接复用，不重新生成。
   * 传入 memberId 时，把该成员记入 translatedBy——这是「共享缓存不等于自动展示」的展示许可。
   */
  function translateMessage(messageId: string, targetLanguage: string, memberId?: string): TranslationResult {
    const message = sessions.value.flatMap((session) => session.messages).find((item) => item.id === messageId);
    if (!message) return { error: '消息不存在。' };
    if (isSystemEvent(message) || (message.kind && message.kind !== 'text')) return { error: '仅支持文本业务消息翻译。' };
    const language = normalizeLanguage(targetLanguage);
    const cached = message.translations?.[language];
    if (cached) {
      if (memberId && !message.translatedBy?.includes(memberId)) message.translatedBy = [...(message.translatedBy || []), memberId];
      return { translation: cached };
    }
    const result = translateText(message.content, language);
    if (result.error || !result.text) return { error: result.error };
    const translation: DemoTranslation = {
      generated: result.generated,
      sourceLanguage: message.originalLanguage || (message.role === 'customer' ? '英语' : '简体中文'),
      targetLanguage: result.language!, text: result.text, translatedAt: nowIso(),
    };
    message.translations = { ...(message.translations || {}), [result.language!]: translation };
    if (memberId && !message.translatedBy?.includes(memberId)) message.translatedBy = [...(message.translatedBy || []), memberId];
    return { translation };
  }

  function previewTranslation(content: string, targetLanguage: string, sourceLanguage = '简体中文'): TranslationResult {
    const result = translateText(content, targetLanguage);
    if (result.error || !result.text) return { error: result.error };
    return {
      translation: { generated: result.generated, sourceLanguage: normalizeLanguage(sourceLanguage), targetLanguage: result.language!, text: result.text, translatedAt: nowIso() },
    };
  }

  const messageText = (message: DemoMessage, mode: 'source' | 'translation' = 'source', targetLanguage = '简体中文') => mode === 'translation'
    ? message.translations?.[normalizeLanguage(targetLanguage)]?.text || message.content
    : message.content;

  function setMemberTranslation(memberId: string, patch: Partial<MemberTranslationSettings>) {
    const invalidLanguage = (['visitorLanguage', 'workLanguage'] as const)
      .some((key) => patch[key] !== undefined && !LANGUAGES.includes(normalizeLanguage(patch[key])));
    if (invalidLanguage) return '该语言暂不可用。';
    memberTranslations.value[memberId] = { ...memberTranslationFor(memberId), ...patch };
    return undefined;
  }

  function setAutoMessages(next: AutoMessageSettings) {
    autoMessages.value = JSON.parse(JSON.stringify(next)) as AutoMessageSettings;
  }

  function setMemberNotification(memberId: string, patch: Partial<MemberNotificationSettings>) {
    memberNotifications.value[memberId] = { ...memberNotificationFor(memberId), ...patch };
  }

  const notificationState = (memberId: string): NotificationState => ({
    ...memberNotificationFor(memberId), lastTrigger: runtimeNotifications.value[memberId],
  });

  function triggerNotification(sessionId: string) {
    const session = sessionById(sessionId);
    if (!session || session.status === 'ended' || session.assigneeKind !== 'human' || !session.assigneeId) return undefined;
    if (isSessionMuted(sessionId, session.assigneeId)) return undefined;
    const previous = runtimeNotifications.value[session.assigneeId];
    const customer = customerById(session.customerId);
    const message = [...session.messages].reverse().find((item) => item.role === 'customer' && item.success);
    const trigger: NotificationTrigger = {
      at: nowIso(), count: previous?.sessionId === sessionId ? previous.count + 1 : 1,
      customerName: customer?.name || '', messageId: message?.id || '', sessionId,
    };
    runtimeNotifications.value[session.assigneeId] = trigger;
    return trigger;
  }

  function consumeNotification(memberId: string) {
    delete runtimeNotifications.value[memberId];
  }

  function markRead(sessionId: string, memberId: string) {
    const session = sessionById(sessionId);
    if (!session || !memberId || session.status === 'ended') return false;
    const latestCustomerMs = session.messages
      .filter(isCustomerBusinessMessage)
      .reduce((max, message) => Math.max(max, Date.parse(message.sentAt) || 0), 0);
    const watermark = new Date(Math.max(Date.now(), latestCustomerMs)).toISOString();
    session.readAtByAccount = { ...(session.readAtByAccount || {}), [memberId]: watermark };
    if (session.unreadSeedExtraByAccount?.[memberId]) {
      const nextExtra = { ...session.unreadSeedExtraByAccount };
      delete nextExtra[memberId];
      session.unreadSeedExtraByAccount = nextExtra;
    }
    if (session.assigneeId === memberId && session.assigneeKind === 'human') {
      session.unread = 0;
      consumeNotification(memberId);
    }
    return true;
  }

  function send(id: string, memberId: string, content: string, options: { attachment?: DemoAttachment; kind?: MessageKind } = {}) {
    const session = sessionById(id);
    if (!session) return '会话不存在。';
    if (session.status === 'ended') return '会话已结束，无法发送消息。';
    if (session.status !== 'active' || session.assigneeId !== memberId || session.assigneeKind !== 'human') return '仅当前接待人可以回复。';
    const channel = channelById(session.channelId);
    if (!channel) return '渠道已删除，当前无法发送消息。';
    if (channel.type === 'messenger') {
      // Messenger：连接异常与 24 小时回复窗口阻断发送；停用仅停止新进线，已有会话仍可收发。
      if (channel.connectionStatus !== 'connected') return messengerConnectionBrokenText;
      if (isMessengerWindowExpired(session)) return messengerReplyExpiredText;
    } else if (!channel.enabled) {
      return '渠道已停用，当前无法发送消息。';
    }
    const text = content.trim();
    if (!text && !options.attachment) return '请输入消息。';
    const member = team.memberById(memberId);
    const settings = memberTranslationFor(memberId);
    const sentAt = nowIso();
    session.messages.push({
      attachment: options.attachment, content: text, id: uid('msg'), kind: options.kind || (options.attachment ? (options.attachment.kind === 'video' ? 'video' : 'image') : 'text'),
      originalLanguage: settings.workLanguage, role: 'agent', senderId: memberId, senderName: member?.name, sentAt, status: 'sent', success: true,
    });
    recordMonitoringMessage(session, session.messages.at(-1)!);
    if (!session.firstResponseAt) session.firstResponseAt = sentAt;
    // 当前接待人成功发送业务回复后隐藏等待回复计时（不替其他查看账号清零未读）
    session.waitingReplySince = undefined;
    markRead(session.id, memberId);
    return undefined;
  }

  function recall(customerId: string, channelId: string, memberId: string): RecallResult {
    const unfinished = sessions.value.find((session) => session.customerId === customerId && session.status !== 'ended');
    if (unfinished) return { code: 'unfinished-session', error: '该客户已有未结束会话。', session: unfinished };
    const customer = customerById(customerId);
    if (!customer) return { error: '客户不存在。' };
    const channel = channelById(channelId);
    if (!channel) {
      const snapshot = channels.deletedChannelSnapshots.find((item) => item.id === channelId);
      return { code: 'channel-deleted', error: snapshot ? `客户原咨询渠道「${snapshot.name}」已删除，无法发起回聊。` : '客户原咨询渠道不存在或已删除，无法发起回聊。' };
    }
    if (channel.type === 'messenger') {
      if (channel.connectionStatus !== 'connected') return { error: messengerRecallConnectionText };
      const latest = sessions.value
        .filter((item) => item.customerId === customerId && item.channelId === channelId)
        .sort((left, right) => +new Date(right.endedAt || right.createdAt) - +new Date(left.endedAt || left.createdAt))[0];
      if (latest && isMessengerWindowExpired(latest)) return { error: messengerRecallExpiredText };
    }
    const member = team.memberById(memberId);
    if (!member || member.kind !== 'human' || !member.enabled) return { code: 'member-unavailable', error: '当前成员不可发起回聊。' };
    const teamId = channel.teamId || channels.resolveTeam(channel.teamId)?.id || DEFAULT_TEAM_ID;
    const canAssign = member.online;
    const createdAt = nowIso();
    const session: DemoSession = {
      accessInfo: customer.accessInfo, assigneeId: canAssign ? member.id : undefined, assigneeKind: canAssign ? 'human' : undefined,
      channelId: channel.id, channelType: channel.type, createdAt, everAssigned: true, id: uid('session'),
      customerId, messages: [systemEvent('session-start', createdAt, '会话开始')], originChannelId: channel.id,
      participants: canAssign ? [member.id] : [], queueEnteredAt: canAssign ? undefined : createdAt,
      startUrl: channel.type === 'chat-page' ? channel.chatPageUrl : undefined, status: canAssign ? 'active' : 'pending', teamId, unread: 0,
    };
    if (canAssign) recordMonitoringAssignment(session, memberId, createdAt);
    if (!canAssign) session.messages.push(systemEvent('pending', createdAt, '进入待分配'));
    sessions.value.unshift(session);
    return { session };
  }

  function ingestCustomerMessage(payload: {
    accessInfo?: DemoAccessInfo; channelId: string; content: string; identityId: string; language?: string;
    sessionId: string; startUrl?: string; teamId: string;
  }) {
    const sentAt = nowIso();
    const customerId = `customer-${payload.identityId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    if (isBlacklisted(payload.channelId, customerId)) return undefined;
    const channel = channelById(payload.channelId);
    const snapshot = channels.deletedChannelSnapshots.find((item) => item.id === payload.channelId);
    const channelType = channel?.type || snapshot?.type;
    let customer = customerById(customerId);
    if (!customer) {
      const trustedName = payload.identityId.startsWith('account:') ? payload.identityId.slice(8) : '';
      customer = {
        accessInfo: payload.accessInfo, device: payload.accessInfo?.device, email: '', firstVisitAt: sentAt, id: customerId,
        lastActive: sentAt, lastVisitAt: sentAt, name: trustedName || `访客 ${payload.identityId.slice(-4)}`, phone: '', remark: '',
        sourceChannelId: payload.channelId, sourceChannelType: channelType, visitCount: 1,
      };
      customers.value.unshift(customer);
    } else {
      customer.lastActive = sentAt;
      customer.lastVisitAt = sentAt;
      customer.sourceChannelId = customer.sourceChannelId || payload.channelId;
      customer.sourceChannelType = customer.sourceChannelType || channelType;
      customer.accessInfo = payload.accessInfo || customer.accessInfo;
      customer.device = payload.accessInfo?.device || customer.device;
    }
    let session = sessions.value.find((item) => item.id === payload.sessionId && item.status !== 'ended');
    if (!session) {
      const created: DemoSession = {
        accessInfo: payload.accessInfo, channelId: payload.channelId, channelType, createdAt: sentAt, customerId,
        everAssigned: false, id: payload.sessionId, messages: [systemEvent('session-start', sentAt, '会话开始')],
        originChannelId: payload.channelId, participants: [], startUrl: payload.startUrl, status: 'pending', teamId: payload.teamId,
        unread: 0,
      };
      customer.visitCount = (customer.visitCount || 0) + 1;
      sessions.value.unshift(created);
      const assigned = autoAssign(created);
      if (assigned) created.status = 'pending';
      // 访客渠道演示种子：补齐访客端允许展示的「进入待分配」「已分配给 X」两个系统事件
      if (!assigned && (channelType === 'web-widget' || channelType === 'chat-page')) {
        setPending(created.id);
        autoAssign(created);
      }
      session = created;
    } else if (session.status === 'pending' && !session.assigneeId) {
      autoAssign(session);
    }
    const target = session;
    if (target.status === 'pending' && !target.assigneeId && !target.queueEnteredAt) {
      target.queueEnteredAt = sentAt;
      pushEvent(target, 'pending', '进入待分配');
    }
    target.messages.push({
      content: payload.content, id: uid('msg'), kind: 'text', originalLanguage: payload.language || '简体中文',
      role: 'customer', sentAt, status: 'sent', success: true,
    });
    const record = target.assigneeId && target.memberFirstResponses?.[target.assigneeId];
    // 客户消息先到达、自动分配后才写入消息列表时，从接手时刻起算。
    if (record && !record.startedAt && sentAt < record.assignedAt) record.startedAt = record.assignedAt;
    recordMonitoringMessage(target, target.messages.at(-1)!);
    if (target.status === 'active') {
      const currentWaitMs = target.waitingReplySince ? Date.parse(target.waitingReplySince) : Number.NEGATIVE_INFINITY;
      const incomingMs = Date.parse(sentAt);
      if (Number.isFinite(incomingMs) && incomingMs >= currentWaitMs) target.waitingReplySince = sentAt;
    }
    if (target.assigneeKind === 'human') target.unread += 1;
    triggerNotification(target.id);
    return target;
  }

  function updateCustomer(id: string, patch: Partial<Pick<DemoCustomer, 'email' | 'phone' | 'remark'>>) {
    const item = customerById(id);
    if (!item) return '客户不存在。';
    Object.assign(item, patch);
    return undefined;
  }

  function savePersonal(memberId: string, patch: Partial<PersonalSettings>) {
    personal.value[memberId] = { ...settingsFor(memberId), ...patch };
    const member = team.memberById(memberId);
    if (member) {
      if (patch.nickname) member.name = patch.nickname;
      if (patch.avatar !== undefined) member.avatar = patch.avatar;
      if (patch.accepting !== undefined) team.setHumanOnline(memberId, patch.accepting);
      if (patch.timezone !== undefined) member.timezone = patch.timezone;
      member.version += 1;
    }
  }

  return {
    assign, autoAssign, autoMessages, blacklistCustomer, blacklistedKeys, consumeNotification, customerById, customerSessions, customers, end, endSessionsByChannel, ingestCustomerMessage,
    isAssigneeBusinessReply, isBlacklisted, isCustomerBusinessMessage, isSessionMuted, isSystemEvent,
    lastMessage, markRead, memberNotificationFor, memberNotifications, memberTranslationFor, memberTranslations, messageText, mutedSessionsByAccount,
    notificationState, personal, previewTranslation, reassignEligiblePendingSessions, reception, recall, recentSessions, send, sessionById, sessionChannel,
    sessionChannelType, sessionInfo, sessions, setAutoMessages, setMemberNotification, setMemberTranslation, setPending, settingsFor, takeover, takeoverCheck, toggleSessionMute,
    translateMessage, triggerNotification, unblacklistCustomer, unreadCountFor, updateCustomer, savePersonal, visitSummary, waitingSinceFor,
  };
});


