import type {
  DatePreset,
  ExportChannelType,
  ExportTaskRecord,
  ExportTaskScope,
  ExportTeamOption,
  MockChatSession,
} from './export-types';

import { computed, ref, watch } from 'vue';
import { ElNotification } from 'element-plus';
import { defineStore } from 'pinia';

import { useChannelStore } from '../channels/channel-store';
import { usePrototypeAccess } from '../team/access-store';
import { useTeamStore } from '../team/team-store';
import {
  buildMockSessions,
  buildSeedExportTasks,
  HISTORICAL_DELETED_TEAMS,
  MOCK_TENANT_CREATED_AT,
} from './export-seed';
import { EXPORT_CHANNEL_OPTIONS } from './export-types';
import {
  buildExportZipForTask,
  buildZipFileName,
  sessionHasValidBusinessMessage,
} from './zip-builder';
import {
  addDays,
  formatZonedDate,
  parseZonedDate,
  startOfZonedDay,
  timezoneOffsetMinutes,
} from '#/utils/report-time';

const STORAGE_KEY = 'im-support-vben:chat-export-tasks-v1';
const DAY_MS = 86_400_000;
const RETENTION_DAYS = 90;
const FILE_VALID_DAYS = 7;
const MAX_LOOKBACK_DAYS = 180; // includes today + previous 179 days

function loadTasks(): ExportTaskRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ExportTaskRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeTasksLifecycle(parsed);
      }
    }
  } catch {
    // Fallback to seed tasks if local storage is corrupted
  }
  return normalizeTasksLifecycle(buildSeedExportTasks());
}

function normalizeTasksLifecycle(list: ExportTaskRecord[]): ExportTaskRecord[] {
  const now = Date.now();
  const cutoff = now - RETENTION_DAYS * DAY_MS;
  return list
    .filter((task) => Date.parse(task.requestedAt) >= cutoff)
    .map((task) => {
      if (task.status === 'completed' && task.expiresAt && Date.parse(task.expiresAt) <= now) {
        return { ...task, status: 'expired' as const };
      }
      // Recover any stale processing task from a previous browser reload
      if (task.status === 'processing' && now - Date.parse(task.requestedAt) > 15_000) {
        const completedAt = new Date(Date.parse(task.requestedAt) + 3_000).toISOString();
        return {
          ...task,
          completedAt,
          expiresAt: new Date(Date.parse(completedAt) + FILE_VALID_DAYS * DAY_MS).toISOString(),
          fileName: task.fileName || buildZipFileName(task.requestedAt, task.requesterTimezone),
          status: 'completed' as const,
        };
      }
      return task;
    })
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
}

export function getDateBounds(timezone?: string) {
  const offset = timezoneOffsetMinutes(timezone);
  const todayStart = startOfZonedDay(Date.now(), offset);
  const lookbackStart = addDays(todayStart, -(MAX_LOOKBACK_DAYS - 1));
  const tenantStart = startOfZonedDay(MOCK_TENANT_CREATED_AT, offset);
  const minStart = Math.max(lookbackStart, tenantStart);
  return {
    maxDate: formatZonedDate(todayStart, offset),
    maxMs: todayStart,
    minDate: formatZonedDate(minStart, offset),
    minMs: minStart,
    offset,
  };
}

export function resolveDatePreset(
  preset: DatePreset,
  timezone?: string,
  customStart?: string,
  customEnd?: string,
): { endDate: string; startDate: string } | { error: string } {
  const { maxMs, minDate, minMs, offset } = getDateBounds(timezone);

  if (preset === 'custom') {
    if (!customStart || !customEnd) {
      return { error: '请选择完整的开始日期和结束日期' };
    }
    const startMs = parseZonedDate(customStart, offset);
    const endMs = parseZonedDate(customEnd, offset);
    if (startMs === undefined || endMs === undefined) {
      return { error: '日期格式无效' };
    }
    if (endMs < startMs) {
      return { error: '结束日期不能早于开始日期' };
    }
    if (startMs < minMs) {
      return { error: `开始日期不能早于 ${minDate}（最多支持最近180天）` };
    }
    if (endMs > maxMs) {
      return { error: '不能选择未来日期' };
    }
    return { endDate: customEnd, startDate: customStart };
  }

  let startMs = maxMs;
  let endMs = maxMs;

  if (preset === 'yesterday') {
    startMs = addDays(maxMs, -1);
    endMs = addDays(maxMs, -1);
  } else if (preset === '7d') {
    startMs = addDays(maxMs, -6);
  } else if (preset === '30d') {
    startMs = addDays(maxMs, -29);
  }

  if (startMs < minMs) {
    startMs = minMs;
  }
  if (endMs < minMs) {
    return { error: `所选日期早于可选下限（${minDate}）` };
  }

  return {
    endDate: formatZonedDate(endMs, offset),
    startDate: formatZonedDate(startMs, offset),
  };
}

export const useChatExportStore = defineStore('im-support-chat-export', () => {
  const access = usePrototypeAccess();
  const teamStore = useTeamStore();
  const channelStore = useChannelStore();

  const tasks = ref<ExportTaskRecord[]>(loadTasks());
  const mockSessions = ref<MockChatSession[]>(buildMockSessions());
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  watch(
    tasks,
    (value) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      } catch {
        // Ignore storage quota errors in demo mode
      }
    },
    { deep: true },
  );

  /** Controlled by 「设置 → 数据设置」 permission (Owner always has full permissions) */
  const canAccess = computed(() => Boolean(access.current && access.permissions.settingsData));

  /** Visible tasks: Owner sees all in tenant, Admin sees only own tasks */
  const visibleTasks = computed(() => {
    if (!canAccess.value || !access.current) return [];
    const list = normalizeTasksLifecycle(tasks.value);
    if (access.isOwner) return list;
    return list.filter((item) => item.requesterId === access.current!.id);
  });

  /** Whether current account already has an active processing task */
  const activeTaskForCurrent = computed(() => {
    if (!access.current) return undefined;
    return tasks.value.find(
      (item) => item.requesterId === access.current!.id && item.status === 'processing',
    );
  });

  const hasProcessingTask = computed(() => Boolean(activeTaskForCurrent.value));

  /**
   * Linked teams for selected channel types:
   * union of current channel-bound teams + historical session teams (including deleted teams),
   * deduplicated by teamId.
   */
  function getLinkedTeams(selectedChannels: ExportChannelType[]): ExportTeamOption[] {
    if (selectedChannels.length === 0) return [];
    const channelSet = new Set<ExportChannelType>(selectedChannels);
    const map = new Map<string, ExportTeamOption>();

    const addTeamById = (teamId?: string, fallbackName?: string) => {
      if (!teamId || map.has(teamId)) return;
      const active = teamStore.teams.find((t) => t.id === teamId);
      if (active) {
        map.set(teamId, {
          color: active.color,
          deleted: false,
          id: active.id,
          name: active.name,
        });
        return;
      }
      const deleted = HISTORICAL_DELETED_TEAMS.find((t) => t.id === teamId);
      if (deleted) {
        map.set(teamId, {
          color: deleted.color,
          deleted: true,
          id: deleted.id,
          name: deleted.name,
        });
        return;
      }
      map.set(teamId, {
        color: '#8c8c8e',
        deleted: true,
        id: teamId,
        name: fallbackName || `历史团队 ${teamId}`,
      });
    };

    // 1. Current channel instances bound teams
    for (const ch of channelStore.channels) {
      if (channelSet.has(ch.type as ExportChannelType) && ch.teamId) {
        addTeamById(ch.teamId);
      }
    }

    // 2. Deleted channel snapshots
    for (const snap of channelStore.deletedChannelSnapshots) {
      if (channelSet.has(snap.type as ExportChannelType) && snap.teamId) {
        addTeamById(snap.teamId);
      }
    }

    // 3. Historical ended sessions
    for (const sess of mockSessions.value) {
      if (channelSet.has(sess.channelType)) {
        addTeamById(sess.teamId, sess.teamName);
      }
    }

    // 4. Historical deleted team fixtures
    for (const hist of HISTORICAL_DELETED_TEAMS) {
      if (hist.channelTypes.some((t) => channelSet.has(t))) {
        addTeamById(hist.id, hist.name);
      }
    }

    return [...map.values()].sort((a, b) => {
      if (Boolean(a.deleted) !== Boolean(b.deleted)) return a.deleted ? 1 : -1;
      return a.id.localeCompare(b.id);
    });
  }

  /** Filter mock ended sessions by scope, submission timestamp, and requester timezone */
  function queryMatchedSessions(
    scope: ExportTaskScope,
    requesterTimezone: string,
    submittedAtMs: number,
  ): MockChatSession[] {
    const offset = timezoneOffsetMinutes(requesterTimezone);
    const startMs = parseZonedDate(scope.startDate, offset);
    const endDayStartMs = parseZonedDate(scope.endDate, offset);
    if (startMs === undefined || endDayStartMs === undefined) return [];
    const endExclusiveMs = Math.min(endDayStartMs + DAY_MS, submittedAtMs + 1);

    const channelSet = new Set(scope.channelTypes);
    const teamSet = new Set(scope.teams.map((t) => t.id));

    return mockSessions.value.filter((session) => {
      if (session.isTest) return false;
      if (session.status !== 'ended') return false;
      if (!session.endedAt || Date.parse(session.endedAt) > submittedAtMs) return false;
      if (!channelSet.has(session.channelType)) return false;
      if (!teamSet.has(session.teamId)) return false;

      const createdMs = Date.parse(session.createdAt);
      if (createdMs < startMs || createdMs >= endExclusiveMs) return false;

      return sessionHasValidBusinessMessage(session);
    });
  }

  function scheduleCompletion(taskId: string, matchedCount: number, customerCount: number, onNavigate?: () => void) {
    const existing = timers.get(taskId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      timers.delete(taskId);
      const index = tasks.value.findIndex((t) => t.id === taskId);
      if (index === -1) return;
      const target = tasks.value[index]!;
      if (target.status !== 'processing') return;

      const completedAt = new Date().toISOString();
      const updated: ExportTaskRecord = {
        ...target,
        completedAt,
        customerCount,
        expiresAt: new Date(Date.parse(completedAt) + FILE_VALID_DAYS * DAY_MS).toISOString(),
        fileName: buildZipFileName(target.requestedAt, target.requesterTimezone),
        matchedSessionCount: matchedCount,
        status: 'completed',
      };
      tasks.value.splice(index, 1, updated);

      ElNotification({
        duration: 5000,
        message: `聊天记录导出已完成（共 ${customerCount} 份客户记录），点击前往下载。`,
        onClick: () => {
          onNavigate?.();
        },
        title: '数据导出完成',
        type: 'success',
      });
    }, 2400);

    timers.set(taskId, timer);
  }

  function createTask(
    scope: ExportTaskScope,
    options?: { allowFallbackMockMatch?: boolean; onNavigate?: () => void },
  ): { error?: string; task?: ExportTaskRecord } {
    if (!canAccess.value || !access.current) {
      return { error: '您当前没有权限发起聊天记录导出' };
    }
    if (hasProcessingTask.value) {
      return { error: '当前已有处理中的导出任务，请等待完成后再提交' };
    }

    const timezone = access.current.timezone || 'UTC+08:00';
    const submittedAtMs = Date.now();

    // Validate 180-day bounds for startDate & endDate
    const bounds = getDateBounds(timezone);
    const startMs = parseZonedDate(scope.startDate, bounds.offset);
    const endMs = parseZonedDate(scope.endDate, bounds.offset);
    if (startMs === undefined || endMs === undefined || startMs < bounds.minMs || endMs > bounds.maxMs || endMs < startMs) {
      return { error: `日期范围已超出最近180天可选限制（${bounds.minDate} 至 ${bounds.maxDate}），请重新选择` };
    }

    let matched = queryMatchedSessions(scope, timezone, submittedAtMs);

    // For realistic demo UX: if user picks a valid range with no exact seed date match,
    // still check if any ended session matches channel & team; if none, report no data (AT-15).
    if (matched.length === 0 && options?.allowFallbackMockMatch) {
      const channelSet = new Set(scope.channelTypes);
      const teamSet = new Set(scope.teams.map((t) => t.id));
      const fallback = mockSessions.value.filter(
        (s) =>
          !s.isTest &&
          s.status === 'ended' &&
          channelSet.has(s.channelType) &&
          teamSet.has(s.teamId) &&
          sessionHasValidBusinessMessage(s),
      );
      // Only treat as empty if user deliberately chose a date range strictly older than 60 days
      const sixtyDaysAgo = addDays(bounds.maxMs, -60);
      if (fallback.length > 0 && endMs >= sixtyDaysAgo) {
        matched = fallback;
      }
    }

    if (matched.length === 0) {
      return { error: '所选筛选范围内没有符合条件的已结束会话，未创建导出任务' };
    }

    const uniqueCustomers = new Set(matched.map((s) => s.customerId));
    const requestedAt = new Date(submittedAtMs).toISOString();
    const task: ExportTaskRecord = {
      id: `exp-${submittedAtMs}-${Math.random().toString(36).slice(2, 6)}`,
      locale: 'zh-CN',
      requestedAt,
      requesterId: access.current.id,
      requesterName: access.current.name,
      requesterTimezone: timezone,
      scope: {
        ...scope,
        channelTypes: [...scope.channelTypes],
        teams: scope.teams.map((t) => ({ ...t })),
      },
      status: 'processing',
    };

    tasks.value.unshift(task);
    scheduleCompletion(task.id, matched.length, uniqueCustomers.size, options?.onNavigate);
    return { task };
  }

  function submitExport(params: {
    channels: ExportChannelType[];
    customEnd?: string;
    customStart?: string;
    onNavigate?: () => void;
    preset: DatePreset;
    teams: ExportTeamOption[];
    totalAvailableTeams: number;
  }): { error?: string; task?: ExportTaskRecord } {
    const timezone = access.current?.timezone || 'UTC+08:00';
    const resolved = resolveDatePreset(params.preset, timezone, params.customStart, params.customEnd);
    if ('error' in resolved) {
      return { error: resolved.error };
    }
    const scope: ExportTaskScope = {
      allChannels: params.channels.length === EXPORT_CHANNEL_OPTIONS.length,
      allTeams: params.totalAvailableTeams > 0 && params.teams.length === params.totalAvailableTeams,
      channelTypes: [...params.channels],
      endDate: resolved.endDate,
      preset: params.preset,
      startDate: resolved.startDate,
      teams: params.teams.map((t) => ({ deleted: t.deleted, id: t.id, name: t.name })),
    };
    return createTask(scope, { allowFallbackMockMatch: true, onNavigate: params.onNavigate });
  }

  function canOperateTask(task: ExportTaskRecord): boolean {
    if (!canAccess.value || !access.current) return false;
    if (access.isOwner) return true;
    return task.requesterId === access.current.id;
  }

  /** Retry failed task or re-export expired task reusing original fixed scope (AT-22, AT-23) */
  function rerunTask(
    sourceTask: ExportTaskRecord,
    onNavigate?: () => void,
  ): { error?: string; task?: ExportTaskRecord } {
    if (!canOperateTask(sourceTask)) {
      return { error: '无权操作该导出任务' };
    }
    if (sourceTask.status === 'failed' && sourceTask.failureCode !== 'system_error' && sourceTask.failureCode !== 'timeout') {
      return { error: '该失败原因不支持直接重试，请调整条件后重新发起导出' };
    }
    return createTask(sourceTask.scope, { allowFallbackMockMatch: true, onNavigate });
  }

  /** Generate & download real ZIP archive for a completed task */
  function downloadTask(task: ExportTaskRecord): { error?: string; fileName?: string } {
    if (!canOperateTask(task)) {
      return { error: '当前账号无权下载该文件' };
    }
    if (task.status !== 'completed') {
      return { error: '该文件当前不可下载' };
    }
    if (task.expiresAt && Date.parse(task.expiresAt) <= Date.now()) {
      const idx = tasks.value.findIndex((t) => t.id === task.id);
      if (idx !== -1) {
        tasks.value[idx] = { ...tasks.value[idx]!, status: 'expired' };
      }
      return { error: '文件已过期，请点击重新导出' };
    }

    // Match sessions using task's frozen timezone & scope; fallback to channel/team matched ended sessions for demo seed tasks
    let matched = queryMatchedSessions(task.scope, task.requesterTimezone, Date.parse(task.requestedAt));
    if (matched.length === 0) {
      const channelSet = new Set(task.scope.channelTypes);
      matched = mockSessions.value.filter(
        (s) => !s.isTest && s.status === 'ended' && channelSet.has(s.channelType) && sessionHasValidBusinessMessage(s),
      );
    }
    if (matched.length === 0) {
      matched = mockSessions.value.filter((s) => !s.isTest && s.status === 'ended' && sessionHasValidBusinessMessage(s));
    }

    const { blob, fileName } = buildExportZipForTask(task, matched);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
    return { fileName };
  }

  function refreshTasks() {
    tasks.value = normalizeTasksLifecycle(tasks.value);
  }

  return {
    activeTaskForCurrent,
    canAccess,
    canOperateTask,
    downloadTask,
    getLinkedTeams,
    hasProcessingTask,
    refreshTasks,
    rerunTask,
    submitExport,
    tasks,
    visibleTasks,
  };
});
