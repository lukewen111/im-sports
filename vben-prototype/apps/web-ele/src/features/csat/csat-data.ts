import { seedCustomers, seedSessions } from '#/features/service/demo-seed';
import { addDays, startOfZonedDay } from '#/utils/report-time';

export const CSAT_CONFIG_KEY = 'im-support-vben:csat-config-v1';
export const CSAT_INVITE_VALID_HOURS = 8;
export const CSAT_FEEDBACK_MAX = 100;
/** 客服端会话流中的邀评系统事件文案，时间沿用聊天窗口的 formatChatTime */
export const CSAT_INVITE_SENT_EVENT = '发送了评价邀请';

export type CsatLanguage = '简体中文' | '繁体中文' | '英语' | '越南语' | '泰语' | '高棉语' | '缅甸语' | '老挝语';

export interface CsatCopy {
  hint: string;
  submit: string;
  title: string;
}

export const CSAT_LANGUAGES: CsatLanguage[] = ['简体中文', '繁体中文', '英语', '越南语', '泰语', '高棉语', '缅甸语', '老挝语'];

export const CSAT_PRESETS: Record<CsatLanguage, CsatCopy> = {
  简体中文: { hint: '分享您的意见或建议（选填）', submit: '提交', title: '请评价本次服务' },
  繁体中文: { hint: '分享您的意見或建議（選填）', submit: '提交', title: '請評價本次服務' },
  英语: { hint: 'Share your feedback (optional)', submit: 'Submit', title: 'Please rate our service' },
  越南语: { hint: 'Chia sẻ ý kiến hoặc góp ý của bạn (không bắt buộc)', submit: 'Gửi', title: 'Vui lòng đánh giá dịch vụ của chúng tôi' },
  泰语: { hint: 'แบ่งปันความคิดเห็นหรือข้อเสนอแนะของคุณ (ไม่บังคับ)', submit: 'ส่ง', title: 'โปรดให้คะแนนบริการของเรา' },
  高棉语: { hint: 'ចែករំលែកមតិយោបល់ ឬអនុសាសន៍របស់អ្នក (ស្រេចចិត្ត)', submit: 'ដាក់ស្នើ', title: 'សូមវាយតម្លៃសេវាកម្មរបស់យើង' },
  缅甸语: { hint: 'သင့်အမြင်နှင့် အကြံပြုချက်ကို မျှဝေပါ (ရွေးချယ်နိုင်)', submit: 'ပေးပို့', title: 'ကျွန်ုပ်တို့၏ဝန်ဆောင်မှုကို အဆင့်သတ်မှတ်ပါ' },
  老挝语: { hint: 'ແບ່ງປັນຄວາມຄິດເຫັນ ຫຼື ຂໍ້ສະເໜີແນະຂອງທ່ານ (ບໍ່ບັງຄັບ)', submit: 'ສົ່ງ', title: 'ກະລຸນາໃຫ້ຄະແນນບໍລິການຂອງພວກເຮົາ' },
};

export interface CsatConfig extends CsatCopy {
  enabled: boolean;
  language: CsatLanguage;
  updatedAt?: string;
}

export const defaultCsatConfig = (): CsatConfig => ({
  enabled: false,
  language: '英语',
  ...CSAT_PRESETS.英语,
});

export type CsatConversationRole = 'agent' | 'ai' | 'customer' | 'system';

export interface CsatConversationMessage {
  content: string;
  role: CsatConversationRole;
  sentAt: string;
  senderName?: string;
}

export interface CsatInvite {
  /** 会话创建时所属团队 */
  assigneeId?: string;
  assigneeName?: string;
  channelId: string;
  copy: CsatCopy;
  createdAt: string;
  customerId: string;
  customerName: string;
  endedAt: string;
  endedReason: string;
  feedback: string;
  id: string;
  inviteAt: string;
  inviteStatus: 'failed' | 'success';
  language: CsatLanguage;
  messages: CsatConversationMessage[];
  participantIds: string[];
  rating?: number;
  sessionId: string;
  source: 'demo' | 'seed';
  submittedAt?: string;
  teamId: string;
}

export interface CsatReportFilters {
  channelIds: string[];
  memberIds: string[];
  teamIds: string[];
}

export interface CsatReportRange {
  end: number;
  start: number;
}

export interface CsatReportSnapshot {
  distribution: Array<{ count: number; percent: null | number; rating: number }>;
  inviteCount: number;
  rate: null | number;
  rows: CsatInvite[];
  satisfaction: null | number;
  total: number;
}

export type CsatTimePreset = '30d' | '7d' | 'custom' | 'today' | 'yesterday';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const mulberry32 = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d_2b_79_f5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
  return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
};

const iso = (value: number) => new Date(value).toISOString();

const CHANNEL_SEEDS = [
  { channelId: 'channel-web-widget-main', teamId: '100001' },
  { channelId: 'channel-chat-page-support', teamId: '100001' },
  { channelId: 'channel-telegram-payment', teamId: '100002' },
  { channelId: 'channel-messenger-imsports', teamId: '100001' },
  { channelId: 'channel-chat-page-sales', teamId: '100002' },
  { channelId: 'channel-telegram-sales', teamId: '100002' },
  { channelId: 'channel-messenger-support', teamId: '100003' },
  { channelId: 'channel-chat-page-after-sales', teamId: '100003' },
  { channelId: 'channel-telegram-support', teamId: '100001' },
  { channelId: 'channel-messenger-sea', teamId: '100002' },
];

const MEMBER_SEEDS: Record<string, Array<{ id: string; name: string }>> = {
  '100001': [
    { id: 'member-owner', name: '卢森堡' },
    { id: 'member-ai-general', name: '小星' },
    { id: 'member-sophie', name: '苏菲' },
  ],
  '100002': [
    { id: 'member-sophie', name: '苏菲' },
    { id: 'member-chenyi', name: '陈一' },
    { id: 'member-ai-sales', name: '小麦' },
  ],
  '100003': [
    { id: 'member-mika', name: '米卡' },
    { id: 'member-ai-after-sales', name: '小橙' },
  ],
};

const CUSTOMERS = [
  '夜风', '小北', '老王', '苏打水', 'An Nguyễn', '阿哲', '小明同学', 'Nok', 'Mai Trần', '阿狸',
  '可乐加冰', 'Emily', '老K', '小鹿', '钢铁直男', '一颗糖', '阿伟', '阿KEN', 'Mook', 'Nadia',
];

const FEEDBACK_BY_RATING: Record<number, string[]> = {
  5: [
    '客服态度很好，问题很快就解决了，感谢帮助。',
    '回复很及时，讲解也很清楚。',
    '服务非常专业，体验很好。',
    '问题已处理完成，辛苦客服了。',
    'Very helpful, thank you!',
    '处理速度很快，点赞。',
    '',
  ],
  4: [
    '整体不错，等待时间稍长。',
    '问题解决了，希望响应再快一点。',
    '客服很耐心，体验良好。',
    '',
  ],
  3: ['问题基本解决，但过程有些反复。', '回复速度一般，结果还可以。'],
  2: ['等待时间太久，问题只解决了一部分。', '沟通过程不太顺畅。'],
  1: ['一直没有得到有效回复，体验很差。'],
};

/** 31 条有效评价的星级序列：17/8/3/2/1，近期也混合多档评分 */
const RATING_SEQUENCE = [
  5, 5, 4, 5, 3, 5, 4, 5, 2, 5, 4, 5, 5, 1, 4, 5, 3, 5, 4, 5, 5, 2, 4, 5, 3, 5, 4, 5, 5, 4, 5,
];

const ISSUES = [
  { customer: '你好，我充值的订单还没有到账。', agent: '您好，已为您核实订单，补发将在 30 分钟内到账。' },
  { customer: '礼包码提示已经失效，能帮我看看吗？', agent: '这边确认该礼包码已过期，已为您补发一个新的兑换码。' },
  { customer: '更新后游戏一直黑屏，进不去。', agent: '麻烦提供一下机型与系统版本，我帮您登记排查。' },
  { customer: '账号换绑手机号收不到验证码。', agent: '已为您重新发送验证码，请留意短信拦截记录。' },
  { customer: '活动奖励没有发放到账号。', agent: '奖励会在 24 小时内补发，请耐心等待。' },
  { customer: '我想申请未成年人退款。', agent: '已记录监护材料，退款流程会在 1-3 个工作日内处理。' },
];

function baseMessages(input: {
  assigneeName?: string;
  createdAt: number;
  customerName: string;
  endedAt: number;
  issue: { agent: string; customer: string };
}): CsatConversationMessage[] {
  const start = input.createdAt;
  return [
    { content: '会话开始', role: 'system', sentAt: iso(start) },
    ...(input.assigneeName ? [{ content: `已分配给 ${input.assigneeName}`, role: 'system' as const, sentAt: iso(start + 2 * MINUTE) }] : []),
    { content: input.issue.customer, role: 'customer', sentAt: iso(start + 4 * MINUTE) },
    { content: input.issue.agent, role: 'agent', sentAt: iso(start + 9 * MINUTE), senderName: input.assigneeName },
    { content: '好的，谢谢！', role: 'customer', sentAt: iso(input.endedAt - 8 * MINUTE) },
    ...(input.assigneeName ? [{ content: '不客气，祝您游戏愉快。', role: 'agent' as const, sentAt: iso(input.endedAt - 5 * MINUTE), senderName: input.assigneeName }] : []),
    { content: '会话结束', role: 'system', sentAt: iso(input.endedAt) },
  ];
}

function regularInvites(now: number): CsatInvite[] {
  const random = mulberry32(20_261_202);
  const invites: CsatInvite[] = [];
  for (let index = 0; index < 45; index += 1) {
    const channel = CHANNEL_SEEDS[index % CHANNEL_SEEDS.length]!;
    const members = MEMBER_SEEDS[channel.teamId] ?? MEMBER_SEEDS['100001']!;
    const assignee = index % 11 === 7 ? undefined : members[index % members.length];
    const participants = assignee && index % 4 === 1
      ? [members[(index + 1) % members.length]!.id].filter((id) => id !== assignee.id)
      : [];
    const ageMinutes = Math.max(90, Math.round(90 + index * 960 + (random() - 0.5) * 120));
    const createdAt = now - ageMinutes * MINUTE;
    const duration = Math.min(Math.round(26 + random() * 42), Math.max(5, ageMinutes - 60));
    const endedAt = createdAt + duration * MINUTE;
    const inviteAt = endedAt + MINUTE;
    const issue = ISSUES[index % ISSUES.length]!;
    const customerName = CUSTOMERS[index % CUSTOMERS.length]!;
    const evaluated = index < RATING_SEQUENCE.length;
    const rating = evaluated ? RATING_SEQUENCE[index]! : undefined;
    const feedbackPool = rating ? FEEDBACK_BY_RATING[rating] ?? [] : [];
    const feedback = rating ? feedbackPool[index % feedbackPool.length] ?? '' : '';
    const submittedAt = rating ? endedAt + Math.round(8 + random() * 42) * MINUTE : undefined;
    invites.push({
      assigneeId: assignee?.id,
      assigneeName: assignee?.name,
      channelId: channel.channelId,
      copy: CSAT_PRESETS.简体中文,
      createdAt: iso(createdAt),
      customerId: `csat-customer-${String(index + 1).padStart(2, '0')}`,
      customerName,
      endedAt: iso(endedAt),
      endedReason: '客户问题已解决',
      feedback,
      id: `csat-seed-${String(index + 1).padStart(3, '0')}`,
      inviteAt: iso(inviteAt),
      inviteStatus: 'success',
      language: '简体中文',
      messages: baseMessages({ assigneeName: assignee?.name, createdAt, customerName, endedAt, issue }),
      participantIds: participants,
      rating,
      sessionId: `session-csat-${String(index + 1).padStart(3, '0')}`,
      source: 'seed',
      submittedAt: submittedAt ? iso(submittedAt) : undefined,
      teamId: channel.teamId,
    });
  }
  return invites;
}

function demoInvites(now: number): CsatInvite[] {
  const widgetEnded = now - 30 * MINUTE;
  const widgetCreated = widgetEnded - 25 * MINUTE;
  const chatCreated = now - 3 * DAY - 6 * HOUR;
  const chatEnded = chatCreated + 55 * MINUTE;
  const expiredEnded = now - 9 * HOUR;
  const expiredCreated = expiredEnded - 40 * MINUTE;

  return [
    {
      assigneeId: 'member-owner',
      assigneeName: '卢森堡',
      channelId: 'channel-web-widget-main',
      copy: CSAT_PRESETS.简体中文,
      createdAt: iso(widgetCreated),
      customerId: 'customer-10001',
      customerName: '夜风',
      endedAt: iso(widgetEnded),
      endedReason: '客户问题已解决',
      feedback: '',
      id: 'csat-demo-widget-pending',
      inviteAt: iso(widgetEnded + MINUTE),
      inviteStatus: 'success',
      language: '简体中文',
      messages: baseMessages({
        assigneeName: '卢森堡',
        createdAt: widgetCreated,
        customerName: '夜风',
        endedAt: widgetEnded,
        issue: { agent: '您好，已为您核实到订单，补发会在 30 分钟内到账。', customer: '你好，我刚充值的 328 元还没到账。' },
      }),
      participantIds: [],
      sessionId: 'session-csat-widget-demo',
      source: 'demo',
      teamId: '100001',
    },
    {
      assigneeId: 'member-owner',
      assigneeName: '卢森堡',
      channelId: 'channel-chat-page-support',
      copy: CSAT_PRESETS.简体中文,
      createdAt: iso(chatCreated),
      customerId: 'customer-10007',
      customerName: '小北',
      endedAt: iso(chatEnded),
      endedReason: '客户问题已解决',
      feedback: '换绑很快就处理好了，客服很专业。',
      id: 'csat-demo-chat-submitted',
      inviteAt: iso(chatEnded + MINUTE),
      inviteStatus: 'success',
      language: '简体中文',
      messages: [],
      participantIds: [],
      rating: 5,
      sessionId: 'session-20261104006',
      source: 'demo',
      submittedAt: iso(chatEnded + 20 * MINUTE),
      teamId: '100001',
    },
    {
      assigneeId: 'member-mika',
      assigneeName: '米卡',
      channelId: 'channel-chat-page-after-sales',
      copy: CSAT_PRESETS.简体中文,
      createdAt: iso(expiredCreated),
      customerId: 'customer-10024',
      customerName: '阿邦',
      endedAt: iso(expiredEnded),
      endedReason: '客户超时未回复',
      feedback: '',
      id: 'csat-demo-expired',
      inviteAt: iso(expiredEnded + MINUTE),
      inviteStatus: 'success',
      language: '简体中文',
      messages: baseMessages({
        assigneeName: '米卡',
        createdAt: expiredCreated,
        customerName: '阿邦',
        endedAt: expiredEnded,
        issue: { agent: '已为您登记退款申请，预计 1-3 个工作日到账。', customer: '订单退款怎么还没到账？' },
      }),
      participantIds: [],
      sessionId: 'session-csat-expired-demo',
      source: 'demo',
      teamId: '100003',
    },
  ];
}

/** 将部分报告种子替换为真实已结束会话，收件箱可同时展示多条评价结果卡 */
const MEMBER_NAMES: Record<string, string> = {
  'member-ai-after-sales': '小橙',
  'member-ai-general': '小星',
  'member-ai-sales': '小麦',
  'member-chenyi': '陈一',
  'member-mika': '米卡',
  'member-owner': '卢森堡',
  'member-sophie': '苏菲',
};

const REAL_SESSION_MATCHES = [
  { index: 2, sessionId: 'session-20261103001' },
  { index: 4, sessionId: 'session-20261127021' },
  { index: 6, sessionId: 'session-20261104005' },
  { index: 8, sessionId: 'session-20261104007' },
] as const;

function attachRealSessions(invites: CsatInvite[], now: number) {
  const sessions = seedSessions();
  const customers = new Map(seedCustomers.map((customer) => [customer.id, customer.name]));
  for (const match of REAL_SESSION_MATCHES) {
    const invite = invites[match.index];
    const session = sessions.find((item) => item.id === match.sessionId);
    if (!invite || !session) continue;
    const endedAt = session.endedAt ? +new Date(session.endedAt) : +new Date(session.createdAt);
    const submittedAt = Math.min(now - 30_000, endedAt + 20 * MINUTE);
    invites[match.index] = {
      ...invite,
      assigneeId: session.assigneeId,
      assigneeName: session.assigneeId ? MEMBER_NAMES[session.assigneeId] : undefined,
      channelId: session.channelId,
      createdAt: session.createdAt,
      customerId: session.customerId,
      customerName: customers.get(session.customerId) ?? invite.customerName,
      endedAt: iso(endedAt),
      endedReason: session.endedReason ?? invite.endedReason,
      inviteAt: iso(endedAt + MINUTE),
      messages: [],
      participantIds: session.participants.filter((id) => id !== session.assigneeId),
      sessionId: session.id,
      submittedAt: iso(submittedAt),
      teamId: session.teamId,
    };
  }
}

/** 客户端演示邀评若对应真实演示会话，时间对齐到该会话的结束时间 */
function alignDemoInvitesToSessions(invites: CsatInvite[]) {
  const sessions = seedSessions();
  for (let index = 0; index < invites.length; index += 1) {
    const invite = invites[index]!;
    const session = sessions.find((item) => item.id === invite.sessionId);
    if (!session) continue;
    const endedAt = session.endedAt ? +new Date(session.endedAt) : +new Date(session.createdAt);
    const submittedDelay = invite.submittedAt ? +new Date(invite.submittedAt) - +new Date(invite.endedAt) : undefined;
    invites[index] = {
      ...invite,
      createdAt: session.createdAt,
      endedAt: iso(endedAt),
      inviteAt: iso(endedAt + MINUTE),
      submittedAt: submittedDelay === undefined ? undefined : iso(endedAt + submittedDelay),
    };
  }
}

/** 48 条成功邀评：45 条常规种子 + 3 条客户端演示会话 */
export function buildCsatSeed(now: number): CsatInvite[] {
  const invites = regularInvites(now);
  attachRealSessions(invites, now);
  const demos = demoInvites(now);
  alignDemoInvitesToSessions(demos);
  return [...invites, ...demos];
}

/** 会话成功发送的邀评事件：按邀评 ID 去重，失败邀评不生成 */
export function sessionInviteEvents(invites: CsatInvite[], sessionId?: string): CsatInvite[] {
  if (!sessionId) return [];
  const seen = new Set<string>();
  const events: CsatInvite[] = [];
  for (const invite of invites) {
    if (invite.sessionId !== sessionId || invite.inviteStatus !== 'success' || seen.has(invite.id)) continue;
    seen.add(invite.id);
    events.push(invite);
  }
  return events.sort((left, right) => +new Date(left.inviteAt) - +new Date(right.inviteAt));
}

export function inviteExpired(invite: CsatInvite, now = Date.now()): boolean {
  if (invite.rating) return false;
  return now - +new Date(invite.endedAt) >= CSAT_INVITE_VALID_HOURS * HOUR;
}

export function resolveCsatRange(
  preset: CsatTimePreset,
  offset: number,
  now: number,
  customStart?: string,
  customEnd?: string,
): CsatReportRange | undefined {
  const today = startOfZonedDay(now, offset);
  if (preset === 'today') return { end: now + 1, start: today };
  if (preset === 'yesterday') return { end: today, start: addDays(today, -1) };
  if (preset === '7d') return { end: now + 1, start: addDays(today, -6) };
  if (preset === '30d') return { end: now + 1, start: addDays(today, -29) };
  if (!customStart || !customEnd) return undefined;
  const start = parseDate(customStart, offset);
  const endDay = parseDate(customEnd, offset);
  if (start === undefined || endDay === undefined) return undefined;
  if (endDay < start || endDay > today) return undefined;
  const days = Math.round((endDay - start) / DAY) + 1;
  if (days > 365) return undefined;
  return { end: endDay === today ? now + 1 : endDay + DAY, start };
}

function parseDate(value: string, offset: number): number | undefined {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!matched) return undefined;
  return Date.UTC(Number(matched[1]), Number(matched[2]) - 1, Number(matched[3])) - offset * MINUTE;
}

function inRange(invite: CsatInvite, range: CsatReportRange): boolean {
  const createdAt = +new Date(invite.createdAt);
  return createdAt >= range.start && createdAt < range.end;
}

export function buildCsatReport(records: CsatInvite[], filters: CsatReportFilters, range: CsatReportRange): CsatReportSnapshot {
  const invites = records.filter((record) => record.inviteStatus === 'success'
    && inRange(record, range)
    && (!filters.teamIds.length || filters.teamIds.includes(record.teamId))
    && (!filters.channelIds.length || filters.channelIds.includes(record.channelId))
    && (!filters.memberIds.length || (record.assigneeId ? filters.memberIds.includes(record.assigneeId) : false)));
  const rows = invites.filter((record) => Boolean(record.rating));
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) counts[row.rating!] = (counts[row.rating!] ?? 0) + 1;
  const total = rows.length;
  const positive = (counts[4] ?? 0) + (counts[5] ?? 0);
  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    count: counts[rating] ?? 0,
    percent: total ? ((counts[rating] ?? 0) / total) * 100 : null,
    rating,
  }));
  return {
    distribution,
    inviteCount: invites.length,
    rate: invites.length ? (total / invites.length) * 100 : null,
    rows,
    satisfaction: total ? (positive / total) * 100 : null,
    total,
  };
}

export function splitGraphemes(value: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });
    return Array.from(segmenter.segment(value), (item) => item.segment);
  }
  return Array.from(value);
}

export const countGraphemes = (value: string) => splitGraphemes(value).length;

export function truncateGraphemes(value: string, max: number): string {
  const graphemes = splitGraphemes(value);
  return graphemes.length > max ? graphemes.slice(0, max).join('') : value;
}

export function formatCsatPercent(value: null | number): string {
  return value === null || !Number.isFinite(value) ? '—' : `${value.toFixed(1)}%`;
}
