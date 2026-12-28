<script setup lang="ts">
import type { TeamMember } from '../team/team-store';
import type { MemberGroup } from './member-filter';

import { onActivated, onBeforeUnmount, onDeactivated, watch } from 'vue';

import { ElTooltip } from 'element-plus';
import { QiRobot, QiUser3 } from 'qingicon-vue';

import QIcon from '#/components/q-icon/QIcon.vue';
import { $t } from '#/locales';

import { avatarColor, avatarText } from '../team/team-constants';
import { formatOnlineDuration, onlineDurationMs } from './monitoring-metrics';

export interface MemberMonitoringRow {
  member: TeamMember;
  count: string;
  unreadSessions: number;
  firstResponse: string;
  responseStatus?: string;
}
const props = defineProps<{
  allUnreadSessions: number;
  expanded: boolean;
  group: MemberGroup;
  hovered: string;
  memberId: null | string;
  now: number;
  rows: MemberMonitoringRow[];
  selected: boolean;
  stale: boolean;
  total: string;
}>();
const emit = defineEmits<{
  hover: [id: string];
  select: [id: string];
  toggle: [];
}>();
let delay: ReturnType<typeof setTimeout> | undefined;
function close() {
  clearTimeout(delay);
  emit('hover', '');
}
function enter(id: string) {
  close();
  delay = setTimeout(() => emit('hover', id), 300);
}
function select(id: string) {
  close();
  emit('select', id);
}
function listen() { window.addEventListener('scroll', close, true); }
function stop() { close(); window.removeEventListener('scroll', close, true); }
listen();
onActivated(listen);
onDeactivated(stop);
onBeforeUnmount(stop);
watch([() => props.expanded, () => props.rows.map(row => row.member.id).join(',')], close);
</script>

<template>
  <section class="member-group" :data-member-group="group">
    <button type="button" :disabled="rows.length === 0" class="member-row group-title" :class="{ active: selected && (!expanded || rows.length === 0) }" :aria-label="$t(`monitoring.${group}`)" :aria-expanded="rows.length > 0 ? expanded : undefined" @click="close(); emit('toggle')">
      <component :is="group === 'ai' ? QiRobot : QiUser3" :size="14" />
      <span class="member-name">{{ $t(`monitoring.${group}`) }}</span>
      <QIcon v-if="rows.length > 0" :name="expanded ? 'chevron-down' : 'chevron-right'" :size="14" />
    </button>
    <div v-if="expanded && rows.length > 0" class="member-children">
      <button v-if="rows.length > 2" type="button" class="member-row member-child" data-member-all :class="{ active: selected && memberId === '' }" :aria-label="$t('monitoring.all')" :aria-pressed="selected && memberId === ''" @click="select('')">
        <span class="member-name">{{ $t('monitoring.all') }}</span>
        <b class="member-count" :class="{ 'is-unread': allUnreadSessions > 0 }">{{ allUnreadSessions > 0 ? allUnreadSessions : total }}</b>
      </button>
      <ElTooltip v-for="row in rows" :key="row.member.id" :visible="hovered === row.member.id" placement="right" effect="dark" :offset="12" :enterable="false" :show-arrow="true" popper-class="member-monitoring-tooltip" :popper-options="{ modifiers: [{ name: 'flip', options: { fallbackPlacements: ['left', 'right-start', 'right-end'] } }, { name: 'preventOverflow', options: { padding: 8 } }] }">
        <template #content>
          <div class="monitoring-tooltip-content">
            <strong>{{ row.member.name }}</strong>
            <small v-if="row.member.kind === 'ai' && row.member.exception" class="monitor-error">{{ $t(`monitoring.${row.member.exception}`) }}</small>
            <div><span>{{ $t('monitoring.onlineDuration') }}</span><b>{{ formatOnlineDuration(onlineDurationMs(row.member, now)) }}</b></div>
            <div><span>{{ $t('monitoring.firstResponse') }}</span><b>{{ row.firstResponse }}</b></div>
            <small v-if="row.responseStatus">{{ row.responseStatus }}</small>
            <small v-if="stale">{{ $t('monitoring.stale') }}</small>
          </div>
        </template>
        <button type="button" class="member-row member-child" :data-member-id="row.member.id" :class="{ active: selected && memberId === row.member.id }" :aria-label="`${row.member.name}, ${row.count}, ${$t(row.member.online ? 'monitoring.online' : 'monitoring.offline')}`" :aria-pressed="selected && memberId === row.member.id" @mouseenter="enter(row.member.id)" @mouseleave="close" @focus="enter(row.member.id)" @blur="close" @click="select(row.member.id)">
          <span class="monitor-avatar" :style="{ backgroundColor: avatarColor(row.member.id) }"><img v-if="row.member.avatar" :src="row.member.avatar" alt="" /><template v-else>{{ avatarText(row.member.name, row.member.account) }}</template><i :class="{ online: row.member.online }"></i></span>
          <span class="member-name">{{ row.member.name }}</span>
          <QIcon v-if="row.member.kind === 'ai' && row.member.exception" class="member-exception" style="color: #d97706" name="exclamation" :size="12" :aria-label="$t(`monitoring.${row.member.exception}`)" />
          <b class="member-count" :class="{ 'is-unread': row.unreadSessions > 0 }">{{ row.unreadSessions > 0 ? row.unreadSessions : row.count }}</b>
        </button>
      </ElTooltip>
    </div>
  </section>
</template>

<style scoped>
.member-group { min-width: 0; }
.member-row { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; min-height: 36px; padding: 8px 10px; color: var(--ink-2); font: inherit; font-size: 13px; text-align: left; cursor: pointer; background: transparent; border: 0; border-radius: 8px; }
.member-row:hover { color: var(--ink); background: var(--surface-control); }
.member-row.active { color: var(--ink); font-weight: 600; background: var(--surface-selected, #d9d9da); }
.member-row:focus-visible { outline: 2px solid #1664ff; outline-offset: -2px; }
.member-row > :not(.member-name) { flex-shrink: 0; }
.member-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-children { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
.member-child { padding-left: 26px; gap: 6px; }
.member-count { font-size: 11px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--ink-2); }
.member-count.is-unread { display: inline-flex; min-width: 18px; height: 18px; padding: 0 5px; align-items: center; justify-content: center; color: #fff; background: #ca0005; border-radius: 999px; font-size: 11px; font-weight: 600; line-height: 1; }
.monitor-avatar { position: relative; display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; color: #fff; font-size: 11px; border-radius: 50%; }
.monitor-avatar img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.monitor-avatar i { position: absolute; z-index: 1; right: -2px; bottom: -2px; box-sizing: border-box; width: 9px; height: 9px; background: #dc2626; border: 1px solid #fff; border-radius: 50%; }
.monitor-avatar i.online { background: #1e9e5b; }
.group-title:disabled { cursor: default; background: transparent; }
.monitoring-tooltip-content { display: grid; gap: 9px; width: 196px; max-width: calc(100vw - 40px); padding: 0; color: #fff; font-size: 13px; line-height: 20px; }
.monitoring-tooltip-content strong { overflow-wrap: anywhere; font-size: 15px; font-weight: 600; }
.monitoring-tooltip-content > div { display: flex; justify-content: space-between; gap: 16px; }
.monitoring-tooltip-content b { white-space: nowrap; font-weight: 500; }
.monitoring-tooltip-content small, .monitoring-tooltip-content > div span { color: #d6d7db; }
.monitoring-tooltip-content small.monitor-error { color: #ffca83; font-size: 12px; }
:global(.el-popper.member-monitoring-tooltip.is-dark) {
  padding: 12px 16px;
  background: rgb(32 34 40 / 88%);
  backdrop-filter: blur(8px);
  border: 0;
  border-radius: 10px;
  box-shadow: 0 6px 18px rgb(0 0 0 / 10%);
}
:global(.member-monitoring-tooltip[data-popper-placement^="right"] .el-popper__arrow) { clip-path: inset(-6px 50% -6px -6px); }
:global(.member-monitoring-tooltip[data-popper-placement^="left"] .el-popper__arrow) { clip-path: inset(-6px -6px -6px 50%); }
:global(.el-popper.member-monitoring-tooltip.is-dark .el-popper__arrow::before) {
  background: rgb(32 34 40 / 88%);
  border: 0;
}
</style>
