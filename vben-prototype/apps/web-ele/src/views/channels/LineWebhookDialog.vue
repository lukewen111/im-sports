<script lang="ts" setup>
import type { Channel } from '#/features/channels/channel-data';

import { ElButton, ElDialog, ElInput, ElMessage } from 'element-plus';
import { QiCopy } from 'qingicon-vue';

import QIcon from '#/components/q-icon/QIcon.vue';

import ChannelGlyph from './ChannelGlyph.vue';

const props = defineProps<{
  channel?: Channel;
  modelValue: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
}>();

async function copyWebhook() {
  const url = props.channel?.lineWebhookUrl;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    ElMessage.success('Webhook URL 已复制');
  } catch {
    ElMessage.error('复制失败，请重试');
  }
}

function openLineConsole() {
  window.open('https://developers.line.biz/console/', '_blank', 'noopener,noreferrer');
}
</script>

<template>
  <ElDialog
    :model-value="modelValue"
    class="channel-config-dialog line-webhook-dialog"
    width="560px"
    destroy-on-close
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
  >
    <template #header>
      <div class="dialog-title">
        <ChannelGlyph type="line" />
        <span>Webhook 配置</span>
      </div>
    </template>

    <label class="webhook-label" for="line-webhook-url">Webhook URL</label>
    <div class="webhook-row">
      <ElInput id="line-webhook-url" :model-value="channel?.lineWebhookUrl || ''" readonly />
      <button
        type="button"
        class="webhook-copy-button"
        aria-label="复制 Webhook URL"
        title="复制"
        @click="copyWebhook"
      >
        <QiCopy :size="13" />
      </button>
    </div>

    <template #footer>
      <ElButton class="ui-btn-outline" @click="openLineConsole">
        前往 LINE Developers<QIcon name="external-link" :size="12" />
      </ElButton>
      <ElButton type="primary" @click="emit('update:modelValue', false)">完成</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.webhook-label {
  display: block;
  margin-bottom: 6px;
  color: var(--ui-ink-secondary);
  font-size: 13px;
  font-weight: 500;
}
.webhook-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
}
.webhook-row :deep(.el-input) {
  min-width: 0;
  flex: 1;
}
.webhook-copy-button {
  display: grid;
  flex: 0 0 20px;
  width: 20px;
  height: 20px;
  padding: 0;
  color: #8c8c8e;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 5px;
  place-items: center;
}
.webhook-copy-button:hover {
  color: #1664ff;
  background: #f2f3f5;
}
</style>
