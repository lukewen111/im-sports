import type {
  ExportTaskRecord,
  ExportTeamOption,
  MockChatSession,
} from './export-types';

import { DEFAULT_TEAM_ID } from '../team/team-constants';
import { buildZipFileName } from './zip-builder';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/** Simulated tenant creation date (240 days ago so 180-day limit is active) */
export const MOCK_TENANT_CREATED_AT = Date.now() - 240 * DAY_MS;

/** Historical deleted teams that still have ended sessions */
export const HISTORICAL_DELETED_TEAMS: Array<ExportTeamOption & { channelTypes: Array<'chat-page' | 'line' | 'telegram' | 'web-widget'> }> = [
  {
    channelTypes: ['line'],
    color: '#8c8c8e',
    deleted: true,
    id: '100099',
    name: '泰国 LINE 历史团队',
  },
];

function isoOffset(daysAgo: number, hoursOffset = 0, minutesOffset = 0): string {
  const base = Date.now() - daysAgo * DAY_MS + hoursOffset * HOUR_MS + minutesOffset * MINUTE_MS;
  return new Date(Math.min(base, Date.now() - 30_000)).toISOString();
}

function ymdOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * DAY_MS);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Rich mock ended & non-ended sessions covering all 4 supported channels,
 * multi-instance merging (99EZ + 77AC), AI-to-human handoff, attachments,
 * Thai/Burmese/Chinese/Emoji/formula-injection content, and filter edge cases.
 */
export function buildMockSessions(): MockChatSession[] {
  return [
    // 1. Somchai - LINE 99EZ (today, ended, AI -> Human handoff + image)
    {
      channelInstanceId: 'channel-line-99ez',
      channelInstanceName: '99EZ',
      channelType: 'line',
      createdAt: isoOffset(0, -3, 0),
      customerId: 'cust-line-somchai-01',
      customerName: 'Somchai',
      endedAt: isoOffset(0, -2, 30),
      id: 'sess-line-somchai-1',
      messages: [
        { content: '欢迎咨询 99EZ 官方客服', id: 'm1', kind: 'welcome', senderName: 'System', sentAt: isoOffset(0, -3, 0) },
        { content: 'สวัสดีครับ 我想查询订单 #TH8821\n顺便确认一下到账时间', id: 'm2', kind: 'customer', senderName: 'Somchai', sentAt: isoOffset(0, -3, 1), translatedText: '你好，我想查询订单 #TH8821' },
        { content: '请提供订单截图，我将为您核实。', id: 'm3', kind: 'ai', senderName: 'Adam Bot', sentAt: isoOffset(0, -3, 2) },
        { attachmentType: 'image', content: '', id: 'm4', kind: 'customer', senderName: 'Somchai', sentAt: isoOffset(0, -3, 3) },
        { content: '内部备注：玩家 VIP3，优先处理', id: 'm5', kind: 'internal-note', senderName: 'Sean', sentAt: isoOffset(0, -3, 4) },
        { content: '会话已转接至 Sean', id: 'm6', kind: 'system', senderName: 'System', sentAt: isoOffset(0, -3, 5) },
        { content: '已帮您核实订单，预计 10 分钟内到账 👍', id: 'm7', kind: 'human', senderName: 'Sean', sentAt: isoOffset(0, -3, 6) },
        { content: '这条发送失败的消息不应导出', id: 'm8', kind: 'failed', senderName: 'Sean', sentAt: isoOffset(0, -3, 7) },
      ],
      status: 'ended',
      teamId: DEFAULT_TEAM_ID,
      teamName: '通用团队',
    },
    // 2. Somchai - LINE 77AC (2 days ago, ended, same customerId -> merged in same CSV, B1 = "77AC; 99EZ")
    {
      channelInstanceId: 'channel-line-77ac',
      channelInstanceName: '77AC',
      channelType: 'line',
      createdAt: isoOffset(2, -4, 0),
      customerId: 'cust-line-somchai-01',
      customerName: 'Somchai',
      endedAt: isoOffset(2, -3, 40),
      id: 'sess-line-somchai-2',
      messages: [
        { content: '请问如何查询进度？=SUM(A1:A2)', id: 'm21', kind: 'customer', senderName: 'Somchai', sentAt: isoOffset(2, -4, 1) },
        { attachmentName: '充值凭证.pdf', attachmentType: 'file', content: '请查收', id: 'm22', kind: 'customer', senderName: 'Somchai', sentAt: isoOffset(2, -4, 2) },
        { content: '可以在订单详情页查看，如有疑问随时联系我们。', id: 'm23', kind: 'human', senderName: 'Alan', sentAt: isoOffset(2, -4, 5) },
        { content: '用户已撤回一条消息', id: 'm24', kind: 'system', senderName: 'System', sentAt: isoOffset(2, -4, 6) },
        { content: '被撤回的原始正文', id: 'm25', kind: 'customer', recalled: true, senderName: 'Somchai', sentAt: isoOffset(2, -4, 6) },
      ],
      status: 'ended',
      teamId: '100099',
      teamName: '泰国 LINE 历史团队',
    },
    // 3. Another customer with identical nickname "Somchai" but different customerId (must generate separate CSV)
    {
      channelInstanceId: 'channel-line-99ez',
      channelInstanceName: '99EZ',
      channelType: 'line',
      createdAt: isoOffset(1, -2, 0),
      customerId: 'cust-line-somchai-02',
      customerName: 'Somchai',
      endedAt: isoOffset(1, -1, 50),
      id: 'sess-line-somchai-dup',
      messages: [
        { attachmentType: 'sticker', content: '', id: 'm31', kind: 'customer', senderName: 'Somchai', sentAt: isoOffset(1, -2, 1) },
        { content: '您好，请问有什么可以帮您？', id: 'm32', kind: 'human', senderName: '苏菲', sentAt: isoOffset(1, -2, 2) },
      ],
      status: 'ended',
      teamId: '100002',
      teamName: '售前服务团队',
    },
    // 4. Burmese customer on Telegram (yesterday)
    {
      channelInstanceId: 'channel-telegram-sales',
      channelInstanceName: 'TG 售前咨询',
      channelType: 'telegram',
      createdAt: isoOffset(1, -5, 0),
      customerId: 'cust-tg-kyaw-01',
      customerName: 'ကျော်ဇင်',
      endedAt: isoOffset(1, -4, 20),
      id: 'sess-tg-kyaw-1',
      messages: [
        { content: 'မင်္ဂလာပါ，请问 VIP 升级条件是什么？', id: 'm41', kind: 'customer', senderName: 'ကျော်ဇင်', sentAt: isoOffset(1, -5, 1) },
        { content: '您好！累计流水达标后系统会自动升级。', id: 'm42', kind: 'ai', senderName: '小麦', sentAt: isoOffset(1, -5, 2) },
        { content: '好的，谢谢！', id: 'm43', kind: 'customer', senderName: 'ကျော်ဇင်', sentAt: isoOffset(1, -5, 4) },
      ],
      status: 'ended',
      teamId: '100002',
      teamName: '售前服务团队',
    },
    // 5. Web Widget customer (today, ended)
    {
      channelInstanceId: 'channel-web-official',
      channelInstanceName: '官网网站小部件',
      channelType: 'web-widget',
      createdAt: isoOffset(0, -1, 30),
      customerId: 'cust-web-yefeng-01',
      customerName: '夜风',
      endedAt: isoOffset(0, -1, 10),
      id: 'sess-web-yefeng-1',
      messages: [
        { content: 'Sorry, my English is not good. Will the diamonds arrive tonight?', id: 'm51', kind: 'customer', senderName: '夜风', sentAt: isoOffset(0, -1, 29) },
        { content: 'Yes, the reissue is already queued and should arrive within the hour.', id: 'm52', kind: 'human', senderName: '卢森堡', sentAt: isoOffset(0, -1, 25) },
        { content: 'Great, thanks a lot!', id: 'm53', kind: 'customer', senderName: '夜风', sentAt: isoOffset(0, -1, 22) },
      ],
      status: 'ended',
      teamId: DEFAULT_TEAM_ID,
      teamName: '通用团队',
    },
    // 6. Chat Page anonymous customer (5 days ago, no display name -> fallback to customerId)
    {
      channelInstanceId: 'channel-chat-page-after-sales',
      channelInstanceName: '售后支持聊天页',
      channelType: 'chat-page',
      createdAt: isoOffset(5, -2, 0),
      customerId: 'guest_904821',
      endedAt: isoOffset(5, -1, 30),
      id: 'sess-chatpage-anon-1',
      messages: [
        { content: '优惠券无法使用，提示“活动已结束”，能帮忙查下吗？', id: 'm61', kind: 'customer', senderName: '', sentAt: isoOffset(5, -2, 1) },
        { content: '已为您核查，新券已补发至账户。', id: 'm62', kind: 'human', senderName: '米卡', sentAt: isoOffset(5, -2, 5) },
      ],
      status: 'ended',
      teamId: '100003',
      teamName: '售后服务团队',
    },
    // 7. Telegram support session (14 days ago)
    {
      channelInstanceId: 'channel-telegram-support',
      channelInstanceName: 'TG 官网客服',
      channelType: 'telegram',
      createdAt: isoOffset(14, -3, 0),
      customerId: 'cust-tg-nadia-01',
      customerName: 'Nadia',
      endedAt: isoOffset(14, -2, 15),
      id: 'sess-tg-nadia-1',
      messages: [
        { attachmentType: 'voice', content: '', id: 'm71', kind: 'customer', senderName: 'Nadia', sentAt: isoOffset(14, -3, 1) },
        { content: '明白了，那我先把问题发完，稍后麻烦回复。', id: 'm72', kind: 'customer', senderName: 'Nadia', sentAt: isoOffset(14, -3, 2) },
        { content: '收到，已经登记加急处理。', id: 'm73', kind: 'human', senderName: '陈一', sentAt: isoOffset(14, -3, 5) },
      ],
      status: 'ended',
      teamId: DEFAULT_TEAM_ID,
      teamName: '通用团队',
    },
    // 8. Excluded: only welcome message (PRD 3.1.3 rule 3)
    {
      channelInstanceId: 'channel-web-official',
      channelInstanceName: '官网网站小部件',
      channelType: 'web-widget',
      createdAt: isoOffset(0, -2, 0),
      customerId: 'cust-web-empty-01',
      customerName: '空会话访客',
      endedAt: isoOffset(0, -1, 50),
      id: 'sess-excluded-welcome-only',
      messages: [
        { content: '您好，欢迎访问官网！', id: 'm81', kind: 'welcome', senderName: 'System', sentAt: isoOffset(0, -2, 0) },
      ],
      status: 'ended',
      teamId: DEFAULT_TEAM_ID,
      teamName: '通用团队',
    },
    // 9. Excluded: active session not ended yet
    {
      channelInstanceId: 'channel-line-99ez',
      channelInstanceName: '99EZ',
      channelType: 'line',
      createdAt: isoOffset(0, -1, 0),
      customerId: 'cust-line-active-01',
      customerName: '接待中客户',
      id: 'sess-excluded-active',
      messages: [
        { content: '请问在吗？', id: 'm91', kind: 'customer', senderName: '接待中客户', sentAt: isoOffset(0, -1, 0) },
      ],
      status: 'active',
      teamId: DEFAULT_TEAM_ID,
      teamName: '通用团队',
    },
  ];
}

/**
 * Build 22 realistic export history records covering:
 * - Owner (卢森堡), Admin (苏菲), and Deleted Member (林安)
 * - All 4 statuses: completed, failed (system_error / timeout / capacity_exceeded), expired
 * - Pagination (22 items -> 20 on page 1, 2 on page 2)
 */
export function buildSeedExportTasks(): ExportTaskRecord[] {
  const tasks: ExportTaskRecord[] = [
    {
      completedAt: isoOffset(0, -1, 2),
      customerCount: 18,
      expiresAt: new Date(Date.parse(isoOffset(0, -1, 2)) + 7 * DAY_MS).toISOString(),
      fileName: buildZipFileName(isoOffset(0, -1, 0), 'UTC+08:00'),
      id: 'exp-seed-01',
      locale: 'zh-CN',
      matchedSessionCount: 34,
      requestedAt: isoOffset(0, -1, 0),
      requesterId: 'member-owner',
      requesterName: '卢森堡',
      requesterTimezone: 'UTC+08:00',
      scope: {
        allChannels: false,
        allTeams: false,
        channelTypes: ['line'],
        endDate: ymdOffset(0),
        preset: '7d',
        startDate: ymdOffset(6),
        teams: [
          { id: DEFAULT_TEAM_ID, name: '通用团队' },
          { deleted: true, id: '100099', name: '泰国 LINE 历史团队' },
        ],
      },
      status: 'completed',
    },
    {
      completedAt: isoOffset(0, -3, 10),
      customerCount: 42,
      expiresAt: new Date(Date.parse(isoOffset(0, -3, 10)) + 7 * DAY_MS).toISOString(),
      fileName: buildZipFileName(isoOffset(0, -3, 8), 'UTC+08:00'),
      id: 'exp-seed-02',
      locale: 'zh-CN',
      matchedSessionCount: 95,
      requestedAt: isoOffset(0, -3, 8),
      requesterId: 'member-sophie',
      requesterName: '苏菲',
      requesterTimezone: 'UTC+08:00',
      scope: {
        allChannels: false,
        allTeams: true,
        channelTypes: ['telegram', 'line'],
        endDate: ymdOffset(0),
        preset: '30d',
        startDate: ymdOffset(29),
        teams: [
          { id: DEFAULT_TEAM_ID, name: '通用团队' },
          { id: '100002', name: '售前服务团队' },
          { id: '100003', name: '售后服务团队' },
          { deleted: true, id: '100099', name: '泰国 LINE 历史团队' },
        ],
      },
      status: 'completed',
    },
    {
      failureCode: 'timeout',
      failureReason: '任务处理超时，请稍后重试。',
      id: 'exp-seed-03',
      locale: 'zh-CN',
      requestedAt: isoOffset(1, -2, 0),
      requesterId: 'member-owner',
      requesterName: '卢森堡',
      requesterTimezone: 'UTC+08:00',
      scope: {
        allChannels: true,
        allTeams: true,
        channelTypes: ['web-widget', 'chat-page', 'telegram', 'line'],
        endDate: ymdOffset(1),
        preset: '30d',
        startDate: ymdOffset(30),
        teams: [
          { id: DEFAULT_TEAM_ID, name: '通用团队' },
          { id: '100002', name: '售前服务团队' },
          { id: '100003', name: '售后服务团队' },
          { deleted: true, id: '100099', name: '泰国 LINE 历史团队' },
        ],
      },
      status: 'failed',
    },
    {
      failureCode: 'capacity_exceeded',
      failureReason: '单次导出数据量超出容量上限，请缩小日期或渠道范围后重新导出。',
      id: 'exp-seed-04',
      locale: 'zh-CN',
      requestedAt: isoOffset(1, -5, 15),
      requesterId: 'member-sophie',
      requesterName: '苏菲',
      requesterTimezone: 'UTC+08:00',
      scope: {
        allChannels: true,
        allTeams: true,
        channelTypes: ['web-widget', 'chat-page', 'telegram', 'line'],
        endDate: ymdOffset(1),
        preset: 'custom',
        startDate: ymdOffset(120),
        teams: [
          { id: DEFAULT_TEAM_ID, name: '通用团队' },
          { id: '100002', name: '售前服务团队' },
          { id: '100003', name: '售后服务团队' },
        ],
      },
      status: 'failed',
    },
    {
      failureCode: 'system_error',
      failureReason: '文件打包过程中发生系统异常，请稍后重试。',
      id: 'exp-seed-05',
      locale: 'zh-CN',
      requestedAt: isoOffset(2, -1, 30),
      requesterId: 'member-deleted-lin',
      requesterDeleted: true,
      requesterName: '林安',
      requesterTimezone: 'UTC+07:00',
      scope: {
        allChannels: false,
        allTeams: false,
        channelTypes: ['line', 'web-widget'],
        endDate: ymdOffset(2),
        preset: 'yesterday',
        startDate: ymdOffset(2),
        teams: [{ id: DEFAULT_TEAM_ID, name: '通用团队' }],
      },
      status: 'failed',
    },
    {
      completedAt: isoOffset(9, -2, 0),
      customerCount: 12,
      expiresAt: isoOffset(2, -2, 0),
      fileName: buildZipFileName(isoOffset(9, -2, 5), 'UTC+07:00'),
      id: 'exp-seed-06',
      locale: 'zh-CN',
      matchedSessionCount: 27,
      requestedAt: isoOffset(9, -2, 5),
      requesterId: 'member-deleted-lin',
      requesterDeleted: true,
      requesterName: '林安',
      requesterTimezone: 'UTC+07:00',
      scope: {
        allChannels: false,
        allTeams: false,
        channelTypes: ['line'],
        endDate: ymdOffset(10),
        preset: '7d',
        startDate: ymdOffset(16),
        teams: [{ deleted: true, id: '100099', name: '泰国 LINE 历史团队' }],
      },
      status: 'expired',
    },
    {
      completedAt: isoOffset(11, -4, 0),
      customerCount: 25,
      expiresAt: isoOffset(4, -4, 0),
      fileName: buildZipFileName(isoOffset(11, -4, 3), 'UTC+08:00'),
      id: 'exp-seed-07',
      locale: 'zh-CN',
      matchedSessionCount: 51,
      requestedAt: isoOffset(11, -4, 3),
      requesterId: 'member-sophie',
      requesterName: '苏菲',
      requesterTimezone: 'UTC+08:00',
      scope: {
        allChannels: false,
        allTeams: false,
        channelTypes: ['chat-page'],
        endDate: ymdOffset(11),
        preset: '7d',
        startDate: ymdOffset(17),
        teams: [{ id: '100003', name: '售后服务团队' }],
      },
      status: 'expired',
    },
  ];

  // Add 15 more historical records (total 22) to support pagination testing (20 per page)
  const presets: Array<{
    allChannels: boolean;
    channels: Array<'chat-page' | 'line' | 'telegram' | 'web-widget'>;
    requester: { deleted?: boolean; id: string; name: string; tz: string };
    teams: Array<{ id: string; name: string }>;
  }> = [
    {
      allChannels: false,
      channels: ['web-widget'],
      requester: { id: 'member-owner', name: '卢森堡', tz: 'UTC+08:00' },
      teams: [{ id: DEFAULT_TEAM_ID, name: '通用团队' }],
    },
    {
      allChannels: false,
      channels: ['telegram'],
      requester: { id: 'member-sophie', name: '苏菲', tz: 'UTC+08:00' },
      teams: [{ id: '100002', name: '售前服务团队' }],
    },
    {
      allChannels: true,
      channels: ['web-widget', 'chat-page', 'telegram', 'line'],
      requester: { id: 'member-owner', name: '卢森堡', tz: 'UTC+08:00' },
      teams: [
        { id: DEFAULT_TEAM_ID, name: '通用团队' },
        { id: '100002', name: '售前服务团队' },
        { id: '100003', name: '售后服务团队' },
      ],
    },
  ];

  for (let i = 0; i < 15; i += 1) {
    const daysAgo = 13 + i * 3;
    const tpl = presets[i % presets.length]!;
    const reqIso = isoOffset(daysAgo, -1, 0);
    const compIso = isoOffset(daysAgo, 0, -58);
    tasks.push({
      completedAt: compIso,
      customerCount: 8 + (i % 9) * 3,
      expiresAt: new Date(Date.parse(compIso) + 7 * DAY_MS).toISOString(),
      fileName: buildZipFileName(reqIso, tpl.requester.tz),
      id: `exp-seed-${String(i + 8).padStart(2, '0')}`,
      locale: 'zh-CN',
      matchedSessionCount: 15 + i * 4,
      requestedAt: reqIso,
      requesterDeleted: tpl.requester.deleted,
      requesterId: tpl.requester.id,
      requesterName: tpl.requester.name,
      requesterTimezone: tpl.requester.tz,
      scope: {
        allChannels: tpl.allChannels,
        allTeams: tpl.teams.length >= 3,
        channelTypes: tpl.channels,
        endDate: ymdOffset(daysAgo),
        preset: i % 2 === 0 ? '7d' : 'custom',
        startDate: ymdOffset(daysAgo + 6),
        teams: tpl.teams,
      },
      status: 'expired',
    });
  }

  return tasks;
}
