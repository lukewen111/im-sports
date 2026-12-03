<script lang="ts" setup>
import type { ChannelType } from '#/features/channels/channel-data';
import type { CsatConversationMessage, CsatInvite } from '#/features/csat/csat-data';

import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  ElButton,
  ElDatePicker,
  ElDialog,
  ElMessage,
  ElOption,
  ElPagination,
  ElRate,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTooltip,
} from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import ChannelBrandIcon from '#/features/channels/ChannelBrandIcon.vue';
import { channelMeta } from '#/features/channels/channel-data';
import { useChannelStore } from '#/features/channels/channel-store';
import CsatCard from '#/features/csat/CsatCard.vue';
import {
  buildCsatReport,
  csatReceptionMembers,
  csatTargetSummary,
  CSAT_INVITE_SENT_EVENT,
  CSAT_SYSTEM_COPY,
  filterCsatRowsByRating,
  formatCsatPercent,
  resolveCsatRange,
  sessionInviteEvents,
} from '#/features/csat/csat-data';
import { useCsatStore } from '#/features/csat/csat-store';
import { formatCount } from '#/features/reports/service-report-format';
import { useDemoServiceStore } from '#/features/service/demo-store';
import { avatarColor, avatarText } from '#/features/team/team-constants';
import { usePrototypeAccess } from '#/features/team/access-store';
import { useTeamStore } from '#/features/team/team-store';
import {
  addDays,
  formatZonedDate,
  formatZonedTime,
  startOfZonedDay,
  timezoneOffsetMinutes,
} from '#/utils/report-time';
import { formatChatTime } from '#/utils/chat-time';

const router = useRouter();
const access = usePrototypeAccess();
const csat = useCsatStore();
const channels = useChannelStore();
const teamStore = useTeamStore();
const serviceStore = useDemoServiceStore();

const offset = computed(() => timezoneOffsetMinutes(access.current?.timezone));
const todayStart = () => startOfZonedDay(Date.now(), offset.value);
/** 快捷选项按成员时区重新计算「今天」，与报告 → 客服一致 */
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

const teamIds = ref<string[]>([]);
const channelIds = ref<string[]>([]);
const memberIds = ref<string[]>([]);
const customRange = ref<[string, string]>([
  formatZonedDate(addDays(todayStart(), -6), offset.value),
  formatZonedDate(todayStart(), offset.value),
]);
/** 日期面板靠右向左展开，并与视口边缘至少保留 24px */
const rangePopperOptions = {
  modifiers: [
    {
      name: 'preventOverflow',
      options: {
        altAxis: true,
        padding: 24,
        rootBoundary: 'viewport' as const,
      },
    },
  ],
};

const now = ref(Date.now());
const loading = ref(true);
const refreshing = ref(false);
const page = ref(1);
const pageSize = ref(20);
const ratingSort = ref<'asc' | 'desc' | null>(null);
const ratingFilter = ref<number[]>([]);

const range = computed(() => resolveCsatRange(
  'custom',
  offset.value,
  now.value,
  customRange.value[0],
  customRange.value[1],
));
const rangeText = computed(() => `${customRange.value[0]} → ${customRange.value[1]}`);
const rangeInvalid = computed(() => !range.value);
const report = computed(() => (range.value
  ? buildCsatReport(csat.records, {
      channelIds: channelIds.value,
      memberIds: memberIds.value,
      teamIds: teamIds.value,
    }, range.value)
  : undefined));

const distribution = computed(() => report.value?.distribution ?? [5, 4, 3, 2, 1].map((rating) => ({ count: 0, percent: null, rating })));
const distributionSegments = computed(() => distribution.value.filter((item) => (item.percent ?? 0) > 0));
const distributionColors: Record<number, string> = {
  1: '#fa541c',
  2: '#fa8c16',
  3: '#fadb14',
  4: '#95de64',
  5: '#52c41a',
};
const distributionColor = (rating: number) => distributionColors[rating] ?? '#ffb400';

/** 评分筛选只作用于明细与 CSV，不影响顶部指标和评分分布 */
const filteredRows = computed(() => filterCsatRowsByRating(report.value?.rows ?? [], ratingFilter.value));
const sortedRows = computed(() => {
  const rows = [...filteredRows.value];
  return rows.sort((left, right) => {
    if (ratingSort.value) {
      const diff = (left.rating ?? 0) - (right.rating ?? 0);
      if (diff) return ratingSort.value === 'asc' ? diff : -diff;
    }
    return +new Date(right.submittedAt ?? 0) - +new Date(left.submittedAt ?? 0);
  });
});
const pagedRows = computed(() => sortedRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
/** 分页总数展示当前筛选后的明细数量 */
const total = computed(() => sortedRows.value.length);
const updatedAt = computed(() => formatZonedTime(now.value, offset.value));

const selected = ref<CsatInvite>();
const sessionOpen = ref(false);

function conversationMessagesFor(record?: CsatInvite): CsatConversationMessage[] {
  if (!record) return [];
  const session = serviceStore.sessionById(record.sessionId);
  if (session) {
    return session.messages
      .filter((message) => message.success)
      .map((message) => ({
        content: message.content,
        role: message.role,
        sentAt: message.sentAt,
        senderName: message.senderName,
      }));
  }
  return record.messages;
}

const sessionMessages = computed<CsatConversationMessage[]>(() => conversationMessagesFor(selected.value));

/** 会话历史中的邀评系统事件，按邀评 ID 去重，失败邀评不生成 */
const inviteEvents = computed(() => sessionInviteEvents(csat.records, selected.value?.sessionId));

interface SessionTimelineItem {
  at: number;
  invite?: CsatInvite;
  key: string;
  kind: 'invite' | 'message' | 'result';
  message?: CsatConversationMessage;
}

/** 消息、邀评系统事件和评价结果统一按发生时间排序 */
const sessionTimeline = computed<SessionTimelineItem[]>(() => {
  const record = selected.value;
  const items: SessionTimelineItem[] = sessionMessages.value.map((message, index) => ({
    at: +new Date(message.sentAt),
    key: `message-${index}-${message.sentAt}`,
    kind: 'message',
    message,
  }));
  for (const invite of inviteEvents.value) {
    items.push({
      at: +new Date(invite.inviteAt),
      invite,
      key: `invite-${invite.id}`,
      kind: 'invite',
    });
  }
  if (record?.rating) {
    items.push({
      at: +new Date(record.submittedAt ?? record.inviteAt),
      invite: record,
      key: `result-${record.id}`,
      kind: 'result',
    });
  }
  return items.sort((left, right) => left.at - right.at);
});

function messageListOf(item: SessionTimelineItem): CsatConversationMessage[] {
  return item.message ? [item.message] : [];
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function formatDateTime(value?: string) {
  if (!value) return '—';
  const time = +new Date(value);
  return `${formatZonedDate(time, offset.value)} ${pad(new Date(time + offset.value * 60_000).getUTCHours())}:${pad(new Date(time + offset.value * 60_000).getUTCMinutes())}`;
}

function channelOf(channelId: string) {
  return channels.channels.find((channel) => channel.id === channelId);
}

function channelName(channelId: string) {
  return channelOf(channelId)?.name ?? channelId;
}

function channelType(channelId: string): ChannelType {
  return channelOf(channelId)?.type ?? 'web-widget';
}

function channelTypeLabel(channelId: string) {
  return channelMeta[channelType(channelId)]?.label ?? '渠道';
}

/** 报告统一展示全部接待成员，不再区分归属成员与参与成员 */
function receptionText(row: CsatInvite) {
  const names = csatReceptionMembers(row).map((member) => member.name);
  return names.length ? names.join('、') : '—';
}

function targetText(row: CsatInvite) {
  return csatTargetSummary(row);
}

function customerInitial(name: string) {
  return avatarText(name);
}

function disabledDate(date: Date) {
  const latest = todayStart();
  return date.getTime() > latest || date.getTime() < addDays(latest, -364);
}

function touchNow() {
  now.value = Date.now();
}

async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  await new Promise((resolve) => window.setTimeout(resolve, 300));
  touchNow();
  refreshing.value = false;
}

function toggleRatingSort() {
  ratingSort.value = ratingSort.value === 'desc' ? 'asc' : ratingSort.value === 'asc' ? null : 'desc';
  page.value = 1;
}

function ratingSortIcon() {
  return ratingSort.value === 'asc' ? 'chevron-up' : 'chevron-down';
}

function openSession(row: CsatInvite) {
  selected.value = row;
  sessionOpen.value = true;
}

function messageName(message: CsatConversationMessage, record = selected.value) {
  if (message.role === 'customer') return record?.customerName || '客户';
  if (message.role === 'ai') return message.senderName || 'AI 成员';
  return message.senderName || record?.assigneeName || '客服';
}

function messageAvatarKey(message: CsatConversationMessage) {
  if (message.role === 'customer') return selected.value?.customerId || 'customer';
  return message.senderName || message.role;
}

function messageInitial(message: CsatConversationMessage) {
  if (message.role === 'ai') return 'AI';
  return avatarText(messageName(message));
}

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

/** CSV 聊天内容与会话记录弹窗使用相同的消息范围和顺序 */
function chatContentOf(row: CsatInvite) {
  const events = [
    ...conversationMessagesFor(row).map((message) => ({
      at: +new Date(message.sentAt),
      text: message.role === 'system'
        ? `[${formatDateTime(message.sentAt)}] ${message.content}`
        : `[${formatDateTime(message.sentAt)}] ${messageName(message, row)}：${message.content}`,
    })),
    ...sessionInviteEvents(csat.records, row.sessionId).map((invite) => ({
      at: +new Date(invite.inviteAt),
      text: `[${formatDateTime(invite.inviteAt)}] ${CSAT_INVITE_SENT_EVENT}`,
    })),
  ];
  return events.sort((left, right) => left.at - right.at).map((event) => event.text).join('\n');
}

function exportCsv() {
  const rows = sortedRows.value;
  if (!rows.length) {
    ElMessage.warning('暂无可导出的数据');
    return;
  }
  const header = ['客户', '会话 ID', '评分', '评价对象', '评价内容', '接待成员', '渠道', '会话创建时间', '评价时间', '聊天内容'];
  const lines = rows.map((row) => [
    row.customerName,
    row.sessionId,
    String(row.rating ?? ''),
    targetText(row),
    row.feedback || '—',
    receptionText(row),
    `${channelTypeLabel(row.channelId)} ${channelName(row.channelId)}`,
    formatDateTime(row.createdAt),
    formatDateTime(row.submittedAt),
    chatContentOf(row),
  ].map(csvCell).join(','));
  const content = `\uFEFF${[header.map(csvCell).join(','), ...lines].join('\r\n')}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const timestamp = new Date();
  const stamp = `${timestamp.getFullYear()}${pad(timestamp.getMonth() + 1)}${pad(timestamp.getDate())}-${pad(timestamp.getHours())}${pad(timestamp.getMinutes())}`;
  link.href = url;
  link.download = `客户满意度_${stamp}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

watch([teamIds, channelIds, memberIds, customRange], () => {
  page.value = 1;
  touchNow();
}, { deep: true });

watch(ratingFilter, () => {
  page.value = 1;
}, { deep: true });

watch(pageSize, () => {
  page.value = 1;
});

watch(
  () => access.permissions.reportsCsat,
  (allowed) => {
    if (!allowed) void router.replace(access.home);
  },
);

onMounted(() => {
  window.setTimeout(() => {
    loading.value = false;
  }, 260);
});
</script>

<template>
  <div class="team-page report-page">
    <header class="team-page-header">
      <h1>客户满意度</h1>
      <div class="report-actions">
        <span class="report-updated">数据更新于 {{ updatedAt }}</span>
        <ElButton class="ui-btn-outline" :loading="refreshing" @click="refresh">
          <QIcon name="refresh" :size="16" />刷新
        </ElButton>
      </div>
    </header>

    <section v-loading="loading" class="team-content csat-report-content">
      <div class="csat-toolbar">
        <ElSelect
          v-model="teamIds"
          class="csat-filter-select"
          collapse-tags
          collapse-tags-tooltip
          clearable
          multiple
          placeholder="全部团队"
        >
          <ElOption v-for="team in teamStore.teams" :key="team.id" :label="team.name" :value="team.id" />
        </ElSelect>

        <ElSelect
          v-model="channelIds"
          class="csat-filter-select is-wide"
          collapse-tags
          collapse-tags-tooltip
          clearable
          multiple
          placeholder="全部渠道"
        >
          <ElOption v-for="channel in channels.channels" :key="channel.id" :label="channel.name" :value="channel.id">
            <span class="csat-option">
              <ChannelBrandIcon :size="14" :type="channel.type" />
              <span>{{ channel.name }}</span>
            </span>
          </ElOption>
        </ElSelect>

        <ElSelect
          v-model="memberIds"
          class="csat-filter-select is-wide"
          collapse-tags
          collapse-tags-tooltip
          clearable
          multiple
          placeholder="全部成员"
        >
          <ElOption v-for="member in teamStore.members" :key="member.id" :label="member.name" :value="member.id">
            <span class="csat-option">
              <i class="csat-option-avatar" :style="{ backgroundColor: avatarColor(member.id) }">{{ avatarText(member.name) }}</i>
              <span>{{ member.name }}</span>
              <em v-if="member.kind === 'ai'" class="csat-option-ai">AI</em>
            </span>
          </ElOption>
        </ElSelect>

        <div class="range-field" :class="{ 'is-invalid': rangeInvalid }">
          <QIcon name="clock" :size="16" class="range-icon" />
          <span class="range-value">{{ rangeText }}</span>
          <div class="range-picker">
            <ElDatePicker
              v-model="customRange"
              :clearable="false"
              :disabled-date="disabledDate"
              :fallback-placements="['bottom-end', 'top-end']"
              :popper-options="rangePopperOptions"
              :shortcuts="shortcuts"
              placement="bottom-end"
              popper-class="report-range-popper"
              type="daterange"
              value-format="YYYY-MM-DD"
            />
          </div>
        </div>

        <span v-if="rangeInvalid" class="csat-range-error">请选择不超过 365 天且不晚于今天的时间范围</span>
      </div>

      <div class="metric-grid csat-metric-grid">
        <article class="ui-card metric-card">
          <div class="csat-metric-head">
            <h2 class="ui-card-title">总评价数</h2>
            <ElTooltip content="收到的评价总数" effect="dark" placement="top" :show-after="100">
              <span class="csat-metric-info" tabindex="0" aria-label="收到的评价总数">
                <QIcon name="info" :size="16" />
              </span>
            </ElTooltip>
          </div>
          <div class="metric-body">
            <strong class="metric-value">{{ report ? formatCount(report.total) : '—' }}</strong>
          </div>
        </article>
        <article class="ui-card metric-card">
          <div class="csat-metric-head">
            <h2 class="ui-card-title">客户满意度</h2>
            <ElTooltip content="(4星评价数 + 5星评价数)/总评价数*100" effect="dark" placement="top" :show-after="100">
              <span class="csat-metric-info" tabindex="0" aria-label="(4星评价数 + 5星评价数)/总评价数*100">
                <QIcon name="info" :size="16" />
              </span>
            </ElTooltip>
          </div>
          <div class="metric-body">
            <strong class="metric-value">{{ report ? formatCsatPercent(report.satisfaction) : '—' }}</strong>
          </div>
        </article>
        <article class="ui-card metric-card">
          <div class="csat-metric-head">
            <h2 class="ui-card-title">评价率</h2>
            <ElTooltip content="总评价数/发送的CSAT调查会话总数*100" effect="dark" placement="top" :show-after="100">
              <span class="csat-metric-info" tabindex="0" aria-label="总评价数/发送的CSAT调查会话总数*100">
                <QIcon name="info" :size="16" />
              </span>
            </ElTooltip>
          </div>
          <div class="metric-body">
            <strong class="metric-value">{{ report ? formatCsatPercent(report.rate) : '—' }}</strong>
          </div>
        </article>
      </div>

      <section class="ui-card csat-distribution">
        <header class="csat-section-head">
          <h2 class="ui-card-title">评分分布</h2>
        </header>
        <div class="csat-stacked">
          <div class="csat-stacked-track" :class="{ 'is-empty': total === 0 }">
            <ElTooltip
              v-for="item in distributionSegments"
              :key="item.rating"
              :content="`${item.rating} 星 · ${item.count} 条 · ${formatCsatPercent(item.percent)}`"
              effect="dark"
              placement="top"
              :show-after="120"
            >
              <span
                class="csat-stacked-segment"
                :style="{ width: `${item.percent ?? 0}%`, backgroundColor: distributionColor(item.rating) }"
              ></span>
            </ElTooltip>
          </div>
          <div class="csat-stacked-legend">
            <span v-for="item in distribution" :key="item.rating" class="csat-legend-item">
              <i class="csat-legend-dot" :style="{ backgroundColor: distributionColor(item.rating) }"></i>
              <span>{{ item.rating }} 星</span>
              <b class="csat-legend-percent">{{ formatCsatPercent(item.percent) }}</b>
              <span class="csat-legend-count">{{ item.count }} 条</span>
            </span>
          </div>
        </div>
      </section>

      <section class="ui-card csat-table-card">
        <header class="csat-section-head">
          <div class="csat-section-title">
            <h2 class="ui-card-title">评价明细</h2>
          </div>
          <div class="csat-table-tools">
            <ElSelect
              v-model="ratingFilter"
              class="csat-rating-filter"
              collapse-tags
              collapse-tags-tooltip
              clearable
              multiple
              placeholder="全部评分"
            >
              <ElOption v-for="rating in [5, 4, 3, 2, 1]" :key="rating" :label="`${rating} 星`" :value="rating" />
            </ElSelect>
            <ElButton class="ui-btn-outline" @click="exportCsv">
              <QIcon name="arrow-up-bracket" :size="16" />
              导出
            </ElButton>
          </div>
        </header>

        <div class="csat-table-scroll">
          <ElTable
            :data="pagedRows"
            empty-text="暂无评价数据"
            row-key="id"
            class="csat-table"
            table-layout="fixed"
          >
            <ElTableColumn label="客户" width="108">
              <template #default="{ row }: { row: CsatInvite }">
                <span class="csat-customer">
                  <i class="csat-customer-avatar" :style="{ backgroundColor: avatarColor(row.customerId) }">{{ customerInitial(row.customerName) }}</i>
                  <b>{{ row.customerName }}</b>
                </span>
              </template>
            </ElTableColumn>

            <ElTableColumn label="会话 ID" width="168">
              <template #default="{ row }: { row: CsatInvite }">
                <button type="button" class="csat-session-link" @click="openSession(row)">{{ row.sessionId }}</button>
              </template>
            </ElTableColumn>

            <ElTableColumn class-name="csat-rating-col" label-class-name="csat-rating-col" width="136">
              <template #header>
                <button
                  type="button"
                  class="sort-button"
                  :class="{ 'is-active': ratingSort !== null }"
                  @click="toggleRatingSort"
                >
                  评分
                  <QIcon :name="ratingSortIcon()" :size="12" />
                </button>
              </template>
              <template #default="{ row }: { row: CsatInvite }">
                <ElRate :model-value="row.rating ?? 0" disabled :size="'small'" color="#ffb400" disabled-void-color="#e5e6eb" />
              </template>
            </ElTableColumn>

            <ElTableColumn class-name="csat-target-col" label-class-name="csat-target-col" label="评价对象" width="196">
              <template #default="{ row }: { row: CsatInvite }">
                <ElTooltip v-if="targetText(row) !== '—'" :content="targetText(row)" effect="dark" placement="top" :show-after="150">
                  <span class="csat-target-text">{{ targetText(row) }}</span>
                </ElTooltip>
                <span v-else class="csat-muted">—</span>
              </template>
            </ElTableColumn>

            <ElTableColumn label="评价内容" width="216">
              <template #default="{ row }: { row: CsatInvite }">
                <ElTooltip v-if="row.feedback" :content="row.feedback" effect="dark" placement="top" :show-after="150">
                  <span class="csat-feedback-cell">{{ row.feedback }}</span>
                </ElTooltip>
                <span v-else class="csat-muted">—</span>
              </template>
            </ElTableColumn>

            <ElTableColumn label="接待成员" width="168">
              <template #default="{ row }: { row: CsatInvite }">
                <ElTooltip v-if="receptionText(row) !== '—'" :content="receptionText(row)" effect="dark" placement="top" :show-after="150">
                  <span class="csat-participant">{{ receptionText(row) }}</span>
                </ElTooltip>
                <span v-else class="csat-muted">—</span>
              </template>
            </ElTableColumn>

            <ElTableColumn label="渠道" width="148">
              <template #default="{ row }: { row: CsatInvite }">
                <span class="csat-channel">
                  <ChannelBrandIcon :size="15" :type="channelType(row.channelId)" />
                  <span>{{ channelName(row.channelId) }}</span>
                </span>
              </template>
            </ElTableColumn>

            <ElTableColumn align="right" label="会话创建时间" width="148">
              <template #default="{ row }: { row: CsatInvite }">
                <span class="csat-time">{{ formatDateTime(row.createdAt) }}</span>
              </template>
            </ElTableColumn>

            <ElTableColumn align="right" label="评价时间" width="148">
              <template #default="{ row }: { row: CsatInvite }">
                <span class="csat-time">{{ formatDateTime(row.submittedAt) }}</span>
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <footer class="csat-pagination">
          <ElPagination
            v-model:current-page="page"
            v-model:page-size="pageSize"
            :page-sizes="[20, 50, 100]"
            :total="total"
            background
            layout="total, sizes, prev, pager, next"
          />
        </footer>
      </section>
    </section>

    <ElDialog v-model="sessionOpen" class="csat-session-dialog" width="760px" title="会话记录" destroy-on-close>
      <section class="csat-session-messages">
        <template v-for="item in sessionTimeline" :key="item.key">
          <template v-if="item.kind === 'message'">
            <div v-for="message in messageListOf(item)" :key="item.key">
              <div
                v-if="message.role === 'system'"
                class="csat-system-event"
                :class="{ 'is-start': message.content === '会话开始' }"
              >
                <template v-if="message.content === '会话开始'">
                  <span class="csat-system-line"></span>
                  <span class="csat-system-pill">{{ message.content }} · {{ formatChatTime(message.sentAt) }}</span>
                  <span class="csat-system-line"></span>
                </template>
                <span v-else class="csat-system-text">{{ message.content }} · {{ formatChatTime(message.sentAt) }}</span>
              </div>
              <div v-else :class="['csat-session-msg', message.role]">
                <i
                  class="csat-session-avatar"
                  :class="{ 'is-ai': message.role === 'ai' }"
                  :style="{ backgroundColor: avatarColor(messageAvatarKey(message)), color: '#fff' }"
                >
                  {{ messageInitial(message) }}
                  <em v-if="message.role === 'ai'" class="csat-ai-badge">AI</em>
                </i>
                <div class="csat-session-main">
                  <span class="csat-session-sender">{{ messageName(message) }}</span>
                  <div
                    class="csat-session-bubble"
                    :class="message.role === 'customer' ? 'is-customer' : 'is-agent'"
                  >
                    <p class="csat-session-text">{{ message.content }}</p>
                    <div class="csat-session-meta">{{ formatChatTime(message.sentAt) }}</div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <div v-else-if="item.kind === 'invite' && item.invite" class="csat-system-event">
            <span class="csat-system-text">{{ CSAT_INVITE_SENT_EVENT }} · {{ formatChatTime(item.invite.inviteAt) }}</span>
          </div>

          <div v-else-if="item.kind === 'result' && item.invite" class="csat-session-result">
            <i
              class="csat-session-avatar"
              :style="{ backgroundColor: avatarColor(item.invite.customerId), color: '#fff' }"
            >
              {{ customerInitial(item.invite.customerName) }}
            </i>
            <CsatCard
              :feedback="item.invite.feedback"
              hint=""
              :rating="item.invite.rating ?? 0"
              readonly
              :reception-members="csatReceptionMembers(item.invite)"
              submit-label=""
              :system-copy="CSAT_SYSTEM_COPY.简体中文"
              :target-member-ids="item.invite.targetMemberIds"
              :target-member-names="item.invite.targetMemberNames"
              :target-type="item.invite.targetType"
              :time-text="formatDateTime(item.invite.submittedAt)"
              title="客户满意度"
            />
          </div>
        </template>
        <div v-if="!sessionTimeline.length" class="csat-session-empty">暂无可见聊天记录</div>
      </section>
    </ElDialog>
  </div>
</template>

<style scoped>
.report-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.report-updated {
  color: var(--ui-ink-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.report-page :deep(.ui-card) {
  padding: 20px;
  border-radius: 16px;
}

.report-page .report-actions :deep(.el-button),
.report-page .csat-table-tools :deep(.el-button) {
  height: 32px;
  gap: 6px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 500;
  border-radius: 8px;
}

.report-page .csat-toolbar {
  gap: 8px;
}

.report-page .csat-filter-select :deep(.el-select__wrapper),
.report-page .csat-rating-filter :deep(.el-select__wrapper) {
  min-height: 32px;
  padding: 4px 12px;
  font-size: 13px;
  border-radius: 8px;
}

.report-page .range-field {
  height: 32px;
  padding: 0 12px;
  font-size: 13px;
  border-radius: 8px;
}

.report-page .csat-section-head {
  margin-bottom: 12px;
}

.csat-report-content {
  gap: 16px;
  overflow-y: auto;
}

.csat-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.csat-filter-select {
  width: 140px;
}

.csat-filter-select.is-wide {
  width: 180px;
}

.csat-option {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.csat-option-avatar {
  display: inline-flex;
  width: 18px;
  height: 18px;
  flex: none;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 9px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.csat-option-ai {
  padding: 0 4px;
  color: #5b3aa8;
  font-size: 9px;
  font-style: normal;
  line-height: 14px;
  background: #f1eafe;
  border-radius: 3px;
}

.csat-range-error {
  color: var(--ui-danger);
  font-size: 12px;
  line-height: 18px;
}

.range-field {
  position: relative;
  display: inline-flex;
  gap: 6px;
  align-items: center;
  height: 32px;
  padding: 0 12px;
  overflow: hidden;
  color: var(--ui-ink);
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
  background: var(--el-fill-color-lighter);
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
  box-shadow: 0 0 0 1px var(--el-color-danger) inset;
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

.csat-metric-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.csat-metric-grid .metric-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.csat-metric-head {
  display: flex;
  gap: 6px;
  align-items: center;
}

.csat-metric-info {
  display: inline-flex;
  color: var(--ui-ink-muted);
  cursor: help;
  outline: none;
}

.csat-metric-info:hover,
.csat-metric-info:focus-visible {
  color: var(--ui-ink-secondary);
}

.csat-metric-grid .metric-body {
  display: flex;
  align-items: flex-end;
}

.csat-metric-grid .metric-value {
  color: var(--ui-ink);
  font-size: 30px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.csat-section-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 14px;
}

.csat-section-title {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

.csat-table-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.csat-rating-filter {
  width: 160px;
}

.csat-table-scroll {
  min-width: 0;
}

.csat-table-scroll :deep(.csat-table) {
  width: 100%;
}

.csat-table-scroll :deep(.csat-table .cell) {
  padding: 0 16px;
}

.csat-stacked {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.csat-stacked-track {
  display: flex;
  width: 100%;
  height: 14px;
  overflow: hidden;
  background: #f2f3f5;
  border-radius: 999px;
}

.csat-stacked-segment {
  height: 100%;
  flex: 0 0 auto;
  transition:
    width 220ms ease,
    background-color 220ms ease;
}

.csat-stacked-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
}

.csat-legend-item {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  color: var(--ui-ink-secondary);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}

.csat-legend-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}

.csat-legend-percent {
  color: var(--ui-ink);
  font-weight: 500;
}

.csat-legend-count {
  color: var(--ui-ink-muted);
}

.csat-table :deep(.csat-rating-col .cell) {
  padding-right: 20px;
  padding-left: 16px;
}

.csat-table :deep(.csat-target-col .cell) {
  padding-right: 16px;
  padding-left: 20px;
}

.csat-table :deep(.el-table__cell) {
  padding: 10px 0;
}

.csat-table :deep(.cell) {
  padding: 0 12px;
}

.csat-customer {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.csat-customer-avatar {
  display: inline-flex;
  width: 26px;
  height: 26px;
  flex: none;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 10px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.csat-customer b {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.csat-session-link {
  max-width: 100%;
  padding: 0;
  overflow: hidden;
  color: var(--ui-accent);
  font: inherit;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  background: none;
  border: 0;
}

.csat-session-link:hover {
  text-decoration: underline;
}

.csat-feedback-cell {
  display: block;
  overflow: hidden;
  color: var(--ui-ink-secondary);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: default;
}

.csat-muted {
  color: var(--ui-ink-placeholder);
}

.csat-member {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.csat-participant,
.csat-target-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.csat-channel {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

.csat-channel span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.csat-time {
  color: var(--ui-ink-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.csat-pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: 12px;
}

.sort-button {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  width: 100%;
  padding: 0;
  color: var(--ui-ink-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  background: none;
  border: 0;
}

.sort-button.is-active {
  color: var(--ui-ink);
}

.sort-button :deep(svg) {
  opacity: 0.4;
}

.sort-button.is-active :deep(svg) {
  opacity: 1;
}

.csat-session-messages {
  display: flex;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 0;
  padding: 0;
  overflow-y: auto;
  background: #fff;
}

.csat-system-event {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 14px 0;
  padding: 0 20px;
}

.csat-system-event:not(.is-start) {
  justify-content: center;
  margin: 10px 0;
}

.csat-system-line {
  flex: 1;
  height: 1px;
  background: #e4e4e6;
}

.csat-system-pill {
  flex: 0 0 auto;
  padding: 6px 12px;
  color: #8c8c8e;
  font-size: 12px;
  white-space: nowrap;
  background: #f0f0f1;
  border-radius: 999px;
}

.csat-system-text {
  color: #8a8a93;
  font-size: 12px;
  text-align: center;
}

.csat-session-msg {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin: 12px 0;
  padding: 0 20px;
}

.csat-session-msg.agent,
.csat-session-msg.ai {
  flex-direction: row-reverse;
}

.csat-session-avatar {
  position: relative;
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  margin-top: 2px;
  place-items: center;
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.csat-ai-badge {
  position: absolute;
  right: -5px;
  bottom: -4px;
  display: grid;
  width: 15px;
  height: 15px;
  place-items: center;
  color: #fff;
  font-size: 7px;
  font-style: normal;
  font-weight: 600;
  background: var(--ui-ink);
  border: 1px solid #fff;
  border-radius: 5px;
}

.csat-session-main {
  display: flex;
  width: fit-content;
  max-width: 72%;
  min-width: 0;
  flex-direction: column;
  gap: 5px;
  align-items: flex-start;
}

.csat-session-msg.agent .csat-session-main,
.csat-session-msg.ai .csat-session-main {
  align-items: flex-end;
}

.csat-session-sender {
  padding: 0 2px;
  color: #62626d;
  font-size: 12px;
  line-height: 1.4;
}

.csat-session-bubble {
  padding: 12px 16px;
  color: #131317;
  background: #f3f3f3;
  border-radius: 16px;
}

.csat-session-bubble.is-agent {
  background: #f7f4ff;
}

.csat-session-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.csat-session-meta {
  display: flex;
  justify-content: flex-end;
  margin-top: 6px;
  color: #8c8c8e;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.csat-session-empty {
  padding: 24px 20px;
  color: var(--ui-ink-muted);
  font-size: 12px;
  text-align: center;
}

.csat-session-result {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 6px 20px 16px;
}

.csat-session-result :deep(.csat-card) {
  width: min(300px, calc(100% - 44px));
  min-width: 0;
}

@media (max-width: 1100px) {
  .csat-metric-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<style>
/* ElDialog 会透传到弹窗根节点，使用非 scoped 规则去掉正文留白与灰色底 */
.el-dialog.csat-session-dialog {
  display: flex;
  height: 70vh;
  min-height: 520px;
  max-height: calc(100vh - 96px);
  flex-direction: column;
  padding: 0;
  overflow: hidden;
  background: #fff;
}

.el-dialog.csat-session-dialog .el-dialog__header {
  flex: none;
  background: #fff;
}

.el-dialog.csat-session-dialog .el-dialog__body {
  display: flex;
  min-height: 0;
  flex: 1;
  padding: 0;
  background: #fff;
}

.el-dialog.csat-session-dialog .el-dialog__body > .csat-session-messages {
  width: 100%;
  height: 100%;
}
</style>
