<script lang="ts" setup>
import type { EchartsUIType } from '@vben/plugins/echarts';
import type { AiMetricKey, AiPerformanceRow } from '#/features/reports/ai-performance-types';

import { computed, onMounted, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';
import { ElOption, ElSelect } from 'element-plus';

import { formatAiRate } from '#/features/reports/ai-performance-metrics';
import { formatCount } from '#/features/reports/service-report-format';

const props = defineProps<{
  canOpenRecords: boolean;
  metric: AiMetricKey;
  points: AiPerformanceRow[];
}>();

const emit = defineEmits<{
  openRecords: [];
  'update:metric': [value: AiMetricKey];
}>();

const chartRef = ref<EchartsUIType>();
const { renderEcharts } = useEcharts(chartRef);

const METRIC_OPTIONS: Array<{ label: string; value: AiMetricKey }> = [
  { label: '会话数', value: 'conversations' },
  { label: 'AI 解决率', value: 'resolutionRate' },
  { label: '转人工率', value: 'transferRate' },
];

const activeMetric = computed({
  get: () => props.metric,
  set: (value: AiMetricKey) => emit('update:metric', value),
});

function renderChart() {
  if (!chartRef.value) return;
  const rows = props.points;
  const isRate = props.metric !== 'conversations';
  const values = rows.map((row) => {
    if (props.metric === 'conversations') return row.total;
    if (props.metric === 'resolutionRate') return row.resolutionRate === null ? null : Number(row.resolutionRate.toFixed(1));
    return row.transferRate === null ? null : Number(row.transferRate.toFixed(1));
  });

  renderEcharts({
    animationDuration: 260,
    grid: { bottom: 28, left: 46, right: 20, top: 20 },
    series: [
      {
        areaStyle: {
          color: {
            colorStops: [
              { color: 'rgba(0, 56, 168, 0.14)', offset: 0 },
              { color: 'rgba(0, 56, 168, 0.01)', offset: 1 },
            ],
            type: 'linear',
            x: 0,
            x2: 0,
            y: 0,
            y2: 1,
          },
        },
        connectNulls: false,
        data: values,
        itemStyle: { color: '#0038a8' },
        lineStyle: { color: '#0038a8', width: 2 },
        showSymbol: rows.length <= 31,
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        type: 'line',
      },
    ],
    tooltip: {
      backgroundColor: '#18181b',
      borderWidth: 0,
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as { dataIndex?: number } | undefined;
        const row = first?.dataIndex !== undefined ? rows[first.dataIndex] : undefined;
        if (!row) return '';
        const header = `<div style="font-weight:600;margin-bottom:6px;">${row.timeText}</div>`;
        if (props.metric === 'conversations') {
          return `${header}
            <div>会话数：<strong>${formatCount(row.total)}</strong></div>
            <div>有效会话数：${formatCount(row.valid)}</div>
            <div>无效会话数：${formatCount(row.invalid)}</div>`;
        }
        if (props.metric === 'resolutionRate') {
          return `${header}
            <div>AI 解决率：<strong>${formatAiRate(row.resolutionRate)}</strong></div>
            <div>AI 解决数：${formatCount(row.resolved)}</div>
            <div>有效会话数：${formatCount(row.valid)}</div>`;
        }
        return `${header}
          <div>转人工率：<strong>${formatAiRate(row.transferRate)}</strong></div>
          <div>转人工数：${formatCount(row.transferred)}</div>
          <div>有效会话数：${formatCount(row.valid)}</div>`;
      },
      textStyle: { color: '#ffffff', fontSize: 12 },
      trigger: 'axis',
    },
    xAxis: {
      axisLabel: { color: '#71717a', fontSize: 11 },
      axisLine: { lineStyle: { color: '#e4e4e7' } },
      axisTick: { show: false },
      data: rows.map((row) => row.label),
      type: 'category',
    },
    yAxis: {
      axisLabel: {
        color: '#71717a',
        fontSize: 11,
        formatter: isRate ? '{value}%' : '{value}',
      },
      max: isRate ? 100 : undefined,
      min: 0,
      minInterval: isRate ? undefined : 1,
      splitLine: { lineStyle: { color: '#f1f1f3', type: 'dashed' } },
      type: 'value',
    },
  });
}

onMounted(renderChart);
watch([() => props.points, () => props.metric], renderChart, { deep: true });
</script>

<template>
  <section class="ui-card ai-trend-card">
    <header class="ai-trend-head">
      <h2 class="ui-card-title">数据趋势</h2>
      <div class="ai-trend-actions">
        <button
          type="button"
          class="records-link-btn"
          :disabled="!canOpenRecords"
          @click="emit('openRecords')"
        >
          查看会话记录
        </button>
        <ElSelect v-model="activeMetric" class="metric-select">
          <ElOption v-for="item in METRIC_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
        </ElSelect>
      </div>
    </header>

    <div v-if="points.length" class="ai-trend-chart">
      <EchartsUI ref="chartRef" class="h-full w-full" />
    </div>
    <div v-else class="ai-trend-empty">所选时间范围内暂无统计数据</div>
  </section>
</template>

<style scoped>
.ai-trend-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ai-trend-head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.ai-trend-actions {
  display: flex;
  gap: 14px;
  align-items: center;
}

.records-link-btn {
  padding: 0 4px;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: #0038a8;
  cursor: pointer;
  background: transparent;
  border: 0;
  transition: color 140ms ease;
}

.records-link-btn:hover:not(:disabled) {
  color: #002a80;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.records-link-btn:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.metric-select {
  width: 140px;
}

.ai-trend-chart {
  height: 276px;
}

.ai-trend-empty {
  display: grid;
  place-items: center;
  height: 220px;
  font-size: 13px;
  color: var(--ui-ink-muted);
}
</style>
