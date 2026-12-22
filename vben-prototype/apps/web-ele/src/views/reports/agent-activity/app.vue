<script lang="ts" setup>
import type {
  ActivityStatus,
  ClippedSegment,
  DailyActivityTotals,
  MemberActivityRow,
} from '#/features/reports/agent-activity-types';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  ElButton,
  ElDatePicker,
  ElMessage,
  ElOption,
  ElOptionGroup,
  ElSelect,
  ElSwitch,
} from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import {
  buildAgentActivityCsv,
  buildAgentActivityRows,
  filterCandidateMembers,
  formatExactDuration,
  formatPageDuration,
  formatTooltipRange,
  resolveActivityRange,
} from '#/features/reports/agent-activity-metrics';
import {
  buildAgentActivityFixtures,
  getFeatureLaunchedAt,
} from '#/features/reports/agent-activity-seed';
import { usePrototypeAccess } from '#/features/team/access-store';
import { useTeamStore } from '#/features/team/team-store';
import {
  addDays,
  formatZonedDate,
  formatZonedTime,
  startOfZonedDay,
  timezoneOffsetMinutes,
} from '#/utils/report-time';
import { resolveProfileIdentity } from '#/views/personal/profile-identity';

const router = useRouter();
const access = usePrototypeAccess();
const teamStore = useTeamStore();

const offset = computed(() => timezoneOffsetMinutes(access.current?.timezone));
const todayStart = () => startOfZonedDay(Date.now(), offset.value);
const todayStr = () => formatZonedDate(todayStart(), offset.value);

// ---------- Filter state (defaults per PRD 3.1.1) ----------
const teamIds = ref<string[]>([]);
const memberIds = ref<string[]>([]);
const dateRange = ref<[string, string]>([todayStr(), todayStr()]);
const hideInactive = ref(false);

const now = ref(Date.now());
const refreshing = ref(false);
const exporting = ref(false);

const updatedAt = computed(() => formatZonedTime(now.value, offset.value));

// Shortcuts aligned with Reports -> Service (no left/right arrows per PRD 3.1.1)
const shortcuts: { text: string; value: () => [Date, Date] }[] = [
  {
    text: '今天',
    value: () => {
      const today = new Date(todayStart());
      return [today, today];
    },
  },
  {
    text: '昨天',
    value: () => {
      const yesterday = new Date(addDays(todayStart(), -1));
      return [yesterday, yesterday];
    },
  },
  {
    text: '近 7 天',
    value: () => [new Date(addDays(todayStart(), -6)), new Date(todayStart())],
  },
  {
    text: '近 30 天',
    value: () => [new Date(addDays(todayStart(), -29)), new Date(todayStart())],
  },
];

function disabledDate(date: Date) {
  const latest = todayStart();
  return date.getTime() > latest || date.getTime() < addDays(latest, -364);
}

const queryRange = computed(() =>
  resolveActivityRange(dateRange.value[0], dateRange.value[1], offset.value, now.value),
);

const rangeInvalid = computed(() => !queryRange.value);

const rangeText = computed(() => {
  const [start, end] = dateRange.value;
  if (!start || !end) return '选择日期';
  return start === end ? start : `${start} → ${end}`;
});

// ---------- Activity dataset & cascading candidate members ----------
const featureLaunchedAt = computed(() => getFeatureLaunchedAt(now.value, offset.value));

const allFixtures = computed(() => {
  if (!access.permissions.reportsAgentActivity) return [];
  return buildAgentActivityFixtures(teamStore.members, now.value, offset.value);
});

const candidateMembers = computed(() => {
  if (!queryRange.value) return [];
  return filterCandidateMembers(
    allFixtures.value,
    queryRange.value,
    featureLaunchedAt.value,
    teamIds.value,
  );
});

const humanCandidates = computed(() =>
  candidateMembers.value.filter((m) => m.kind === 'human'),
);
const aiCandidates = computed(() =>
  candidateMembers.value.filter((m) => m.kind === 'ai'),
);

watch([teamIds, dateRange], () => {
  if (memberIds.value.length === 0) return;
  const validSet = new Set(candidateMembers.value.map((m) => m.id));
  memberIds.value = memberIds.value.filter((id) => validSet.has(id));
}, { deep: true });

function handleDateChange() {
  now.value = Date.now();
}

function drillIntoDay(date: string) {
  if (!queryRange.value || queryRange.value.isSingleDay) return;
  dateRange.value = [date, date];
  now.value = Date.now();
}

// ---------- Computed rows ----------
const rows = computed<MemberActivityRow[]>(() => {
  if (!queryRange.value || !access.permissions.reportsAgentActivity) return [];
  return buildAgentActivityRows({
    allMembers: allFixtures.value,
    featureLaunchedAt: featureLaunchedAt.value,
    hideInactive: hideInactive.value,
    now: now.value,
    range: queryRange.value,
    selectedMemberIds: memberIds.value,
    selectedTeamIds: teamIds.value,
  });
});

// ---------- Single-day hourly scale ----------
const singleDayTicks = [
  { label: '00:00', pct: 0 },
  { label: '04:00', pct: (4 / 24) * 100 },
  { label: '08:00', pct: (8 / 24) * 100 },
  { label: '12:00', pct: (12 / 24) * 100 },
  { label: '16:00', pct: (16 / 24) * 100 },
  { label: '20:00', pct: (20 / 24) * 100 },
  { label: '24:00', pct: 100 },
];

const singleDayHours = Array.from({ length: 24 }, (_, idx) => idx);

const singleDaySpan = computed(() => {
  const r = queryRange.value;
  if (!r) return { end: 1, start: 0, totalMs: 1 };
  const start = r.start;
  const end = addDays(start, 1);
  return { end, start, totalMs: Math.max(1, end - start) };
});

const singleDayNowPct = computed<number | null>(() => {
  const r = queryRange.value;
  if (!r || !r.isSingleDay || !r.includesToday) return null;
  const { start, totalMs } = singleDaySpan.value;
  const pct = ((now.value - start) / totalMs) * 100;
  return Math.max(0, Math.min(100, pct));
});

function singleSegmentStyle(seg: ClippedSegment) {
  const { start, totalMs } = singleDaySpan.value;
  const left = ((seg.start - start) / totalMs) * 100;
  const width = ((seg.end - seg.start) / totalMs) * 100;
  return {
    left: `${Math.max(0, Math.min(100, left))}%`,
    width: `${Math.max(0, Math.min(100 - left, width))}%`,
  };
}

// ---------- Multi-day full-column scale (every date shown in full, horizontally scrollable) ----------
const MULTI_DAY_COL_WIDTH = 148;

const multiDays = computed(() => queryRange.value?.days ?? []);

function daySegmentStyle(day: DailyActivityTotals, seg: ClippedSegment) {
  const fullDayEnd = addDays(day.dayStart, 1);
  const totalMs = Math.max(1, fullDayEnd - day.dayStart);
  const left = ((seg.start - day.dayStart) / totalMs) * 100;
  const width = ((seg.end - seg.start) / totalMs) * 100;
  return {
    left: `${Math.max(0, Math.min(100, left))}%`,
    width: `${Math.max(0, Math.min(100 - left, width))}%`,
  };
}

function dayNowPct(day: DailyActivityTotals): number | null {
  if (!queryRange.value?.includesToday || day.date !== todayStr()) return null;
  const fullDayEnd = addDays(day.dayStart, 1);
  const pct = ((now.value - day.dayStart) / Math.max(1, fullDayEnd - day.dayStart)) * 100;
  return Math.max(0, Math.min(100, pct));
}

// ---------- Hover tooltip (strictly status + start/end + duration per PRD 3.1.3) ----------
const hoveredTip = ref<{
  durationText: string;
  rangeText: string;
  status: ActivityStatus;
  statusLabel: string;
  x: number;
  y: number;
} | null>(null);

const STATUS_LABELS: Record<ActivityStatus, string> = {
  logged_out: '未登录',
  missing: '异常缺失',
  offline: '离线',
  online: '在线',
  suspended: '挂起',
};

function showSegmentTip(event: MouseEvent, seg: ClippedSegment) {
  hoveredTip.value = {
    durationText: formatExactDuration(seg.durationSeconds),
    rangeText: formatTooltipRange(seg.start, seg.end, offset.value),
    status: seg.status,
    statusLabel: STATUS_LABELS[seg.status],
    x: event.clientX,
    y: event.clientY,
  };
}

function moveSegmentTip(event: MouseEvent) {
  if (!hoveredTip.value) return;
  hoveredTip.value.x = event.clientX;
  hoveredTip.value.y = event.clientY;
}

function hideSegmentTip() {
  hoveredTip.value = null;
}

function identityOf(row: MemberActivityRow) {
  return resolveProfileIdentity({
    avatar: row.member.avatar,
    id: row.member.id,
    name: row.member.name,
  });
}

// ---------- Manual refresh & CSV export ----------
async function handleRefresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  await new Promise((resolve) => setTimeout(resolve, 260));
  now.value = Date.now();
  refreshing.value = false;
}

const canExport = computed(
  () =>
    Boolean(access.permissions.reportsAgentActivity) &&
    Boolean(queryRange.value) &&
    rows.value.length > 0 &&
    !exporting.value,
);

async function handleExportCsv() {
  if (!canExport.value || !queryRange.value) return;
  exporting.value = true;
  const snapshotRange = queryRange.value;
  const snapshotRows = rows.value;
  try {
    await new Promise((resolve) => setTimeout(resolve, 220));
    if (!access.permissions.reportsAgentActivity) {
      ElMessage.warning('权限已变更，无法交付导出文件');
      return;
    }
    const { content, fileName, rowCount } = buildAgentActivityCsv({
      locale: 'zh-CN',
      range: snapshotRange,
      rows: snapshotRows,
    });
    if (rowCount === 0) {
      ElMessage.warning('当前筛选条件下无可导出的有效记录');
      return;
    }
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    ElMessage.success(`已导出 ${fileName}（共 ${rowCount} 条逐日记录）`);
  } finally {
    exporting.value = false;
  }
}

// ---------- Real-time 60s timer when range includes today & visibility recovery ----------
let timer: ReturnType<typeof setInterval> | undefined;
let lastTrackedDay = todayStr();

function stopTimer() {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
  }
}

function syncTimer() {
  stopTimer();
  if (!access.permissions.reportsAgentActivity) return;
  if (queryRange.value?.includesToday) {
    timer = setInterval(() => {
      now.value = Date.now();
      const currentDay = todayStr();
      if (currentDay !== lastTrackedDay) {
        const prevToday = lastTrackedDay;
        lastTrackedDay = currentDay;
        if (dateRange.value[0] === prevToday && dateRange.value[1] === prevToday) {
          dateRange.value = [currentDay, currentDay];
        }
      }
    }, 60_000);
  }
}

function handleVisibilityChange() {
  if (document.visibilityState !== 'visible') {
    stopTimer();
    return;
  }
  now.value = Date.now();
  syncTimer();
}

watch(() => queryRange.value?.includesToday, syncTimer, { immediate: true });

watch(
  () => access.permissions.reportsAgentActivity,
  (allowed) => {
    if (!allowed) {
      stopTimer();
      void router.replace(access.home);
    }
  },
);

onMounted(() => {
  syncTimer();
  document.addEventListener('visibilitychange', handleVisibilityChange);
});

onBeforeUnmount(() => {
  stopTimer();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
});
</script>

<template>
  <div class="team-page report-page activity-page">
    <header class="team-page-header">
      <h1>客服活动</h1>
      <div class="report-actions">
        <span class="report-updated">数据更新于 {{ updatedAt }}</span>
        <ElButton class="ui-btn-outline" :loading="refreshing" @click="handleRefresh">
          <QIcon name="refresh" :size="15" />
          <span class="btn-label">刷新</span>
        </ElButton>
        <ElButton
          type="primary"
          :disabled="!canExport"
          :loading="exporting"
          @click="handleExportCsv"
        >
          <QIcon name="arrow-up-bracket" :size="15" />
          <span class="btn-label">导出 CSV</span>
        </ElButton>
      </div>
    </header>

    <section class="team-content activity-content">
      <!-- Toolbar: Team, Grouped Members, Date Range, Legend -->
      <div class="activity-toolbar">
        <ElSelect
          v-model="teamIds"
          class="toolbar-select"
          collapse-tags
          collapse-tags-tooltip
          clearable
          multiple
          placeholder="全部团队"
        >
          <ElOption
            v-for="team in teamStore.teams"
            :key="team.id"
            :label="team.name"
            :value="team.id"
          />
        </ElSelect>

        <ElSelect
          v-model="memberIds"
          class="toolbar-select member-select"
          collapse-tags
          collapse-tags-tooltip
          clearable
          filterable
          multiple
          placeholder="全部成员"
        >
          <ElOptionGroup v-if="humanCandidates.length > 0" label="人类成员">
            <ElOption
              v-for="m in humanCandidates"
              :key="m.id"
              :label="m.name"
              :value="m.id"
            />
          </ElOptionGroup>
          <ElOptionGroup v-if="aiCandidates.length > 0" label="AI 成员">
            <ElOption
              v-for="m in aiCandidates"
              :key="m.id"
              :label="m.name"
              :value="m.id"
            />
          </ElOptionGroup>
        </ElSelect>

        <div class="range-field" :class="{ 'is-invalid': rangeInvalid }">
          <QIcon name="clock" :size="14" class="range-icon" />
          <span class="range-value">{{ rangeText }}</span>
          <div class="range-picker">
            <ElDatePicker
              v-model="dateRange"
              :clearable="false"
              :disabled-date="disabledDate"
              :fallback-placements="['bottom-start']"
              :shortcuts="shortcuts"
              placement="bottom-start"
              popper-class="report-range-popper"
              type="daterange"
              value-format="YYYY-MM-DD"
              @change="handleDateChange"
            />
          </div>
        </div>

        <span v-if="rangeInvalid" class="range-error">
          请选择不超过 365 天且不晚于今天的日期范围
        </span>

        <!-- Legend -->
        <div class="status-legend" aria-label="状态图例">
          <span class="legend-item"><i class="legend-dot is-online" />在线</span>
          <span class="legend-item"><i class="legend-dot is-suspended" />挂起</span>
          <span class="legend-item"><i class="legend-dot is-offline" />离线</span>
          <span class="legend-item"><i class="legend-dot is-logged-out" />未登录</span>
          <span class="legend-item"><i class="legend-dot is-empty" />不参与统计</span>
        </div>
      </div>

      <!-- Main Activity Card: sticky top header + sticky left member column + horizontal scroll -->
      <section class="ui-card activity-card">
        <div class="activity-scroll">
          <div
            class="activity-board"
            :class="{ 'is-multiday': queryRange && !queryRange.isSingleDay }"
            :style="
              queryRange && !queryRange.isSingleDay
                ? { minWidth: `${280 + multiDays.length * MULTI_DAY_COL_WIDTH}px` }
                : undefined
            "
          >
            <!-- Sticky Header Row -->
            <div class="timeline-header">
              <div class="col-member header-left sticky-left">
                <span class="hide-inactive-label">隐藏未活跃成员</span>
                <ElSwitch
                  v-model="hideInactive"
                  size="small"
                  aria-label="隐藏未活跃成员"
                />
              </div>

              <!-- Single-day hourly header (all 24h ticks fully displayed) -->
              <div v-if="queryRange?.isSingleDay" class="col-track header-axis">
                <div class="axis-inner">
                  <span
                    v-for="tick in singleDayTicks"
                    :key="tick.label"
                    class="axis-tick"
                    :class="{
                      'is-first': tick.pct === 0,
                      'is-last': tick.pct === 100,
                    }"
                    :style="{ left: `${tick.pct}%` }"
                  >
                    {{ tick.label }}
                  </span>
                </div>
              </div>

              <!-- Multi-day date columns header (every date shown in full, horizontally scrollable) -->
              <div v-else-if="queryRange" class="multiday-header-cols">
                <button
                  v-for="(day, idx) in multiDays"
                  :key="day.date"
                  type="button"
                  class="multiday-col-head"
                  :class="{ 'is-alt': idx % 2 === 1 }"
                  :style="{ width: `${MULTI_DAY_COL_WIDTH}px` }"
                  :title="`点击查看 ${day.date} 单日完整时间轴`"
                  @click="drillIntoDay(day.date)"
                >
                  {{ day.date }}
                </button>
              </div>
            </div>

            <!-- Empty State -->
            <div v-if="rows.length === 0" class="activity-empty">
              <strong>暂无符合条件的成员活动记录</strong>
              <span>可尝试调整团队、成员、日期范围，或关闭「隐藏未活跃成员」开关。</span>
            </div>

            <!-- Member Rows (unpaginated per PRD 3.1.2) -->
            <div v-else class="activity-rows">
              <article
                v-for="row in rows"
                :key="row.member.id"
                class="activity-row"
              >
                <!-- Sticky Left Column: Member Identity, Live Status & (in multi-day) Total Summary -->
                <div class="col-member member-cell sticky-left">
                  <div class="member-top">
                    <i
                      class="member-avatar"
                      :class="{ 'is-ai': row.member.kind === 'ai' }"
                      :style="{
                        backgroundColor:
                          row.member.kind === 'ai'
                            ? '#f2f0fe'
                            : identityOf(row).avatarColor,
                      }"
                    >
                      <QIcon
                        v-if="row.member.kind === 'ai'"
                        color="#6b4eff"
                        name="robot"
                        :size="17"
                      />
                      <img
                        v-else-if="identityOf(row).avatarUrl"
                        :src="identityOf(row).avatarUrl"
                        alt=""
                      />
                      <template v-else>{{ identityOf(row).initial }}</template>
                    </i>

                    <div class="member-meta">
                      <div class="member-name-line">
                        <span class="member-name" :title="row.member.name">{{ row.member.name }}</span>
                        <span v-if="row.isDeleted" class="meta-badge">已删除</span>
                      </div>
                      <div class="member-sub-line">
                        <span v-if="row.member.kind === 'ai'" class="ai-tag">AI 成员</span>
                        <span v-else class="member-username" :title="row.member.username">
                          {{ row.member.username || '—' }}
                        </span>
                      </div>
                      <div
                        v-if="row.currentStatus && row.currentDurationSeconds !== null"
                        class="member-live-line"
                      >
                        <span class="live-pill" :class="`is-${row.currentStatus}`">
                          <i class="live-dot" />
                          <span>{{ STATUS_LABELS[row.currentStatus] }}</span>
                          <span class="live-sep">·</span>
                          <span class="live-duration">{{ formatPageDuration(row.currentDurationSeconds) }}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <!-- In multi-day mode, keep total range summary pinned inside sticky left column (Fig 3 style) -->
                  <div v-if="queryRange && !queryRange.isSingleDay" class="sticky-totals">
                    <span class="summary-item">
                      <i class="summary-dot is-online" />
                      <span class="summary-label">在线</span>
                      <strong class="summary-val">{{ formatPageDuration(row.onlineSeconds) }}</strong>
                    </span>
                    <span class="summary-item">
                      <i class="summary-dot is-suspended" />
                      <span class="summary-label">挂起</span>
                      <strong class="summary-val" :class="{ 'is-na': row.member.kind === 'ai' }">
                        {{ row.member.kind === 'ai' ? '-' : formatPageDuration(row.suspendedSeconds) }}
                      </strong>
                    </span>
                    <span class="summary-item">
                      <i class="summary-dot is-offline" />
                      <span class="summary-label">离线</span>
                      <strong class="summary-val">{{ formatPageDuration(row.offlineSeconds) }}</strong>
                    </span>
                  </div>
                </div>

                <!-- Right Area: Single-day 24h Timeline + Summary Strip -->
                <div v-if="queryRange?.isSingleDay" class="col-track track-cell">
                  <div class="timeline-stage">
                    <div class="grid-lines" aria-hidden="true">
                      <span
                        v-for="hour in singleDayHours"
                        :key="hour"
                        class="grid-line"
                        :class="{ 'is-major': hour % 4 === 0 }"
                        :style="{ left: `${(hour / 24) * 100}%` }"
                      />
                      <span class="grid-line is-major" style="left: 100%" />
                    </div>

                    <div class="bar-track">
                      <button
                        v-for="seg in row.segments"
                        :key="`${seg.start}-${seg.end}-${seg.status}`"
                        type="button"
                        class="bar-segment"
                        :class="`is-${seg.status}`"
                        :style="singleSegmentStyle(seg)"
                        :aria-label="`${STATUS_LABELS[seg.status]} ${formatExactDuration(seg.durationSeconds)}`"
                        @mouseenter="showSegmentTip($event, seg)"
                        @mousemove="moveSegmentTip"
                        @mouseleave="hideSegmentTip"
                      />
                    </div>

                    <div
                      v-if="singleDayNowPct !== null"
                      class="now-line"
                      :style="{ left: `${singleDayNowPct}%` }"
                      aria-hidden="true"
                    />
                  </div>

                  <div class="summary-strip">
                    <span class="summary-item">
                      <i class="summary-dot is-online" />
                      <span class="summary-label">在线</span>
                      <strong class="summary-val">{{ formatPageDuration(row.onlineSeconds) }}</strong>
                    </span>
                    <span class="summary-item">
                      <i class="summary-dot is-suspended" />
                      <span class="summary-label">挂起</span>
                      <strong class="summary-val" :class="{ 'is-na': row.member.kind === 'ai' }">
                        {{ row.member.kind === 'ai' ? '-' : formatPageDuration(row.suspendedSeconds) }}
                      </strong>
                    </span>
                    <span class="summary-item">
                      <i class="summary-dot is-offline" />
                      <span class="summary-label">离线</span>
                      <strong class="summary-val">{{ formatPageDuration(row.offlineSeconds) }}</strong>
                    </span>
                  </div>
                </div>

                <!-- Right Area: Multi-day Horizontally Scrollable Per-Day Cells (Fig 3 style) -->
                <div v-else-if="queryRange" class="multiday-row-cols">
                  <div
                    v-for="(day, idx) in row.days"
                    :key="day.date"
                    class="multiday-cell"
                    :class="{ 'is-alt': idx % 2 === 1 }"
                    :style="{ width: `${MULTI_DAY_COL_WIDTH}px` }"
                    @click="drillIntoDay(day.date)"
                  >
                    <div class="mini-stage">
                      <div class="bar-track is-mini">
                        <button
                          v-for="seg in day.segments"
                          :key="`${seg.start}-${seg.end}-${seg.status}`"
                          type="button"
                          class="bar-segment is-mini"
                          :class="`is-${seg.status}`"
                          :style="daySegmentStyle(day, seg)"
                          :aria-label="`${day.date} ${STATUS_LABELS[seg.status]} ${formatExactDuration(seg.durationSeconds)}`"
                          @mouseenter="showSegmentTip($event, seg)"
                          @mousemove="moveSegmentTip"
                          @mouseleave="hideSegmentTip"
                          @click.stop="drillIntoDay(day.date)"
                        />
                      </div>
                      <div
                        v-if="dayNowPct(day) !== null"
                        class="now-line is-mini"
                        :style="{ left: `${dayNowPct(day)}%` }"
                        aria-hidden="true"
                      />
                    </div>

                    <div v-if="day.hasValidWindow" class="day-stats">
                      <span class="day-stat-row">
                        <i class="summary-dot is-online" />
                        <span class="day-stat-val">{{ formatPageDuration(day.onlineSeconds) }}</span>
                      </span>
                      <span class="day-stat-row">
                        <i class="summary-dot is-suspended" />
                        <span class="day-stat-val" :class="{ 'is-na': row.member.kind === 'ai' }">
                          {{ row.member.kind === 'ai' ? '-' : formatPageDuration(day.suspendedSeconds) }}
                        </span>
                      </span>
                      <span class="day-stat-row">
                        <i class="summary-dot is-offline" />
                        <span class="day-stat-val">{{ formatPageDuration(day.offlineSeconds) }}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>
    </section>

    <!-- Floating Segment Tooltip -->
    <Teleport to="body">
      <div
        v-if="hoveredTip"
        class="activity-tooltip"
        :style="{
          left: `${Math.min(hoveredTip.x + 14, 1180)}px`,
          top: `${Math.max(12, hoveredTip.y - 78)}px`,
        }"
      >
        <div class="tip-head">
          <i class="legend-dot" :class="`is-${hoveredTip.status}`" />
          <strong>{{ hoveredTip.statusLabel }}</strong>
        </div>
        <div class="tip-row">起止：{{ hoveredTip.rangeText }}</div>
        <div class="tip-row">持续：{{ hoveredTip.durationText }}</div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.report-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.report-updated {
  color: var(--ui-ink-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.btn-label {
  margin-left: 5px;
}

.activity-content {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  overflow: hidden;
}

.activity-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.toolbar-select {
  width: 176px;
}

.member-select {
  width: 196px;
}

/* ---------- Date Range Field (aligned with Reports -> Service) ---------- */
.range-field {
  position: relative;
  display: inline-flex;
  height: 32px;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 13px;
  white-space: nowrap;
  background: var(--el-fill-color-lighter);
  border: 0;
  border-radius: var(--ui-radius-control);
  box-shadow: 0 0 0 1px var(--el-border-color) inset;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    box-shadow 160ms ease;
}

.range-field:hover {
  box-shadow: 0 0 0 1px var(--el-border-color-hover) inset;
}

.range-field:focus-within {
  box-shadow:
    0 0 0 1px var(--ui-accent) inset,
    0 0 0 3px var(--ui-accent-ring);
}

.range-field.is-invalid {
  box-shadow: 0 0 0 1px var(--ui-danger) inset;
}

.range-icon {
  flex: none;
  color: var(--ui-ink-muted);
}

.range-value {
  font-variant-numeric: tabular-nums;
}

.range-picker {
  position: absolute;
  inset: 0;
  opacity: 0;
}

.range-picker :deep(.el-date-editor) {
  box-sizing: border-box;
  width: 100% !important;
  height: 100% !important;
  padding: 0;
  background: transparent;
  box-shadow: none;
}

.range-picker :deep(.el-range-input) {
  cursor: pointer;
}

.range-error {
  color: var(--ui-danger);
  font-size: 12px;
}

/* ---------- Legend ---------- */
.status-legend {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  margin-left: auto;
  color: var(--ui-ink-secondary);
  font-size: 12px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.legend-dot.is-online,
.summary-dot.is-online {
  background: #1e9e5b;
}

.legend-dot.is-suspended,
.summary-dot.is-suspended {
  background: #f59e0b;
}

.legend-dot.is-offline,
.summary-dot.is-offline {
  background: #dc2626;
}

.legend-dot.is-logged-out,
.legend-dot.is-logged_out {
  background: #d4d4d8;
}

.legend-dot.is-empty {
  background: #ffffff;
  border: 1px solid #d4d4d8;
}

.legend-dot.is-missing {
  background: repeating-linear-gradient(
    -45deg,
    #9ca3af,
    #9ca3af 2px,
    #e5e7eb 2px,
    #e5e7eb 4px
  );
}

/* ---------- Timeline Card & Two-Way Sticky Scroll ---------- */
.activity-card {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}

.activity-scroll {
  min-height: 0;
  flex: 1;
  overflow: auto;
}

.activity-board {
  min-width: 100%;
  width: max-content;
}

.activity-board:not(.is-multiday) {
  min-width: 1080px;
  width: 100%;
}

.timeline-header {
  position: sticky;
  top: 0;
  z-index: 15;
  display: flex;
  min-height: 48px;
  align-items: stretch;
  background: #ffffff;
  border-bottom: 1px solid var(--ui-line);
}

.col-member {
  box-sizing: border-box;
  width: 280px;
  flex: none;
  padding: 0 18px;
}

.sticky-left {
  position: sticky;
  left: 0;
  z-index: 8;
  background: #ffffff;
  box-shadow: 1px 0 0 var(--ui-line), 6px 0 12px -8px rgb(19 19 23 / 10%);
}

.timeline-header .sticky-left {
  z-index: 20;
}

.col-track {
  box-sizing: border-box;
  min-width: 800px;
  flex: 1;
  padding: 0 30px 0 20px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hide-inactive-label {
  color: var(--ui-ink-secondary);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.header-axis {
  height: 48px;
}

.axis-inner {
  position: relative;
  width: 100%;
  height: 100%;
}

.axis-tick {
  position: absolute;
  top: 50%;
  color: var(--ui-ink-secondary);
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  transform: translate(-50%, -50%);
}

.axis-tick.is-first {
  transform: translate(0, -50%);
}

.axis-tick.is-last {
  transform: translate(-100%, -50%);
}

/* ---------- Multi-day Header Columns (Fig 3 style) ---------- */
.multiday-header-cols,
.multiday-row-cols {
  display: flex;
  flex: 1;
}

.multiday-col-head {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  height: 48px;
  align-items: center;
  justify-content: flex-start;
  padding: 0 14px;
  color: var(--ui-ink-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  background: #ffffff;
  border: 0;
  cursor: pointer;
  transition:
    color 0.14s ease,
    background-color 0.14s ease;
}

.multiday-col-head.is-alt {
  background: #f7f7f8;
}

.multiday-col-head:hover {
  color: var(--ui-accent);
  background: var(--ui-accent-soft);
}

/* ---------- Member Activity Rows ---------- */
.activity-row {
  display: flex;
  min-height: 92px;
  align-items: stretch;
  background: #ffffff;
  border-bottom: 1px solid var(--ui-line);
}

.activity-row:hover .member-cell.sticky-left {
  background: #fafafa;
}

.member-cell {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding-top: 14px;
  padding-bottom: 14px;
  transition: background-color 0.12s ease;
}

.member-top {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.member-avatar {
  display: inline-flex;
  width: 36px;
  height: 36px;
  flex: none;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: #ffffff;
  font-size: 13px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.member-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.member-meta {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 3px;
}

.member-name-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.member-name {
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-badge {
  flex: none;
  padding: 1px 6px;
  color: var(--ui-ink-muted);
  font-size: 11px;
  line-height: 16px;
  background: var(--ui-surface-muted);
  border-radius: 4px;
}

.member-sub-line {
  display: flex;
  align-items: center;
  min-width: 0;
}

.member-username {
  overflow: hidden;
  color: var(--ui-ink-muted);
  font-size: 12px;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  color: #6b4eff;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  background: #f2f0fe;
  border-radius: 4px;
}

.member-live-line {
  margin-top: 2px;
}

.live-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 8px;
  font-size: 11px;
  font-weight: 500;
  line-height: 18px;
  border-radius: 999px;
}

.live-pill.is-online {
  color: #15803d;
  background: #ecfdf3;
}

.live-pill.is-suspended {
  color: #b45309;
  background: #fffbeb;
}

.live-pill.is-offline {
  color: #b91c1c;
  background: #fef2f2;
}

.live-pill.is-logged_out {
  color: #62626d;
  background: #f4f4f5;
}

.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.live-duration {
  font-variant-numeric: tabular-nums;
}

.sticky-totals {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding-left: 47px;
  font-size: 11px;
  line-height: 16px;
}

/* ---------- Single-day Right Track + Summary ---------- */
.track-cell {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  padding-top: 12px;
  padding-bottom: 12px;
}

.activity-row:hover .track-cell {
  background: #fafafa;
}

.timeline-stage {
  position: relative;
  display: flex;
  height: 36px;
  align-items: center;
}

.grid-lines {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.grid-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: #f0f0f2;
}

.grid-line.is-major {
  background: #e2e2e6;
}

.bar-track {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 12px;
  pointer-events: none;
}

.bar-track.is-mini {
  height: 8px;
}

.bar-segment {
  position: absolute;
  top: 0;
  height: 12px;
  min-width: 3px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  cursor: pointer;
  pointer-events: auto;
  transition: filter 0.12s ease, transform 0.12s ease;
}

.bar-segment.is-mini {
  height: 8px;
  min-width: 2px;
}

.bar-segment:hover {
  z-index: 5;
  filter: brightness(0.92);
  transform: scaleY(1.25);
}

.bar-segment.is-online {
  background: #1e9e5b;
}

.bar-segment.is-suspended {
  background: #f59e0b;
}

.bar-segment.is-offline {
  background: #dc2626;
}

.bar-segment.is-logged_out {
  background: #e4e4e7;
}

.bar-segment.is-missing {
  background: repeating-linear-gradient(
    -45deg,
    #9ca3af,
    #9ca3af 3px,
    #e5e7eb 3px,
    #e5e7eb 6px
  );
}

.now-line {
  position: absolute;
  top: -4px;
  bottom: -4px;
  z-index: 4;
  width: 1.5px;
  background: #003fa4;
  pointer-events: none;
}

.now-line::before {
  position: absolute;
  top: -3px;
  left: -3px;
  width: 7px;
  height: 7px;
  content: '';
  background: #003fa4;
  border-radius: 50%;
}

.now-line.is-mini {
  top: -2px;
  bottom: -2px;
}

.now-line.is-mini::before {
  top: -2px;
  left: -2px;
  width: 5px;
  height: 5px;
}

/* ---------- Multi-day Per-Day Cells (Fig 3 style) ---------- */
.multiday-cell {
  box-sizing: border-box;
  display: flex;
  flex: none;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 12px 14px;
  background: #ffffff;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.multiday-cell.is-alt {
  background: #f7f7f8;
}

.multiday-cell:hover {
  background: #eef3fb;
}

.mini-stage {
  position: relative;
  display: flex;
  height: 16px;
  align-items: center;
}

.day-stats {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
  line-height: 16px;
}

.day-stat-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.day-stat-val {
  color: var(--ui-ink);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.day-stat-val.is-na {
  color: var(--ui-ink-muted);
  font-weight: 400;
}

/* ---------- Summary Strip beneath Single-Day Track ---------- */
.summary-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px;
  font-size: 12px;
  line-height: 18px;
}

.summary-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.summary-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
}

.summary-label {
  color: var(--ui-ink-muted);
}

.summary-val {
  color: var(--ui-ink);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.summary-val.is-na {
  color: var(--ui-ink-muted);
  font-weight: 400;
}

/* ---------- Empty State ---------- */
.activity-empty {
  display: flex;
  min-height: 220px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px;
  color: var(--ui-ink-muted);
  font-size: 13px;
  text-align: center;
}

.activity-empty strong {
  color: var(--ui-ink);
  font-size: 14px;
  font-weight: 600;
}
</style>

<style>
.activity-tooltip {
  position: fixed;
  z-index: 3000;
  min-width: 220px;
  padding: 10px 12px;
  color: #131317;
  font-size: 12px;
  line-height: 18px;
  background: #ffffff;
  border: 1px solid #e2e2e3;
  border-radius: 10px;
  box-shadow: 0 10px 28px rgb(19 19 23 / 12%);
  pointer-events: none;
}

.activity-tooltip .tip-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.activity-tooltip .legend-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}

.activity-tooltip .legend-dot.is-online {
  background: #1e9e5b;
}

.activity-tooltip .legend-dot.is-suspended {
  background: #f59e0b;
}

.activity-tooltip .legend-dot.is-offline {
  background: #dc2626;
}

.activity-tooltip .legend-dot.is-logged_out {
  background: #d4d4d8;
}

.activity-tooltip .legend-dot.is-missing {
  background: repeating-linear-gradient(
    -45deg,
    #9ca3af,
    #9ca3af 2px,
    #e5e7eb 2px,
    #e5e7eb 4px
  );
}

.activity-tooltip .tip-row {
  color: #62626d;
  font-variant-numeric: tabular-nums;
}

.report-range-popper.el-popper {
  --el-color-primary: var(--ui-ink);
  --el-color-primary-light-3: var(--ui-ink-secondary);
  --el-color-primary-light-5: var(--ui-ink-muted);
  --el-color-primary-light-7: var(--ui-line-strong);
  --el-color-primary-light-8: var(--ui-line);
  --el-color-primary-light-9: var(--ui-surface-muted);

  padding: 0 !important;
  overflow: hidden;
  border: 1px solid var(--ui-line) !important;
  border-radius: var(--ui-radius-card) !important;
  box-shadow: 0 16px 40px rgb(19 19 23 / 12%) !important;
}

.report-range-popper .el-picker-panel {
  border: 0;
}

.report-range-popper .el-picker-panel__sidebar {
  top: 0;
  bottom: 0;
  width: 104px;
  padding: 10px 6px;
  border-right: 1px solid var(--ui-line);
}

.report-range-popper .el-picker-panel__shortcut {
  padding: 7px 10px;
  margin-bottom: 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--ui-ink-secondary);
  text-align: left;
  border-radius: var(--ui-radius-control);
}

.report-range-popper .el-picker-panel__shortcut:hover {
  color: var(--ui-ink);
  background: var(--ui-surface-muted);
}

.report-range-popper .el-date-range-picker__header {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}
</style>
