<script lang="ts" setup>
import type { Team } from '#/features/channels/channel-data';

import { computed, nextTick, onBeforeUnmount, ref } from 'vue';

import TeamAvatar from './TeamAvatar.vue';

export interface ChannelSelectOption { label: string; team?: Team; value: string }

// team 下拉的尺寸规范：行高 44px、列表上下内边距 16px、最多完整显示 5 行、距视口至少 12px
const TEAM_ROW_HEIGHT = 44;
const TEAM_LIST_PADDING = 16;
const TEAM_VISIBLE_ROWS = 5;
const TEAM_MENU_BORDER = 2;
const VIEWPORT_MARGIN = 12;

const props = defineProps<{ disabled?: boolean; modelValue?: string; options: ChannelSelectOption[]; placeholder?: string; variant?: 'default' | 'team' }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const open = ref(false);
const root = ref<HTMLElement>();
const menu = ref<HTMLElement>();
const list = ref<HTMLElement>();
const menuStyle = ref<Record<string, string>>({});
const listStyle = ref<Record<string, string>>({});
const menuOnTop = ref(false);
const selected = computed(() => props.options.find((option) => option.value === props.modelValue));
const isTeamSelect = computed(() => props.variant === 'team');

function onDocumentPointerDown(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node) && !menu.value?.contains(event.target as Node)) open.value = false;
}
function onDocumentKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false;
}
function toggle() {
  if (props.disabled) return;
  open.value = !open.value;
  if (open.value) {
    void nextTick(positionMenu);
    document.addEventListener('pointerdown', onDocumentPointerDown);
    document.addEventListener('keydown', onDocumentKeyDown);
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
  } else cleanup();
}
function choose(value: string) {
  emit('update:modelValue', value);
  open.value = false;
  cleanup();
}
function cleanup() {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  document.removeEventListener('keydown', onDocumentKeyDown);
  window.removeEventListener('resize', positionMenu);
  window.removeEventListener('scroll', positionMenu, true);
}
function positionMenu() {
  const trigger = root.value?.querySelector<HTMLElement>('.channel-option-select-trigger');
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  if (!isTeamSelect.value) {
    menuStyle.value = { left: `${rect.left}px`, minWidth: `${rect.width}px`, top: `${rect.bottom + 4}px` };
    return;
  }
  // team 下拉：按触发器的视口剩余空间决定展开方向，并按可用高度约束列表
  const gap = 10;
  // scrollHeight 已包含列表自身的内边距
  const contentHeight = list.value?.scrollHeight || props.options.length * TEAM_ROW_HEIGHT + TEAM_LIST_PADDING;
  const capHeight = TEAM_VISIBLE_ROWS * TEAM_ROW_HEIGHT + TEAM_LIST_PADDING;
  const below = window.innerHeight - rect.bottom - gap - VIEWPORT_MARGIN;
  const above = rect.top - gap - VIEWPORT_MARGIN;
  const boxHeight = (listHeight: number) => listHeight + TEAM_MENU_BORDER;
  // 已受限高度（最多 5 整行）仍放不下，且上方空间更大时才向上展开
  const flipUp = Math.min(boxHeight(contentHeight), boxHeight(capHeight)) > below && above > below;
  const available = Math.max(flipUp ? above : below, TEAM_ROW_HEIGHT);
  const maxListHeight = Math.max(Math.min(Math.floor(available) - TEAM_MENU_BORDER, capHeight), TEAM_ROW_HEIGHT);
  const height = boxHeight(Math.min(contentHeight, maxListHeight));
  const preferredTop = flipUp ? rect.top - gap - height : rect.bottom + gap;
  const top = Math.min(Math.max(preferredTop, VIEWPORT_MARGIN), Math.max(window.innerHeight - height - VIEWPORT_MARGIN, VIEWPORT_MARGIN));
  menuOnTop.value = flipUp;
  listStyle.value = { maxHeight: `${maxListHeight}px` };
  menuStyle.value = { left: `${rect.left}px`, minWidth: `${rect.width}px`, top: `${top}px` };
}
onBeforeUnmount(cleanup);
</script>

<template>
  <div ref="root" class="channel-option-select" :class="{ 'is-team-select': isTeamSelect }">
    <button type="button" class="channel-option-select-trigger" :class="{ 'is-open': open }" :aria-expanded="open" :disabled="disabled" @click="toggle">
      <span class="channel-option-select-value" :class="{ 'is-placeholder': !selected, 'is-team-value': isTeamSelect && selected }">
        <template v-if="isTeamSelect && selected"><TeamAvatar :team="selected.team" /><span>{{ selected.label }}</span></template>
        <template v-else><TeamAvatar v-if="selected?.team" :team="selected.team" />{{ selected?.label || placeholder }}</template>
      </span><i aria-hidden="true"></i>
    </button>
    <Teleport to="body">
      <div v-if="open" ref="menu" class="channel-option-select-menu" :class="{ 'is-team-menu': isTeamSelect, 'is-top': isTeamSelect && menuOnTop }" :style="menuStyle">
        <div v-if="isTeamSelect" ref="list" class="channel-option-select-list" :style="listStyle">
          <button v-for="option in options" :key="option.value" type="button" :aria-selected="option.value === modelValue" :class="{ 'is-selected': option.value === modelValue }" @click="choose(option.value)">
            <TeamAvatar :team="option.team" /><span>{{ option.label }}</span>
          </button>
        </div>
        <template v-else>
          <button v-for="option in options" :key="option.value" type="button" :aria-selected="option.value === modelValue" :class="{ 'is-selected': option.value === modelValue }" @click="choose(option.value)">
            <TeamAvatar v-if="option.team" :team="option.team" /><span>{{ option.label }}</span>
          </button>
        </template>
      </div>
    </Teleport>
  </div>
</template>
