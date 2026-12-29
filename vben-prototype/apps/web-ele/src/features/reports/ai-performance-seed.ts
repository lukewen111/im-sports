import type { AiConversationMessage, AiPerformanceSession, AiResolutionOutcome, AiSessionValidity } from './ai-performance-types';

import { addDays, parseZonedDate, startOfZonedDay } from '#/utils/report-time';

export const AI_PERFORMANCE_LAUNCH_DATE = '2026-10-01';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export interface AiSeedMember {
  deleted?: boolean;
  id: string;
  nickname: string;
  teamIds: string[];
}

export interface AiSeedTeam {
  id: string;
  name: string;
}

const DEFAULT_CHANNEL_POOL = [
  'channel-web-widget-main',
  'channel-telegram-payment',
  'channel-chat-page-vip',
  'channel-line-th-support',
  'channel-messenger-official',
  'channel-web-widget-promo',
  'channel-telegram-presale',
  'channel-chat-page-activity',
  'channel-deleted-legacy-line',
];

const CUSTOMER_NAMES = [
  '夜风', '阿邦', '小柚子', 'Nadia', '十三', '可乐加冰', '奶茶三分糖', 'Somchai',
  'Mateo', '小蛇', '阿洛', 'Mook', 'Tina', '阿KEN', '陈先生', '小明同学', '林晓', 'Kanya',
];

const RESOLVED_DIALOGUES: Array<{ ai: string; customer: string; followUp: string }> = [
  {
    customer: '你好，刚才充值的 500 钻石还没到账，订单号 202612290188',
    ai: '已为您核实订单 202612290188，支付渠道回调已完成，系统已自动补发 500 钻石到账，请重新登录查看余额。',
    followUp: '收到了，谢谢！',
  },
  {
    customer: 'VIP 3 每周返水怎么领取？入口找不到',
    ai: 'VIP 3 返水每周一 12:00 自动开放领取，您可以在「活动中心 → VIP 专属礼遇」点击一键领取，有效期内随时可领。',
    followUp: '找到了，已经领到，感谢。',
  },
  {
    customer: 'How do I bind my Telegram account for login alerts?',
    ai: 'Open Account Settings → Security → Telegram Alerts, tap Bind Bot and send the 6-digit verification code. Alerts take effect immediately.',
    followUp: 'Bound successfully, thanks!',
  },
  {
    customer: '提现审核一般要多久？刚提交了一笔 2000 的单子',
    ai: '常规提现审核约 5--15 分钟完成，大额订单最长不超过 30 分钟。当前您的订单已在自动审核队列中，完成后会推送通知。',
    followUp: '明白了，谢谢解答。',
  },
];

const UNRESOLVED_DIALOGUES: Array<{ ai: string; customer: string }> = [
  {
    customer: '我想查一下上个月被冻结的那笔代理返佣明细，导出成表格发我邮箱',
    ai: '抱歉，目前我暂时无法直接查询代理返佣冻结明细或发送外部邮件，建议您核对后台账单或稍后重试。',
  },
  {
    customer: '账号突然提示风控限制无法下注，能马上帮我解除吗？',
    ai: '系统检测到账号存在风控标记，常规自助流程暂无法解除，请先完成实名认证后再次尝试。',
  },
  {
    customer: '我要修改实名认证绑定的身份证和银行卡',
    ai: '实名信息变更需提交手持证件材料审核，我暂时无法直接为您修改。',
  },
];

const TRANSFERRED_DIALOGUES: Array<{ ai: string; customer: string; human: string; humanName: string; reply: string }> = [
  {
    customer: '充值扣款两次了，银行卡扣了两笔 1000，快帮我转人工退款！',
    ai: '非常抱歉给您带来不便，重复扣款核退需要财务与人工专员核对流水，正在为您转接人工客服处理。',
    humanName: '陈一',
    human: '您好，我是人工客服陈一。已收到您反馈的重复扣款流水，核实第二笔已原路发起退款，1--3 个工作日到账。',
    reply: '好的，收到退款短信了，谢谢。',
  },
  {
    customer: '帮我查一下跨日结算的异常注单，系统显示待结算但比赛早就结束了',
    ai: '该注单涉及赛事官方赛果复核，需要人工专员同步风控团队核查，已为您转接售后人工客服。',
    humanName: '苏菲',
    human: '您好，我是苏菲。刚刚与赛事方确认完赛果，该笔注单已为您手动完成结算并派彩到账户余额。',
    reply: '看到了，余额已经更新，辛苦了。',
  },
  {
    customer: 'My VIP upgrade bonus did not trigger after yesterday deposit, please transfer to an agent.',
    ai: 'I understand you need a manual review for your VIP upgrade bonus. Transferring you to a human specialist now.',
    humanName: '米卡',
    human: 'Hi, this is Mika. I have verified your deposit record and manually issued the VIP upgrade bonus to your wallet.',
    reply: 'Got it, appreciate the quick help!',
  },
];

const INVALID_DIALOGUES: Array<{ ai?: string; customer?: string }> = [
  { customer: '你好', ai: '您好！请问有什么可以帮您？' },
  { customer: '👋', ai: '您好，请问今天遇到什么问题需要协助？' },
  { customer: 'asdfghjkl???', ai: '抱歉暂未理解您的意思，您可以描述具体问题，如充值、提现或活动咨询。' },
  { ai: '您好，欢迎联系在线客服，请问有什么可以帮您？' },
];

function hashNumber(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildMessages(
  sessionId: string,
  createdAt: number,
  endedAt: number,
  customerName: string,
  aiNickname: string,
  validity: AiSessionValidity,
  outcome: AiResolutionOutcome | undefined,
  variant: number,
): AiConversationMessage[] {
  const list: AiConversationMessage[] = [];
  const iso = (ms: number) => new Date(ms).toISOString();

  if (validity === 'invalid') {
    const sample = INVALID_DIALOGUES[variant % INVALID_DIALOGUES.length]!;
    if (sample.customer) {
      list.push({
        id: `${sessionId}-m1`,
        role: 'customer',
        senderName: customerName,
        content: sample.customer,
        sentAt: iso(createdAt + 12_000),
      });
    }
    if (sample.ai) {
      list.push({
        id: `${sessionId}-m2`,
        role: 'ai',
        senderName: aiNickname,
        content: sample.ai,
        sentAt: iso(createdAt + 24_000),
      });
    }
    list.push({
      id: `${sessionId}-end`,
      role: 'system',
      senderName: '系统',
      content: '会话结束 - 10分钟无新消息',
      sentAt: iso(endedAt),
    });
    return list;
  }

  if (outcome === 'resolved') {
    const sample = RESOLVED_DIALOGUES[variant % RESOLVED_DIALOGUES.length]!;
    list.push(
      { id: `${sessionId}-m1`, role: 'customer', senderName: customerName, content: sample.customer, sentAt: iso(createdAt + 15_000) },
      { id: `${sessionId}-m2`, role: 'ai', senderName: aiNickname, content: sample.ai, sentAt: iso(createdAt + 36_000) },
      { id: `${sessionId}-m3`, role: 'customer', senderName: customerName, content: sample.followUp, sentAt: iso(createdAt + 110_000) },
      { id: `${sessionId}-end`, role: 'system', senderName: '系统', content: '会话结束 - 10分钟无新消息', sentAt: iso(endedAt) },
    );
    return list;
  }

  if (outcome === 'unresolved') {
    const sample = UNRESOLVED_DIALOGUES[variant % UNRESOLVED_DIALOGUES.length]!;
    list.push(
      { id: `${sessionId}-m1`, role: 'customer', senderName: customerName, content: sample.customer, sentAt: iso(createdAt + 18_000) },
      { id: `${sessionId}-m2`, role: 'ai', senderName: aiNickname, content: sample.ai, sentAt: iso(createdAt + 42_000) },
      { id: `${sessionId}-end`, role: 'system', senderName: '系统', content: '会话结束 - 10分钟无新消息', sentAt: iso(endedAt) },
    );
    return list;
  }

  const sample = TRANSFERRED_DIALOGUES[variant % TRANSFERRED_DIALOGUES.length]!;
  const humanAt = Math.min(endedAt - 3 * MINUTE_MS, createdAt + 4 * MINUTE_MS);
  list.push(
    { id: `${sessionId}-m1`, role: 'customer', senderName: customerName, content: sample.customer, sentAt: iso(createdAt + 14_000) },
    { id: `${sessionId}-m2`, role: 'ai', senderName: aiNickname, content: sample.ai, sentAt: iso(createdAt + 32_000) },
    { id: `${sessionId}-sys-tr`, role: 'system', senderName: '系统', content: `已转接给 ${sample.humanName}`, sentAt: iso(createdAt + 65_000) },
    { id: `${sessionId}-m3`, role: 'human', senderName: sample.humanName, content: sample.human, sentAt: iso(humanAt) },
    { id: `${sessionId}-m4`, role: 'customer', senderName: customerName, content: sample.reply, sentAt: iso(Math.min(endedAt - MINUTE_MS, humanAt + 95_000)) },
    { id: `${sessionId}-end`, role: 'system', senderName: '系统', content: `会话结束 - 由 ${sample.humanName} 结束`, sentAt: iso(endedAt) },
  );
  return list;
}

const cache = new Map<string, AiPerformanceSession[]>();

export function buildAiPerformanceSeed(input: {
  availableChannelIds?: string[];
  members: AiSeedMember[];
  now: number;
  offset: number;
  teams: AiSeedTeam[];
}): AiPerformanceSession[] {
  const todayStart = startOfZonedDay(input.now, input.offset);
  const launchStart = parseZonedDate(AI_PERFORMANCE_LAUNCH_DATE, input.offset) ?? addDays(todayStart, -90);
  const channelPool = input.availableChannelIds?.length ? [...new Set(input.availableChannelIds)] : DEFAULT_CHANNEL_POOL;
  const activeMembers = input.members.length
    ? input.members
    : [
        { id: 'member-ai-sales', nickname: '小麦', teamIds: ['100002'] },
        { id: 'member-ai-after-sales', nickname: '小橙', teamIds: ['100003'] },
        { id: 'member-ai-general', nickname: '小星', teamIds: ['100001'] },
      ];
  const deletedLegacyMember: AiSeedMember = {
    deleted: true,
    id: 'member-ai-legacy',
    nickname: '阿蓝',
    teamIds: ['100002'],
  };
  const teamMap = new Map(input.teams.map((item) => [item.id, item.name]));
  const deletedTeam: AiSeedTeam = { id: 'team-legacy-th', name: '历史泰语团队（已删除）' };
  teamMap.set(deletedTeam.id, deletedTeam.name);

  const cacheKey = `${todayStart}|${input.offset}|${Math.floor(input.now / (5 * MINUTE_MS))}|${activeMembers.map((m) => `${m.id}:${m.nickname}`).join(',')}|${channelPool.join(',')}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const sessions: AiPerformanceSession[] = [];
  const totalDays = Math.min(120, Math.max(1, Math.round((todayStart - launchStart) / DAY_MS) + 1));

  for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
    const dayStart = addDays(todayStart, -dayOffset);
    if (dayStart < launchStart) break;
    const isToday = dayOffset === 0;
    const dayHash = hashNumber(`ai-perf-day-${dayStart}`);
    // 每天生成 6~11 条会话，保证近7天约 55~75 条、单日也有足够小时分布
    const count = isToday ? 8 : 6 + (dayHash % 6);

    for (let i = 0; i < count; i += 1) {
      const h = hashNumber(`ai-perf-${dayStart}-${i}`);
      // 历史已删除成员「阿蓝」只在 12~45 天前有接待记录（AT-04 / AT-55）
      const useLegacyMember = dayOffset >= 12 && dayOffset <= 45 && i === 0;
      const member = useLegacyMember ? deletedLegacyMember : activeMembers[h % activeMembers.length]!;

      // 少量会话归属历史已删除团队（仅全部团队下可见，3.1.2）
      const useDeletedTeam = !useLegacyMember && dayOffset >= 5 && i === count - 1 && h % 3 === 0;
      const teamId = useDeletedTeam ? deletedTeam.id : (member.teamIds[h % Math.max(1, member.teamIds.length)] || input.teams[0]?.id || '100001');
      const teamName = teamMap.get(teamId) || '默认团队';

      const channelId = channelPool[(h >>> 4) % channelPool.length]!;
      const customerName = CUSTOMER_NAMES[(h >>> 8) % CUSTOMER_NAMES.length]!;

      // 计算创建时间与结束时间（今日限制在 now 之前，且保证已结束）
      const maxMinuteToday = Math.max(15, Math.floor((input.now - dayStart) / MINUTE_MS) - 12);
      const minuteOfDay = isToday
        ? Math.min(maxMinuteToday, Math.floor(((i + 0.5) / count) * maxMinuteToday))
        : 30 + ((h >>> 12) % (22 * 60));
      const createdAt = dayStart + minuteOfDay * MINUTE_MS;
      const durationMin = 6 + ((h >>> 16) % 18);
      // 保留个别跨日结束的转人工样本（AT-30）
      const crossDayTransfer = !isToday && dayOffset === 2 && i === 1;
      const endedAt = crossDayTransfer
        ? dayStart + DAY_MS + 45 * MINUTE_MS
        : Math.min(input.now - MINUTE_MS, createdAt + durationMin * MINUTE_MS);

      if (createdAt > input.now - 2 * MINUTE_MS) continue;

      // 刻意在今天最早的 1 个小时段安排仅无效会话，便于直观验证无有效会话时比率为「—」且折线断开（AT-56）
      const forceInvalidOnly = isToday && i === 0;
      const roll = h % 100;
      let validity: AiSessionValidity = 'valid';
      let outcome: AiResolutionOutcome | undefined;

      if (forceInvalidOnly || roll < 16) {
        validity = 'invalid';
      } else if (crossDayTransfer || roll < 34) {
        validity = 'valid';
        outcome = 'transferred';
      } else if (roll < 46) {
        validity = 'valid';
        outcome = 'unresolved';
      } else {
        validity = 'valid';
        outcome = 'resolved';
      }

      const id = `ai-sess-${dayStart}-${i}`;
      sessions.push({
        aiMemberDeleted: member.deleted,
        aiMemberId: member.id,
        aiMemberNickname: member.nickname,
        channelId,
        createdAt,
        customerName,
        endedAt,
        id,
        judged: true,
        messages: buildMessages(id, createdAt, endedAt, customerName, member.nickname, validity, outcome, h),
        outcome,
        teamId,
        teamName,
        validity,
      });
    }
  }

  cache.set(cacheKey, sessions);
  if (cache.size > 12) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  return sessions;
}
