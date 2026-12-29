import type { ReportGranularity, ReportRange } from '#/utils/report-time';

export type AiMetricKey = 'conversations' | 'resolutionRate' | 'transferRate';
export type AiSessionValidity = 'invalid' | 'valid';
export type AiResolutionOutcome = 'resolved' | 'transferred' | 'unresolved';

export interface AiConversationMessage {
  content: string;
  id: string;
  role: 'ai' | 'customer' | 'human' | 'system';
  senderName: string;
  sentAt: string;
}

export interface AiPerformanceSession {
  aiMemberDeleted?: boolean;
  aiMemberId: string;
  aiMemberNickname: string;
  channelId: string;
  createdAt: number;
  customerName: string;
  endedAt: number;
  id: string;
  judged: boolean;
  messages: AiConversationMessage[];
  outcome?: AiResolutionOutcome;
  teamId: string;
  teamName: string;
  validity: AiSessionValidity;
}

export interface AiMemberOption {
  deleted?: boolean;
  id: string;
  nickname: string;
}

export interface AiPerformanceSummary {
  invalid: number;
  resolutionRate: null | number;
  resolved: number;
  total: number;
  transferRate: null | number;
  transferred: number;
  unresolved: number;
  valid: number;
}

export interface AiPerformanceChange {
  direction: 'down' | 'flat' | 'none' | 'up';
  text: string;
}

export interface AiPerformanceRow {
  end: number;
  invalid: number;
  key: number;
  label: string;
  resolutionRate: null | number;
  resolved: number;
  sessionIds: string[];
  start: number;
  timeText: string;
  total: number;
  transferRate: null | number;
  transferred: number;
  unresolved: number;
  valid: number;
}

export interface AiPerformanceResult {
  changes: {
    resolutionRate: AiPerformanceChange;
    total: AiPerformanceChange;
    transferRate: AiPerformanceChange;
  };
  chartPoints: AiPerformanceRow[];
  current: AiPerformanceSummary;
  effectiveStart: number;
  endDate: string;
  granularity: ReportGranularity;
  launchDate: string;
  previous: AiPerformanceSummary;
  previousRange: {
    end: number;
    incomplete: boolean;
    start: number;
  };
  range: ReportRange;
  rows: AiPerformanceRow[];
  sessions: AiPerformanceSession[];
  startDate: string;
}
