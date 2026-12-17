<script lang="ts" setup>
import type {
  DatePreset,
  ExportChannelType,
  ExportTaskRecord,
  ExportTeamOption,
} from '#/features/chat-export/export-types';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  ElButton,
  ElDatePicker,
  ElMessage,
  ElPagination,
  ElPopover,
  ElTable,
  ElTableColumn,
  ElTooltip,
} from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import ChannelBrandIcon from '#/features/channels/ChannelBrandIcon.vue';
import {
  getDateBounds,
  resolveDatePreset,
  useChatExportStore,
} from '#/features/chat-export/export-store';
import {
  EXPORT_CHANNEL_LABELS,
  EXPORT_CHANNEL_OPTIONS,
} from '#/features/chat-export/export-types';
import { usePrototypeAccess } from '#/features/team/access-store';
import {
  addDays,
  formatZonedDate,
  formatZonedTime,
  startOfZonedDay,
  timezoneOffsetMinutes,
} from '#/utils/report-time';
import TeamAvatar from '#/views/channels/TeamAvatar.vue';

import PageShell from '../page-shell.vue';

const router = useRouter();
const access = usePrototypeAccess();
const exportStore = useChatExportStore();

const PAGE_SIZE = 20;

const member = computed(() => access.current);
const canAccess = computed(() => exportStore.canAccess);
const viewerTimezone = computed(() => access.current?.timezone || 'UTC+08:00');
const viewerOffset = computed(() => timezoneOffsetMinutes(viewerTimezone.value));
const todayStart = () => startOfZonedDay(Date.now(), viewerOffset.value);

// ---------- Filter state (always starts empty per PRD 3.1.2) ----------
const selectedChannels = ref<ExportChannelType[]>([]);
const selectedTeamIds = ref<string[]>([]);
const dateRange = ref<[string, string] | null>(null);
const activePreset = ref<DatePreset>('custom');

const channelDropdownOpen = ref(false);
const teamDropdownOpen = ref(false);

const channelTriggerRef = ref<HTMLElement | null>(null);
const teamTriggerRef = ref<HTMLElement | null>(null);

const submitting = ref(false);
const refreshing = ref(false);
const currentPage = ref(1);

// ---------- Channel multi-select ----------
const allChannelTypes = EXPORT_CHANNEL_OPTIONS.map((item) => item.type);

const isAllChannelsSelected = computed(
  () => selectedChannels.value.length === allChannelTypes.length,
);

const isChannelIndeterminate = computed(
  () =>
    selectedChannels.value.length > 0 &&
    selectedChannels.value.length < allChannelTypes.length,
);

function toggleAllChannels() {
  if (isAllChannelsSelected.value) {
    selectedChannels.value = [];
  } else {
    selectedChannels.value = [...allChannelTypes];
  }
}

function toggleChannel(type: ExportChannelType) {
  const exists = selectedChannels.value.includes(type);
  if (exists) {
    selectedChannels.value = selectedChannels.value.filter((item) => item !== type);
  } else {
    const next = new Set([...selectedChannels.value, type]);
    selectedChannels.value = allChannelTypes.filter((t) => next.has(t));
  }
}

const channelDisplaySummary = computed(() => {
  if (selectedChannels.value.length === 0) return '';
  if (isAllChannelsSelected.value) return '全部';
  const labels = selectedChannels.value.map((t) => EXPORT_CHANNEL_LABELS[t]);
  if (labels.length === 1) return labels[0]!;
  return `${labels[0]} +${labels.length - 1}`;
});

// ---------- Linked team multi-select ----------
const availableTeams = computed<ExportTeamOption[]>(() =>
  exportStore.getLinkedTeams(selectedChannels.value),
);

const teamDisabled = computed(() => selectedChannels.value.length === 0);

const isAllTeamsSelected = computed(
  () =>
    availableTeams.value.length > 0 &&
    selectedTeamIds.value.length === availableTeams.value.length,
);

const isTeamIndeterminate = computed(
  () =>
    selectedTeamIds.value.length > 0 &&
    selectedTeamIds.value.length < availableTeams.value.length,
);

watch(selectedChannels, (nextChannels) => {
  if (nextChannels.length === 0) {
    selectedTeamIds.value = [];
    teamDropdownOpen.value = false;
    return;
  }
  const validIds = new Set(availableTeams.value.map((team) => team.id));
  selectedTeamIds.value = selectedTeamIds.value.filter((id) => validIds.has(id));
});

function toggleAllTeams() {
  if (availableTeams.value.length === 0) return;
  if (isAllTeamsSelected.value) {
    selectedTeamIds.value = [];
  } else {
    selectedTeamIds.value = availableTeams.value.map((team) => team.id);
  }
}

function toggleTeam(teamId: string) {
  if (selectedTeamIds.value.includes(teamId)) {
    selectedTeamIds.value = selectedTeamIds.value.filter((id) => id !== teamId);
  } else {
    const next = new Set([...selectedTeamIds.value, teamId]);
    selectedTeamIds.value = availableTeams.value
      .filter((team) => next.has(team.id))
      .map((team) => team.id);
  }
}

const selectedTeamObjects = computed(() => {
  const idSet = new Set(selectedTeamIds.value);
  return availableTeams.value.filter((team) => idSet.has(team.id));
});

const teamDisplaySummary = computed(() => {
  if (selectedTeamObjects.value.length === 0) return '';
  if (isAllTeamsSelected.value) return '全部';
  const first = selectedTeamObjects.value[0]!;
  if (selectedTeamObjects.value.length === 1) return first.name;
  return `${first.name} +${selectedTeamObjects.value.length - 1}`;
});

// ---------- Date range picker (aligned with Reports -> Service) ----------
const dateBounds = computed(() => getDateBounds(viewerTimezone.value));

function clampShortcutRange(startMs: number, endMs: number): [Date, Date] {
  const minMs = dateBounds.value.minMs;
  const clampedStart = Math.max(startMs, minMs);
  const clampedEnd = Math.max(endMs, minMs);
  return [new Date(clampedStart), new Date(clampedEnd)];
}

const dateShortcuts: { text: string; value: () => [Date, Date] }[] = [
  {
    text: '今天',
    value: () => {
      activePreset.value = 'today';
      const today = todayStart();
      return clampShortcutRange(today, today);
    },
  },
  {
    text: '昨天',
    value: () => {
      activePreset.value = 'yesterday';
      const yesterday = addDays(todayStart(), -1);
      return clampShortcutRange(yesterday, yesterday);
    },
  },
  {
    text: '近 7 天',
    value: () => {
      activePreset.value = '7d';
      return clampShortcutRange(addDays(todayStart(), -6), todayStart());
    },
  },
  {
    text: '近 30 天',
    value: () => {
      activePreset.value = '30d';
      return clampShortcutRange(addDays(todayStart(), -29), todayStart());
    },
  },
];

function disabledCalendarDate(time: Date): boolean {
  const y = time.getFullYear();
  const m = String(time.getMonth() + 1).padStart(2, '0');
  const d = String(time.getDate()).padStart(2, '0');
  const ymd = `${y}-${m}-${d}`;
  return ymd < dateBounds.value.minDate || ymd > dateBounds.value.maxDate;
}

const resolvedDateInfo = computed(() => {
  if (!dateRange.value?.[0] || !dateRange.value?.[1]) return null;
  return resolveDatePreset(
    'custom',
    viewerTimezone.value,
    dateRange.value[0],
    dateRange.value[1],
  );
});

const rangeInvalid = computed(() =>
  Boolean(resolvedDateInfo.value && 'error' in resolvedDateInfo.value),
);

const isDateValid = computed(
  () => Boolean(resolvedDateInfo.value && !('error' in resolvedDateInfo.value)),
);

const rangeText = computed(() => {
  if (!dateRange.value?.[0] || !dateRange.value?.[1]) return '';
  return `${dateRange.value[0]} → ${dateRange.value[1]}`;
});

function handleDateChange(value: [string, string] | null) {
  if (!value) {
    activePreset.value = 'custom';
    return;
  }
  const todayStr = formatZonedDate(todayStart(), viewerOffset.value);
  const yesterdayStr = formatZonedDate(addDays(todayStart(), -1), viewerOffset.value);
  const sevenDaysStr = formatZonedDate(Math.max(addDays(todayStart(), -6), dateBounds.value.minMs), viewerOffset.value);
  const thirtyDaysStr = formatZonedDate(Math.max(addDays(todayStart(), -29), dateBounds.value.minMs), viewerOffset.value);

  if (value[0] === todayStr && value[1] === todayStr) activePreset.value = 'today';
  else if (value[0] === yesterdayStr && value[1] === yesterdayStr) activePreset.value = 'yesterday';
  else if (value[0] === sevenDaysStr && value[1] === todayStr) activePreset.value = '7d';
  else if (value[0] === thirtyDaysStr && value[1] === todayStr) activePreset.value = '30d';
  else activePreset.value = 'custom';
}

// ---------- Export submit ----------
const canSubmit = computed(() => {
  if (!canAccess.value) return false;
  if (submitting.value || exportStore.hasProcessingTask) return false;
  if (selectedChannels.value.length === 0) return false;
  if (availableTeams.value.length === 0 || selectedTeamIds.value.length === 0) return false;
  if (!isDateValid.value) return false;
  return true;
});

const disabledReason = computed(() => {
  if (exportStore.hasProcessingTask) {
    return '当前账号已有处理中的导出任务，请等待完成后再发起';
  }
  if (selectedChannels.value.length > 0 && availableTeams.value.length === 0) {
    return '所选渠道类型暂无可导出的团队';
  }
  return '';
});

function navigateToExportPage() {
  void router.push('/settings/data/chat-export');
}

async function handleExport() {
  if (!canSubmit.value || !dateRange.value) return;
  submitting.value = true;
  try {
    await new Promise((resolve) => setTimeout(resolve, 260));
    const result = exportStore.submitExport({
      channels: selectedChannels.value,
      customEnd: dateRange.value[1],
      customStart: dateRange.value[0],
      onNavigate: navigateToExportPage,
      preset: activePreset.value === 'custom' ? 'custom' : activePreset.value,
      teams: selectedTeamObjects.value,
      totalAvailableTeams: availableTeams.value.length,
    });
    if (result.error) {
      ElMessage.warning(result.error);
      return;
    }
    currentPage.value = 1;
    ElMessage.success('导出任务已创建，正在后台准备文件');
  } finally {
    submitting.value = false;
  }
}

// ---------- Export history table & pagination ----------
const visibleTasks = computed(() => exportStore.visibleTasks);
const totalTasks = computed(() => visibleTasks.value.length);

const pagedTasks = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return visibleTasks.value.slice(start, start + PAGE_SIZE);
});

watch(totalTasks, (total) => {
  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (currentPage.value > maxPage) {
    currentPage.value = maxPage;
  }
});

async function handleRefresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  await new Promise((resolve) => setTimeout(resolve, 300));
  exportStore.refreshTasks();
  refreshing.value = false;
}

function formatTaskDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return `${formatZonedDate(ms, viewerOffset.value)} ${formatZonedTime(ms, viewerOffset.value)}`;
}

function formatScopeChannels(task: ExportTaskRecord): string {
  if (task.scope.allChannels) return '全部';
  return task.scope.channelTypes.map((type) => EXPORT_CHANNEL_LABELS[type]).join('、');
}

function formatScopeTeams(task: ExportTaskRecord): string {
  if (task.scope.allTeams) return '全部';
  return task.scope.teams
    .map((team) => (team.deleted ? `${team.name}（已删除）` : team.name))
    .join('、');
}

function canRetry(task: ExportTaskRecord): boolean {
  return (
    task.status === 'failed' &&
    (task.failureCode === 'system_error' || task.failureCode === 'timeout')
  );
}

function handleDownload(task: ExportTaskRecord) {
  const result = exportStore.downloadTask(task);
  if (result.error) {
    ElMessage.warning(result.error);
    return;
  }
  ElMessage.success(`开始下载 ${result.fileName}`);
}

function handleRerun(task: ExportTaskRecord, label: string) {
  const result = exportStore.rerunTask(task, navigateToExportPage);
  if (result.error) {
    ElMessage.warning(result.error);
    return;
  }
  currentPage.value = 1;
  ElMessage.success(`已发起${label}任务，正在后台准备文件`);
}

// ---------- Click-outside handler for custom dropdowns ----------
function closeAllDropdowns() {
  channelDropdownOpen.value = false;
  teamDropdownOpen.value = false;
}

function handleDocumentClick(event: MouseEvent) {
  const target = event.target as Node | null;
  if (!target) return;
  if (channelTriggerRef.value && !channelTriggerRef.value.contains(target)) {
    channelDropdownOpen.value = false;
  }
  if (teamTriggerRef.value && !teamTriggerRef.value.contains(target)) {
    teamDropdownOpen.value = false;
  }
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
});

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick);
});
</script>

<template>
  <PageShell :can-access="canAccess" :member-name="member?.name">
    <div class="export-page">
      <!-- Filter Form Area -->
      <section class="export-form">
        <!-- Row 1: Channel Type & Team side-by-side -->
        <div class="filter-row-pair">
          <!-- 1. Channel Type -->
          <div ref="channelTriggerRef" class="form-field">
            <label class="field-label">
              渠道类型
              <span class="required-mark">*</span>
            </label>
            <div class="dropdown-anchor">
              <button
                type="button"
                class="select-trigger"
                :class="{ 'is-open': channelDropdownOpen, 'is-placeholder': !channelDisplaySummary }"
                aria-haspopup="listbox"
                :aria-expanded="channelDropdownOpen"
                @click="
                  teamDropdownOpen = false;
                  channelDropdownOpen = !channelDropdownOpen;
                "
              >
                <span class="trigger-text">{{ channelDisplaySummary || '选择渠道类型' }}</span>
                <QIcon
                  class="trigger-arrow"
                  :class="{ 'is-open': channelDropdownOpen }"
                  name="chevron-down"
                  :size="14"
                />
              </button>

              <div v-if="channelDropdownOpen" class="dropdown-panel" role="listbox">
                <button
                  type="button"
                  class="dropdown-option is-all"
                  :class="{ 'is-selected': isAllChannelsSelected }"
                  @click="toggleAllChannels"
                >
                  <span
                    class="option-checkbox"
                    :class="{
                      'is-checked': isAllChannelsSelected,
                      'is-indeterminate': isChannelIndeterminate,
                    }"
                  >
                    <QIcon v-if="isAllChannelsSelected" color="#ffffff" name="check" :size="11" />
                    <QIcon v-else-if="isChannelIndeterminate" color="#ffffff" name="minus" :size="11" />
                  </span>
                  <span class="option-label">全部</span>
                </button>

                <div class="dropdown-divider" />

                <button
                  v-for="item in EXPORT_CHANNEL_OPTIONS"
                  :key="item.type"
                  type="button"
                  class="dropdown-option"
                  :class="{ 'is-selected': selectedChannels.includes(item.type) }"
                  @click="toggleChannel(item.type)"
                >
                  <span
                    class="option-checkbox"
                    :class="{ 'is-checked': selectedChannels.includes(item.type) }"
                  >
                    <QIcon
                      v-if="selectedChannels.includes(item.type)"
                      color="#ffffff"
                      name="check"
                      :size="11"
                    />
                  </span>
                  <ChannelBrandIcon :size="16" :type="item.type" />
                  <span class="option-label">{{ item.label }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- 2. Team -->
          <div ref="teamTriggerRef" class="form-field">
            <label class="field-label">
              团队
              <span class="required-mark">*</span>
            </label>
            <div class="dropdown-anchor">
              <button
                type="button"
                class="select-trigger"
                :class="{
                  'is-disabled': teamDisabled,
                  'is-open': teamDropdownOpen,
                  'is-placeholder': !teamDisplaySummary,
                }"
                :disabled="teamDisabled"
                aria-haspopup="listbox"
                :aria-expanded="teamDropdownOpen"
                @click="
                  if (!teamDisabled) {
                    channelDropdownOpen = false;
                    teamDropdownOpen = !teamDropdownOpen;
                  }
                "
              >
                <span class="trigger-text">{{ teamDisplaySummary || '选择团队' }}</span>
                <QIcon
                  class="trigger-arrow"
                  :class="{ 'is-open': teamDropdownOpen }"
                  name="chevron-down"
                  :size="14"
                />
              </button>

              <div v-if="teamDropdownOpen && !teamDisabled" class="dropdown-panel" role="listbox">
                <template v-if="availableTeams.length > 0">
                  <button
                    type="button"
                    class="dropdown-option is-all"
                    :class="{ 'is-selected': isAllTeamsSelected }"
                    @click="toggleAllTeams"
                  >
                    <span
                      class="option-checkbox"
                      :class="{
                        'is-checked': isAllTeamsSelected,
                        'is-indeterminate': isTeamIndeterminate,
                      }"
                    >
                      <QIcon v-if="isAllTeamsSelected" color="#ffffff" name="check" :size="11" />
                      <QIcon v-else-if="isTeamIndeterminate" color="#ffffff" name="minus" :size="11" />
                    </span>
                    <span class="option-label">全部</span>
                  </button>

                  <div class="dropdown-divider" />

                  <button
                    v-for="team in availableTeams"
                    :key="team.id"
                    type="button"
                    class="dropdown-option"
                    :class="{ 'is-selected': selectedTeamIds.includes(team.id) }"
                    @click="toggleTeam(team.id)"
                  >
                    <span
                      class="option-checkbox"
                      :class="{ 'is-checked': selectedTeamIds.includes(team.id) }"
                    >
                      <QIcon
                        v-if="selectedTeamIds.includes(team.id)"
                        color="#ffffff"
                        name="check"
                        :size="11"
                      />
                    </span>
                    <TeamAvatar
                      class="option-team-avatar"
                      :team="{
                        accepting: !team.deleted,
                        color: team.color,
                        id: team.id,
                        name: team.name,
                        status: team.deleted ? 'invalid' : 'active',
                      }"
                    />
                    <span class="option-label">{{ team.name }}</span>
                    <span v-if="team.deleted" class="deleted-badge">已删除</span>
                  </button>
                </template>

                <div v-else class="dropdown-empty">
                  所选渠道类型下暂无关联团队
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Row 2: Date Range (aligned with Reports -> Service range-field component) -->
        <div class="form-field date-field-wrap">
          <label class="field-label">
            日期范围
            <span class="required-mark">*</span>
            <ElTooltip
              content="按会话创建时间及当前账号时区（自然日）筛选，最多支持导出最近 180 天内的已结束会话。"
              placement="top"
            >
              <span class="label-info-icon" tabindex="0">
                <QIcon name="info" :size="14" />
              </span>
            </ElTooltip>
          </label>

          <div
            class="range-field"
            :class="{ 'is-invalid': rangeInvalid, 'is-placeholder': !rangeText }"
          >
            <QIcon name="clock" :size="14" class="range-icon" />
            <span class="range-value">{{ rangeText || '选择范围' }}</span>
            <QIcon name="chevron-down" :size="14" class="range-arrow" />
            <div class="range-picker" @click="closeAllDropdowns">
              <ElDatePicker
                v-model="dateRange"
                :clearable="false"
                :disabled-date="disabledCalendarDate"
                :fallback-placements="['bottom-start']"
                :shortcuts="dateShortcuts"
                placement="bottom-start"
                popper-class="report-range-popper"
                type="daterange"
                value-format="YYYY-MM-DD"
                @change="handleDateChange"
              />
            </div>
          </div>

          <p
            v-if="resolvedDateInfo && 'error' in resolvedDateInfo"
            class="field-error"
          >
            {{ resolvedDateInfo.error }}
          </p>
        </div>

        <p class="export-hint">
          当您提交数据导出请求时，后台将准备请求的数据，并在准备好下载时通知您。同一账号同时最多只能有一个处理中的数据导出任务。
        </p>

        <div class="export-actions">
          <ElButton
            type="primary"
            :disabled="!canSubmit"
            :loading="submitting"
            @click="handleExport"
          >
            导出数据
          </ElButton>
          <span v-if="disabledReason" class="disabled-reason">
            {{ disabledReason }}
          </span>
        </div>
      </section>

      <!-- Export History Area -->
      <section class="history-section">
        <header class="history-header">
          <h2 class="history-title">数据导出历史</h2>
          <ElButton
            class="ui-btn-outline refresh-btn"
            :loading="refreshing"
            @click="handleRefresh"
          >
            <QIcon name="refresh" :size="14" />
            <span class="refresh-label">刷新</span>
          </ElButton>
        </header>

        <ElTable
          :data="pagedTasks"
          class="history-table"
          row-key="id"
          empty-text="暂无数据导出历史"
        >
          <!-- Column 1: 请求日期 + info popover -->
          <ElTableColumn label="请求日期" min-width="220">
            <template #default="{ row }">
              <div class="date-cell">
                <span class="date-text">{{ formatTaskDateTime(row.requestedAt) }}</span>
                <ElPopover
                  placement="top-start"
                  trigger="hover"
                  :width="320"
                >
                  <template #reference>
                    <span class="cell-info-trigger" tabindex="0">
                      <QIcon name="info" :size="14" />
                    </span>
                  </template>
                  <div class="scope-popover">
                    <div class="scope-popover-title">导出请求详情</div>
                    <dl class="scope-list">
                      <div class="scope-row">
                        <dt>渠道类型</dt>
                        <dd>{{ formatScopeChannels(row) }}</dd>
                      </div>
                      <div class="scope-row">
                        <dt>团队</dt>
                        <dd>{{ formatScopeTeams(row) }}</dd>
                      </div>
                      <div class="scope-row">
                        <dt>日期范围</dt>
                        <dd>{{ row.scope.startDate }} 至 {{ row.scope.endDate }}</dd>
                      </div>
                      <div class="scope-row">
                        <dt>请求时区</dt>
                        <dd>{{ row.requesterTimezone }}</dd>
                      </div>
                    </dl>
                  </div>
                </ElPopover>
              </div>
            </template>
          </ElTableColumn>

          <!-- Column 2: 请求者 -->
          <ElTableColumn label="请求者" min-width="180">
            <template #default="{ row }">
              <div class="requester-cell">
                <span>{{ row.requesterName }}</span>
                <span v-if="row.requesterDeleted" class="deleted-badge">已删除</span>
              </div>
            </template>
          </ElTableColumn>

          <!-- Column 3: 状态（状态文字 + 可用文字操作，无独立操作列） -->
          <ElTableColumn label="状态" min-width="200">
            <template #default="{ row }">
              <div class="status-cell">
                <template v-if="row.status === 'processing'">
                  <span class="status-dot is-processing" />
                  <span class="status-text is-processing">处理中</span>
                </template>

                <template v-else-if="row.status === 'completed'">
                  <span class="status-dot is-completed" />
                  <span class="status-text">完成</span>
                  <button
                    type="button"
                    class="status-action-link"
                    @click="handleDownload(row)"
                  >
                    下载
                  </button>
                </template>

                <template v-else-if="row.status === 'failed'">
                  <span class="status-dot is-failed" />
                  <span class="status-text is-failed">失败</span>
                  <ElTooltip
                    :content="row.failureReason || '导出处理失败'"
                    placement="top"
                  >
                    <span class="cell-info-trigger is-danger" tabindex="0">
                      <QIcon name="info" :size="14" />
                    </span>
                  </ElTooltip>
                  <button
                    v-if="canRetry(row)"
                    type="button"
                    class="status-action-link"
                    :disabled="exportStore.hasProcessingTask"
                    @click="handleRerun(row, '重试')"
                  >
                    重试
                  </button>
                </template>

                <template v-else>
                  <span class="status-dot is-expired" />
                  <span class="status-text is-expired">已过期</span>
                  <button
                    type="button"
                    class="status-action-link"
                    :disabled="exportStore.hasProcessingTask"
                    @click="handleRerun(row, '重新导出')"
                  >
                    重新导出
                  </button>
                </template>
              </div>
            </template>
          </ElTableColumn>
        </ElTable>

        <div v-if="totalTasks > 0" class="table-footer">
          <span class="pagination-summary">共 {{ totalTasks }} 条</span>
          <ElPagination
            v-model:current-page="currentPage"
            background
            layout="prev, pager, next"
            :page-size="PAGE_SIZE"
            :total="totalTasks"
          />
        </div>
      </section>
    </div>
  </PageShell>
</template>

<style scoped>
.export-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 8px 4px 16px;
}

/* ---------- Filter Form ---------- */
.export-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.filter-row-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 320px));
  gap: 16px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.date-field-wrap {
  max-width: 320px;
}

.field-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ui-ink);
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
}

.required-mark {
  color: var(--ui-danger);
}

.label-info-icon {
  display: inline-flex;
  align-items: center;
  margin-left: 2px;
  color: var(--ui-ink-muted);
  cursor: pointer;
}

.label-info-icon:hover {
  color: var(--ui-ink);
}

.dropdown-anchor {
  position: relative;
  width: 100%;
}

.select-trigger {
  display: flex;
  width: 100%;
  height: var(--ui-control-height, 36px);
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  color: var(--ui-ink);
  font: inherit;
  font-size: 13px;
  text-align: left;
  background: var(--ui-surface);
  border: 1px solid var(--ui-control-line);
  border-radius: var(--ui-radius-control, 8px);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    background-color 0.15s ease;
}

.select-trigger:hover:not(.is-disabled) {
  border-color: var(--ui-ink-muted);
}

.select-trigger.is-open {
  border-color: var(--ui-accent);
  box-shadow: 0 0 0 3px var(--ui-accent-ring);
}

.select-trigger.is-placeholder {
  color: var(--ui-ink-placeholder);
}

.select-trigger.is-disabled {
  color: var(--ui-ink-muted);
  background: var(--ui-canvas);
  border-color: var(--ui-line-strong);
  cursor: not-allowed;
}

.trigger-text {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.trigger-arrow {
  flex: none;
  color: var(--ui-ink-secondary);
  transition: transform 0.15s ease;
}

.trigger-arrow.is-open {
  transform: rotate(180deg);
}

.dropdown-panel {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 40;
  box-sizing: border-box;
  width: 100%;
  max-height: 280px;
  padding: 6px;
  overflow-y: auto;
  background: var(--ui-surface);
  border: 1px solid var(--ui-line-strong);
  border-radius: 10px;
  box-shadow: 0 8px 24px rgb(19 19 23 / 8%);
}

.dropdown-option {
  display: flex;
  width: 100%;
  min-height: 34px;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  color: var(--ui-ink);
  font: inherit;
  font-size: 13px;
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.dropdown-option:hover {
  background: var(--ui-canvas);
}

.dropdown-option.is-selected {
  font-weight: 500;
}

.dropdown-divider {
  height: 1px;
  margin: 4px 6px;
  background: var(--ui-line);
}

.option-checkbox {
  display: inline-flex;
  width: 16px;
  height: 16px;
  flex: none;
  align-items: center;
  justify-content: center;
  background: #ffffff;
  border: 1px solid var(--ui-control-line);
  border-radius: 4px;
  transition:
    background-color 0.12s ease,
    border-color 0.12s ease;
}

.option-checkbox.is-checked,
.option-checkbox.is-indeterminate {
  background: var(--ui-accent);
  border-color: var(--ui-accent);
}

.option-team-avatar {
  width: 20px !important;
  height: 20px !important;
  font-size: 11px !important;
  border-radius: 4px !important;
}

.option-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.dropdown-empty {
  padding: 16px 12px;
  color: var(--ui-ink-muted);
  font-size: 13px;
  text-align: center;
}

/* ---------- Date Range Field (aligned with Reports -> Service) ---------- */
.range-field {
  position: relative;
  display: inline-flex;
  width: 100%;
  height: var(--ui-control-height, 36px);
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 13px;
  white-space: nowrap;
  background: var(--ui-surface);
  border: 0;
  border-radius: var(--ui-radius-control, 8px);
  box-shadow: 0 0 0 1px var(--ui-control-line) inset;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    box-shadow 160ms ease;
}

.range-field:hover {
  box-shadow: 0 0 0 1px var(--ui-ink-muted) inset;
}

.range-field:focus-within {
  box-shadow:
    0 0 0 1px var(--ui-accent) inset,
    0 0 0 3px var(--ui-accent-ring);
}

.range-field.is-invalid {
  box-shadow: 0 0 0 1px var(--ui-danger) inset;
}

.range-field.is-placeholder .range-value {
  color: var(--ui-ink-placeholder);
}

.range-icon {
  flex: none;
  color: var(--ui-ink-muted);
}

.range-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.range-arrow {
  flex: none;
  color: var(--ui-ink-secondary);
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

.field-error {
  margin: 0;
  color: var(--ui-danger);
  font-size: 12px;
  line-height: 18px;
}

.export-hint {
  max-width: 680px;
  margin: 0;
  color: var(--ui-ink-secondary);
  font-size: 13px;
  line-height: 20px;
}

.export-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.disabled-reason {
  color: var(--ui-ink-muted);
  font-size: 12px;
  line-height: 18px;
}

/* ---------- Export History Table (aligned with Team / Customers / Reports) ---------- */
.history-section {
  padding-top: 20px;
  border-top: 1px solid var(--ui-line);
}

.history-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.history-title {
  margin: 0;
  color: var(--ui-ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
}

.refresh-label {
  margin-left: 4px;
}

.history-table {
  --el-table-bg-color: #ffffff;
  --el-table-tr-bg-color: #ffffff;
  --el-table-header-bg-color: #ffffff;
  --el-table-header-text-color: var(--ui-ink-secondary);
  --el-table-text-color: var(--ui-ink);
  --el-table-border-color: var(--ui-line);
  --el-table-row-hover-bg-color: var(--ui-canvas);
  background: #ffffff;
  border: 0;
  border-radius: 0;
}

.history-table :deep(.el-table__header-wrapper th.el-table__cell) {
  height: 44px;
  padding: 0;
  color: var(--ui-ink-secondary);
  font-size: 12px;
  font-weight: 500;
  background: #ffffff !important;
  border-bottom: 1px solid var(--ui-line);
}

.history-table :deep(.el-table__body-wrapper td.el-table__cell) {
  height: 52px;
  padding: 0;
  color: var(--ui-ink);
  font-size: 13px;
  background: #ffffff;
  border-bottom: 1px solid var(--ui-line);
}

.history-table :deep(.el-table__body-wrapper tr:hover > td.el-table__cell) {
  background: var(--ui-canvas) !important;
}

.history-table :deep(.cell) {
  padding: 0 12px;
  line-height: 20px;
}

.history-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.date-cell,
.requester-cell,
.status-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.date-text {
  font-variant-numeric: tabular-nums;
}

.cell-info-trigger {
  display: inline-flex;
  align-items: center;
  color: var(--ui-ink-muted);
  cursor: pointer;
}

.cell-info-trigger:hover {
  color: var(--ui-ink);
}

.cell-info-trigger.is-danger {
  color: var(--ui-danger);
}

.deleted-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  color: var(--ui-ink-muted);
  font-size: 11px;
  line-height: 16px;
  background: var(--ui-surface-muted);
  border-radius: 4px;
}

.status-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
}

.status-dot.is-processing {
  background: var(--ui-accent);
  animation: pulse-dot 1.2s ease-in-out infinite;
}

.status-dot.is-completed {
  background: var(--ui-success);
}

.status-dot.is-failed {
  background: var(--ui-danger);
}

.status-dot.is-expired {
  background: var(--ui-ink-muted);
}

.status-text.is-processing {
  color: var(--ui-accent);
}

.status-text.is-failed {
  color: var(--ui-danger);
}

.status-text.is-expired {
  color: var(--ui-ink-muted);
}

.status-action-link {
  padding: 0;
  margin-left: 4px;
  color: var(--ui-accent);
  font: inherit;
  font-size: 13px;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.status-action-link:hover:not(:disabled) {
  text-decoration: underline;
}

.status-action-link:disabled {
  color: var(--ui-ink-placeholder);
  cursor: not-allowed;
}

.table-footer {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 8px;
  color: var(--ui-ink-muted);
  font-size: 12px;
}

.table-footer .el-pagination {
  font-variant-numeric: tabular-nums;
}

.pagination-summary {
  color: var(--ui-ink-muted);
  font-size: 12px;
}

/* ---------- Scope Popover ---------- */
.scope-popover-title {
  margin-bottom: 10px;
  color: var(--ui-ink);
  font-size: 13px;
  font-weight: 600;
}

.scope-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
}

.scope-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 12px;
  line-height: 18px;
}

.scope-row dt {
  width: 56px;
  flex: none;
  color: var(--ui-ink-muted);
}

.scope-row dd {
  flex: 1;
  margin: 0;
  color: var(--ui-ink);
  word-break: break-word;
}

@media (max-width: 760px) {
  .filter-row-pair {
    grid-template-columns: minmax(0, 1fr);
  }
}

@keyframes pulse-dot {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.35;
  }
}
</style>

<style>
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
