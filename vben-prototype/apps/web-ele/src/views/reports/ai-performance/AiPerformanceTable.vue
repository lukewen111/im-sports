<script lang="ts" setup>
import type { AiPerformanceRow, AiResolutionOutcome } from '#/features/reports/ai-performance-types';

import { ElButton, ElTable, ElTableColumn } from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import { formatAiRate } from '#/features/reports/ai-performance-metrics';
import { formatCount } from '#/features/reports/service-report-format';

export interface AiDrilldownPayload {
  outcome?: AiResolutionOutcome;
  row: AiPerformanceRow;
  validity: 'all' | 'invalid' | 'valid';
}

defineProps<{
  exportDisabled?: boolean;
  exporting?: boolean;
  rows: AiPerformanceRow[];
}>();

const emit = defineEmits<{
  drilldown: [payload: AiDrilldownPayload];
  exportCsv: [];
}>();
</script>

<template>
  <section class="ui-card ai-table-card">
    <header class="ai-table-head">
      <h2 class="ui-card-title">趋势明细</h2>
      <ElButton type="primary" :disabled="exportDisabled" :loading="exporting" @click="emit('exportCsv')">
        <QIcon name="arrow-up-bracket" :size="15" />
        <span class="btn-label">导出 CSV</span>
      </ElButton>
    </header>

    <ElTable :data="rows" class="ai-table" empty-text="所选条件下暂无趋势明细">
      <ElTableColumn label="时间" min-width="180" prop="timeText">
        <template #default="{ row }">
          <span class="metric-cell">{{ row.timeText }}</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="会话数" min-width="96">
        <template #default="{ row }">
          <button
            v-if="row.total > 0"
            type="button"
            class="metric-link"
            @click="emit('drilldown', { row, validity: 'all' })"
          >
            {{ formatCount(row.total) }}
          </button>
          <span v-else class="metric-cell">0</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="有效会话" min-width="96">
        <template #default="{ row }">
          <button
            v-if="row.valid > 0"
            type="button"
            class="metric-link"
            @click="emit('drilldown', { row, validity: 'valid' })"
          >
            {{ formatCount(row.valid) }}
          </button>
          <span v-else class="metric-cell">0</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="无效会话" min-width="96">
        <template #default="{ row }">
          <button
            v-if="row.invalid > 0"
            type="button"
            class="metric-link"
            @click="emit('drilldown', { row, validity: 'invalid' })"
          >
            {{ formatCount(row.invalid) }}
          </button>
          <span v-else class="metric-cell">0</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="AI 解决数" min-width="100">
        <template #default="{ row }">
          <button
            v-if="row.resolved > 0"
            type="button"
            class="metric-link"
            @click="emit('drilldown', { outcome: 'resolved', row, validity: 'valid' })"
          >
            {{ formatCount(row.resolved) }}
          </button>
          <span v-else class="metric-cell">0</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="未解决数" min-width="96">
        <template #default="{ row }">
          <button
            v-if="row.unresolved > 0"
            type="button"
            class="metric-link"
            @click="emit('drilldown', { outcome: 'unresolved', row, validity: 'valid' })"
          >
            {{ formatCount(row.unresolved) }}
          </button>
          <span v-else class="metric-cell">0</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="AI 解决率" min-width="100">
        <template #default="{ row }">
          <span class="metric-cell">{{ formatAiRate(row.resolutionRate) }}</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="转人工数" min-width="96">
        <template #default="{ row }">
          <button
            v-if="row.transferred > 0"
            type="button"
            class="metric-link"
            @click="emit('drilldown', { outcome: 'transferred', row, validity: 'valid' })"
          >
            {{ formatCount(row.transferred) }}
          </button>
          <span v-else class="metric-cell">0</span>
        </template>
      </ElTableColumn>

      <ElTableColumn align="right" label="转人工率" min-width="100">
        <template #default="{ row }">
          <span class="metric-cell">{{ formatAiRate(row.transferRate) }}</span>
        </template>
      </ElTableColumn>
    </ElTable>
  </section>
</template>

<style scoped>
.ai-table-head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.btn-label {
  margin-left: 5px;
}

.ai-table :deep(.el-table__header th) {
  font-size: 12px;
  font-weight: 600;
  color: var(--ui-ink-secondary);
  background: transparent;
}

.ai-table :deep(.el-table__cell) {
  padding: 12px 0;
}

.metric-cell {
  font-size: 13px;
  color: var(--ui-ink);
  font-variant-numeric: tabular-nums;
}

.metric-link {
  padding: 0;
  font: inherit;
  font-size: 13px;
  font-weight: 400;
  color: var(--ui-ink);
  cursor: pointer;
  background: transparent;
  border: 0;
  font-variant-numeric: tabular-nums;
  text-decoration: none;
  transition: color 140ms ease;
}

.metric-link:hover {
  color: #0038a8;
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
