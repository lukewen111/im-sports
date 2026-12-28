<script lang="ts" setup>
import type { ReportChannelOption } from '#/features/reports/report-channel';

import { ElOption, ElSelect } from 'element-plus';

import ChannelBrandIcon from '#/features/channels/ChannelBrandIcon.vue';

const modelValue = defineModel<string[]>({ required: true });

defineProps<{
  options: ReportChannelOption[];
  placeholder?: string;
}>();
</script>

<template>
  <ElSelect
    v-model="modelValue"
    class="report-channel-select"
    collapse-tags
    collapse-tags-tooltip
    clearable
    multiple
    no-data-text="暂无可选渠道"
    :placeholder="placeholder || '全部渠道'"
  >
    <ElOption v-for="item in options" :key="item.id" :label="item.deleted ? `${item.name}（已删除）` : item.name" :value="item.id">
      <div class="channel-option-row">
        <ChannelBrandIcon :size="15" :type="item.type" />
        <span class="channel-option-name">{{ item.name }}</span>
        <span v-if="item.deleted" class="channel-option-tag">已删除</span>
      </div>
    </ElOption>
  </ElSelect>
</template>

<style scoped>
.report-channel-select {
  width: 140px;
}

.channel-option-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.channel-option-row :deep(.channel-brand-icon) {
  flex: 0 0 auto;
}

.channel-option-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.channel-option-tag {
  flex: 0 0 auto;
  padding: 0 5px;
  font-size: 11px;
  line-height: 18px;
  color: var(--ui-ink-muted);
  background: var(--ui-surface-muted);
  border-radius: 4px;
}
</style>
