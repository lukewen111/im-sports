import type { TeamMember } from '../team/team-store';
import type { DemoSession } from './demo-store';

export type MemberGroup = 'ai' | 'colleagues';

/** Only the already-authorized, active conversation collection may supply holders. */
export function memberCandidates(members: TeamMember[], sessions: DemoSession[], currentId: string, scope: string, teamIds: string[], kind: TeamMember['kind']) {
  if (scope !== 'all' && scope !== 'team') return [];
  const holders = new Set(sessions.filter((session) => session.status === 'active' && session.assigneeKind === kind).map((session) => session.assigneeId));
  return [...new Map(members.filter((member) => member.kind === kind && member.id !== currentId && (
    holders.has(member.id) || (member.online && (kind === 'ai' || member.enabled !== false)
      && (scope === 'all' || member.teamIds.some((id) => teamIds.includes(id))))
  )).map((member) => [member.id, member])).values()]
    .toSorted((left, right) => left.name.localeCompare(right.name, 'zh-CN') || left.id.localeCompare(right.id, 'en'));
}

/** Empty string represents All; null represents the valid group empty state. */
export function reconcileMemberSelection(selected: null | string, members: { id: string }[]): null | string {
  if (selected && members.some((member) => member.id === selected)) return selected;
  if (members.length > 2) return '';
  return members[0]?.id ?? null;
}

export function memberSessions(sessions: DemoSession[], members: { id: string }[], selected: null | string) {
  const ids = new Set(selected === '' ? members.map((member) => member.id) : (selected && members.some(m => m.id === selected) ? [selected] : []));
  return [...new Map(sessions.filter((session) => session.status === 'active' && ids.has(session.assigneeId || '')).map((session) => [session.id, session])).values()];
}
