<script lang="ts" setup>
import type { AiPerformanceSession, AiResolutionOutcome } from '#/features/reports/ai-performance-types';
import type { ReportChannelOption } from '#/features/reports/report-channel';

import { computed, nextTick, ref, watch } from 'vue';

import { ElDialog } from 'element-plus';

import ChannelBrandIcon from '#/features/channels/ChannelBrandIcon.vue';
import { avatarColor, avatarText } from '#/features/team/team-constants';
import { formatChatMessageTime, formatChatTime } from '#/utils/chat-time';

export type ModalValidityFilter = 'all' | 'invalid' | 'valid';

const props = defineProps<{
  channelMap: Map<string, ReportChannelOption>;
  initialOutcome?: AiResolutionOutcome;
  initialValidity: ModalValidityFilter;
  offset: number;
  open: boolean;
  sessions: AiPerformanceSession[];
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const validityFilter = ref<ModalValidityFilter>('all');
const outcomeFilter = ref<AiResolutionOutcome | undefined>(undefined);
const activeSessionId = ref('');
const listRef = ref<HTMLElement>();

const counts = computed(() => {
  let valid = 0;
  let invalid = 0;
  let resolved = 0;
  let unresolved = 0;
  let transferred = 0;
  for (const s of props.sessions) {
    if (s.validity === 'invalid') {
      invalid += 1;
      continue;
    }
    valid += 1;
    if (s.outcome === 'resolved') resolved += 1;
    else if (s.outcome === 'transferred') transferred += 1;
    else unresolved += 1;
  }
  return { all: valid + invalid, invalid, resolved, transferred, unresolved, valid };
});

const filteredSessions = computed(() => props.sessions.filter((session) => {
  if (validityFilter.value === 'invalid') return session.validity === 'invalid';
  if (validityFilter.value === 'valid' && session.validity !== 'valid') return false;
  if (outcomeFilter.value) return session.validity === 'valid' && session.outcome === outcomeFilter.value;
  return true;
}));

const activeSession = computed(() => filteredSessions.value.find((s) => s.id === activeSessionId.value));

function syncTopSelection() {
  activeSessionId.value = filteredSessions.value[0]?.id || '';
  nextTick(() => {
    if (listRef.value) listRef.value.scrollTop = 0;
  });
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    validityFilter.value = props.initialValidity;
    outcomeFilter.value = props.initialValidity === 'invalid' ? undefined : props.initialOutcome;
    syncTopSelection();
  },
);

function selectValidity(next: ModalValidityFilter) {
  validityFilter.value = next;
  // PRD 3.1.6：选择无效时清空并隐藏结果标签，切回后默认不选
  if (next === 'invalid') {
    outcomeFilter.value = undefined;
  } else if (validityFilter.value !== 'valid' && outcomeFilter.value) {
    outcomeFilter.value = undefined;
  }
  syncTopSelection();
}

function toggleOutcome(next: AiResolutionOutcome) {
  outcomeFilter.value = outcomeFilter.value === next ? undefined : next;
  syncTopSelection();
}

function badgeFor(session: AiPerformanceSession): { className: string; label: string } {
  if (session.validity === 'invalid') return { className: 'is-invalid', label: '无效' };
  if (session.outcome === 'resolved') return { className: 'is-resolved', label: '已解决' };
  if (session.outcome === 'transferred') return { className: 'is-transferred', label: '转人工' };
  return { className: 'is-unresolved', label: '未解决' };
}

function lastBusinessMessage(session: AiPerformanceSession) {
  for (let i = session.messages.length - 1; i >= 0; i -= 1) {
    const msg = session.messages[i]!;
    if (msg.role !== 'system') return msg;
  }
  return undefined;
}

function messageSummary(session: AiPerformanceSession): string {
  return lastBusinessMessage(session)?.content || '暂无消息';
}

function messageTime(session: AiPerformanceSession): number | string {
  return lastBusinessMessage(session)?.sentAt || session.createdAt;
}

function channelOf(channelId: string) {
  return props.channelMap.get(channelId);
}

function channelNameOf(channelId: string) {
  const ch = channelOf(channelId);
  if (!ch) return '已删除渠道';
  return ch.deleted ? `${ch.name}（已删除）` : ch.name;
}

function avatarBg(seed: string) {
  return { backgroundColor: avatarColor(seed), color: '#fff' };
}
</script>

<template>
  <ElDialog
    :model-value="open"
    class="ai-conv-dialog"
    title="查看会话记录"
    width="980px"
    destroy-on-close
    @update:model-value="emit('update:open', $event)"
  >
    <div class="conv-filters">
      <div class="filter-group" role="radiogroup" aria-label="会话类型">
        <button
          type="button"
          class="seg-btn"
          :class="{ active: validityFilter === 'all' }"
          @click="selectValidity('all')"
        >
          全部 <em>{{ counts.all }}</em>
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: validityFilter === 'valid' }"
          @click="selectValidity('valid')"
        >
          有效 <em>{{ counts.valid }}</em>
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: validityFilter === 'invalid' }"
          @click="selectValidity('invalid')"
        >
          无效 <em>{{ counts.invalid }}</em>
        </button>
      </div>

      <div v-if="validityFilter !== 'invalid'" class="filter-group" role="group" aria-label="处理结果">
        <button
          type="button"
          class="tag-btn is-resolved"
          :class="{ active: outcomeFilter === 'resolved' }"
          @click="toggleOutcome('resolved')"
        >
          已解决 <em>{{ counts.resolved }}</em>
        </button>
        <button
          type="button"
          class="tag-btn is-unresolved"
          :class="{ active: outcomeFilter === 'unresolved' }"
          @click="toggleOutcome('unresolved')"
        >
          未解决 <em>{{ counts.unresolved }}</em>
        </button>
        <button
          type="button"
          class="tag-btn is-transferred"
          :class="{ active: outcomeFilter === 'transferred' }"
          @click="toggleOutcome('transferred')"
        >
          转人工 <em>{{ counts.transferred }}</em>
        </button>
      </div>
    </div>

    <div class="conv-body">
      <aside ref="listRef" class="conv-list">
        <button
          v-for="session in filteredSessions"
          :key="session.id"
          type="button"
          class="conv-item"
          :class="{ active: session.id === activeSessionId }"
          @click="activeSessionId = session.id"
        >
          <span class="conv-avatar-wrap">
            <i class="conv-avatar" :style="avatarBg(session.customerName)">{{ avatarText(session.customerName) }}</i>
            <span
              v-if="channelOf(session.channelId)"
              class="conv-channel-badge"
              :class="{ 'is-line': channelOf(session.channelId)!.type === 'line' }"
            >
              <ChannelBrandIcon :size="14" :type="channelOf(session.channelId)!.type" />
            </span>
          </span>
          <span class="conv-item-body">
            <span class="conv-top">
              <b>{{ session.customerName }}</b>
              <time>{{ formatChatTime(messageTime(session), offset) }}</time>
            </span>
            <span class="conv-mid">
              <small>{{ messageSummary(session) }}</small>
              <span class="result-pill" :class="badgeFor(session).className">{{ badgeFor(session).label }}</span>
            </span>
          </span>
        </button>
        <div v-if="!filteredSessions.length" class="conv-empty">当前筛选下暂无匹配会话</div>
      </aside>

      <section class="conv-detail">
        <template v-if="activeSession">
          <header class="detail-head">
            <i class="head-avatar" :style="avatarBg(activeSession.customerName)">{{ avatarText(activeSession.customerName) }}</i>
            <div class="head-info">
              <h3 class="head-name">{{ activeSession.customerName }}</h3>
              <div class="head-channel">
                <ChannelBrandIcon
                  v-if="channelOf(activeSession.channelId)"
                  :size="16"
                  :type="channelOf(activeSession.channelId)!.type"
                />
                <span>{{ channelNameOf(activeSession.channelId) }}</span>
              </div>
            </div>
          </header>

          <div class="detail-messages">
            <template v-for="msg in activeSession.messages" :key="msg.id">
              <div v-if="msg.role === 'system'" class="system-event">
                <span class="system-text">{{ msg.content }} · {{ formatChatMessageTime(msg.sentAt, { offsetMinutes: offset }) }}</span>
              </div>
              <div v-else class="msg-row" :class="msg.role === 'customer' ? 'is-left' : 'is-right'">
                <i class="msg-avatar" :style="avatarBg(msg.senderName)">
                  <span>{{ avatarText(msg.senderName) }}</span>
                </i>
                <div class="msg-main">
                  <span class="msg-sender">{{ msg.senderName }}</span>
                  <div class="msg-bubble" :class="{ 'is-agent': msg.role !== 'customer' }">
                    <p class="msg-text">{{ msg.content }}</p>
                    <div class="msg-meta">
                      <span>{{ formatChatMessageTime(msg.sentAt, { offsetMinutes: offset }) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </template>
        <div v-else class="detail-empty">暂无可查看的会话记录</div>
      </section>
    </div>
  </ElDialog>
</template>

<style>
.ai-conv-dialog.el-dialog {
  padding: 0;
  overflow: hidden;
  background: #fff;
  border-radius: 14px;
}

.ai-conv-dialog .el-dialog__header {
  padding: 16px 20px;
  margin-right: 0;
  border-bottom: 1px solid #ececee;
}

.ai-conv-dialog .el-dialog__title {
  font-size: 16px;
  font-weight: 600;
  color: #131317;
}

.ai-conv-dialog .el-dialog__headerbtn {
  top: 14px;
  right: 16px;
}

.ai-conv-dialog .el-dialog__body {
  padding: 0;
  background: #fff;
}
</style>

<style scoped>
.conv-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  background: #fff;
  border-bottom: 1px solid #ececee;
}

.filter-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.seg-btn,
.tag-btn {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  color: var(--ui-ink-secondary);
  cursor: pointer;
  background: #fff;
  border: 1px solid var(--ui-line);
  border-radius: 999px;
  transition: all 140ms ease;
}

.seg-btn em,
.tag-btn em {
  font-style: normal;
  font-variant-numeric: tabular-nums;
  opacity: 0.78;
}

.seg-btn:hover,
.tag-btn:hover {
  border-color: var(--ui-ink-muted);
}

.seg-btn.active {
  color: #fff;
  background: #131317;
  border-color: #131317;
}

.tag-btn.is-resolved.active {
  color: #15803d;
  background: #ecfdf3;
  border-color: #86efac;
}

.tag-btn.is-unresolved.active {
  color: #b45309;
  background: #fffbeb;
  border-color: #fcd34d;
}

.tag-btn.is-transferred.active {
  color: #1d4ed8;
  background: #eff6ff;
  border-color: #93c5fd;
}

.conv-body {
  display: grid;
  grid-template-columns: 308px minmax(0, 1fr);
  height: 500px;
  background: #fff;
}

.conv-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  overflow-y: auto;
  background: #fff;
  border-right: 1px solid #ececee;
}

.conv-item {
  display: flex;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 10px;
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 10px;
  transition: background-color 120ms ease;
}

.conv-item:hover {
  background: #f5f5f7;
}

.conv-item.active {
  background: #ececee;
}

.conv-avatar-wrap {
  position: relative;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
}

.conv-avatar {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  font-size: 13px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.conv-channel-badge {
  position: absolute;
  right: -2px;
  bottom: -2px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  background: #fff;
  border: 1px solid #fff;
  border-radius: 50%;
  box-shadow: 0 1px 2px rgb(19 19 23 / 12%);
}

.conv-channel-badge.is-line {
  background: transparent;
  border: 0;
  box-shadow: none;
}

.conv-channel-badge.is-line :deep(.channel-brand-icon) {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  object-fit: cover;
}

.conv-item-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.conv-top {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
}

.conv-top b {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: #131317;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv-top time {
  flex: 0 0 auto;
  font-size: 11px;
  color: #8c8c8e;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.conv-mid {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.conv-mid small {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  color: #62626d;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-pill {
  flex: 0 0 auto;
  padding: 1px 7px;
  font-size: 11px;
  font-weight: 500;
  line-height: 18px;
  border-radius: 999px;
}

.result-pill.is-resolved {
  color: #15803d;
  background: #ecfdf3;
}

.result-pill.is-unresolved {
  color: #b45309;
  background: #fffbeb;
}

.result-pill.is-transferred {
  color: #1d4ed8;
  background: #eff6ff;
}

.result-pill.is-invalid {
  color: #52525b;
  background: #f4f4f5;
}

.conv-detail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #fff;
}

.detail-head {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 12px 20px;
  background: #fff;
  border-bottom: 1px solid #ececee;
}

.head-avatar {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 36px;
  height: 36px;
  font-size: 13px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.head-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.head-name {
  margin: 0;
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  color: #131317;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.head-channel {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  font-size: 12px;
  color: #62626d;
}

.detail-messages {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  padding: 18px 20px;
  overflow-y: auto;
  background: #fff;
}

.system-event {
  display: flex;
  justify-content: center;
  margin: 10px 0;
}

.system-text {
  font-size: 12px;
  color: #8a8a93;
  text-align: center;
}

.msg-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin: 10px 0;
}

.msg-row.is-right {
  flex-direction: row-reverse;
}

.msg-avatar {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 34px;
  height: 34px;
  margin-top: 2px;
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
  border-radius: 50%;
}

.msg-main {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-start;
  width: fit-content;
  max-width: 72%;
  min-width: 0;
}

.msg-row.is-right .msg-main {
  align-items: flex-end;
}

.msg-sender {
  padding: 0 2px;
  font-size: 12px;
  line-height: 1.4;
  color: #62626d;
}

.msg-bubble {
  padding: 12px 16px;
  color: #131317;
  background: #f3f3f3;
  border-radius: 16px;
}

.msg-bubble.is-agent {
  background: #f7f4ff;
}

.msg-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg-meta {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  margin-top: 6px;
  font-size: 11px;
  color: #8c8c8e;
  font-variant-numeric: tabular-nums;
}

.conv-empty,
.detail-empty {
  display: grid;
  flex: 1;
  place-items: center;
  padding: 24px;
  font-size: 13px;
  color: #8c8c8e;
}
</style>
