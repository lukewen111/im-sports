<script lang="ts" setup>
import type { AiMetricKey, AiPerformanceRow, AiResolutionOutcome } from '#/features/reports/ai-performance-types';
import type { AiDrilldownPayload } from './AiPerformanceTable.vue';
import type { ModalValidityFilter } from './AiConversationModal.vue';

import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { ElButton, ElDatePicker, ElMessage, ElOption, ElSelect, ElTooltip } from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import { useChannelStore } from '#/features/channels/channel-store';
import { buildAiPerformanceCsv } from '#/features/reports/ai-performance-export';
import {
  buildAiMemberOptions,
  buildAiPerformanceReport,
  formatAiRate,
} from '#/features/reports/ai-performance-metrics';
import { AI_PERFORMANCE_LAUNCH_DATE, buildAiPerformanceSeed } from '#/features/reports/ai-performance-seed';
import { buildReportChannelOptions, formatChannelExportName } from '#/features/reports/report-channel';
import { downloadCsvFile } from '#/features/reports/report-export';
import { formatCount } from '#/features/reports/service-report-format';
import { useDemoServiceStore } from '#/features/service/demo-store';
import { usePrototypeAccess } from '#/features/team/access-store';
import { useTeamStore } from '#/features/team/team-store';
import {
  addDays,
  formatZonedDate,
  formatZonedTime,
  parseZonedDate,
  startOfZonedDay,
  timezoneOffsetMinutes,
} from '#/utils/report-time';

import ReportChannelSelect from '../components/ReportChannelSelect.vue';
import AiConversationModal from './AiConversationModal.vue';
import AiPerformanceTable from './AiPerformanceTable.vue';
import AiPerformanceTrend from './AiPerformanceTrend.vue';

const router = useRouter();
const teamStore = useTeamStore();
const channelStore = useChannelStore();
const serviceStore = useDemoServiceStore();
const access = usePrototypeAccess();

const offset = computed(() => timezoneOffsetMinutes(access.current?.timezone));
const todayStart = () => startOfZonedDay(Date.now(), offset.value);

const teamIds = ref<string[]>([]);
const channelIds = ref<string[]>([]);
const aiMemberIds = ref<string[]>([]);
const activeMetric = ref<AiMetricKey>('conversations');
const customRange = ref<[string, string]>([
  formatZonedDate(addDays(todayStart(), -6), offset.value),
  formatZonedDate(todayStart(), offset.value),
]);
const now = ref(Date.now());
const refreshing = ref(false);
const exporting = ref(false);

const channelOptions = computed(() => buildReportChannelOptions(channelStore));
const channelMap = computed(() => new Map(channelOptions.value.map((item) => [item.id, item])));
const invalidChannelSelected = computed(() => {
  const validIds = new Set(channelOptions.value.map((item) => item.id));
  return channelIds.value.some((id) => !validIds.has(id));
});

const allSeedSessions = computed(() => {
  if (!access.permissions.reportsAiPerformance) return [];
  return buildAiPerformanceSeed({
    availableChannelIds: channelOptions.value.map((item) => item.id),
    members: teamStore.aiMembers.map((member) => ({
      id: member.id,
      nickname: member.name,
      teamIds: member.teamIds,
    })),
    now: now.value,
    offset: offset.value,
    teams: teamStore.teams.map((team) => ({ id: team.id, name: team.name })),
  });
});

const rangeBoundsMs = computed(() => {
  const startMs = parseZonedDate(customRange.value[0], offset.value);
  const endDayMs = parseZonedDate(customRange.value[1], offset.value);
  if (startMs === undefined || endDayMs === undefined) return undefined;
  return { endMs: endDayMs + 86_400_000 - 1, startMs };
});

const aiMemberOptions = computed(() => {
  const bounds = rangeBoundsMs.value;
  if (!bounds) return [];
  return buildAiMemberOptions({
    currentMembers: teamStore.aiMembers.map((member) => ({
      id: member.id,
      nickname: member.name,
      teamIds: member.teamIds,
    })),
    endMs: bounds.endMs,
    sessions: allSeedSessions.value,
    startMs: bounds.startMs,
    teamIds: teamIds.value,
  });
});

// PRD 3.1.1：团队选择发生变化（增选、移除、清空）时，AI 成员重置为新范围内的全部成员
watch(
  teamIds,
  () => {
    aiMemberIds.value = [];
    now.value = Date.now();
  },
  { deep: true },
);

// PRD 3.1.1 & AT-55：仅切换时间时，保留仍有效的已选 AI 成员，移除失效项，全失效时恢复全部
watch(
  customRange,
  () => {
    const validIds = new Set(aiMemberOptions.value.map((item) => item.id));
    aiMemberIds.value = aiMemberIds.value.filter((id) => validIds.has(id));
    now.value = Date.now();
  },
  { deep: true },
);

watch([channelIds, aiMemberIds], () => {
  now.value = Date.now();
}, { deep: true });

const report = computed(() => {
  if (!access.permissions.reportsAiPerformance || invalidChannelSelected.value) return undefined;
  return buildAiPerformanceReport({
    aiMemberIds: aiMemberIds.value,
    channelIds: channelIds.value,
    endDate: customRange.value[1],
    launchDate: AI_PERFORMANCE_LAUNCH_DATE,
    now: now.value,
    offset: offset.value,
    sessions: allSeedSessions.value,
    startDate: customRange.value[0],
    teamIds: teamIds.value,
  });
});

const rangeInvalid = computed(() => !invalidChannelSelected.value && !report.value);

const updatedAt = computed(() => formatZonedTime(now.value, offset.value));
const rangeText = computed(() => `${customRange.value[0]} → ${customRange.value[1]}`);

const shiftDay = (base: Date, days: number) => {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
};

const shortcuts = [
  { text: '今天', value: () => { const end = new Date(); return [end, end]; } },
  { text: '昨天', value: () => { const day = shiftDay(new Date(), -1); return [day, day]; } },
  { text: '近 7 天', value: () => { const end = new Date(); return [shiftDay(end, -6), end]; } },
  { text: '近 30 天', value: () => { const end = new Date(); return [shiftDay(end, -29), end]; } },
];

const disabledDate = (date: Date) => {
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return date.getTime() > today.getTime();
};

const cards = computed(() => {
  const current = report.value?.current;
  const previous = report.value?.previous;
  const prevUnavailable = !report.value || report.value.previousRange.incomplete;
  const changes = report.value?.changes;
  return [
    {
      change: changes?.total ?? { direction: 'none' as const, text: '—' },
      hint: 'AI 接待且已结束的会话总数',
      key: 'conversations' as AiMetricKey,
      label: '会话数',
      previous: prevUnavailable || !previous ? '—' : formatCount(previous.total),
      subItems: [
        { label: '有效会话', value: current ? formatCount(current.valid) : '—' },
        { label: '无效会话', value: current ? formatCount(current.invalid) : '—' },
      ],
      value: current ? formatCount(current.total) : '—',
    },
    {
      change: changes?.resolutionRate ?? { direction: 'none' as const, text: '—' },
      hint: 'AI 解决数 ÷ 有效会话数 × 100%',
      key: 'resolutionRate' as AiMetricKey,
      label: 'AI 解决率',
      previous: prevUnavailable || !previous ? '—' : formatAiRate(previous.resolutionRate),
      subItems: [
        { label: 'AI 解决数', value: current ? formatCount(current.resolved) : '—' },
      ],
      value: current ? formatAiRate(current.resolutionRate) : '—',
    },
    {
      change: changes?.transferRate ?? { direction: 'none' as const, text: '—' },
      hint: '转人工数 ÷ 有效会话数 × 100%',
      key: 'transferRate' as AiMetricKey,
      label: '转人工率',
      previous: prevUnavailable || !previous ? '—' : formatAiRate(previous.transferRate),
      subItems: [
        { label: '转人工数', value: current ? formatCount(current.transferred) : '—' },
      ],
      value: current ? formatAiRate(current.transferRate) : '—',
    },
  ];
});

// ---------------- 查看会话记录弹窗（共享最近一次成功查询结果） ----------------
const modalOpen = ref(false);
const modalValidity = ref<ModalValidityFilter>('all');
const modalOutcome = ref<AiResolutionOutcome | undefined>(undefined);
const modalBucket = ref<AiPerformanceRow | null>(null);

const modalSessions = computed(() => {
  if (!report.value) return [];
  if (!modalBucket.value) return report.value.sessions;
  const idSet = new Set(modalBucket.value.sessionIds);
  return report.value.sessions.filter((session) => idSet.has(session.id));
});

function openTrendRecords() {
  if (!access.permissions.reportsAiPerformance || !report.value) return;
  modalBucket.value = null;
  if (activeMetric.value === 'resolutionRate') {
    modalValidity.value = 'valid';
    modalOutcome.value = 'resolved';
  } else if (activeMetric.value === 'transferRate') {
    modalValidity.value = 'valid';
    modalOutcome.value = 'transferred';
  } else {
    modalValidity.value = 'all';
    modalOutcome.value = undefined;
  }
  modalOpen.value = true;
}

function openDrilldownRecords(payload: AiDrilldownPayload) {
  if (!access.permissions.reportsAiPerformance || !report.value) return;
  modalBucket.value = payload.row;
  modalValidity.value = payload.validity;
  modalOutcome.value = payload.outcome;
  modalOpen.value = true;
}

// ---------------- CSV 导出 ----------------
const exportDisabled = computed(() => (
  exporting.value
  || refreshing.value
  || !access.permissions.reportsAiPerformance
  || rangeInvalid.value
  || invalidChannelSelected.value
  || !report.value
  || report.value.rows.length === 0
));

async function exportCsv() {
  if (exportDisabled.value || !report.value) return;
  exporting.value = true;
  try {
    const teamMap = new Map(teamStore.teams.map((item) => [item.id, item.name]));
    const memberMap = new Map(aiMemberOptions.value.map((item) => [item.id, item.nickname]));
    const locale = serviceStore.settingsFor(access.currentId).locale === 'en-US' ? 'en-US' : 'zh-CN';
    const { content, filename } = buildAiPerformanceCsv({
      aiMemberNicknames: aiMemberIds.value.map((id) => memberMap.get(id)).filter((v): v is string => Boolean(v)),
      channelLabels: channelIds.value
        .map((id) => channelMap.value.get(id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map(formatChannelExportName),
      locale,
      offset: offset.value,
      report: report.value,
      teamLabels: teamIds.value.map((id) => teamMap.get(id)).filter((v): v is string => Boolean(v)),
      timezoneLabel: access.current?.timezone || 'UTC+08:00',
    });
    downloadCsvFile(filename, content);
    ElMessage.success(`已导出 ${filename}`);
  } catch {
    ElMessage.error('导出失败，请重试');
  } finally {
    exporting.value = false;
  }
}

async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  now.value = Date.now();
  await new Promise((resolve) => window.setTimeout(resolve, 180));
  refreshing.value = false;
}

watch(
  () => access.permissions.reportsAiPerformance,
  (allowed) => {
    if (!allowed) {
      modalOpen.value = false;
      router.replace(access.home);
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="team-page report-page">
    <header class="team-page-header">
      <h1>AI 表现</h1>
      <div class="report-actions">
        <span class="report-updated">数据更新于 {{ updatedAt }}</span>
        <ElButton class="ui-btn-outline" :loading="refreshing" @click="refresh">
          <QIcon name="refresh" :size="15" />刷新
        </ElButton>
      </div>
    </header>

    <section class="team-content ai-content">
      <div class="ai-toolbar">
        <ElSelect
          v-model="teamIds"
          class="toolbar-select"
          collapse-tags
          collapse-tags-tooltip
          clearable
          multiple
          placeholder="全部团队"
        >
          <ElOption v-for="team in teamStore.teams" :key="team.id" :label="team.name" :value="team.id" />
        </ElSelect>

        <ReportChannelSelect v-model="channelIds" :options="channelOptions" />

        <ElSelect
          v-model="aiMemberIds"
          class="toolbar-select"
          collapse-tags
          collapse-tags-tooltip
          clearable
          multiple
          no-data-text="暂无可选 AI 成员"
          placeholder="全部 AI 成员"
        >
          <ElOption
            v-for="member in aiMemberOptions"
            :key="member.id"
            :label="member.deleted ? `${member.nickname}（已删除）` : member.nickname"
            :value="member.id"
          >
            <div class="ai-option-row">
              <span class="ai-option-name">{{ member.nickname }}</span>
              <span v-if="member.deleted" class="ai-option-tag">已删除</span>
            </div>
          </ElOption>
        </ElSelect>

        <div class="range-field" :class="{ 'is-invalid': rangeInvalid }">
          <QIcon name="clock" :size="14" class="range-icon" />
          <span class="range-value">{{ rangeText }}</span>
          <div class="range-picker">
            <ElDatePicker
              v-model="customRange"
              :clearable="false"
              :disabled-date="disabledDate"
              :fallback-placements="['bottom-start']"
              :shortcuts="shortcuts"
              placement="bottom-start"
              popper-class="report-range-popper"
              type="daterange"
              value-format="YYYY-MM-DD"
            />
          </div>
        </div>

        <span v-if="rangeInvalid" class="toolbar-error">请选择不超过 365 天且不晚于今天的时间范围</span>
        <span v-else-if="invalidChannelSelected" class="toolbar-error">已选渠道已失效，请重新选择后再查询或导出</span>
      </div>

      <section class="ai-metric-grid" aria-label="AI 核心指标">
        <article
          v-for="card in cards"
          :key="card.key"
          class="ui-card ai-metric-card"
        >
          <div class="metric-head">
            <span class="metric-label">{{ card.label }}</span>
            <ElTooltip :content="card.hint" placement="top">
              <button type="button" class="metric-help" :aria-label="`${card.label}指标说明`">
                <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.75" stroke="currentColor" stroke-width="1.25" />
                  <circle cx="8" cy="5.1" r="0.8" fill="currentColor" />
                  <path d="M8 7.3v3.9" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
                </svg>
              </button>
            </ElTooltip>
          </div>
          <div class="metric-main">
            <strong class="metric-value">{{ card.value }}</strong>
            <span
              class="metric-change"
              :class="`is-${card.change.direction}`"
              :title="`较上期变化 ${card.change.text}`"
            >
              {{ card.change.text }}
            </span>
          </div>
          <div class="metric-sub">
            <span v-for="sub in card.subItems" :key="sub.label" class="metric-sub-item">
              {{ sub.label }} <strong>{{ sub.value }}</strong>
            </span>
          </div>
          <div class="metric-previous">对比上期 {{ card.previous }}</div>
        </article>
      </section>

      <AiPerformanceTrend
        v-model:metric="activeMetric"
        :can-open-records="Boolean(report)"
        :points="report?.chartPoints || []"
        @open-records="openTrendRecords"
      />

      <AiPerformanceTable
        :export-disabled="exportDisabled"
        :exporting="exporting"
        :rows="report?.rows || []"
        @drilldown="openDrilldownRecords"
        @export-csv="exportCsv"
      />
    </section>

    <AiConversationModal
      v-model:open="modalOpen"
      :channel-map="channelMap"
      :initial-outcome="modalOutcome"
      :initial-validity="modalValidity"
      :offset="offset"
      :sessions="modalSessions"
    />
  </div>
</template>

<style scoped>
.report-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.report-updated {
  font-size: 12px;
  color: var(--ui-ink-muted);
  font-variant-numeric: tabular-nums;
}

.ai-content {
  gap: 16px;
  overflow-y: auto;
}

.ai-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.toolbar-select {
  width: 140px;
}

.ai-option-row {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.ai-option-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-option-tag {
  flex: 0 0 auto;
  padding: 0 5px;
  font-size: 11px;
  line-height: 18px;
  color: var(--ui-ink-muted);
  background: var(--ui-surface-muted);
  border-radius: 4px;
}

.toolbar-error {
  font-size: 12px;
  line-height: 18px;
  color: var(--ui-danger);
}

.range-field {
  position: relative;
  display: inline-flex;
  gap: 6px;
  align-items: center;
  height: 32px;
  padding: 0 12px;
  overflow: hidden;
  font-size: 14px;
  color: var(--ui-ink);
  white-space: nowrap;
  cursor: pointer;
  background: var(--el-fill-color-lighter);
  border: 0;
  border-radius: var(--ui-radius-control);
  box-shadow: 0 0 0 1px var(--el-border-color) inset;
  transition:
    background-color 160ms ease,
    box-shadow 160ms ease;
}

.range-field:hover {
  box-shadow: 0 0 0 1px var(--el-border-color-hover) inset;
}

.range-field:focus-within {
  box-shadow: 0 0 0 1px var(--ui-accent) inset, 0 0 0 3px var(--ui-accent-ring);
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

.ai-metric-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.ai-metric-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-height: 152px;
}

.metric-head {
  display: flex;
  gap: 6px;
  align-items: center;
}

.metric-help {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  color: var(--ui-ink-muted);
  cursor: help;
  background: transparent;
  border: 0;
  border-radius: 50%;
  transition: color 140ms ease;
}

.metric-help:hover {
  color: var(--ui-ink);
}

.metric-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-ink);
}

.metric-main {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 10px;
  align-items: baseline;
}

.metric-value {
  font-size: 32px;
  font-weight: 600;
  line-height: 1.15;
  color: var(--ui-ink);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.metric-change {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 500;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.metric-change.is-up {
  color: #15803d;
  background: #ecfdf3;
}

.metric-change.is-down {
  color: #b91c1c;
  background: #fef2f2;
}

.metric-change.is-flat,
.metric-change.is-none {
  color: var(--ui-ink-muted);
  background: var(--ui-surface-muted);
}

.metric-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 12px;
  color: var(--ui-ink-muted);
}

.metric-sub-item strong {
  font-weight: 600;
  color: var(--ui-ink-secondary);
  font-variant-numeric: tabular-nums;
}

.metric-previous {
  margin-top: auto;
  padding-top: 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--ui-ink-muted);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 960px) {
  .ai-metric-grid {
    grid-template-columns: 1fr;
  }
}
</style>
