<script setup lang="ts">
import type { ChannelType } from '#/features/channels/channel-data';
import type { DemoAttachment, DemoMessage, DemoSession, DemoTranslation, SystemEventType } from '#/features/service/demo-store';
import type { CsatInvite } from '#/features/csat/csat-data';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElButton, ElDatePicker, ElDialog, ElDropdown, ElDropdownItem, ElDropdownMenu, ElInput, ElMessage, ElMessageBox, ElOption, ElPopover, ElSelect, ElTable, ElTableColumn, ElTooltip } from 'element-plus';
import { QiArchive, QiAttachment, QiBookOpen, QiClock, QiCrossCircleCenter, QiCursorClick, QiEmojiSmile, QiInbox, QiInboxLine, QiMore, QiSearch, QiSendRight, QiTransfer, QiTranslate, QiUser } from 'qingicon-vue';

import QIcon from '#/components/q-icon/QIcon.vue';
import { channelMeta, channelTypes } from '#/features/channels/channel-data';
import { useChannelStore } from '#/features/channels/channel-store';
import CsatCard from '#/features/csat/CsatCard.vue';
import { csatReceptionMembers, CSAT_INVITE_SENT_EVENT, CSAT_SYSTEM_COPY, sessionInviteEvents } from '#/features/csat/csat-data';
import { useCsatStore } from '#/features/csat/csat-store';
import {
  isMessengerWindowExpired, messengerConnectionBrokenText, messengerRecallConnectionText,
  messengerRecallDeletedText, messengerRecallExpiredText, messengerReplyExpiredText,
} from '#/features/channels/messenger-rules';
import { useDemoServiceStore } from '#/features/service/demo-store';
import { memberCandidates, memberSessions, reconcileMemberSelection, resolveSessionAfterFilterChange } from '#/features/service/member-filter';
import MemberMonitoringGroup from '#/features/service/MemberMonitoringGroup.vue';
import { aggregateMemberMetrics, formatFirstResponse, formatSessionCount, recordMonitoringMessage } from '#/features/service/monitoring-metrics';
import { usePrototypeAccess } from '#/features/team/access-store';
import { useTeamStore } from '#/features/team/team-store';
import ChannelBrandIcon from '#/features/channels/ChannelBrandIcon.vue';
import type { ProfileIdentity } from '../personal/profile-identity';
import { resolveProfileIdentity } from '../personal/profile-identity';
import CustomerDetail from '#/features/customer-detail/CustomerDetail.vue';
import { $t } from '#/locales';
import { formatChatMessageTime, formatChatTime } from '#/utils/chat-time';
import { timezoneOffsetMinutes } from '#/utils/report-time';

type GroupKey = 'ai' | 'all' | 'colleagues' | 'ended' | 'mine' | 'pending';

/* 会话列表标题跟随左侧分组名 */
const GROUP_TITLES: Record<GroupKey, string> = {
  ai: 'AI 成员',
  all: '全部',
  colleagues: '同事',
  ended: '已结束',
  mine: '我的',
  pending: '待分配',
};

const LANGUAGES = ['简体中文', '繁体中文', '英语', '越南语', '泰语', '高棉语', '缅甸语', '老挝语', '西班牙语'];
// 翻译预览条左端语种胶囊的简称
const LANG_CODES: Record<string, string> = { 简体中文: 'zh', 繁体中文: 'zh', 英语: 'en', 越南语: 'vi', 泰语: 'th', 高棉语: 'km', 缅甸语: 'my', 老挝语: 'lo', 西班牙语: 'es' };

const access = usePrototypeAccess();
const team = useTeamStore();
const channels = useChannelStore();
const store = useDemoServiceStore();
const csatStore = useCsatStore();
const route = useRoute();

const group = ref<GroupKey>('mine');
/* 渠道类型分组：与上方会话分组共用同一选中位，同一时间只允许一个分组被选中 */
const channelGroup = ref<'' | ChannelType>('');
const activeId = ref('');
const input = ref('');
const endedKeyword = ref('');
const endedTeam = ref('');
const messagePane = ref<HTMLElement>();
const detailOpen = ref(true);
const detailCollapsed = ref(false);
const transferOpen = ref(false);
const endedDate = ref<[string, string] | null>(null);
const endedHuman = ref('');
const endedAi = ref('');
const endedChannel = ref<ChannelType | ''>('');
const drafts = ref<Record<string, string>>({});
const previewTarget = ref('');
const emojiOpen = ref(false);
const fileInput = ref<HTMLInputElement>();
const previewMedia = ref<null | { kind: 'image' | 'video'; name?: string; url: string }>(null);
const previewScale = ref(1);
const previewVideoRef = ref<HTMLVideoElement>();
const previewVideoError = ref(false);
const previewVideoKey = ref(0);
const scrollTargetToTop = ref(false);
const switchingEnded = ref(false);
const viewerOffset = computed(() => timezoneOffsetMinutes(access.current?.timezone));

const EMOJIS = ['😀', '😄', '😊', '🙂', '😉', '😍', '🤝', '👍', '🙏', '🎉', '🔥', '✅', '❤️', '💡', '📦', '🚚', '⏰', '🤔'];

/* ---------------- 话术库（原型只演示界面，数据写死、不接 store） ---------------- */
interface CannedItem {
  content: string;
  id: string;
  note: string;
}
interface CannedGroup {
  items: CannedItem[];
  name: string;
}

const CANNED_GROUPS: CannedGroup[] = [
  {
    name: '通用',
    items: [
      { id: 'canned-general-1', content: '您好，很高兴为您服务，请问有什么可以帮您？', note: '开场问候' },
      { id: 'canned-general-2', content: '感谢您的耐心等待，我这边正在为您核实，请稍等片刻。', note: '等待安抚' },
      { id: 'canned-general-3', content: 'Hello, thanks for reaching out. Could you share a screenshot so I can check it for you?', note: '请求截图' },
      { id: 'canned-general-4', content: '请问还有其他可以帮到您的吗？', note: '结束确认' },
    ],
  },
  {
    name: '售前咨询',
    items: [
      { id: 'canned-presale-1', content: '您好，这款套餐包含全部基础功能，首月还有 8 折优惠，需要我帮您开通体验吗？', note: '套餐介绍' },
      { id: 'canned-presale-2', content: '支持 7 天无理由退款，您可以放心下单。', note: '退款政策' },
      { id: 'canned-presale-3', content: 'Our annual plan saves you 20% compared with monthly billing. Would you like me to send you the pricing details?', note: '年付优惠' },
      { id: 'canned-presale-4', content: '很抱歉，目前该商品暂时缺货，预计 3 天内补货。', note: '缺货说明' },
    ],
  },
  {
    name: '售后跟进',
    items: [
      { id: 'canned-aftersale-1', content: '您的订单已经提交退款申请，预计 1-3 个工作日原路退回，请留意查收。', note: '退款进度' },
      { id: 'canned-aftersale-2', content: '麻烦您提供一下订单号和问题截图，我这边立即为您处理。', note: '收集信息' },
      { id: 'canned-aftersale-3', content: 'We have escalated your case to our technical team. You will receive an update within 24 hours.', note: '升级技术' },
    ],
  },
  { name: '活动通知', items: [] },
];

const cannedOpen = ref(false);
const cannedGroup = ref(CANNED_GROUPS[0]?.name || '');
const cannedKeyword = ref('');
const composerInput = ref<HTMLTextAreaElement>();

const cannedItems = computed(() => {
  const group = CANNED_GROUPS.find((item) => item.name === cannedGroup.value) || CANNED_GROUPS[0];
  const items = group?.items || [];
  const keyword = cannedKeyword.value.trim().toLowerCase();
  if (!keyword) return items;
  return items.filter((item) => item.content.toLowerCase().includes(keyword) || item.note.toLowerCase().includes(keyword));
});

function openCanned() {
  cannedKeyword.value = '';
  cannedOpen.value = true;
}

/* 点击话术追加到输入框现有文字末尾（原样拼接，不加空格或标点），不发送；
   输入框为空时等同于直接填入；弹窗关闭后光标落在整个文本末尾 */
function useCanned(item: CannedItem) {
  input.value = `${input.value}${item.content}`;
  cannedOpen.value = false;
}

/* 表格整行可点；「编辑」「删除」两个操作不触发填入 */
function onCannedRowClick(row: CannedItem, _column: unknown, event: Event) {
  const target = event.target as HTMLElement | null;
  if (target?.closest('.canned-row-action')) return;
  useCanned(row);
}

function focusComposerInput() {
  nextTick(() => {
    const element = composerInput.value;
    if (!element) return;
    element.focus();
    const end = element.value.length;
    element.setSelectionRange(end, end);
  });
}

if (access.permissions.assigned === 'none' && access.permissions.pending) group.value = 'pending';
/* ---------------- 时间与状态 ---------------- */
const pad = (value: number) => String(value).padStart(2, '0');
const now = ref(Date.now());
const ticker = window.setInterval(() => (now.value = Date.now()), 1000);
onBeforeUnmount(() => {
  window.clearInterval(ticker);
  window.removeEventListener('keydown', onPreviewKey);
  window.removeEventListener('pointerdown', onLangMenuPointerDown);
});
function onPreviewKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && previewMedia.value) closePreview();
}
window.addEventListener('keydown', onPreviewKey);
function avatarStyle(identity: ProfileIdentity) {
  return { backgroundColor: identity.avatarColor, color: '#fff' };
}
function identityOfCustomer(id?: string) {
  const item = store.customerById(id);
  return resolveProfileIdentity({ avatar: item?.avatar, id: id || 'empty', name: item?.name });
}
/* 客户档案缺失时按访客标识兜底，不虚构客户名（PRD §3.1） */
function displayCustomerName(id?: string) {
  const name = store.customerById(id)?.name;
  if (name) return name;
  return id ? `Visitor #${id.slice(-4)}` : 'Visitor';
}
function identityOfMessage(message: DemoMessage) {
  if (message.role === 'customer') return identityOfCustomer(customer.value?.id);
  const member = team.memberById(message.senderId);
  return resolveProfileIdentity({ avatar: member?.avatar, id: message.senderId, name: member?.name || message.senderName });
}
function waitLabel(session: DemoSession) {
  if (session.status === 'ended') return '';
  const since = store.waitingSinceFor(session);
  if (!since) return '';
  const from = Date.parse(since);
  if (!Number.isFinite(from)) return '';
  const seconds = Math.max(0, Math.floor((now.value - from) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  /* 满 60 分钟只显示小时，向下取整且不带分钟 */
  return `${Math.floor(minutes / 60)}h`;
}
function sessionUnread(session: DemoSession) {
  return store.unreadCountFor(session, access.currentId);
}
function formatUnreadBadge(count: number) {
  return count > 99 ? '99+' : String(count);
}
/* Mock 演示：每次进入聊天页重置待分配会话的入队时间，
   并让一条我的待回复会话呈现秒级实时计时，便于直观验证秒 / 分钟 / 小时三档跳动 */
function resetPendingQueueClock() {
  const pending = store.sessions
    .filter((session) => session.status === 'pending')
    .sort((left, right) => +new Date(left.queueEnteredAt || left.createdAt) - +new Date(right.queueEnteredAt || right.createdAt));
  /* 从等得最久到刚入队：小时档 → 分钟档 → 秒档；多余会话继续按分钟档向下递进 */
  const offsets = [3 * 3600 + 12 * 60, 2 * 3600 + 5 * 60, 47 * 60 + 20, 8 * 60 + 5, 6];
  const base = Date.now();
  pending.forEach((session, index) => {
    const seconds = offsets[index] ?? Math.max(6, 8 * 60 - (index - offsets.length) * 37);
    session.queueEnteredAt = new Date(base - seconds * 1000).toISOString();
  });
  const liveMine = store.sessionById('session-20261130025');
  if (liveMine && liveMine.status === 'active' && !liveMine.waitingReplySince) {
    liveMine.waitingReplySince = new Date(base - 14 * 1000).toISOString();
  }
}
resetPendingQueueClock();

/* ---------------- 分组与列表 ---------------- */
function groupFor(session: DemoSession): GroupKey {
  if (session.status === 'ended') return 'ended';
  if (session.status === 'pending') return 'pending';
  if (session.assigneeKind === 'ai') return 'ai';
  if (session.assigneeId && session.assigneeId !== access.currentId) return 'colleagues';
  return 'mine';
}
function selectGroup(key: GroupKey) {
  manualFilter(key, null, '');
}
function selectChannelGroup(type: ChannelType) {
  manualFilter('mine', null, type);
}
const isGroupActive = (key: GroupKey) => !channelGroup.value && group.value === key;
const assignedScope = computed(() => access.permissions.assigned);
const inAssignedScope = (session: DemoSession) => {
  const scope = assignedScope.value;
  if (session.status === 'pending') return access.permissions.pending;
  if (scope === 'all') return true;
  if (scope === 'team') return Boolean(access.current?.teamIds.includes(session.teamId));
  if (scope === 'self') return session.assigneeId === access.currentId || session.participants.includes(access.currentId);
  return false;
};
const showAssigned = computed(() => assignedScope.value !== 'none');
const showPending = computed(() => access.permissions.pending);
const showEnded = computed(() => assignedScope.value !== 'none' || access.permissions.pending);

const memberGroups = ['ai', 'colleagues'] as const;
const expanded = ref({ ai: true, colleagues: true });
const channelsExpanded = ref(false);
const hovered = ref('');
const memberId = ref<null | string>(null);
const listElement = ref<HTMLElement>();
const stale = ref(!navigator.onLine);
function updateConnection() {
  stale.value = !navigator.onLine;
  now.value = Date.now();
}
window.addEventListener('offline', updateConnection);
window.addEventListener('online', updateConnection);
onBeforeUnmount(() => {
  window.removeEventListener('offline', updateConnection);
  window.removeEventListener('online', updateConnection);
});
const canMonitor = computed(() => ['all', 'team'].includes(assignedScope.value));
watch(() => access.currentId, () => {
  expanded.value = { ai: true, colleagues: true };
  hovered.value = '';
  activeId.value = '';
  manualFilter(showAssigned.value ? 'mine' : 'pending', null, '', true);
});
const monitoring = computed(() => !channelGroup.value && (group.value === 'ai' || group.value === 'colleagues') ? group.value : null);
const authorized = computed(() => canMonitor.value
  ? [...new Map(store.sessions.map(s => [s.id, s])).values()].filter(s => s.status === 'active' && inAssignedScope(s))
  : []);
function buildGroup(kind: 'ai' | 'human') {
  const members = memberCandidates(team.members, authorized.value, access.currentId, assignedScope.value, access.current?.teamIds || [], kind);
  const sessions = memberSessions(authorized.value, members, '');
  const allUnreadSessions = sessions.filter((session) => sessionUnread(session) > 0).length;
  const rows = members.map(member => {
    const metrics = aggregateMemberMetrics(sessions, member.id);
    const memberUnread = sessions.filter((session) => session.assigneeId === member.id && sessionUnread(session) > 0).length;
    return {
      member, count: formatSessionCount(metrics.sessionCount),
      unreadSessions: memberUnread,
      firstResponse: formatFirstResponse(metrics.averageFirstResponseMs),
      responseStatus: metrics.firstResponseState === 'unavailable' ? $t('monitoring.unavailable') : undefined,
    };
  });
  return { allUnreadSessions, members, rows, sessions };
}
const monitored = computed(() => ({ ai: buildGroup('ai'), colleagues: buildGroup('human') }));
const selectedMembers = computed(() => monitoring.value ? monitored.value[monitoring.value].members : []);
function resetScroll() {
  nextTick(() => { if (listElement.value) listElement.value.scrollTop = 0; });
}
function syncSelectionAfterFilterChange() {
  resetScroll();
  activeId.value = resolveSessionAfterFilterChange(activeId.value, visible.value, { stale: stale.value });
}
watch([monitoring, selectedMembers, canMonitor], () => {
  if (!monitoring.value) return;
  if (!canMonitor.value) {
    manualFilter(showAssigned.value ? 'mine' : 'pending', null, '', true);
    return;
  }
  const next = reconcileMemberSelection(memberId.value, selectedMembers.value);
  if (memberId.value !== next) {
    hovered.value = '';
    memberId.value = next;
    syncSelectionAfterFilterChange();
  }
});
function manualFilter(key: GroupKey, id: null | string, channel: '' | ChannelType, force = false) {
  if (!force && key === group.value && channelGroup.value === channel && memberId.value === id) {
    hovered.value = '';
    return;
  }
  hovered.value = '';
  channelGroup.value = channel;
  group.value = key;
  memberId.value = id;
  syncSelectionAfterFilterChange();
}

const localDate = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(+date)) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const filterOpen = ref(false);
/* PRD §3.3：搜索与筛选仅「已结束」分组提供，项为关键词/日期/团队/人类/AI/渠道类型 */
const activeFilterCount = computed(() => {
  let count = 0;
  if (endedTeam.value) count += 1;
  if (endedHuman.value) count += 1;
  if (endedAi.value) count += 1;
  if (endedChannel.value) count += 1;
  if (endedDate.value) count += 1;
  return count;
});
const listFiltersActive = computed(() => !channelGroup.value && group.value === 'ended' && Boolean(endedKeyword.value.trim() || activeFilterCount.value));
function sessionMatchesKeyword(session: DemoSession) {
  const keyword = endedKeyword.value.trim().toLowerCase();
  if (!keyword) return true;
  const source = [
    session.id,
    session.customerId,
    store.customerById(session.customerId)?.name || '',
    ...session.messages.filter((message) => !store.isSystemEvent(message)).map((message) => message.content),
  ].join(' ').toLowerCase();
  return source.includes(keyword);
}
function matchesEndedFilters(session: DemoSession) {
  if (!sessionMatchesKeyword(session)) return false;
  if (endedTeam.value && session.teamId !== endedTeam.value) return false;
  if (endedHuman.value && !(session.assigneeKind === 'human' && session.assigneeId === endedHuman.value)) return false;
  if (endedAi.value && !(session.assigneeKind === 'ai' && session.assigneeId === endedAi.value)) return false;
  if (endedChannel.value && store.sessionChannelType(session) !== endedChannel.value) return false;
  if (endedDate.value && endedDate.value.length === 2) {
    const [start, end] = endedDate.value;
    const endedOn = localDate(session.endedAt);
    if (!endedOn || endedOn < start || endedOn > end) return false;
  }
  return true;
}
function clearListFilters() {
  endedKeyword.value = '';
  endedTeam.value = '';
  endedDate.value = null;
  endedHuman.value = '';
  endedAi.value = '';
  endedChannel.value = '';
}

const visible = computed(() => {
  if (group.value === 'ended' && !channelGroup.value) {
    return store.sessions
      .filter((session) => session.status === 'ended' && (session.everAssigned ? inAssignedScope(session) : access.permissions.pending))
      .filter(matchesEndedFilters)
      .sort((left, right) => +new Date(right.endedAt || right.createdAt) - +new Date(left.endedAt || left.createdAt));
  }
  const rows = store.sessions.filter((session) => session.status !== 'ended');
  let scoped: DemoSession[];
  if (channelGroup.value) {
    /* 渠道分组：仅该渠道类型下已分配（人工或 AI）、未结束且当前账号可查看的会话，多实例合并 */
    scoped = rows
      .filter((session) => Boolean(session.assigneeId) && Boolean(session.assigneeKind))
      .filter((session) => store.sessionChannelType(session) === channelGroup.value)
      .filter((session) => inAssignedScope(session));
  } else if (group.value === 'mine') scoped = rows.filter((session) => showAssigned.value && session.assigneeId === access.currentId && session.assigneeKind === 'human');
  else if (monitoring.value) scoped = memberSessions(monitored.value[monitoring.value].sessions, selectedMembers.value, memberId.value);
  else if (group.value === 'pending') scoped = showPending.value ? rows.filter((session) => session.status === 'pending') : [];
  else scoped = rows.filter((session) => inAssignedScope(session) || (session.status === 'pending' && access.permissions.pending));
  /* PRD §3.3：其他分组不提供搜索与筛选 */
  return scoped.sort((left, right) => group.value === 'pending' && !channelGroup.value
    ? +new Date(left.queueEnteredAt || left.createdAt) - +new Date(right.queueEnteredAt || right.createdAt)
    : +new Date(store.lastMessage(right)?.sentAt || right.createdAt) - +new Date(store.lastMessage(left)?.sentAt || left.createdAt));
});

function openRequested(value: unknown) {
  const session = typeof value === 'string' && store.sessionById(value);
  if (session && canViewSession(session)) selectSession(session);
}
activeId.value = visible.value[0]?.id || '';
watch(() => route.query.session, openRequested, { immediate: true });
const active = computed(() => {
  const session = store.sessionById(activeId.value);
  return session && canViewSession(session) ? session : undefined;
});
watch(active, session => {
  if (!session) activeId.value = '';
});
const csatResult = computed(() => (active.value ? csatStore.evaluatedForSession(active.value.id) : undefined));
const csatResultTime = computed(() => (csatResult.value?.submittedAt ? formatChatMessageTime(csatResult.value.submittedAt, { offsetMinutes: viewerOffset.value }) : ''));
/** 邀评系统事件只用于展示，不写入会话消息，避免影响未读、排序与消息计数 */
const csatInviteEvents = computed(() => sessionInviteEvents(csatStore.records, active.value?.id));

type InboxTimelineMessage = DemoMessage & { csatResult?: CsatInvite };

/** 消息、邀评事件与评价结果按发生时间合并，避免全部堆到会话末尾 */
const chatTimeline = computed<InboxTimelineMessage[]>(() => {
  const items: InboxTimelineMessage[] = active.value ? active.value.messages.map((message) => ({ ...message })) : [];
  for (const invite of csatInviteEvents.value) {
    items.push({
      content: CSAT_INVITE_SENT_EVENT,
      id: `csat-invite-${invite.id}`,
      kind: 'text',
      role: 'system',
      sentAt: invite.inviteAt,
      success: true,
    });
  }
  if (csatResult.value) {
    items.push({
      content: '',
      csatResult: csatResult.value,
      id: `csat-result-${csatResult.value.id}`,
      kind: 'text',
      role: 'system',
      sentAt: csatResult.value.submittedAt ?? csatResult.value.inviteAt,
      success: true,
    });
  }
  return items.sort((left, right) => +new Date(left.sentAt) - +new Date(right.sentAt));
});
const customer = computed(() => store.customerById(active.value?.customerId));
const customerIdentity = computed(() => identityOfCustomer(customer.value?.id));
const info = computed(() => (active.value ? store.sessionInfo(active.value.id) : undefined));
const sessionChannelType = computed(() => (active.value ? store.sessionChannelType(active.value) : undefined));
const activeChannelType = computed<ChannelType>(() => (active.value ? typeOf(active.value) : 'web-widget'));
function typeOf(session: DemoSession): ChannelType {
  return store.sessionChannelType(session) || 'web-widget';
}
const channelDeleted = computed(() => Boolean(active.value && channels.deletedChannelSnapshots.some((item) => item.id === active.value?.channelId)));
const activeChannel = computed(() => (active.value ? channels.channels.find((item) => item.id === active.value?.channelId) : undefined));
const isMessengerSession = computed(() => sessionChannelType.value === 'messenger');
const messengerConnectionBroken = computed(() => isMessengerSession.value && activeChannel.value?.connectionStatus !== 'connected');
const messengerWindowExpired = computed(() => Boolean(active.value && isMessengerSession.value && isMessengerWindowExpired(active.value)));
const canSend = computed(() => {
  const session = active.value;
  if (!session || !info.value) return false;
  const base = session.assigneeId === access.currentId && session.assigneeKind === 'human' && session.status === 'active';
  if (!base) return false;
  if (isMessengerSession.value) {
    // Messenger：连接正常且在 24 小时窗口内才可发送；停用不影响已有会话收发
    return !channelDeleted.value && messengerConnectionBroken.value === false && !messengerWindowExpired.value;
  }
  return info.value.channelEnabled;
});

const manualInviteSending = ref(false);
const csatChannelSupported = computed(() => ['web-widget', 'chat-page', 'telegram', 'messenger'].includes(activeChannelType.value));
/** 手动邀评入口：仅当前接待人、进行中会话、支持渠道、CSAT 开启且尚未评价时展示 */
const canShowManualInvite = computed(() => Boolean(
  active.value
  && active.value.status === 'active'
  && canSend.value
  && csatStore.enabled
  && csatChannelSupported.value
  && !csatResult.value,
));
const canManualInvite = computed(() => canShowManualInvite.value && !manualInviteSending.value);

function receptionMembersOfSession(session: DemoSession) {
  const ids = [...new Set([session.assigneeId, ...session.participants].filter((id): id is string => Boolean(id)))];
  return ids.map((id) => {
    const member = team.memberById(id);
    return {
      id,
      kind: member?.kind === 'ai' ? 'ai' as const : 'human' as const,
      name: member?.name || id,
    };
  });
}

async function sendManualInvite() {
  const session = active.value;
  if (!session || !canManualInvite.value) return;
  manualInviteSending.value = true;
  try {
    await csatStore.sendManualInvite({
      channelId: session.channelId,
      channelLanguage: activeChannel.value?.language,
      channelType: activeChannelType.value,
      createdAt: session.createdAt,
      customerId: session.customerId,
      customerName: displayCustomerName(session.customerId),
      endedAt: session.endedAt,
      endedReason: session.endedReason,
      receptionMembers: receptionMembersOfSession(session),
      sessionId: session.id,
      teamId: session.teamId,
    });
    ElMessage.success('已发送评价邀请');
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    ElMessage.error(message === '本次会话已评价' ? '本次会话已评价' : '发送失败，请重试');
  } finally {
    manualInviteSending.value = false;
  }
}

/** 输入区提示：按 PRD 原文列出当前命中的全部条件，不排优先级、不新增文案 */
const composerNotes = computed<string[]>(() => {
  if (!active.value || channelDeleted.value) return [];
  if (isMessengerSession.value) {
    const notes: string[] = [];
    if (messengerConnectionBroken.value) notes.push(messengerConnectionBrokenText);
    if (messengerWindowExpired.value) notes.push(messengerReplyExpiredText);
    return notes;
  }
  return canSend.value ? [] : ['渠道已停用，暂不可回复，历史消息仍可查看。'];
});
const onlineState = computed<'offline' | 'online' | undefined>(() => {
  if (!active.value || !customer.value) return undefined;
  // 仅 Web 渠道能较可靠地给出在线状态；Telegram 不虚构。
  if (sessionChannelType.value === 'telegram') return undefined;
  const lastActive = +new Date(customer.value.lastActive || 0);
  if (!lastActive || Number.isNaN(lastActive)) return undefined;
  return now.value - lastActive < 10 * 60_000 ? 'online' : 'offline';
});
function messageSummary(session: DemoSession) {
  // PRD：摘要只取最后一条成功的业务消息，系统事件与失败消息不进入摘要
  const message = store.lastMessage(session);
  if (!message) return '暂无消息';
  if (message.recalled) return '客户撤回了一条消息';
  if (message.kind === 'video') return message.attachment?.summary || message.content || '[视频]';
  if (message.kind === 'image') return '[图片]';
  if (message.kind === 'audio') return '[语音]';
  if (message.kind === 'location') return `[位置] ${message.location?.title || ''}`.trim();
  if (message.kind === 'attachment') return `[附件] ${message.attachment?.name || ''}`.trim();
  if (message.kind === 'emoji') return message.content || '[表情]';
  return message.content || '暂无消息';
}
watch(visible, (rows, previous) => {
  if (stale.value) return;
  if (!activeId.value && previous.length === 0 && rows[0]) activeId.value = rows[0].id;
  if (!activeId.value || rows.some(s => s.id === activeId.value)) return;
  if (!active.value || (monitoring.value && active.value.status !== 'ended')) return;
  // 保留已结束同客户跨筛选上下切换后的当前会话
  if (group.value === 'ended' && active.value.status === 'ended' && canViewSession(active.value)) return;
  activeId.value = rows[0]?.id || '';
});
watch(group, () => {
  /* PRD §3.3：切换离开「已结束」时清空关键词与筛选，再次进入不带入 */
  endedKeyword.value = '';
  endedTeam.value = '';
  endedDate.value = null;
  endedHuman.value = '';
  endedAi.value = '';
  endedChannel.value = '';
});

/* 分组数字口径：总会话数与按当前账号统计的未读会话数（每场会话只计 1 次） */
const groupCounts = computed(() => {
  const open = store.sessions.filter((session) => session.status === 'active' || session.status === 'pending');
  return {
    all: open.filter((session) => inAssignedScope(session) || (session.status === 'pending' && access.permissions.pending)).length,
    ai: monitored.value.ai.sessions.length,
    colleagues: monitored.value.colleagues.sessions.length,
    ended: store.sessions.filter((session) => session.status === 'ended' && (session.everAssigned ? inAssignedScope(session) : access.permissions.pending)).length,
    mine: open.filter((session) => session.assigneeKind === 'human' && session.assigneeId === access.currentId).length,
    pending: open.filter((session) => session.status === 'pending').length,
  };
});
const unreadGroupCounts = computed(() => {
  const open = store.sessions.filter((session) => session.status === 'active' || session.status === 'pending');
  return {
    mine: open.filter((session) => session.assigneeKind === 'human' && session.assigneeId === access.currentId && sessionUnread(session) > 0).length,
    pending: open.filter((session) => session.status === 'pending' && sessionUnread(session) > 0).length,
  };
});
/* 渠道分组数量：已分配（人工或 AI）、未结束、可查看且渠道类型可识别的会话；按会话 ID 去重，同类型多实例合并 */
const channelTypeCounts = computed(() => {
  const idsByType = new Map<ChannelType, Set<string>>();
  store.sessions.forEach((session) => {
    if (session.status === 'ended' || !session.assigneeId || !session.assigneeKind) return;
    const type = store.sessionChannelType(session);
    if (!type || !inAssignedScope(session)) return;
    if (!idsByType.has(type)) idsByType.set(type, new Set());
    idsByType.get(type)?.add(session.id);
  });
  /* PRD §3.1.4：展示顺序与【渠道管理】的渠道类型顺序一致，不按数量或时间调整 */
  return channelTypes
    .filter((type) => (idsByType.get(type)?.size || 0) > 0)
    .map((type) => ({ count: idsByType.get(type)?.size || 0, type }));
});
/* PRD §3.1.5：当前选中的渠道类型数量变为 0 时，自动隐藏该行并切回「我的」 */
watch(channelTypeCounts, (items) => {
  if (!channelGroup.value) return;
  if (items.some((item) => item.type === channelGroup.value)) return;
  channelGroup.value = '';
  group.value = 'mine';
  syncSelectionAfterFilterChange();
});
/* 渠道分组的列表标题跟随组内会话归属：本人 > AI 成员 > 同事 */
const channelGroupTitle = computed(() => {
  const rows = visible.value;
  if (rows.some((session) => session.assigneeKind === 'human' && session.assigneeId === access.currentId)) return '我的';
  if (rows.some((session) => session.assigneeKind === 'ai')) return 'AI 成员';
  return '同事';
});
const groupTitle = computed(() => {
  if (monitoring.value) return selectedMembers.value.find(m => m.id === memberId.value)?.name || $t('monitoring.' + monitoring.value);
  return channelGroup.value ? channelGroupTitle.value : GROUP_TITLES[group.value];
});
/* 已结束与渠道分组跟随列表结果（含搜索与筛选），其余分组沿用现有口径 */
const groupCount = computed(() => (channelGroup.value || monitoring.value || group.value === 'ended' ? visible.value.length : groupCounts.value[group.value]));

/* ---------------- 会话操作 ---------------- */
function selectSession(session: DemoSession) {
  channelGroup.value = '';
  group.value = groupFor(session);
  if (monitoring.value && !canMonitor.value) group.value = 'all';
  memberId.value = monitoring.value ? session.assigneeId || null : null;
  activeId.value = session.id;
}
/* 列表内点击只换选中行与聊天区，不改用户手动选中的分组 */
function pickSession(session: DemoSession) {
  activeId.value = session.id;
}
function canViewSession(session: DemoSession) {
  return session.status === 'pending' || (session.status === 'ended' && !session.everAssigned) ? access.permissions.pending : inAssignedScope(session);
}
function openRecent(session: DemoSession) {
  if (!canViewSession(session)) return ElMessage.warning('无权查看该会话，请联系管理员确认数据范围。');
  selectSession(session);
}
const isMineActive = computed(() => Boolean(active.value
  && active.value.status === 'active'
  && active.value.assigneeKind === 'human'
  && active.value.assigneeId === access.currentId));
const eligible = computed(() => {
  const session = active.value;
  return session ? team.humans.filter((member) => member.online && member.id !== session.assigneeId && member.teamIds.includes(session.teamId)) : [];
});
const takeoverBar = computed(() => {
  const session = active.value;
  if (!session || session.status === 'ended' || isMineActive.value) return undefined;
  const check = store.takeoverCheck(session.id, access.currentId);
  const name = session.assigneeId ? team.memberById(session.assigneeId)?.name || '其他成员' : '';
  let text = '客户正在等待分配，接管后即可回复。';
  if (session.status !== 'pending' && session.assigneeKind === 'ai') text = `由 AI 成员${name ? `「${name}」` : ''}接待中，接管后可回复客户。`;
  else if (session.status !== 'pending') text = `由${name ? `「${name}」` : '同事'}接待中，接管后将转由你接待。`;
  return { canRequest: access.permissions.takeover, canTake: check.allowed, reason: check.reason, text };
});
function takeover() {
  if (!active.value) return;
  const check = store.takeoverCheck(active.value.id, access.currentId);
  if (!check.allowed) return ElMessage.warning(check.reason || '当前不可接管该会话。');
  const error = store.takeover(active.value.id, access.currentId);
  if (error) return ElMessage.error(error);
  const sessionId = active.value.id;
  channelGroup.value = '';
  group.value = 'mine';
  activeId.value = sessionId;
  ElMessage.success('已接管会话');
}

/* 已结束会话按 PRD「回聊 / 去聊天」互斥入口：有关联未结束会话时去聊天，否则创建新的正式人工会话 */
const messengerRecallBlock = computed(() => {
  const session = active.value;
  if (!session || session.status !== 'ended' || sessionChannelType.value !== 'messenger') return undefined;
  const channel = channels.channels.find((item) => item.id === session.channelId);
  if (!channel) return { disabled: false, message: messengerRecallDeletedText };
  if (channel.connectionStatus !== 'connected') return { disabled: false, message: messengerRecallConnectionText };
  if (isMessengerWindowExpired(session)) return { disabled: true, message: messengerRecallExpiredText };
  return undefined;
});
const recallBar = computed(() => {
  const session = active.value;
  if (!session || session.status !== 'ended') return undefined;
  const unfinished = store.sessions.find((item) => item.customerId === session.customerId && item.status !== 'ended');
  if (unfinished) return { action: 'chat' as const, disabled: false, hint: '', label: '去聊天' };
  const block = messengerRecallBlock.value;
  return { action: 'recall' as const, disabled: Boolean(block?.disabled), hint: block?.message || '', label: '回聊' };
});
function recallAction() {
  const session = active.value;
  if (!session) return;
  const unfinished = store.sessions.find((item) => item.customerId === session.customerId && item.status !== 'ended');
  if (unfinished) {
    selectSession(unfinished);
    return;
  }
  const block = messengerRecallBlock.value;
  if (block?.disabled) return ElMessage.warning(block.message);
  if (block?.message) return ElMessage.error(block.message);
  if (!access.permissions.recall) return ElMessage.warning('暂无权限发起回聊');
  if (!access.current?.online || !store.settingsFor(access.currentId).accepting) return ElMessage.warning('请先开启「接受聊天」');
  const channelId = session.channelId || customer.value?.sourceChannelId;
  if (!channelId) return ElMessage.error('客户缺少原咨询渠道信息，无法回聊，也不会改用其他渠道。');
  const result = store.recall(session.customerId, channelId, access.currentId);
  if (result.code === 'channel-deleted') return ElMessage.error(`${result.error || '原咨询渠道已删除。'} 不会改用其他渠道创建会话。`);
  if (result.error) return ElMessage.error(result.error);
  if (!result.session) return;
  channelGroup.value = '';
  group.value = 'mine';
  activeId.value = result.session.id;
  ElMessage.success('已按客户原渠道发起回聊');
}
function isSessionBlacklisted(session?: DemoSession) {
  return Boolean(session && store.isBlacklisted(session.channelId, session.customerId));
}
const activeBlacklisted = computed(() => isSessionBlacklisted(active.value));
const activeMuted = computed(() => Boolean(active.value && store.isSessionMuted(active.value.id, access.currentId)));
const canMuteActive = computed(() => Boolean(active.value && active.value.status !== 'ended' && !activeBlacklisted.value));
function inCustomerScope(customerId: string) {
  const scope = access.permissions.customers;
  if (scope === 'all') return true;
  if (scope === 'none') return false;
  const related = store.sessions.filter((session) => session.customerId === customerId);
  if (scope === 'team') return related.some((session) => (access.current?.teamIds || []).includes(session.teamId));
  return related.some((session) => session.assigneeId === access.currentId || session.participants.includes(access.currentId));
}
const canManageBlacklist = computed(() => Boolean(active.value && access.permissions.blacklist && inCustomerScope(active.value.customerId)));
const showMoreMenu = computed(() => Boolean(active.value && (active.value.status !== 'ended' || canManageBlacklist.value)));

function toggleMuteActive() {
  if (!active.value || !canMuteActive.value) return;
  store.toggleSessionMute(active.value.id, access.currentId);
}

async function requestBlacklist() {
  const session = active.value;
  if (!session || !canManageBlacklist.value) return;
  try {
    await ElMessageBox.confirm('加入黑名单后，平台将不再接收该客户发送的消息。', '确定将该客户加入黑名单？', {
      cancelButtonText: '取消',
      confirmButtonText: '确定',
      type: 'warning',
    });
  } catch {
    return;
  }
  // AT-03：提交前再次校验黑名单权限，防止确认弹窗打开期间被撤权
  if (!canManageBlacklist.value || !active.value) {
    ElMessage.warning('当前账号已无黑名单管理权限');
    return;
  }
  const result = store.blacklistCustomer(active.value.id, access.currentId, access.current?.name);
  if (result.error) {
    ElMessage.error(result.error);
    return;
  }
  if (result.changed) ElMessage.success('已将该客户加入黑名单');
}

function unblacklistActive() {
  if (!active.value || !canManageBlacklist.value) {
    ElMessage.warning('当前账号无黑名单管理权限');
    return;
  }
  const result = store.unblacklistCustomer(active.value.id, access.currentId, access.current?.name);
  if (result.error) {
    ElMessage.error(result.error);
    return;
  }
  if (result.changed) ElMessage.success('已将该客户移出黑名单');
}

function onMoreCommand(command: string) {
  if (command === 'transfer') transferOpen.value = true;
  else if (command === 'end') void end();
  else if (command === 'blacklist') void requestBlacklist();
  else if (command === 'unblacklist') unblacklistActive();
}
function transferTo(memberId: string) {
  transfer(memberId);
  transferOpen.value = false;
}
function transfer(memberId: string) {
  if (!active.value || !memberId) return;
  const error = store.assign(active.value.id, memberId);
  if (error) return ElMessage.error(error);
  ElMessage.success('会话已转接');
}
/* 3.4 已结束：同一客户可见已结束会话上下切换（按创建时间升序，同时间按会话 ID 升序，允许跨左侧筛选） */
const endedSiblingNav = computed(() => {
  const current = active.value;
  if (!current || current.status !== 'ended' || channelGroup.value || group.value !== 'ended') {
    return { next: undefined as DemoSession | undefined, prev: undefined as DemoSession | undefined };
  }
  const siblings = store.sessions
    .filter((session) => session.status === 'ended' && session.customerId === current.customerId && canViewSession(session))
    .toSorted((left, right) => {
      const diff = Date.parse(left.createdAt) - Date.parse(right.createdAt);
      return diff !== 0 ? diff : left.id.localeCompare(right.id, 'en');
    });
  if (siblings.length <= 1) return { next: undefined, prev: undefined };
  const idx = siblings.findIndex((session) => session.id === current.id);
  if (idx < 0) return { next: undefined, prev: undefined };
  return {
    next: idx < siblings.length - 1 ? siblings[idx + 1] : undefined,
    prev: idx > 0 ? siblings[idx - 1] : undefined,
  };
});
function switchEndedSibling(target?: DemoSession) {
  if (!target || switchingEnded.value) return;
  if (!canViewSession(target)) {
    ElMessage.warning('无权查看目标会话');
    return;
  }
  switchingEnded.value = true;
  scrollTargetToTop.value = true;
  activeId.value = target.id;
  void nextTick(() => {
    switchingEnded.value = false;
  });
}

async function end() {
  if (!active.value) return;
  try {
    await ElMessageBox.confirm('结束后会话进入只读历史。', '结束会话', { confirmButtonText: '结束', cancelButtonText: '取消', type: 'warning' });
  } catch { return; }
  if (!active.value) return;
  const sessionId = active.value.id;
  const error = store.end(sessionId, {
    kind: 'manual',
    operatorId: access.currentId,
    operatorName: access.current?.name || '管理员',
    reason: '人工结束',
  });
  if (error) return ElMessage.error(error);
  /* 渠道分组内结束会话：保留渠道选中，收起当前会话并切到列表下一条；数量归零时切回「我的」 */
  if (channelGroup.value) {
    const remaining = visible.value;
    if (remaining.length === 0) {
      channelGroup.value = '';
      group.value = 'mine';
      syncSelectionAfterFilterChange();
    } else {
      activeId.value = remaining[0]?.id || '';
    }
    return;
  }
  if (showEnded.value) { group.value = 'ended'; activeId.value = sessionId; }
}

/* ---------------- 发送与翻译 ---------------- */
const translation = computed(() => store.memberTranslationFor(access.currentId));
const notification = computed(() => store.memberNotificationFor(access.currentId));
const noticeState = computed(() => store.notificationState(access.currentId));
const workLanguage = computed(() => translation.value.workLanguage);
const displayMode = computed(() => translation.value.displayMode);
// 消息级临时切换：只在当前会话有效，切换会话或显示效果设置后清空
const tempMode = ref<Record<string, 'bilingual' | 'source' | 'translation'>>({});
// 预览语种菜单展示全部可用语种，不再排除工作语言
const previewLanguages = LANGUAGES;
// 目标语种优先取本会话手动选的，其次取成员设置的访客语言
const previewLanguage = computed(() => previewTarget.value || translation.value.visitorLanguage || LANGUAGES[0]);
const previewLanguageCode = computed(() => {
  const language = previewLanguage.value;
  return (language && LANG_CODES[language]) || language || '';
});

/* 发送预览状态机：开关开启后常驻；输入停止约 800ms 触发翻译，再模拟 400ms 耗时。 */
type PreviewState = 'idle' | 'pending' | 'ready';
const previewState = ref<PreviewState>('idle');
const previewResult = ref<DemoTranslation>();
// 使用译文或切换会话后的基准输入，等于它时不触发翻译，只保留「翻译为...」占位
const previewBase = ref('');
let previewTimer: number | undefined;
let previewSeq = 0;
const transPreviewVisible = computed(() => translation.value.sendTranslation);
const previewLoading = computed(() => previewState.value === 'pending');
const previewText = computed(() => previewResult.value?.text || '');
const canUsePreview = computed(() => previewState.value === 'ready' && Boolean(previewResult.value?.text));
// 目标语种菜单只有一份状态，由左端语种胶囊触发
const langMenuOpen = ref(false);

function resetPreview() {
  if (previewTimer) window.clearTimeout(previewTimer);
  previewTimer = undefined;
  previewSeq += 1;
  previewState.value = 'idle';
  previewResult.value = undefined;
}
function schedulePreview() {
  if (previewTimer) window.clearTimeout(previewTimer);
  previewTimer = undefined;
  previewSeq += 1;
  const seq = previewSeq;
  previewResult.value = undefined;
  const text = input.value.trim();
  const target = previewLanguage.value;
  // 开关关闭 / 内容为空 / 与工作语言相同 / 刚使用过译文：保留占位，跳过翻译
  if (!translation.value.sendTranslation || !text || !target || target === workLanguage.value || input.value === previewBase.value) {
    previewState.value = 'idle';
    return;
  }
  // 防抖期间保持占位：800ms 到点后才进入加载态
  previewState.value = 'idle';
  previewTimer = window.setTimeout(() => {
    previewState.value = 'pending';
    window.setTimeout(() => {
      // 只接收「最新输入 + 最新语种」的结果，过期结果直接丢弃
      if (seq !== previewSeq || input.value.trim() !== text || previewLanguage.value !== target) return;
      const result = store.previewTranslation(text, target, workLanguage.value);
      if (result.error || !result.translation) {
        previewState.value = 'idle';
        ElMessage.warning('翻译失败，请重试');
        return;
      }
      previewResult.value = result.translation;
      previewState.value = 'ready';
    }, 400);
  }, 800);
}
watch(input, schedulePreview);
watch(previewLanguage, schedulePreview);
watch(displayMode, () => { tempMode.value = {}; });
watch(() => translation.value.sendTranslation, (enabled) => {
  if (enabled) schedulePreview();
  else resetPreview();
});

/* 接收侧自动翻译：只处理「打开会话之后新追加」的客户文本消息。 */
const messageCursor = ref(0);
const isForeground = () => document.visibilityState === 'visible' && document.hasFocus();
function messageLanguage(message: DemoMessage) {
  return message.originalLanguage || (/\p{Script=Han}/u.test(message.content) ? '简体中文' : '英语');
}
function autoTranslatePending(pending: DemoMessage[]) {
  const session = active.value;
  if (!session || !translation.value.receiveTranslation || session.status === 'ended' || !isForeground()) return;
  const target = workLanguage.value;
  pending
    .filter((message) => message.role === 'customer' && message.kind === 'text' && !store.isSystemEvent(message))
    .filter((message) => messageLanguage(message) !== target)
    .forEach((message) => store.translateMessage(message.id, target, access.currentId));
}
watch(active, (session, previous) => {
  if (previous && previous.id !== session?.id) {
    drafts.value[previous.id] = input.value;
    if (previewMedia.value) closePreview();
  }
  input.value = session ? drafts.value[session.id] || '' : '';
  // 恢复草稿但不保留上次译文：占位等待再次输入
  previewBase.value = input.value;
  previewTarget.value = '';
  langMenuOpen.value = false;
  emojiOpen.value = false;
  tempMode.value = {};
  messageCursor.value = session?.messages.length || 0;
  resetPreview();
  if (!session) return;
  // PRD 3.2.3：前台可见且打开会话展示消息后，仅清零本人在该会话的未读数（四个活跃分组均适用）
  if (session.status !== 'ended' && document.visibilityState === 'visible') store.markRead(session.id, access.currentId);
  const toTop = scrollTargetToTop.value;
  scrollTargetToTop.value = false;
  nextTick(() => {
    if (!messagePane.value) return;
    messagePane.value.scrollTop = toTop ? 0 : messagePane.value.scrollHeight;
  });
}, { immediate: true });
watch(() => active.value?.messages.length, (_len, _prev, onCleanup) => {
  void onCleanup;
  const session = active.value;
  if (!session) return;
  // 仅处理当前同一会话内新追加的消息，避免切换会话时覆盖「定位至第一条消息」的滚动位置
  if (session.messages.length <= messageCursor.value) return;
  const pending = session.messages.slice(messageCursor.value);
  messageCursor.value = session.messages.length;
  autoTranslatePending(pending);
  if (session.status !== 'ended' && isForeground()) store.markRead(session.id, access.currentId);
  nextTick(() => { if (messagePane.value) messagePane.value.scrollTop = messagePane.value.scrollHeight; });
});

/* 消息级翻译：缓存命中直接出译文；未命中走 650ms 加载态，期间不可重复触发。 */
const translating = ref<Record<string, boolean>>({});
const translationTimers = new Map<string, number>();
const isPureEmoji = (text: string) => {
  const rest = text.replace(/[\p{Extended_Pictographic}\u200D\uFE0F\s]/gu, '');
  return rest.length === 0 && /\p{Extended_Pictographic}/u.test(text);
};
function translateMessage(message: DemoMessage) {
  if (!canTranslate(message) || translating.value[message.id]) return;
  const target = workLanguage.value;
  const sessionId = active.value?.id;
  if (message.translations?.[target]) {
    const cached = store.translateMessage(message.id, target, access.currentId);
    if (cached.error) ElMessage.warning('翻译失败，请重试');
    return;
  }
  translating.value[message.id] = true;
  translationTimers.set(message.id, window.setTimeout(() => {
    translating.value[message.id] = false;
    translationTimers.delete(message.id);
    // PRD 3.7：切换会话后不将迟到的译文展示到其他消息
    if (active.value?.id !== sessionId) return;
    const result = store.translateMessage(message.id, target, access.currentId);
    if (result.error || !result.translation) ElMessage.warning('翻译失败，请重试');
  }, 650));
}
onBeforeUnmount(() => {
  translationTimers.forEach((timerId) => window.clearTimeout(timerId));
  if (previewTimer) window.clearTimeout(previewTimer);
});

function toggleLangMenu() {
  langMenuOpen.value = !langMenuOpen.value;
}
function selectPreviewLanguage(language: string) {
  previewTarget.value = language;
  langMenuOpen.value = false;
}
function onLangMenuPointerDown(event: PointerEvent) {
  if (!langMenuOpen.value) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('.trans-lang, .trans-lang-menu')) return;
  langMenuOpen.value = false;
}
window.addEventListener('pointerdown', onLangMenuPointerDown);
watch(transPreviewVisible, (value) => { if (!value) langMenuOpen.value = false; });
function usePreview() {
  if (!canUsePreview.value || !previewResult.value) return;
  input.value = previewResult.value.text;
  // 使用后保留预览区占位，不清空输入框、不发送
  previewBase.value = input.value;
  resetPreview();
  langMenuOpen.value = false;
}

/* 展示许可：译文缓存存在，且本人触发过翻译，才展示 */
function translationOf(message: DemoMessage) {
  const cached = message.translations?.[workLanguage.value];
  if (!cached || !message.translatedBy?.includes(access.currentId)) return undefined;
  return cached;
}
function messageMode(message: DemoMessage): 'bilingual' | 'source' | 'translation' {
  const temp = tempMode.value[message.id];
  if (temp) return temp;
  if (!translationOf(message)) return 'source';
  return displayMode.value === 'bilingual' ? 'bilingual' : 'translation';
}
function toggleMessageMode(message: DemoMessage) {
  // 已隐藏译文时再点恢复当前显示效果；否则临时只留原文
  if (messageMode(message) === 'source') delete tempMode.value[message.id];
  else tempMode.value[message.id] = 'source';
}
function translationText(message: DemoMessage) {
  return translationOf(message)?.text || message.content;
}
// PRD 3.7：已结束会话中所有以气泡展示且含可翻译文本的消息（含客户、本人、同事、AI 及自动消息气泡）均可手动翻译；进行中沿用仅客户消息规则
function canTranslate(message: DemoMessage) {
  const isEnded = active.value?.status === 'ended';
  if (!isEnded && message.role !== 'customer') return false;
  if (message.recalled) return false;
  if ((message.kind && message.kind !== 'text') || store.isSystemEvent(message)) return false;
  if (!message.content.trim() || isPureEmoji(message.content)) return false;
  if (message.translations?.[workLanguage.value]) return true;
  return messageLanguage(message) !== workLanguage.value;
}
function addEmoji(emoji: string) {
  input.value += emoji;
  emojiOpen.value = false;
}
function formatFileSize(size?: number) {
  if (!size) return '';
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)}MB` : `${Math.max(1, Math.round(size / 1024))}KB`;
}
function sendOutgoing(content: string, kind: DemoMessage['kind'], attachment?: DemoAttachment): 'error' | 'sent' {
  const session = active.value;
  if (!session) return 'error';
  const error = store.send(session.id, access.currentId, content, { attachment, kind });
  if (error) {
    ElMessage.error(error);
    return 'error';
  }
  return 'sent';
}
function send() {
  const content = input.value.trim();
  if (!content || !active.value) return;
  const outcome = sendOutgoing(content, 'text');
  if (outcome === 'sent') store.markRead(active.value.id, access.currentId);
  input.value = '';
  previewTarget.value = '';
  previewBase.value = '';
  resetPreview();
  if (active.value) drafts.value[active.value.id] = '';
}
function pickFiles() {
  fileInput.value?.click();
}
function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}
function isMediaFile(file: File) {
  return file.type.startsWith('image/') || file.type.startsWith('video/');
}
function probeImage(url: string) {
  return new Promise<{ height: number; width: number }>((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ height: image.naturalHeight, width: image.naturalWidth });
    image.onerror = () => resolve({ height: 0, width: 0 });
    image.src = url;
  });
}
function probeVideo(url: string) {
  return new Promise<{ durationSec: number; height: number; width: number }>((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => resolve({
      durationSec: Number.isFinite(video.duration) ? video.duration : 0,
      height: video.videoHeight,
      width: video.videoWidth,
    });
    video.onerror = () => resolve({ durationSec: 0, height: 0, width: 0 });
    video.src = url;
  });
}
function formatDuration(seconds?: number) {
  const total = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
/* 输入框只接收图片与视频：其它类型直接拒绝，避免产生无法预览的文件卡片 */
async function sendFiles(files: FileList | null) {
  if (!files?.length) return;
  for (const file of Array.from(files)) {
    if (!isMediaFile(file)) {
      ElMessage.warning(`${file.name} 不是图片或视频，仅支持发送图片和视频。`);
      continue;
    }
    if (file.size > 20 * 1024 * 1024) {
      ElMessage.warning(`${file.name}：文件不能超过 20MB。`);
      continue;
    }
    const url = await fileToDataUrl(file);
    if (file.type.startsWith('video/')) {
      const meta = await probeVideo(url);
      const summary = `发送了一段视频${meta.durationSec ? `（${formatDuration(meta.durationSec)}）` : ''}。`;
      sendOutgoing(summary, 'video', {
        ...meta,
        kind: 'video',
        name: file.name,
        size: file.size,
        summary,
        type: file.type,
        url,
      });
      continue;
    }
    const meta = await probeImage(url);
    sendOutgoing('', 'image', {
      ...meta,
      kind: 'image',
      name: file.name,
      size: file.size,
      type: file.type,
      url,
    });
  }
  const filesInput = fileInput.value;
  if (filesInput) filesInput.value = '';
}
function onFilePicked(event: Event) {
  void sendFiles((event.target as HTMLInputElement).files);
}

/* ---------------- 媒体全屏预览 ---------------- */
function isMedia(message: DemoMessage) {
  return message.kind === 'image' || message.kind === 'video';
}
function mediaUrl(message: DemoMessage) {
  return message.attachment?.url || '';
}
function mediaCover(message: DemoMessage) {
  return message.attachment?.coverUrl || message.attachment?.url || '';
}
/* 媒体加载失败：按消息 id 记录，气泡保留并展示失败文案 */
const failedMedia = ref<Record<string, boolean>>({});
function mediaFailed(message: DemoMessage) {
  return Boolean(failedMedia.value[message.id]);
}
function markMediaFailed(message: DemoMessage) {
  failedMedia.value[message.id] = true;
}
function openPreview(message: DemoMessage) {
  const url = message.attachment?.url;
  if (!url || !isMedia(message) || mediaFailed(message)) return;
  previewScale.value = 1;
  previewVideoError.value = false;
  previewVideoKey.value += 1;
  const kind = message.attachment?.kind === 'video' || message.kind === 'video' ? 'video' : 'image';
  previewMedia.value = { kind, name: message.attachment?.name, url };
}
function closePreview() {
  if (previewVideoRef.value) {
    previewVideoRef.value.pause();
    previewVideoRef.value.currentTime = 0;
  }
  previewMedia.value = null;
  previewVideoError.value = false;
  previewScale.value = 1;
}
function onPreviewVideoError() {
  previewVideoError.value = true;
}
function retryPreviewVideo() {
  previewVideoError.value = false;
  previewVideoKey.value += 1;
}
function zoomBy(delta: number) {
  previewScale.value = Math.min(4, Math.max(0.5, Math.round((previewScale.value + delta) * 100) / 100));
}
function resetMediaZoom() {
  previewScale.value = 1;
}
function onPreviewWheel(event: WheelEvent) {
  if (previewMedia.value?.kind !== 'image') return;
  event.preventDefault();
  zoomBy(event.deltaY < 0 ? 0.15 : -0.15);
}

/* ---------------- 消息展示 ---------------- */
function eventLabel(message: DemoMessage) {
  const type = message.eventType as SystemEventType | undefined;
  const name = message.senderId ? team.memberById(message.senderId)?.name : undefined;
  if (type === 'session-start') return '会话开始';
  if (type === 'pending') return '进入待分配';
  if (type === 'assigned') return `已分配给 ${name || message.content.replace(/^已分配给\s*/, '')}`;
  if (type === 'ended') {
    const kind = message.endedByKind ?? active.value?.endedByKind;
    const operator = message.endedByName ?? active.value?.endedByName;
    const timeoutLabel = message.endedTimeoutLabel ?? active.value?.endedTimeoutLabel;
    if (!channelDeleted.value) {
      if (kind === 'manual' && operator) return `会话结束 - 由 ${operator} 结束`;
      if (kind === 'timeout' && timeoutLabel) return `会话结束 - ${timeoutLabel}无新消息`;
    }
    return '会话结束';
  }
  return message.content;
}
function systemText(message: DemoMessage) {
  return `${eventLabel(message)} · ${formatChatMessageTime(message.endedAt || message.sentAt, { hasSeconds: message.hasSeconds, offsetMinutes: viewerOffset.value })}`;
}
const isSystem = (message: DemoMessage) => store.isSystemEvent(message);
function senderInitial(message: DemoMessage) {
  if (message.role === 'ai') return 'AI';
  return identityOfMessage(message).initial || '客';
}
function senderLabel(message: DemoMessage) {
  if (message.role === 'ai') return message.senderName || 'AI 成员';
  if (message.role === 'agent') return message.senderName || '接待成员';
  return customer.value?.name || '客户';
}
function bubbleClass(message: DemoMessage) {
  if (message.role === 'ai') return 'is-ai';
  if (message.role === 'agent') return message.senderId === access.currentId ? 'is-me' : 'is-agent';
  return 'is-customer';
}
const isFailed = (message: DemoMessage) => message.status === 'failed' || message.success === false;
/* 重试只恢复本地状态并刷新时间，不做真实发送 */
function retryMessage(message: DemoMessage) {
  message.status = 'sent';
  message.success = true;
  if (active.value?.messages.at(-1)?.id === message.id) message.sentAt = new Date().toISOString();
  if (active.value) recordMonitoringMessage(active.value, { ...message, sentAt: new Date().toISOString() });
  ElMessage.success('消息已恢复为成功状态');
}

/* ---------------- 消息通知 ---------------- */
const originalTitle = ref(document.title);
let titleTimer: number | undefined;
function startTitleBlink(triggerName: string) {
  if (titleTimer) return;
  let highlighted = false;
  titleTimer = window.setInterval(() => {
    highlighted = !highlighted;
    document.title = highlighted ? `● 新消息 · ${triggerName}` : originalTitle.value;
  }, 800);
}
function stopTitleBlink() {
  if (titleTimer) window.clearInterval(titleTimer);
  titleTimer = undefined;
  document.title = originalTitle.value;
}
function playBeep() {
  try {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.value = 0.05;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    window.setTimeout(() => { oscillator.stop(); void context.close(); }, 180);
  } catch {
    // 浏览器限制自动播放时忽略声音失败，消息本身仍然正常展示。
  }
}
watch(() => noticeState.value.lastTrigger?.at, () => {
  const trigger = noticeState.value.lastTrigger;
  if (!trigger) return stopTitleBlink();
  if (notification.value.sound) playBeep();
  if (notification.value.titleBlink) startTitleBlink(trigger.customerName || '客户');
}, { immediate: true });
watch(() => notification.value.titleBlink, (enabled) => {
  const trigger = noticeState.value.lastTrigger;
  if (enabled && trigger) startTitleBlink(trigger.customerName || '客户');
  else stopTitleBlink();
});
onBeforeUnmount(stopTitleBlink);
function openTrigger() {
  const trigger = noticeState.value.lastTrigger;
  const session = trigger ? store.sessionById(trigger.sessionId) : undefined;
  if (!session) return;
  selectSession(session);
  if (session.assigneeId === access.currentId && session.assigneeKind === 'human') store.markRead(session.id, access.currentId);
}
function consumeNotice() {
  if (active.value && active.value.assigneeId === access.currentId) store.markRead(active.value.id, access.currentId);
  else store.consumeNotification(access.currentId);
}

/* ---------------- 客户资料权限 ---------------- */
const editable = computed(() => access.isAdmin && access.permissions.customers !== 'none');
</script>

<template>
  <div class="inbox-page" :class="{ 'is-detail-collapsed': detailCollapsed, 'is-empty': !active }">
    <aside class="group-rail">
      <header class="rail-head">
        <span class="rail-title">聊天</span>
      </header>
      <nav class="rail-groups" aria-label="会话分组">
        <button v-if="showAssigned" class="rail-row" :class="{ active: isGroupActive('mine') }" @click="selectGroup('mine')">
          <QiUser :size="14" /><span>我的</span><b class="count" :class="{ 'is-unread': unreadGroupCounts.mine > 0 }">{{ unreadGroupCounts.mine > 0 ? unreadGroupCounts.mine : groupCounts.mine }}</b>
        </button>
        <button v-if="showPending" class="rail-row" :class="{ active: isGroupActive('pending') }" @click="selectGroup('pending')">
          <QiClock :size="14" /><span>待分配</span><b class="count" :class="{ 'is-unread': unreadGroupCounts.pending > 0 }">{{ unreadGroupCounts.pending > 0 ? unreadGroupCounts.pending : groupCounts.pending }}</b>
        </button>
        <template v-if="canMonitor">
          <small v-if="stale" role="status">{{ $t('monitoring.stale') }}</small>
          <MemberMonitoringGroup
            v-for="key in memberGroups" :key="key" :group="key" :rows="monitored[key].rows"
            :all-unread-sessions="monitored[key].allUnreadSessions"
            :total="formatSessionCount(monitored[key].sessions.length)" :expanded="expanded[key]"
            :selected="monitoring === key" :member-id="memberId" :hovered="hovered" :stale="stale" :now="now"
            @toggle="expanded[key] = !expanded[key]" @hover="hovered = $event" @select="manualFilter(key, $event, '')"
          />
        </template>
        <button v-if="showAssigned || showPending" class="rail-row" :class="{ active: isGroupActive('all') }" @click="selectGroup('all')">
          <QiInbox :size="14" /><span>全部</span><b class="count">{{ groupCounts.all }}</b>
        </button>
        <button v-if="showEnded" class="rail-row" :class="{ active: isGroupActive('ended') }" @click="selectGroup('ended')">
          <QiArchive :size="14" /><span>已结束</span><b class="count">{{ groupCounts.ended }}</b>
        </button>
        <div v-if="channelTypeCounts.length > 0" class="rail-channel">
          <button type="button" class="rail-row rail-channel-title" :class="{ active: channelGroup && !channelsExpanded }" :aria-expanded="channelsExpanded" @click="channelsExpanded = !channelsExpanded">
            <span>渠道</span>
            <QIcon :name="channelsExpanded ? 'chevron-down' : 'chevron-right'" :size="14" />
          </button>
          <button
            v-for="item in channelTypeCounts"
            v-show="channelsExpanded"
            :key="item.type"
            class="rail-row rail-channel-row"
            :class="{ active: channelGroup === item.type }"
            @click="selectChannelGroup(item.type)"
          >
            <ChannelBrandIcon :size="14" :type="item.type" />
            <span>{{ channelMeta[item.type].label }}</span>
            <b v-if="item.count" class="count">{{ item.count }}</b>
          </button>
        </div>
      </nav>
    </aside>

    <div class="workspace-card">
      <aside class="list-pane">
        <header class="list-head">
          <h2>{{ groupTitle }}</h2>
          <span class="list-head-count">{{ monitoring ? formatSessionCount(groupCount) : groupCount }}</span>
          <ElPopover v-if="!channelGroup && group === 'ended'" v-model:visible="filterOpen" placement="bottom-end" trigger="click" :width="400" :offset="8" :show-arrow="false" popper-class="inbox-filter-popper">
            <template #reference>
              <button type="button" class="list-filter-btn" aria-label="筛选会话" :aria-expanded="filterOpen">
                <svg class="filter-icon" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.4 2h9.2l-3.5 4.2v3.9l-2.2-1.2V6.2L1.4 2Z" /></svg>
                <span v-if="activeFilterCount" class="filter-count">{{ activeFilterCount }}</span>
              </button>
            </template>
            <div class="list-filter-panel">
              <div class="filter-group-label">团队</div>
              <div class="filter-row">
                <span class="filter-label">团队</span>
                <ElSelect v-model="endedTeam" clearable placeholder="全部团队" class="filter-control" :teleported="false">
                  <ElOption v-for="item in access.visibleTeams" :key="item.id" :label="item.name" :value="item.id" />
                </ElSelect>
              </div>
              <div class="filter-group-label">成员</div>
              <div class="filter-row">
                <span class="filter-label">人工成员</span>
                <ElSelect v-model="endedHuman" clearable placeholder="全部人类成员" class="filter-control" :teleported="false">
                  <ElOption v-for="item in team.humans" :key="item.id" :label="item.name" :value="item.id" />
                </ElSelect>
              </div>
              <div class="filter-row">
                <span class="filter-label">AI 成员</span>
                <ElSelect v-model="endedAi" clearable placeholder="全部 AI 成员" class="filter-control" :teleported="false">
                  <ElOption v-for="item in team.aiMembers" :key="item.id" :label="item.name" :value="item.id" />
                </ElSelect>
              </div>
              <div class="filter-group-label">渠道</div>
              <div class="filter-row">
                <span class="filter-label">渠道类型</span>
                <ElSelect v-model="endedChannel" clearable placeholder="全部渠道" class="filter-control" :teleported="false">
                  <ElOption v-for="(meta, type) in channelMeta" :key="type" :label="meta.label" :value="type" />
                </ElSelect>
              </div>
              <div class="filter-group-label">时间</div>
              <div class="filter-row">
                <span class="filter-label">日期</span>
                <ElDatePicker v-model="endedDate" type="daterange" value-format="YYYY-MM-DD" start-placeholder="开始" end-placeholder="结束" range-separator="－" clearable class="filter-control filter-date" :teleported="false" />
              </div>
              <div class="filter-footer">
                <span v-if="activeFilterCount" class="filter-summary">已生效 {{ activeFilterCount }} 项</span>
                <button v-if="listFiltersActive" type="button" class="clear-filters" @click="clearListFilters">清除筛选条件</button>
              </div>
            </div>
          </ElPopover>
        </header>
        <div v-if="!channelGroup && group === 'ended'" class="list-search">
          <ElInput v-model="endedKeyword" clearable placeholder="搜索聊天" class="list-search-input" />
        </div>
        <div ref="listElement" class="conv-list">
          <button
            v-for="session in visible"
            :key="session.id"
            :class="['conv', { active: active?.id === session.id }]"
            @click="pickSession(session)"
          >
            <span class="conv-avatar-wrap">
              <i class="conv-avatar" :style="avatarStyle(identityOfCustomer(session.customerId))"><img v-if="identityOfCustomer(session.customerId).avatarUrl" :src="identityOfCustomer(session.customerId).avatarUrl" alt="" /><template v-else>{{ identityOfCustomer(session.customerId).initial }}</template></i>
              <span v-if="isSessionBlacklisted(session)" class="conv-channel-badge is-blocked" title="客户已被拉黑" aria-label="客户已被拉黑">
                <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.6" />
                  <path d="M3.8 3.8l8.4 8.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                </svg>
              </span>
              <span v-else-if="store.sessionChannelType(session)" class="conv-channel-badge" :class="{ 'is-line': typeOf(session) === 'line' }"><ChannelBrandIcon :size="14" :type="typeOf(session)" /></span>
            </span>
            <span class="conv-body">
              <span class="conv-top">
                <span class="conv-name-wrap">
                  <b>{{ displayCustomerName(session.customerId) }}</b>
                  <span v-if="store.isSessionMuted(session.id, access.currentId)" class="conv-mute-icon" title="已静音" aria-label="已静音">
                    <QIcon name="bell-off" :size="12" />
                  </span>
                </span>
                <span class="conv-top-right">
                  <time v-if="waitLabel(session)" class="wait-time">{{ waitLabel(session) }}</time>
                  <time v-else>{{ formatChatTime(store.lastMessage(session)?.sentAt || session.createdAt, viewerOffset) }}</time>
                </span>
              </span>
              <span class="conv-mid">
                <small>{{ messageSummary(session) }}</small>
                <em v-if="sessionUnread(session) > 0" class="unread" :class="{ 'is-wide': sessionUnread(session) > 9 }">{{ formatUnreadBadge(sessionUnread(session)) }}</em>
              </span>
            </span>
          </button>
          <div v-if="!visible.length" class="list-empty">
            <span class="empty-icon"><QiInboxLine :size="18" /></span>
            <p>{{ listFiltersActive ? '未找到符合条件的会话' : '暂无会话' }}</p>
            <button v-if="listFiltersActive" type="button" class="clear-filters" @click="clearListFilters">清除筛选条件</button>
          </div>
        </div>
      </aside>

      <main v-if="active" class="chat-pane">
      <div v-if="noticeState.lastTrigger" class="notice-banner">
        <div>
          <b>新消息提醒</b>
          <span>{{ noticeState.lastTrigger?.customerName }} 发来第 {{ noticeState.lastTrigger?.count }} 条消息 · {{ formatChatTime(noticeState.lastTrigger?.at) }}</span>
        </div>
        <div class="banner-actions">
          <ElButton size="small" @click="openTrigger">查看</ElButton>
          <ElButton size="small" text @click="consumeNotice">忽略</ElButton>
        </div>
      </div>
      <header class="chat-head">
        <div class="identity">
          <i class="head-avatar" :style="avatarStyle(customerIdentity)"><img v-if="customerIdentity.avatarUrl" :src="customerIdentity.avatarUrl" alt="" /><template v-else>{{ customerIdentity.initial }}</template></i>
          <div class="head-info">
            <div class="head-title">
              <h2>{{ displayCustomerName(active.customerId) }}</h2>
              <span v-if="onlineState" class="online-state" :class="onlineState">
                <i class="status-dot"></i>{{ onlineState === 'online' ? '在线' : '离线' }}
              </span>
            </div>
            <div class="head-meta">
              <span class="channel-chip" v-if="sessionChannelType">
                <ChannelBrandIcon :size="18" :type="activeChannelType" />
                {{ info?.channelName || '已删除渠道' }}
              </span>
              <span v-if="channelDeleted" class="channel-warning">渠道已删除，仅可查看</span>
            </div>
          </div>
        </div>
        <div class="head-actions">
          <button
            v-if="canMuteActive"
            type="button"
            class="mute-action-btn"
            :class="{ 'is-muted': activeMuted }"
            @click="toggleMuteActive"
          >
            <QIcon :name="activeMuted ? 'bell-off' : 'bell'" :size="14" />
            <span>{{ activeMuted ? '取消静音' : '静音' }}</span>
          </button>
          <button type="button" class="icon-action info-toggle" :aria-label="detailOpen ? '收起客户详情' : '展开客户详情'" :title="detailOpen ? '收起客户详情' : '展开客户详情'" @click="detailOpen = !detailOpen"><QiUser :size="18" /></button>
          <ElDropdown v-if="showMoreMenu" trigger="click" placement="bottom-end" popper-class="inbox-more-menu" @command="onMoreCommand">
            <button class="icon-action" aria-label="更多操作"><QiMore :size="18" /></button>
            <template #dropdown>
              <ElDropdownMenu>
                <ElDropdownItem v-if="active.status !== 'ended'" command="transfer" :disabled="!access.permissions.transfer">
                  <QiTransfer :size="14" /><span>转接</span>
                </ElDropdownItem>
                <ElDropdownItem v-if="active.status !== 'ended'" command="end" :divided="true" :disabled="!access.permissions.end">
                  <QiCrossCircleCenter :size="14" /><span>结束</span>
                </ElDropdownItem>
                <ElDropdownItem
                  v-if="canManageBlacklist && !activeBlacklisted"
                  command="blacklist"
                  :divided="active.status !== 'ended'"
                  class="is-danger-item"
                >
                  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
                    <path d="M3.8 3.8l8.4 8.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                  </svg>
                  <span>加入黑名单</span>
                </ElDropdownItem>
                <ElDropdownItem
                  v-else-if="canManageBlacklist && activeBlacklisted"
                  command="unblacklist"
                  :divided="active.status !== 'ended'"
                >
                  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" />
                    <path d="M3.8 3.8l8.4 8.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                  </svg>
                  <span>移出黑名单</span>
                </ElDropdownItem>
              </ElDropdownMenu>
            </template>
          </ElDropdown>
        </div>
      </header>

      <div class="messages-stage">
        <button
          v-if="endedSiblingNav.prev"
          type="button"
          class="ended-nav-pill is-top"
          :disabled="switchingEnded"
          @click="switchEndedSibling(endedSiblingNav.prev)"
        >
          ↑ 上一个会话
        </button>
        <section ref="messagePane" class="messages" :class="{ 'has-ended-top': Boolean(endedSiblingNav.prev), 'has-ended-bottom': Boolean(endedSiblingNav.next) }">
        <template v-for="message in chatTimeline" :key="message.id">
          <div v-if="message.csatResult" class="msg-row customer csat-result-row">
            <i class="msg-avatar" :style="avatarStyle(customerIdentity)"><img v-if="customerIdentity.avatarUrl" :src="customerIdentity.avatarUrl" alt="" /><template v-else>{{ customerIdentity.initial }}</template></i>
            <div class="csat-result-shell">
              <CsatCard
                :feedback="message.csatResult.feedback"
                hint=""
                :rating="message.csatResult.rating ?? 0"
                readonly
                :reception-members="csatReceptionMembers(message.csatResult)"
                submit-label=""
                :system-copy="CSAT_SYSTEM_COPY.简体中文"
                :target-member-ids="message.csatResult.targetMemberIds"
                :target-member-names="message.csatResult.targetMemberNames"
                :target-type="message.csatResult.targetType"
                :time-text="csatResultTime"
                title="客户满意度"
              />
            </div>
          </div>
          <div v-else-if="isSystem(message)" :class="['system-event', message.eventType === 'session-start' ? 'is-start' : 'is-plain']">
            <template v-if="message.eventType === 'session-start'">
              <span class="system-line"></span>
              <span class="system-pill">{{ systemText(message) }}</span>
              <span class="system-line"></span>
            </template>
            <span v-else class="system-text">{{ systemText(message) }}</span>
          </div>
          <div v-else :class="['msg-row', message.role, { 'is-failed': isFailed(message) }]">
            <i class="msg-avatar" :class="{ 'is-ai': message.role === 'ai' }" :style="avatarStyle(identityOfMessage(message))"><img v-if="identityOfMessage(message).avatarUrl" :src="identityOfMessage(message).avatarUrl" alt="" /><template v-else>{{ senderInitial(message) }}</template><em v-if="message.role === 'ai'" class="ai-badge">AI</em></i>
            <div class="msg-main">
              <span class="msg-sender">{{ senderLabel(message) }}</span>
              <div class="bubble-shell">
                <div :class="['bubble', bubbleClass(message), { 'has-media': isMedia(message), 'is-sticker': message.kind === 'sticker' }]">
                  <p v-if="message.recalled" class="bubble-recalled">客户撤回了一条消息</p>
                  <button v-else-if="message.kind === 'image'" type="button" class="media-card is-image" :aria-label="`查看图片 ${message.attachment?.name || ''}`" :disabled="mediaFailed(message)" @click="openPreview(message)">
                    <img v-if="mediaUrl(message) && !mediaFailed(message)" :src="mediaUrl(message)" :alt="message.attachment?.name || '图片'" @error="markMediaFailed(message)" />
                    <span v-else-if="mediaFailed(message)" class="media-failed">媒体加载失败。</span>
                    <span v-else class="media-fallback">图片 · {{ message.attachment?.name || '未命名' }}</span>
                  </button>
                  <button v-else-if="message.kind === 'video'" type="button" class="media-card is-video" :aria-label="`播放视频 ${message.attachment?.name || ''}`" :disabled="mediaFailed(message)" @click="openPreview(message)">
                    <img v-if="mediaCover(message) && !mediaFailed(message)" class="media-cover" :src="mediaCover(message)" :alt="message.attachment?.name || '视频封面'" @error="markMediaFailed(message)" />
                    <span v-if="mediaFailed(message)" class="media-failed">媒体加载失败。</span>
                    <template v-else>
                      <span class="media-play"><i></i></span>
                      <span class="media-duration">{{ formatDuration(message.attachment?.durationSec) }}</span>
                    </template>
                  </button>
                  <div v-else-if="message.kind === 'attachment'" class="attachment-card">
                    <span class="attachment-icon">附件</span>
                    <div>
                      <a v-if="message.attachment?.url" :href="message.attachment.url" :download="message.attachment.name" class="attachment-name">{{ message.attachment.name }}</a>
                      <b v-else class="attachment-name">{{ message.attachment?.name || '未命名附件' }}</b>
                      <small>{{ formatFileSize(message.attachment?.size) }}</small>
                    </div>
                  </div>
                  <div v-else-if="message.kind === 'audio'" class="audio-card">
                    <audio v-if="message.attachment?.url" :src="message.attachment.url" controls preload="metadata"></audio>
                    <span v-else class="audio-fallback">语音 · 暂时无法播放</span>
                    <small>{{ formatDuration(message.attachment?.durationSec) }}<template v-if="message.attachment?.size"> · {{ formatFileSize(message.attachment?.size) }}</template></small>
                  </div>
                  <div v-else-if="message.kind === 'location'" class="location-card">
                    <span class="location-pin" aria-hidden="true"></span>
                    <div class="location-body">
                      <strong>{{ message.location?.title || '地理位置' }}</strong>
                      <span>{{ message.location?.address || '地址暂无' }}</span>
                      <small v-if="message.location">{{ message.location.latitude.toFixed(5) }}, {{ message.location.longitude.toFixed(5) }}</small>
                      <a v-if="message.location" :href="`https://www.google.com/maps?q=${message.location.latitude},${message.location.longitude}`" target="_blank" rel="noreferrer">查看地图</a>
                    </div>
                  </div>
                  <div v-else-if="message.kind === 'sticker'" class="bubble-sticker" :aria-label="`贴纸 ${message.content || ''}`">{{ message.content || '👍' }}</div>
                  <p v-else-if="message.kind === 'unsupported'" class="bubble-unsupported">暂不支持展示此类型的消息。</p>
                  <div v-else-if="messageMode(message) === 'bilingual'" class="bubble-text bubble-bilingual">
                    <p class="bubble-line">{{ message.content }}</p>
                    <span class="bubble-divider" aria-hidden="true"></span>
                    <p class="bubble-line is-translation">{{ translationText(message) }}</p>
                  </div>
                  <p v-else class="bubble-text">{{ messageMode(message) === 'translation' ? translationText(message) : message.content }}</p>
                  <div class="bubble-meta">
                    <span>{{ formatChatMessageTime(message.sentAt, { hasSeconds: message.hasSeconds, offsetMinutes: viewerOffset }) }}</span>
                    <span v-if="isFailed(message)" class="failed-text">发送失败</span>
                    <button v-if="isFailed(message)" type="button" class="retry-btn" @click="retryMessage(message)">重试</button>
                  </div>
                </div>
                <button
                  v-if="canTranslate(message) && !translationOf(message)"
                  type="button"
                  class="msg-translate"
                  :class="{ 'is-loading': translating[message.id] }"
                  title="翻译"
                  aria-label="翻译"
                  :disabled="Boolean(translating[message.id])"
                  @click="translateMessage(message)"
                >
                  <span v-if="translating[message.id]" class="msg-translate-spinner" aria-hidden="true"></span>
                  <QiTranslate v-else :size="15" />
                </button>
              </div>
              <div v-if="canTranslate(message) && translationOf(message)" class="msg-translation-status">
                <span class="status-label">文本已翻译</span>
                <button type="button" class="status-btn" @click="toggleMessageMode(message)">
                  {{ messageMode(message) === 'source' ? '显示译文' : messageMode(message) === 'bilingual' ? '隐藏译文' : '显示原文' }}
                </button>
              </div>
            </div>
          </div>
        </template>
        <div v-if="!chatTimeline.length" class="messages-empty">暂无消息</div>
      </section>
        <button
          v-if="endedSiblingNav.next"
          type="button"
          class="ended-nav-pill is-bottom"
          :disabled="switchingEnded"
          @click="switchEndedSibling(endedSiblingNav.next)"
        >
          ↓ 下一个会话
        </button>
      </div>

      <footer v-if="active.status === 'ended'" class="recall-bar">
        <div class="recall-copy">
          <p :class="{ 'is-blacklisted-tip': activeBlacklisted }">{{ activeBlacklisted ? '该客户已被拉黑' : '已结束的会话' }}</p>
          <small v-if="recallBar?.disabled" class="recall-hint">{{ recallBar.hint }}</small>
        </div>
        <div class="recall-actions">
          <ElButton v-if="activeBlacklisted && canManageBlacklist" class="ui-btn-outline" @click="unblacklistActive">移出</ElButton>
          <ElButton v-if="!activeBlacklisted || access.permissions.recall" class="ui-btn-secondary recall-btn" :disabled="recallBar?.disabled" @click="recallAction">{{ recallBar?.label }}</ElButton>
        </div>
      </footer>
      <footer v-else-if="isMineActive" class="composer">
        <div v-if="transPreviewVisible" class="trans-preview">
          <div class="trans-lang">
            <button
              type="button"
              class="trans-chip"
              :class="{ 'is-open': langMenuOpen }"
              aria-haspopup="listbox"
              :aria-expanded="langMenuOpen"
              aria-label="切换目标语种"
              @click.stop="toggleLangMenu"
            >{{ previewLanguageCode }}</button>
            <div v-if="langMenuOpen" class="trans-lang-menu" role="listbox" aria-label="目标语种">
              <button
                v-for="language in previewLanguages"
                :key="language"
                type="button"
                role="option"
                class="trans-lang-option"
                :class="{ 'is-selected': language === previewLanguage }"
                :aria-selected="language === previewLanguage"
                @click="selectPreviewLanguage(language)"
              >
                <span>{{ language }}</span>
                <span class="trans-lang-check">{{ language === previewLanguage ? '✓' : '' }}</span>
              </button>
            </div>
          </div>
          <span v-if="previewLoading" class="trans-text is-loading">翻译中...</span>
          <span v-else-if="previewText" class="trans-text">{{ previewText }}</span>
          <span v-else class="trans-placeholder">翻译为...</span>
          <div class="trans-actions">
            <button type="button" class="trans-use" :disabled="!canUsePreview" @click="usePreview">使用</button>
          </div>
        </div>
        <div class="composer-box" :class="{ 'is-disabled': !canSend }">
          <textarea
            ref="composerInput"
            v-model="input"
            class="composer-input"
            rows="3"
            :placeholder="canSend ? '输入消息，Enter 发送，Shift + Enter 换行' : '当前渠道不可回复，历史消息仍可查看'"
            :disabled="!canSend"
            @keydown.enter.exact.prevent="send"
          ></textarea>
          <div class="composer-bar">
            <button type="button" class="composer-icon" :class="{ active: emojiOpen }" :disabled="!canSend" aria-label="表情" @click="emojiOpen = !emojiOpen"><QiEmojiSmile :size="16" /></button>
            <button type="button" class="composer-icon" :disabled="!canSend" aria-label="附件" @click="pickFiles"><QiAttachment :size="16" /></button>
            <ElTooltip content="话术库" placement="top">
              <span class="canned-tip">
                <button type="button" class="composer-icon" :disabled="!canSend" aria-label="话术库" @click="openCanned"><QiBookOpen :size="16" /></button>
              </span>
            </ElTooltip>
            <ElTooltip v-if="canShowManualInvite" content="评价邀请" placement="top">
              <span class="canned-tip">
                <button
                  type="button"
                  class="composer-icon"
                  aria-label="评价邀请"
                  :disabled="!canManualInvite"
                  @click="sendManualInvite"
                >
                  <QIcon name="star-smile" :size="16" />
                </button>
              </span>
            </ElTooltip>
            <button type="button" class="send-btn" :disabled="!input.trim() || !canSend" aria-label="发送" @click="send"><QiSendRight :size="16" /></button>
          </div>
          <div v-if="emojiOpen" class="emoji-panel">
            <button v-for="emoji in EMOJIS" :key="emoji" type="button" @click="addEmoji(emoji)">{{ emoji }}</button>
          </div>
        </div>
        <input ref="fileInput" class="hidden-file" type="file" accept="image/*,video/*" multiple @change="onFilePicked" />
        <small v-for="note in composerNotes" :key="note" class="composer-note">{{ note }}</small>
      </footer>
      <footer v-else class="takeover-bar">
        <p class="takeover-copy">{{ takeoverBar?.text }}</p>
        <ElTooltip v-if="takeoverBar?.canRequest" :content="takeoverBar.reason || '接管后由你接待该会话'" placement="top" :disabled="takeoverBar.canTake">
          <span class="action-wrap">
            <ElButton class="ui-btn-secondary takeover-btn" :disabled="!takeoverBar.canTake" @click="takeover">接管</ElButton>
          </span>
        </ElTooltip>
      </footer>
    </main>
    <main v-else class="chat-pane is-empty">
      <div class="chat-empty">
        <span class="empty-icon"><QiCursorClick :size="18" /></span>
        <p>请选择会话</p>
      </div>
    </main>
    </div>

    <CustomerDetail
      v-if="active"
      v-model:open="detailOpen"
      v-model:collapsed="detailCollapsed"
      class="info-card"
      :class="{ 'is-open': detailOpen }"
      :customer="customer"
      :editable="editable"
      :session="active"
      @select="openRecent"
    />
    <button
      v-if="active"
      type="button"
      class="info-card-close"
      :class="{ 'is-visible': detailOpen }"
      aria-label="关闭客户详情"
      title="关闭客户详情"
      @click="detailOpen = false"
    >
      ×
    </button>

    <ElDialog v-model="transferOpen" title="转接会话" width="360px" append-to-body>
      <div class="transfer-list">
        <button v-for="member in eligible" :key="member.id" type="button" class="transfer-row" @click="transferTo(member.id)">
          <span class="transfer-avatar">{{ member.name.slice(0, 1) }}</span>
          <span class="transfer-name">{{ member.name }}</span>
        </button>
        <p v-if="!eligible.length" class="transfer-empty">当前没有可转接的成员。</p>
      </div>
    </ElDialog>

    <ElDialog v-model="cannedOpen" title="话术库" width="720px" append-to-body @closed="focusComposerInput">
      <div class="canned-body">
        <aside class="canned-side">
          <ElSelect v-model="cannedGroup" class="canned-group-select">
            <ElOption v-for="item in CANNED_GROUPS" :key="item.name" :label="item.name" :value="item.name" />
          </ElSelect>
          <div class="canned-side-list">
            <button v-for="item in cannedItems" :key="item.id" type="button" class="canned-side-item" @click="useCanned(item)">{{ item.content }}</button>
            <p v-if="!cannedItems.length" class="canned-side-empty">暂无快捷消息</p>
          </div>
        </aside>
        <section class="canned-main">
          <div class="canned-toolbar">
            <ElInput v-model="cannedKeyword" class="canned-search" placeholder="搜索内容" clearable>
              <template #prefix><QiSearch :size="15" /></template>
            </ElInput>
            <ElButton class="ui-btn-outline">添加分组</ElButton>
            <ElButton type="primary" class="ui-btn-primary">添加话术</ElButton>
          </div>
          <ElTable
            :data="cannedItems"
            class="canned-table"
            empty-text="暂无快捷消息"
            max-height="320"
            row-class-name="canned-row"
            @row-click="onCannedRowClick"
          >
            <ElTableColumn label="快捷内容" prop="content" min-width="220" show-overflow-tooltip />
            <ElTableColumn label="备注" prop="note" width="120" show-overflow-tooltip />
            <ElTableColumn label="操作" width="120">
              <template #default>
                <button type="button" class="canned-row-action">编辑</button>
                <button type="button" class="canned-row-action">删除</button>
              </template>
            </ElTableColumn>
          </ElTable>
        </section>
      </div>
    </ElDialog>

    <Teleport to="body">
      <div v-if="previewMedia" class="media-overlay" @click.self="closePreview" @wheel.prevent="onPreviewWheel">
        <button type="button" class="media-overlay-close" aria-label="关闭预览" @click="closePreview">×</button>
        <img v-if="previewMedia.kind === 'image'" class="media-overlay-image" :style="{ transform: `scale(${previewScale})` }" :src="previewMedia.url" :alt="previewMedia.name || '图片预览'" @click.stop />
        <div v-else-if="previewVideoError" class="media-video-error" @click.stop>
          <p>视频加载失败，请重试</p>
          <ElButton size="small" type="primary" @click="retryPreviewVideo">重试</ElButton>
        </div>
        <video
          v-else
          :key="previewVideoKey"
          ref="previewVideoRef"
          class="media-overlay-video"
          :src="previewMedia.url"
          controls
          autoplay
          playsinline
          @error="onPreviewVideoError"
          @click.stop
        ></video>
        <div v-if="previewMedia.kind === 'image'" class="media-zoom" @click.stop>
          <button type="button" aria-label="缩小" @click="zoomBy(-0.2)">−</button>
          <span>{{ Math.round(previewScale * 100) }}%</span>
          <button type="button" aria-label="放大" @click="zoomBy(0.2)">+</button>
          <button type="button" class="media-zoom-reset" @click="resetMediaZoom">还原</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.inbox-page {
  --canvas: #f5f5f5;
  --surface: #fff;
  --surface-muted: #eeeeef;
  --surface-control: #e6e6e7;
  --ink: #131317;
  --ink-2: #62626d;
  --ink-3: #8c8c8e;
  --line: #ececed;
  --line-strong: #e2e2e3;
  --info-surface: #daedff;
  --info-ink: #0b4a82;
  --agent-surface: #f2f0fe;
  --danger: #ca0005;
  --success: #1e9e5b;
  display: grid;
  --detail-width: 304px;
  grid-template-columns: 196px minmax(0, 1fr) var(--detail-width);
  transition: grid-template-columns 0.24s ease;
  gap: 0;
  height: calc(100vh - var(--ui-header-height, 48px));
  min-height: 560px;
  box-sizing: border-box;
  padding: 0;
  overflow: hidden;
  color: var(--ink);
  background: var(--canvas);
  font-size: 14px;
}

/* ---------- 第一栏 ---------- */
.group-rail { display: flex; flex-direction: column; min-width: 0; padding: 12px 10px; overflow: auto; scrollbar-gutter: stable; }
.rail-head { display: flex; flex: 0 0 auto; align-items: center; min-height: 52px; margin: 0 0 8px 2px; padding: 0 10px; }
.rail-groups { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
.rail-title { display: inline-flex; align-items: center; color: var(--ui-ink); font-size: 17px; font-weight: 600; line-height: 24px; }
.rail-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 10px; color: var(--ink-2); font: inherit; font-size: 13px; text-align: left; cursor: pointer; background: transparent; border: 0; border-radius: 8px; transition: background-color 0.15s ease, color 0.15s ease; }
.rail-row:hover { color: var(--ink); background: var(--surface-control); }
.rail-row.active { color: var(--ink); font-weight: 600; background: var(--surface-selected, #d9d9da); }
.rail-row span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.count { font-size: 11px; font-weight: 600; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.count.is-unread { display: inline-flex; min-width: 18px; height: 18px; padding: 0 5px; align-items: center; justify-content: center; color: #fff; background: var(--danger); border-radius: 999px; font-size: 11px; font-weight: 600; line-height: 1; }
/* 折叠只切换渠道行可见性，保留当前会话筛选。 */
.rail-channel { display: grid; gap: 2px; margin-top: 12px; }
.rail-channel-title .q-icon { flex: none; }
.rail-channel-title { padding: 6px 10px; color: var(--ink-3); font-size: 12px; font-weight: 500; line-height: 18px; }

/* ---------- 第二栏 ---------- */
/* 浮起白面板：画布灰底 + 四周 12px 灰间隙，无投影，圆角内裁切 */
.workspace-card {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  margin: 12px;
  overflow: hidden;
  background: var(--surface);
  border: 0;
  border-radius: 16px;
}
.list-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  background: transparent;
  border-right: 1px solid #ececed;
}
.list-head { display: flex; align-items: center; gap: 6px; box-sizing: border-box; min-height: 52px; padding: 0 16px; }
.list-head h2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 0; color: var(--ui-ink); font-size: 17px; font-weight: 600; line-height: 24px; }
.list-head-count { color: var(--ink-2); font-size: 13px; font-weight: 600; }
.list-filter-btn { position: relative; display: grid; place-items: center; width: 28px; height: 28px; margin-left: auto; padding: 0; color: var(--ink-2); cursor: pointer; background: transparent; border: 0; border-radius: 8px; transition: color 0.15s ease, background-color 0.15s ease; }
.list-filter-btn:hover { color: var(--ink); background: var(--surface-muted); }
.filter-icon { width: 14px; height: 14px; fill: currentColor; }
.filter-count { position: absolute; top: -3px; right: -4px; display: grid; place-items: center; box-sizing: border-box; min-width: 15px; height: 15px; padding: 0 4px; color: #fff; font-size: 10px; font-weight: 600; line-height: 1; background: var(--info-ink); border-radius: 999px; }
.list-search { padding: 0 16px 10px; }
.list-search-input { width: 220px; }
.list-search-input :deep(.el-input__wrapper) { min-height: 32px; }
.clear-filters { justify-self: start; padding: 0; color: var(--info-ink); font: inherit; font-size: 11px; cursor: pointer; background: transparent; border: 0; }
/* 筛选浮层由 ElPopover 挂到 body，样式需全局作用域 */
:global(.inbox-filter-popper) { box-sizing: border-box; padding: 12px; border-radius: 12px; }
:global(.inbox-filter-popper .list-filter-panel) { display: grid; gap: 6px; }
:global(.inbox-filter-popper .filter-group-label) { margin-top: 2px; color: #8c8c8e; font-size: 11px; line-height: 16px; }
:global(.inbox-filter-popper .filter-row) { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
:global(.inbox-filter-popper .filter-label) { flex: 0 0 auto; color: #62626d; font-size: 12px; }
:global(.inbox-filter-popper .filter-control) { flex: 1 1 auto; min-width: 0; }
:global(.inbox-filter-popper .filter-control .el-select__wrapper),
:global(.inbox-filter-popper .filter-control .el-input__wrapper) { min-height: 30px; }
:global(.inbox-filter-popper .filter-date) { width: 100%; }
:global(.inbox-filter-popper .filter-footer) { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; padding-top: 8px; border-top: 1px solid #ececed; }
:global(.inbox-filter-popper .filter-summary) { color: #8c8c8e; font-size: 11px; }
:global(.inbox-filter-popper .clear-filters) { margin-left: auto; padding: 0; color: #0b4a82; font: inherit; font-size: 11px; cursor: pointer; background: transparent; border: 0; }
.conv-list { display: flex; flex: 1; flex-direction: column; gap: 4px; min-height: 0; padding: 4px 6px 10px; overflow: auto; }
.conv {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  width: 100%;
  padding: 10px;
  overflow: visible;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 8px;
  transition: background-color 0.15s ease;
}
.conv:hover { background: #f5f5f6; }
.conv.active { background: #f0f0f1; }
.conv-avatar-wrap { position: relative; flex: 0 0 auto; width: 34px; height: 34px; overflow: visible; }
.conv-avatar {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  font-style: normal;
  font-size: 12px;
  font-weight: 600;
  border-radius: 50%;
  overflow: hidden;
}
.conv-channel-badge { position: absolute; right: -7px; bottom: -7px; z-index: 2; display: grid; width: 18px; height: 18px; place-items: center; overflow: hidden; background: #fff; border: 1px solid #ececed; border-radius: 50%; }
/* 聊天相关位置统一使用品牌彩色图标，角标内直接给 14px，避免缩放后被圆环裁掉 */
.conv-channel-badge :deep(.channel-brand-icon) { width: 14px; height: 14px; }
/* 仅 LINE 角标：去掉白底/边框，图标铺满圆形 */
.conv-channel-badge.is-line { padding: 0; background: transparent; border: 0; }
.conv-channel-badge.is-line :deep(.channel-brand-icon) { width: 18px; height: 18px; border-radius: 50%; object-fit: cover; }
.conv-channel-badge.is-blocked { color: #fff; background: #dc2626; border: 1.5px solid #fff; }
.conv-avatar img, .head-avatar img, .msg-avatar img, .summary-avatar img, .client-preview header i img, .client-msg i img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.conv-body { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; }
.conv-top { display: flex; gap: 8px; align-items: center; justify-content: space-between; min-width: 0; }
.conv-name-wrap { display: inline-flex; flex: 1; gap: 4px; align-items: center; min-width: 0; }
.conv-top b { flex: 0 1 auto; min-width: 0; overflow: hidden; font-size: 13px; font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
.conv-mute-icon { display: inline-flex; flex: 0 0 auto; align-items: center; color: var(--ink-3); }
.mute-action-btn { display: inline-flex; gap: 5px; align-items: center; height: 32px; padding: 0 10px; color: var(--ink-2); font: inherit; font-size: 12px; font-weight: 500; white-space: nowrap; cursor: pointer; background: var(--surface-muted); border: 1px solid transparent; border-radius: 8px; transition: color 0.15s ease, background-color 0.15s ease; }
.mute-action-btn:hover { color: var(--ink); background: var(--surface-control); }
.mute-action-btn.is-muted { color: var(--ink); background: #e8e8ec; }
.recall-actions { display: flex; flex: 0 0 auto; gap: 8px; align-items: center; }
.recall-copy p.is-blacklisted-tip { color: #dc2626; font-weight: 500; }
.conv-top-right { display: flex; flex: 0 0 auto; gap: 4px; align-items: center; }
.conv-top time { color: var(--ink-3); font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.conv-top time.wait-time { color: var(--ink-3); }
.conv-mid { display: flex; gap: 6px; align-items: center; min-width: 0; }
.conv-mid small { flex: 1; min-width: 0; overflow: hidden; color: var(--ink-2); font-size: 12px; white-space: nowrap; text-overflow: ellipsis; }
.unread { display: inline-flex; flex: 0 0 auto; min-width: 18px; height: 18px; margin-left: auto; padding: 0 5px; align-items: center; justify-content: center; font-size: 11px; font-style: normal; font-variant-numeric: tabular-nums; font-weight: 600; line-height: 1; color: #fff; background: var(--danger); border-radius: 999px; }
.unread.is-wide { padding: 0 6px; }
.list-empty { display: grid; gap: 12px; place-items: center; padding: 48px 20px; color: var(--ink); font-size: 13px; line-height: 1.5; text-align: center; }
.list-empty p { margin: 0; }
.list-empty .clear-filters { justify-self: center; }
.empty-icon { display: grid; width: 36px; height: 36px; color: #666; background: #f6f6f7; border-radius: 10px; place-items: center; }

/* ---------- 第三栏 ---------- */
.chat-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  background: transparent;
  border: 0;
  border-radius: 0;
}
.chat-pane.is-empty { align-items: center; justify-content: center; }
.chat-empty { display: grid; gap: 12px; color: var(--ink); font-size: 13px; line-height: 1.5; text-align: center; place-items: center; }
.chat-empty p { margin: 0; }
.notice-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 10px 12px 0;
  padding: 10px 12px;
  color: var(--info-ink);
  background: var(--info-surface);
  border-radius: 10px;
}
.notice-banner b { display: block; font-size: 13px; }
.notice-banner span { display: block; margin-top: 2px; font-size: 12px; }
.banner-actions { display: flex; flex: 0 0 auto; align-items: center; gap: 4px; }
.chat-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}
.identity { display: flex; flex: 1 1 200px; gap: 10px; min-width: 0; }
.head-info { min-width: 0; }
.head-avatar {
  display: grid;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  place-items: center;
  font-style: normal;
  font-size: 13px;
  font-weight: 600;
  border-radius: 50%;
}
.head-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }
.head-assignee { color: var(--ink-2); font-size: 12px; }
.identity h2 { margin: 0; font-size: 16px; font-weight: 600; }
.online-state { display: inline-flex; align-items: center; gap: 4px; color: var(--ink-3); font-size: 11px; }
.status-dot { width: 6px; height: 6px; background: var(--ink-3); border-radius: 50%; }
.online-state.online { color: var(--success); }
.online-state.online .status-dot { background: var(--success); }
.online-state.offline .status-dot { background: #b7b7bc; }
.head-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.status-pill { padding: 2px 8px; font-size: 11px; color: var(--ink-2); background: var(--surface-muted); border-radius: 999px; }
.channel-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 220px; overflow: hidden; color: var(--ink-2); font-size: 12px; white-space: nowrap; text-overflow: ellipsis; }
.channel-chip :deep(.channel-brand-icon) { width: 18px; height: 18px; }
.team-chip { color: var(--ink-3); font-size: 12px; }
.channel-warning { color: var(--danger); font-size: 12px; }
.head-actions { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
.action-wrap { display: inline-flex; }
.icon-action { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; color: var(--ink-2); cursor: pointer; background: var(--surface-muted); border: 1px solid transparent; border-radius: 8px; transition: color 0.15s ease, background-color 0.15s ease; }
.icon-action:hover:not(:disabled) { color: var(--ink); background: var(--surface-control); }
.icon-action:disabled { cursor: not-allowed; opacity: 0.42; }
.icon-action.is-danger:hover:not(:disabled) { color: var(--danger); }
.transfer-select { width: 100px; }
.transfer-select :deep(.el-select__wrapper) { min-height: 32px; }

.messages-stage { position: relative; display: flex; flex: 1; flex-direction: column; min-height: 0; overflow: hidden; }
.messages { display: flex; flex: 1; flex-direction: column; gap: 2px; min-height: 0; padding: 18px 20px; overflow: auto; background: #fff; }
.messages.has-ended-top { padding-top: 52px; }
.messages.has-ended-bottom { padding-bottom: 52px; }
.ended-nav-pill { position: absolute; left: 50%; z-index: 6; display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 14px; color: var(--ink); font: inherit; font-size: 12px; font-weight: 500; white-space: nowrap; cursor: pointer; background: rgb(255 255 255 / 95%); border: 1px solid var(--line-strong); border-radius: 999px; box-shadow: 0 4px 12px rgb(19 19 23 / 8%); transform: translateX(-50%); transition: background-color 0.15s ease, border-color 0.15s ease; }
.ended-nav-pill:hover:not(:disabled) { background: #f5f5f6; border-color: #c9c9cd; }
.ended-nav-pill:disabled { cursor: wait; opacity: 0.6; }
.ended-nav-pill.is-top { top: 12px; }
.ended-nav-pill.is-bottom { bottom: 12px; }
.media-video-error { display: grid; gap: 12px; place-items: center; padding: 28px 36px; color: #fff; font-size: 13px; background: rgb(24 24 28 / 92%); border: 1px solid rgb(255 255 255 / 14%); border-radius: 12px; }
.media-video-error p { margin: 0; }
.messages-empty { margin: auto; padding: 40px 0; color: var(--ink-3); font-size: 12px; text-align: center; }
.system-event { display: flex; align-items: center; gap: 12px; margin: 14px 0; }
.system-event.is-plain { justify-content: center; margin: 10px 0; }
.system-line { flex: 1; height: 1px; background: #e4e4e6; }
.system-pill { flex: 0 0 auto; padding: 6px 12px; color: #8c8c8e; font-size: 12px; white-space: nowrap; background: #f0f0f1; border-radius: 999px; }
.system-text { color: #8a8a93; font-size: 12px; text-align: center; }
.msg-row { display: flex; gap: 10px; align-items: flex-start; margin: 12px 0; }
.csat-result-row { margin: 14px 0; }
.csat-result-shell { width: min(300px, 82%); }
.csat-result-shell :deep(.csat-card) { width: 100%; }
.msg-row.agent, .msg-row.ai { flex-direction: row-reverse; }
.msg-avatar {
  position: relative;
  display: grid;
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  margin-top: 2px;
  place-items: center;
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
  overflow: hidden;
}
.ai-badge { position: absolute; right: -5px; bottom: -4px; display: grid; width: 15px; height: 15px; place-items: center; color: #fff; font-size: 7px; font-style: normal; font-weight: 600; background: var(--ink); border: 1px solid #fff; border-radius: 5px; }
.msg-main { display: flex; flex-direction: column; gap: 5px; max-width: 72%; min-width: 0; width: fit-content; align-items: flex-start; }
.msg-row.agent .msg-main, .msg-row.ai .msg-main { align-items: flex-end; }
.msg-sender { padding: 0 2px; color: #62626d; font-size: 12px; line-height: 1.4; }
.bubble-shell { display: flex; align-items: flex-start; gap: 8px; max-width: 100%; }
.msg-row.agent .bubble-shell, .msg-row.ai .bubble-shell { flex-direction: row-reverse; }
.bubble { padding: 12px 16px; color: #131317; background: #f3f3f3; border-radius: 16px; }
.bubble.is-me, .bubble.is-agent, .bubble.is-ai { background: #f7f4ff; }
.bubble-text { margin: 0; font-size: 13px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.bubble-sticker { display: grid; width: 96px; height: 96px; place-items: center; font-size: 52px; line-height: 1; }
.bubble-unsupported { margin: 0; color: var(--ink-3); font-size: 12px; line-height: 1.55; }
.bubble-recalled { margin: 0; color: var(--ink-3); font-size: 12px; font-style: italic; line-height: 1.55; }
.audio-card { display: grid; gap: 6px; min-width: 220px; max-width: 280px; }
.audio-card audio { width: 100%; height: 34px; }
.audio-card small { color: var(--ink-3); font-size: 10px; line-height: 1.4; }
.audio-fallback { color: var(--ink-3); font-size: 12px; }
.location-card { display: flex; gap: 10px; align-items: flex-start; min-width: 220px; max-width: 280px; }
.location-pin { position: relative; flex: 0 0 auto; width: 34px; height: 34px; background: #e8f6ec; border-radius: 10px; }
.location-pin::before { position: absolute; top: 9px; left: 50%; width: 10px; height: 10px; content: ''; background: #06c755; border-radius: 50% 50% 50% 0; transform: translateX(-50%) rotate(-45deg); }
.location-pin::after { position: absolute; top: 13px; left: 50%; width: 4px; height: 4px; content: ''; background: #fff; border-radius: 50%; transform: translateX(-50%); }
.location-body { display: grid; gap: 2px; min-width: 0; }
.location-body strong { font-size: 13px; line-height: 1.4; }
.location-body span { color: var(--ink-3); font-size: 11px; line-height: 1.45; overflow-wrap: anywhere; }
.location-body small { color: var(--ink-4); font-size: 10px; line-height: 1.4; }
.location-body a { color: #003fa4; font-size: 11px; line-height: 1.5; text-decoration: none; }
.location-body a:hover { text-decoration: underline; }
/* 双语：同一个气泡内原文在上、浅色分隔线、译文在下 */
.bubble-bilingual { display: grid; gap: 8px; }
.bubble-line { margin: 0; font-size: 13px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.bubble-divider { display: block; height: 1px; background: #e3e3e5; }
.bubble-meta { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 6px; color: #8c8c8e; font-size: 11px; }
.msg-translate { display: grid; flex: 0 0 auto; width: 28px; height: 28px; padding: 0; place-items: center; color: #62626d; cursor: pointer; background: #fff; border: 1px solid #e3e3e5; border-radius: 8px; box-shadow: 0 2px 6px rgb(19 19 23 / 8%); opacity: 0; visibility: hidden; transition: opacity 0.13s ease, visibility 0.13s ease, color 0.15s ease, border-color 0.15s ease; }
.msg-translate:hover:not(:disabled) { color: #003fa4; border-color: #c2cad9; }
.msg-translate:disabled { cursor: default; }
.msg-translate-spinner { width: 14px; height: 14px; border: 2px solid #d6dce8; border-top-color: #003fa4; border-radius: 50%; animation: msg-translate-spin 0.7s linear infinite; }
@keyframes msg-translate-spin { to { transform: rotate(360deg); } }
/* 悬浮气泡（含外侧图标区）或键盘 focus 时才显示 */
.bubble-shell:hover .msg-translate, .bubble-shell:focus-within .msg-translate { opacity: 1; visibility: visible; }
.msg-translation-status { display: flex; gap: 6px; align-items: baseline; padding: 0 2px; color: #8c8c8e; font-size: 11px; line-height: 16px; }
.status-btn { padding: 0; color: #003fa4; font: inherit; font-size: 11px; line-height: 16px; cursor: pointer; background: transparent; border: 0; }
.status-btn:hover { text-decoration: underline; }
.retry-btn { padding: 0; color: #62626d; font: inherit; font-size: 11px; text-decoration: underline; cursor: pointer; background: transparent; border: 0; }
.retry-btn:hover { color: #131317; }
.failed-text { color: var(--danger); }
.msg-row.is-failed .bubble { border: 1px solid rgb(202 0 5 / 28%); }
.bubble.has-media { padding: 6px; }
/* 贴纸与图片/视频一致：气泡内边距收敛到 6px，避免 12/16 的文本内距把表情撑成空心块 */
.bubble.is-sticker { padding: 6px; }
.media-card { position: relative; display: block; padding: 0; overflow: hidden; cursor: zoom-in; background: #ececee; border: 0; border-radius: 12px; }
.media-card.is-image img { display: block; width: auto; max-width: 240px; max-height: 240px; min-width: 120px; object-fit: cover; }
.media-card.is-video { width: 280px; max-width: 100%; }
.media-card.is-video .media-cover { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
.media-play { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.media-play i { position: relative; width: 44px; height: 44px; background: rgb(19 19 23 / 72%); border-radius: 50%; transition: background-color 0.15s ease; }
.media-play i::after { position: absolute; top: 50%; left: 50%; width: 0; height: 0; content: ''; border-top: 7px solid transparent; border-bottom: 7px solid transparent; border-left: 11px solid #fff; transform: translate(-40%, -50%); }
.media-card:hover .media-play i { background: rgb(19 19 23 / 88%); }
.media-duration { position: absolute; right: 8px; bottom: 8px; padding: 1px 6px; color: #fff; font-size: 11px; background: rgb(19 19 23 / 72%); border-radius: 5px; }
.media-overlay { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 48px; background: rgb(9 9 12 / 84%); }
.media-overlay-image { max-width: 100%; max-height: 100%; cursor: zoom-in; user-select: none; transition: transform 0.12s ease; }
.media-overlay-video { max-width: 100%; max-height: 100%; background: #000; border-radius: 8px; }
.media-overlay-close { position: absolute; top: 20px; right: 24px; display: grid; width: 36px; height: 36px; place-items: center; padding: 0; color: #fff; font-size: 22px; line-height: 1; cursor: pointer; background: rgb(255 255 255 / 12%); border: 0; border-radius: 50%; }
.media-overlay-close:hover { background: rgb(255 255 255 / 22%); }
.media-zoom { position: absolute; bottom: 24px; left: 50%; display: flex; align-items: center; gap: 6px; padding: 6px; background: rgb(255 255 255 / 12%); border-radius: 999px; transform: translateX(-50%); }
.media-zoom button { display: grid; width: 30px; height: 30px; place-items: center; padding: 0; color: #fff; font-size: 16px; cursor: pointer; background: transparent; border: 0; border-radius: 50%; }
.media-zoom button:hover { background: rgb(255 255 255 / 16%); }
.media-zoom span { min-width: 46px; color: #fff; font-size: 12px; text-align: center; }
.media-zoom .media-zoom-reset { width: auto; padding: 0 10px; font-size: 12px; }
.media-fallback { color: var(--ink-2); font-size: 12px; }
/* 媒体加载失败：保留气泡与占位块，仅展示失败文案；失败后不可再打开预览 */
.media-failed { display: grid; min-width: 160px; min-height: 88px; place-items: center; padding: 16px; color: var(--ink-3); font-size: 12px; line-height: 1.5; }
.media-card:disabled { cursor: default; }
.attachment-card { display: flex; gap: 8px; align-items: center; min-width: 150px; }
.attachment-icon { display: grid; flex: 0 0 auto; width: 30px; height: 30px; place-items: center; color: var(--ink-2); font-size: 10px; background: rgb(19 19 23 / 6%); border-radius: 8px; }
.attachment-name { display: block; overflow: hidden; color: inherit; font-size: 12px; font-weight: 500; text-decoration: none; text-overflow: ellipsis; }
a.attachment-name { text-decoration: underline; }
.attachment-card small { display: block; margin-top: 2px; color: var(--ink-3); font-size: 10px; }
.bubble.is-me .attachment-icon { color: var(--ink-2); background: rgb(19 19 23 / 6%); }
.bubble.is-me .attachment-card small { color: var(--ink-3); }

.composer { position: relative; padding: 12px 16px 14px; border-top: 1px solid var(--line); }
.composer-box { position: relative; background: var(--surface); border: 1px solid var(--line-strong); border-radius: 14px; transition: border-color 0.15s ease; }
.composer-box:focus-within { border-color: #c9c9cd; }
.composer-box.is-disabled { background: #f7f7f8; }
.composer-input { display: block; width: 100%; min-height: 76px; max-height: 180px; box-sizing: border-box; padding: 12px 14px 2px; color: var(--ink); font: inherit; font-size: 13px; line-height: 1.6; resize: none; background: transparent; border: 0; outline: none; }
.composer-input::placeholder { color: var(--ink-3); }
.composer-input:disabled { cursor: not-allowed; }
.composer-bar { display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding: 6px 8px 10px; }
.composer-icon { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; color: var(--ink-2); cursor: pointer; background: transparent; border: 0; border-radius: 8px; transition: color 0.15s ease, background-color 0.15s ease; }
.composer-icon:hover:not(:disabled), .composer-icon.active { color: var(--ink); background: var(--surface-muted); }
.composer-icon:disabled { color: var(--ink-3); cursor: not-allowed; opacity: 0.5; }
.send-btn { display: grid; place-items: center; width: 32px; height: 32px; margin-left: 2px; padding: 0; color: #fff; cursor: pointer; background: var(--ink); border: 0; border-radius: 8px; transition: opacity 0.15s ease; }
.send-btn:disabled { cursor: not-allowed; opacity: 0.28; }
.composer-note { display: block; margin-top: 8px; color: var(--ink-3); font-size: 11px; }
.emoji-panel { position: absolute; bottom: 50px; left: 10px; z-index: 5; display: flex; flex-wrap: wrap; gap: 2px; width: 272px; padding: 8px; background: #fff; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 8px 24px rgb(19 19 23 / 8%); }
.emoji-panel button { width: 30px; height: 30px; font-size: 17px; line-height: 1; cursor: pointer; background: transparent; border: 0; border-radius: 6px; }
.emoji-panel button:hover { background: var(--surface-muted); }
.hidden-file { display: none; }
/* ---------- 发送翻译预览条（输入框正上方） ---------- */
.trans-preview { display: flex; align-items: center; gap: 10px; box-sizing: border-box; min-height: 42px; margin-bottom: 8px; padding: 0 12px; background: #f6f6f7; border-radius: 12px; }
.trans-lang { position: relative; flex: 0 0 auto; }
.trans-chip { display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 22px; padding: 0 7px; color: #131317; font: inherit; font-size: 12px; font-weight: 500; line-height: 1; cursor: pointer; background: #fff; border: 1px solid #e4e4e6; border-radius: 6px; transition: background-color 0.15s ease, border-color 0.15s ease; }
.trans-chip:hover { background: #f2f4f8; border-color: #c2cad9; }
.trans-chip.is-open { background: #eef1f7; border-color: #b9c4d8; }
.trans-chip:focus-visible { outline: 2px solid #003fa4; outline-offset: 1px; }
.trans-lang-menu { position: absolute; bottom: calc(100% + 6px); left: 0; z-index: 30; display: grid; gap: 2px; min-width: 148px; padding: 4px; background: #fff; border: 1px solid #e4e4e6; border-radius: 10px; box-shadow: 0 8px 24px rgb(19 19 23 / 12%); }
.trans-lang-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; padding: 6px 8px; color: #131317; font: inherit; font-size: 13px; text-align: left; cursor: pointer; background: transparent; border: 0; border-radius: 6px; }
.trans-lang-option:hover { background: #f3f4f6; }
.trans-lang-option.is-selected { color: #003fa4; font-weight: 500; }
.trans-lang-check { min-width: 12px; color: #003fa4; font-size: 12px; text-align: right; }
.trans-text { flex: 1; min-width: 0; overflow: hidden; color: #131317; font-size: 13px; line-height: 18px; white-space: nowrap; text-overflow: ellipsis; }
.trans-text.is-loading { color: #8c8c8e; }
.trans-placeholder { flex: 1; min-width: 0; color: #8c8c8e; font-size: 13px; line-height: 18px; }
.trans-actions { display: flex; flex: 0 0 auto; align-items: center; }
.trans-use { display: inline-flex; align-items: center; height: 28px; padding: 0 8px; color: #003fa4; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; background: transparent; border: 0; border-radius: 6px; }
.trans-use:hover:not(:disabled) { background: #eef1f7; }
.trans-use:disabled { color: #a7b0c2; cursor: not-allowed; }
.takeover-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 72px; box-sizing: border-box; padding: 16px 18px; border-top: 1px solid var(--line); }
.takeover-copy { max-width: 64%; margin: 0; color: var(--ink-2); font-size: 13px; line-height: 1.6; }
.takeover-btn { flex: 0 0 auto; min-width: 96px; }
.recall-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 72px; box-sizing: border-box; padding: 16px 18px; border-top: 1px solid var(--line); }
.recall-copy { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; margin: 0; gap: 2px; }
.recall-copy p { margin: 0; color: var(--ink-2); font-size: 13px; line-height: 1.6; }
.recall-hint { color: var(--ink-3); font-size: 11px; line-height: 1.5; }
.recall-btn { flex: 0 0 auto; min-width: 96px; }
.transfer-list { display: grid; gap: 4px; }
.transfer-row { display: flex; gap: 10px; align-items: center; width: 100%; padding: 10px; text-align: left; cursor: pointer; background: transparent; border: 0; border-radius: 10px; }
.transfer-row:hover { background: #f5f5f5; }
.transfer-avatar { display: grid; flex: 0 0 auto; width: 32px; height: 32px; place-items: center; color: #fff; font-size: 12px; font-weight: 600; background: #62626d; border-radius: 50%; }
.transfer-name { color: var(--ink); font-size: 13px; }
.transfer-empty { margin: 4px 0; color: var(--ink-3); font-size: 12px; text-align: center; }

:global(.inbox-more-menu) {
  padding: 4px;
  background: #fff;
  border: 1px solid #e2e2e3;
  border-radius: 12px;
  box-shadow: 0 12px 32px rgb(19 19 23 / 10%);
}
:global(.inbox-more-menu .el-dropdown-menu) { padding: 0; background: transparent; }
:global(.inbox-more-menu .el-dropdown-menu__item) { display: flex; gap: 8px; align-items: center; min-width: 132px; padding: 9px 12px; color: #131317; font-size: 13px; border-radius: 8px; }
:global(.inbox-more-menu .el-dropdown-menu__item:not(.is-disabled):hover) { color: #131317; background: #f5f5f5; }
:global(.inbox-more-menu .el-dropdown-menu__item.is-danger-item) { color: #dc2626; }
:global(.inbox-more-menu .el-dropdown-menu__item.is-danger-item:not(.is-disabled):hover) { color: #dc2626; background: #fef2f2; }
:global(.inbox-more-menu .el-dropdown-menu__item--divided) { margin-top: 4px; border-top: 1px solid #ececed; }
:global(.inbox-more-menu .el-dropdown-menu__item--divided::before) { display: none; }

/* ---------- 第四栏 ---------- */
.inbox-page .info-card { min-width: 0; min-height: 0; margin: 12px 12px 12px 0; overflow: hidden; border: 0; }
.inbox-page.is-detail-collapsed .info-card { margin-right: 0; }
.inbox-page.is-detail-collapsed { --detail-width: 32px; }
/* 无会话时不保留右侧详情列，白色工作区铺满右栏 */
.inbox-page.is-empty { --detail-width: 0px; }
.info-toggle { display: none; }
.info-card-close { display: none; }
.customer-summary { display: flex; align-items: center; gap: 10px; padding: 16px; }
.summary-avatar { display: grid; flex: 0 0 auto; width: 44px; height: 44px; place-items: center; color: var(--ink); font-size: 14px; font-style: normal; font-weight: 600; border-radius: 50%; }
.summary-main { flex: 1; min-width: 0; }
.summary-main h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; font-size: 15px; font-weight: 600; }
.summary-main small { display: block; margin-top: 4px; overflow: hidden; color: var(--ink-3); font-size: 11px; white-space: nowrap; text-overflow: ellipsis; }
.summary-main .summary-id { margin-top: 1px; font-family: ui-monospace, 'SF Mono', Consolas, monospace; }
.summary-status { display: inline-flex; align-items: center; gap: 4px; color: var(--ink-3); font-size: 10px; font-weight: 400; }
.summary-status.online { color: var(--success); }
.summary-status.online .status-dot { background: var(--success); }
.summary-edit { display: grid; flex: 0 0 auto; width: 30px; height: 30px; place-items: center; padding: 0; color: var(--ink-2); cursor: pointer; background: var(--surface-muted); border: 0; border-radius: 8px; }
.summary-edit:hover { color: var(--ink); background: var(--surface-control); }
.contact-actions { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; padding: 0 16px 12px; }
.contact-actions button { min-width: 0; padding: 8px 10px; text-align: left; cursor: pointer; background: var(--surface-muted); border: 0; border-radius: 8px; }
.contact-actions button:hover:not(:disabled) { background: var(--surface-control); }
.contact-actions button:disabled { cursor: default; }
.contact-actions span { display: block; color: var(--ink-3); font-size: 10px; }
.contact-actions b { display: block; margin-top: 2px; overflow: hidden; color: var(--ink); font-size: 11px; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; }
.customer-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 0 16px 12px; border-bottom: 1px solid var(--line); color: var(--ink-3); font-size: 11px; }
.customer-meta .meta-remark { flex-basis: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.visit-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px 12px; padding: 0 16px 16px; }
.visit-grid > div { min-width: 0; }
.visit-grid span { display: block; margin-bottom: 2px; color: var(--ink-3); font-size: 10px; }
.visit-grid b { display: block; overflow-wrap: anywhere; color: var(--ink); font-size: 12px; font-weight: 500; line-height: 1.4; }
.visit-grid .is-wide { grid-column: 1 / -1; }
.info-section + .info-section { border-top: 1px solid var(--line); }
.info-section > header { display: flex; align-items: center; justify-content: space-between; padding: 13px 16px; cursor: pointer; }
.info-section h3 { margin: 0; font-size: 13px; font-weight: 600; }
.section-tools { display: flex; align-items: center; gap: 10px; }
.edit-btn { padding: 0; color: var(--info-ink); font: inherit; font-size: 11px; cursor: pointer; background: transparent; border: 0; }
.chevron { width: 7px; height: 7px; border-right: 1.5px solid var(--ink-3); border-bottom: 1.5px solid var(--ink-3); transform: rotate(45deg); transition: transform 0.15s ease; }
.chevron.open { transform: rotate(-135deg); }
.info-section dl { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 8px 10px; margin: 0; padding: 0 16px 16px; font-size: 12px; }
.info-section dt { color: var(--ink-3); }
.info-section dd { min-width: 0; margin: 0; color: var(--ink); overflow-wrap: anywhere; }
.info-section dd.mono { font-family: ui-monospace, 'SF Mono', Consolas, monospace; font-size: 11px; }
.info-section dd.break { line-height: 1.45; word-break: break-all; }
.recent-list { display: grid; gap: 2px; padding: 0 10px 10px; }
.recent-item { display: grid; gap: 4px; width: 100%; padding: 9px 8px; text-align: left; cursor: pointer; background: transparent; border: 0; border-radius: 8px; }
.recent-item:hover:not(:disabled) { background: #f5f5f5; }
.recent-item:disabled { cursor: default; }
.recent-no-access { color: var(--ink-3); font-size: 11px; }
.recent-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.recent-top small { overflow: hidden; color: var(--ink); font-size: 12px; white-space: nowrap; text-overflow: ellipsis; }
.recent-bottom { display: flex; justify-content: space-between; gap: 8px; padding-left: 2px; color: var(--ink-3); font-size: 11px; }
.info-empty { margin: 0; padding: 4px 16px 16px; color: var(--ink-3); font-size: 12px; }
.toggle-list { display: grid; gap: 2px; padding: 0 16px 14px; }
.toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.toggle-row:last-of-type { border-bottom: 0; }
.toggle-row b { display: block; font-size: 12px; font-weight: 500; }
.toggle-row small { display: block; margin-top: 2px; color: var(--ink-3); font-size: 11px; line-height: 1.4; }
.select-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 10px; color: var(--ink-2); font-size: 12px; }
.select-row :deep(.el-select) { width: 122px; }
.notice-demo { display: grid; gap: 8px; margin-top: 12px; padding: 10px; background: #f7f7f8; border-radius: 10px; font-size: 11px; color: var(--ink-3); }
.notice-demo > div { display: flex; gap: 6px; }
.client-preview { overflow: hidden; background: #f5f5f5; border: 1px solid var(--line); border-radius: 14px; }
.client-preview > header { display: flex; gap: 10px; align-items: center; padding: 12px 14px; background: #fff; border-bottom: 1px solid var(--line); }
.client-preview > header > i { display: grid; width: 34px; height: 34px; place-items: center; font-style: normal; font-weight: 600; border-radius: 50%; }
.client-preview > header b { display: block; font-size: 13px; }
.client-preview > header small { display: block; margin-top: 2px; color: var(--ink-3); font-size: 11px; }
.client-messages { display: flex; flex-direction: column; gap: 2px; max-height: 360px; padding: 12px; overflow: auto; }
.client-messages::before { content: ''; margin-top: auto; }
.client-system { align-self: center; margin: 8px 0; color: var(--ink-3); font-size: 10px; text-align: center; }
.client-msg { display: flex; gap: 6px; align-items: flex-end; margin: 6px 0; }
.client-msg.agent, .client-msg.ai { flex-direction: row-reverse; }
.client-msg > i { position: relative; display: grid; flex: 0 0 auto; width: 24px; height: 24px; place-items: center; font-size: 10px; font-style: normal; font-weight: 600; border-radius: 50%; }
.client-bubble { max-width: 78%; padding: 7px 10px; background: #fff; border: 1px solid var(--line); border-radius: 10px; }
.client-msg.agent .client-bubble, .client-msg.ai .client-bubble { background: var(--agent-surface, #f2f0fe); border-color: #e6e2fb; }
.client-bubble span { display: block; color: var(--ink-3); font-size: 10px; }
.client-bubble p { margin: 3px 0 0; font-size: 12px; line-height: 1.5; }
.client-image { display: block; max-width: 200px; max-height: 160px; margin-top: 4px; border-radius: 8px; object-fit: cover; }
.client-file { display: inline-block; margin-top: 4px; padding: 4px 8px; color: var(--ink-2); font-size: 11px; background: rgb(19 19 23 / 6%); border-radius: 6px; }
.client-bubble em { display: block; margin-top: 5px; padding-top: 5px; color: var(--ink-2); font-size: 11px; font-style: normal; border-top: 1px dashed rgb(19 19 23 / 12%); }
.client-empty { padding: 24px; color: var(--ink-3); font-size: 11px; text-align: center; }
.client-preview > footer { padding: 9px 14px; color: var(--ink-3); font-size: 10px; line-height: 1.5; background: #fff; border-top: 1px solid var(--line); }
/* ---------- 话术库 ---------- */
.canned-tip { display: inline-flex; }
.canned-body { display: grid; grid-template-columns: 200px minmax(0, 1fr); min-height: 360px; }
.canned-side { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding-right: 16px; border-right: 1px solid var(--line); }
.canned-group-select { width: 100%; }
.canned-side-list { display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow: auto; }
.canned-side-item { width: 100%; padding: 8px 10px; overflow: hidden; color: var(--ink-2); font: inherit; font-size: 13px; line-height: 1.5; text-align: left; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; background: transparent; border: 0; border-radius: 8px; transition: color 0.15s ease, background-color 0.15s ease; }
.canned-side-item:hover { color: var(--ink); background: var(--surface-muted); }
.canned-side-empty { margin: 0; padding: 24px 10px; color: var(--ink-3); font-size: 12px; text-align: center; }
.canned-main { display: flex; flex-direction: column; gap: 12px; min-width: 0; padding-left: 16px; }
.canned-toolbar { display: flex; align-items: center; gap: 8px; }
.canned-search { flex: 1; min-width: 0; }
.canned-table { width: 100%; }
.canned-table :deep(.canned-row) { cursor: pointer; }
.canned-table :deep(.canned-row:hover > td.el-table__cell) { background: var(--surface-muted); }
.canned-row-action { padding: 0 6px; color: var(--ink-2); font: inherit; font-size: 13px; cursor: pointer; background: transparent; border: 0; }
.canned-row-action:hover { color: var(--ink); }
.edit-form { display: grid; gap: 12px; }
.edit-form label { display: grid; gap: 6px; color: var(--ink-2); font-size: 13px; }

@media (max-width: 1440px) {
  .inbox-page { --detail-width: 288px; grid-template-columns: 176px minmax(0, 1fr) var(--detail-width); }
  .workspace-card { grid-template-columns: 260px minmax(0, 1fr); }
}
@media (max-width: 1366px) {
  .inbox-page { grid-template-columns: 168px minmax(0, 1fr); }
  .workspace-card { grid-template-columns: 252px minmax(0, 1fr); }
  .inbox-page .info-card { margin: 0; }
  .info-card { position: fixed; top: calc(var(--ui-header-height, 48px) + 8px); right: 8px; bottom: 8px; z-index: 30; display: none; width: 316px; margin: 0; box-shadow: 0 18px 40px rgb(19 19 23 / 14%); }
  .info-card.is-open { display: flex; }
  .info-card :deep(.head-icon.is-collapse) { display: none; }
  .info-toggle { display: inline-flex; }
  .info-card-close.is-visible { position: fixed; top: calc(var(--ui-header-height, 48px) + 19px); right: 16px; z-index: 31; display: grid; width: 24px; height: 24px; padding: 0; place-items: center; color: var(--ink-2); font-size: 16px; line-height: 1; cursor: pointer; background: transparent; border: 0; border-radius: 6px; }
  .info-card-close.is-visible:hover { color: var(--ink); background: #f5f5f5; }
}
@media (max-width: 860px) {
  .inbox-page { grid-template-columns: minmax(0, 1fr); }
  .workspace-card { grid-template-columns: 236px minmax(0, 1fr); }
  .group-rail { display: none; }
}
</style>
