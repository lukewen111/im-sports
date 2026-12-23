<script setup lang="ts">
import type { ScrollbarInstance } from 'element-plus';
import type { TeamRecord } from '#/features/team/team-store';

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { ElPopover, ElScrollbar } from 'element-plus';

import { avatarColor, avatarText } from '#/features/team/team-constants';

const props = defineProps<{
  teams: TeamRecord[];
}>();

const containerRef = ref<HTMLElement | null>(null);
const measureRowRef = ref<HTMLElement | null>(null);
const scrollbarRef = ref<ScrollbarInstance | null>(null);
const visibleCount = ref(props.teams.length);

function syncScrollbar() {
  void nextTick(() => {
    scrollbarRef.value?.update();
  });
}

let resizeObserver: ResizeObserver | null = null;

const visibleTeams = computed(() => props.teams.slice(0, visibleCount.value));
const hiddenCount = computed(() => Math.max(0, props.teams.length - visibleCount.value));
const teamsSignature = computed(() => props.teams.map((team) => `${team.id}:${team.name}`).join('|'));

const teamAvatarText = (team: Pick<TeamRecord, 'name'>) => avatarText(team.name);
const teamAvatarStyle = (team: Pick<TeamRecord, 'id'> & { color?: string }) => ({
  backgroundColor: team.color || avatarColor(team.id),
  color: '#fff',
});

function recalculate() {
  const container = containerRef.value;
  const total = props.teams.length;
  if (!container || total === 0) {
    visibleCount.value = 0;
    return;
  }

  const available = Math.floor(container.clientWidth);
  if (available <= 0) {
    visibleCount.value = total;
    return;
  }

  const measureRow = measureRowRef.value;
  if (!measureRow) {
    visibleCount.value = total;
    return;
  }

  const itemEls = measureRow.querySelectorAll<HTMLElement>('.team-cell-tag');
  const moreEl = measureRow.querySelector<HTMLElement>('.team-cell-more');
  if (itemEls.length !== total) {
    visibleCount.value = total;
    return;
  }

  const gap = 6;
  const widths = Array.from(itemEls, (el) => Math.ceil(el.getBoundingClientRect().width));
  const totalWidth = widths.reduce((sum, width, index) => sum + width + (index > 0 ? gap : 0), 0);

  if (totalWidth <= available) {
    visibleCount.value = total;
    return;
  }

  const moreWidth = moreEl ? Math.ceil(moreEl.getBoundingClientRect().width) : 34;
  let used = 0;
  let fit = 0;
  for (let i = 0; i < total; i++) {
    const nextWidth = (widths[i] ?? 0) + (i > 0 ? gap : 0);
    const remainingAfter = total - (i + 1);
    const reserve = remainingAfter > 0 ? gap + moreWidth : 0;
    if (used + nextWidth + reserve <= available) {
      used += nextWidth;
      fit = i + 1;
    } else {
      break;
    }
  }

  visibleCount.value = Math.max(1, fit);
}

watch(
  teamsSignature,
  () => {
    visibleCount.value = props.teams.length;
    void nextTick(recalculate);
  },
  { immediate: true },
);

onMounted(() => {
  void nextTick(recalculate);
  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      recalculate();
    });
    resizeObserver.observe(containerRef.value);
  }
  if (typeof document !== 'undefined' && 'fonts' in document) {
    void document.fonts.ready.then(() => {
      recalculate();
    });
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<template>
  <span v-if="teams.length === 0" class="team-cell-empty">—</span>
  <ElPopover
    v-else
    placement="bottom-start"
    :width="260"
    trigger="hover"
    :show-after="100"
    :hide-after="150"
    popper-class="team-stack-popper"
    @before-enter="syncScrollbar"
    @after-enter="syncScrollbar"
  >
    <template #reference>
      <div ref="containerRef" class="team-cell-trigger">
        <span
          v-for="team in visibleTeams"
          :key="team.id"
          class="team-cell-tag"
          :class="{ 'is-truncate': visibleCount === 1 }"
        >
          {{ team.name }}
        </span>
        <span v-if="hiddenCount > 0" class="team-cell-more">+{{ hiddenCount }}</span>

        <div ref="measureRowRef" class="team-cell-measure" aria-hidden="true">
          <span v-for="team in teams" :key="team.id" class="team-cell-tag">
            {{ team.name }}
          </span>
          <span class="team-cell-more">+{{ Math.max(1, teams.length - 1) }}</span>
        </div>
      </div>
    </template>

    <ElScrollbar ref="scrollbarRef" max-height="240px" always>
      <div class="team-stack-list">
        <div v-for="team in teams" :key="team.id" class="team-stack-item">
          <i class="team-stack-avatar" :style="teamAvatarStyle(team)">{{ teamAvatarText(team) }}</i>
          <span class="team-stack-name">{{ team.name }}</span>
        </div>
      </div>
    </ElScrollbar>
  </ElPopover>
</template>
