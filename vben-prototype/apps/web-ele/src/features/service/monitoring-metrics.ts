import type { DemoMessage, DemoSession } from './demo-store';

export interface MemberFirstResponse {
  assignedAt: string;
  startedAt?: string;
  respondedAt?: string;
  durationMs?: number;
}

const timestamp = (value?: string) => value ? Date.parse(value) : Number.NaN;
const validDuration = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function isMonitoringBusinessMessage(message: DemoMessage) {
  return message.success === true && (!message.status || message.status === 'sent')
    && message.role !== 'system' && message.kind !== 'system' && !message.eventType && !message.autoMessage
    && message.kind !== 'unsupported' && !message.recalled && Number.isFinite(timestamp(message.sentAt));
}

/** Caller supplies the successful assignment timestamp; never infer it from page load. */
export function recordMonitoringAssignment(session: DemoSession, memberId: string, assignedAt: string) {
  const at = timestamp(assignedAt);
  if (!memberId || !Number.isFinite(at)) return;
  const records = session.memberFirstResponses ||= {};
  if (validDuration(records[memberId]?.durationMs)) return;
  const last = session.messages.filter((message) => isMonitoringBusinessMessage(message) && timestamp(message.sentAt) <= at)
    .toSorted((a, b) => timestamp(a.sentAt) - timestamp(b.sentAt)).at(-1);
  records[memberId] = { assignedAt, startedAt: last?.role === 'customer' ? assignedAt : undefined };
}

/** Called only for observed successful messages; failed/system messages are ignored. */
export function recordMonitoringMessage(session: DemoSession, message: DemoMessage) {
  if (session.status !== 'active' || !session.assigneeId || !isMonitoringBusinessMessage(message)) return;
  const record = session.memberFirstResponses?.[session.assigneeId];
  if (!record || validDuration(record.durationMs) || timestamp(message.sentAt) < timestamp(record.assignedAt)) return;
  if (message.role === 'customer') {
    record.startedAt ||= message.sentAt;
  } else if (message.senderId === session.assigneeId && record.startedAt) {
    const duration = timestamp(message.sentAt) - timestamp(record.startedAt);
    if (!validDuration(duration)) return;
    record.respondedAt = message.sentAt;
    record.durationMs = duration;
  }
}

/** Replay only explicit assignment events. Missing ownership history remains unknown. */
export function replayMonitoringRecords(session: DemoSession, initialAssignment?: { assignedAt: string; memberId: string; }): Record<string, MemberFirstResponse> {
  const replay: DemoSession = { ...session, assigneeId: undefined, status: 'pending', messages: [], memberFirstResponses: {} };
  if (initialAssignment) {
    replay.assigneeId = initialAssignment.memberId;
    replay.status = 'active';
    recordMonitoringAssignment(replay, initialAssignment.memberId, initialAssignment.assignedAt);
  }
  for (const message of session.messages.toSorted((a, b) => timestamp(a.sentAt) - timestamp(b.sentAt))) {
    if (!Number.isFinite(timestamp(message.sentAt))) continue;
    if (message.success && (!message.status || message.status === 'sent')) {
      if (message.eventType === 'assigned' && message.senderId) {
        replay.assigneeId = message.senderId;
        replay.status = 'active';
        recordMonitoringAssignment(replay, message.senderId, message.sentAt);
      } else if (message.eventType === 'pending' || message.eventType === 'ended') {
        replay.status = message.eventType;
        replay.assigneeId = undefined;
      }
    }
    recordMonitoringMessage(replay, message);
    replay.messages.push(message);
  }
  return replay.memberFirstResponses!;
}

/** visibleSessions must be the full authorized collection, not the rendered/paginated subset.
 * null means unavailable; an empty array means a trustworthy zero. No channel lookup is used.
 */
export function aggregateMemberMetrics(visibleSessions: null | readonly DemoSession[] | undefined, memberId: string) {
  if (!visibleSessions) return { sessionCount: null, averageFirstResponseMs: null, firstResponseCount: null, firstResponseState: 'unavailable' as const };
  const unique = new Map(visibleSessions.map((session) => [session.id, session]));
  let sessionCount = 0;
  let sum = 0;
  let firstResponseCount = 0;
  let unknown = false;
  for (const session of unique.values()) {
    if (!session.id || session.status !== 'active' || session.assigneeId !== memberId || !memberId) continue;
    sessionCount += 1;
    const record = session.memberFirstResponses?.[memberId] ?? replayMonitoringRecords(session)[memberId];
    if (!record) unknown = true;
    else if (validDuration(record.durationMs)) { sum += record.durationMs; firstResponseCount += 1; }
    else if (record.durationMs !== undefined) unknown = true;
  }
  return {
    sessionCount, firstResponseCount,
    averageFirstResponseMs: !unknown && firstResponseCount ? sum / firstResponseCount : null,
    firstResponseState: unknown ? 'unavailable' as const : (firstResponseCount ? 'ready' as const : 'empty' as const),
  };
}

export function onlineDurationMs(member: { online: boolean; onlineSince?: string }, nowMs = Date.now()): null | number {
  const duration = nowMs - timestamp(member.onlineSince);
  return member.online && validDuration(duration) ? duration : null;
}

export function formatSessionCount(count: null | number | undefined): string {
  return validDuration(count) && Number.isInteger(count) ? count.toLocaleString('en-US') : '—';
}

export function formatOnlineDuration(durationMs: null | number | undefined): string {
  if (!validDuration(durationMs)) return '—';
  const minutes = Math.floor(durationMs / 60_000);
  return minutes < 60 ? `${minutes}min` : `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
}

export function formatFirstResponse(durationMs: null | number | undefined): string {
  if (!validDuration(durationMs)) return '—';
  const seconds = Math.round(durationMs / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}min ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}min ${seconds % 60}s`;
}
