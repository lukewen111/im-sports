export type ActivityStatus = 'logged_out' | 'missing' | 'offline' | 'online' | 'suspended';

export type ActivityDatePreset = '30d' | '7d' | 'custom' | 'today' | 'yesterday';

export interface ActivityInterval {
  end: number;
  start: number;
  status: ActivityStatus;
}

export interface TeamMembershipSpan {
  end?: number; // undefined means still in team
  start: number;
  teamId: string;
}

export interface ActivityMemberRecord {
  avatar?: string;
  createdAt: number;
  deletedAt?: number;
  disabledSpans?: Array<{ end?: number; start: number }>;
  id: string;
  kind: 'ai' | 'human';
  memberships: TeamMembershipSpan[];
  name: string;
  /** Latest status continuous start timestamp (may span across midnight) */
  currentStateSince: number;
  currentStatus: ActivityStatus;
  /** Raw status segments covering historical range up to query time */
  segments: ActivityInterval[];
  username?: string;
}

export interface ClippedSegment {
  durationSeconds: number;
  end: number;
  start: number;
  status: ActivityStatus;
}

export interface DailyActivityTotals {
  date: string; // YYYY-MM-DD in viewer timezone
  dayEnd: number;
  dayStart: number;
  hasMissing: boolean;
  hasValidWindow: boolean;
  loggedOutSeconds: number;
  offlineSeconds: number;
  onlineSeconds: number;
  segments: ClippedSegment[];
  suspendedSeconds: number;
}

export interface MemberActivityRow {
  activeInRange: boolean;
  /** Current continuous duration (only shown when range includes today and member is currently valid in selected scope) */
  currentDurationSeconds: number | null;
  currentStatus: ActivityStatus | null;
  days: DailyActivityTotals[];
  hasMissing: boolean;
  isDeleted: boolean;
  isDisabledNow: boolean;
  member: ActivityMemberRecord;
  offlineSeconds: number;
  onlineSeconds: number;
  segments: ClippedSegment[];
  suspendedSeconds: number;
}

export interface ActivityQueryRange {
  days: Array<{ date: string; end: number; start: number }>;
  end: number;
  endDate: string;
  includesToday: boolean;
  isSingleDay: boolean;
  start: number;
  startDate: string;
}
