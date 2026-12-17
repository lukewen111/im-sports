export type ExportChannelType = 'chat-page' | 'line' | 'telegram' | 'web-widget';

export type DatePreset = '30d' | '7d' | 'custom' | 'today' | 'yesterday';

export type ExportTaskStatus = 'completed' | 'expired' | 'failed' | 'processing';

export type ExportFailureCode = 'capacity_exceeded' | 'permission_changed' | 'system_error' | 'timeout';

export interface ExportChannelOption {
  label: string;
  type: ExportChannelType;
}

export interface ExportTeamOption {
  color: string;
  deleted?: boolean;
  id: string;
  name: string;
}

export interface ExportTaskScope {
  /** Whether the user selected all supported channel types */
  allChannels: boolean;
  /** Whether the user selected all available teams under the selected channels */
  allTeams: boolean;
  channelTypes: ExportChannelType[];
  /** Actual resolved end date in YYYY-MM-DD (inclusive, requester timezone) */
  endDate: string;
  /** Original preset selected when creating the task */
  preset: DatePreset;
  /** Actual resolved start date in YYYY-MM-DD (inclusive, requester timezone) */
  startDate: string;
  /** Snapshot of team IDs & names fixed at request creation */
  teams: Array<{ deleted?: boolean; id: string; name: string }>;
}

export interface ExportTaskRecord {
  completedAt?: string;
  /** Number of customer CSV files inside the generated ZIP */
  customerCount?: number;
  /** ISO timestamp when file expires (completedAt + 7 days) */
  expiresAt?: string;
  failureCode?: ExportFailureCode;
  failureReason?: string;
  fileName?: string;
  id: string;
  locale: string;
  /** Number of matched ended sessions */
  matchedSessionCount?: number;
  requestedAt: string;
  requesterDeleted?: boolean;
  requesterId: string;
  requesterName: string;
  /** Saved requester timezone string, e.g. UTC+07:00 or UTC+08:00 */
  requesterTimezone: string;
  scope: ExportTaskScope;
  status: ExportTaskStatus;
}

export type MockMessageKind =
  | 'ai'
  | 'auto-reply'
  | 'customer'
  | 'failed'
  | 'human'
  | 'internal-note'
  | 'system'
  | 'welcome';

export type MockAttachmentType = 'file' | 'image' | 'location' | 'sticker' | 'unsupported' | 'video' | 'voice';

export interface MockChatMessage {
  attachmentName?: string;
  attachmentType?: MockAttachmentType;
  /** Text content (caption if attachment exists) */
  content: string;
  id: string;
  kind: MockMessageKind;
  recalled?: boolean;
  senderName: string;
  sentAt: string;
  /** Auxiliary translation text (excluded from export per PRD 3.1.6) */
  translatedText?: string;
}

export interface MockChatSession {
  channelInstanceId: string;
  channelInstanceName: string;
  channelType: ExportChannelType;
  createdAt: string;
  customerId: string;
  customerName?: string;
  endedAt?: string;
  id: string;
  isTest?: boolean;
  messages: MockChatMessage[];
  status: 'active' | 'ended' | 'pending';
  teamId: string;
  teamName: string;
}

export const EXPORT_CHANNEL_OPTIONS: ExportChannelOption[] = [
  { label: '网站小部件', type: 'web-widget' },
  { label: '聊天页面', type: 'chat-page' },
  { label: 'Telegram', type: 'telegram' },
  { label: 'LINE', type: 'line' },
];

export const EXPORT_CHANNEL_LABELS: Record<ExportChannelType, string> = {
  'chat-page': '聊天页面',
  line: 'LINE',
  telegram: 'Telegram',
  'web-widget': '网站小部件',
};

export const DATE_PRESET_OPTIONS: Array<{ label: string; value: DatePreset }> = [
  { label: '今天', value: 'today' },
  { label: '昨天', value: 'yesterday' },
  { label: '近7天', value: '7d' },
  { label: '近30天', value: '30d' },
  { label: '自定义', value: 'custom' },
];
