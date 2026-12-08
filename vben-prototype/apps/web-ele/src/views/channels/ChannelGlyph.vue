<script lang="ts" setup>
import type { ChannelType } from '#/features/channels/channel-data';

import { computed } from 'vue';

import QIcon from '#/components/q-icon/QIcon.vue';

const props = defineProps<{
  size?: number;
  type: ChannelType;
}>();

const iconSize = computed(() => (props.size ? Math.round(props.size * (22 / 36)) : 22));
/* 图标尺寸统一走 CSS 变量：容器可以用 `.channel-glyph svg` 规则整体收敛，
   避免 telegram 内联宽高写死后在小容器里被裁切 */
const glyphStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = { '--glyph-icon-size': `${iconSize.value}px` };
  if (props.size) {
    style.width = `${props.size}px`;
    style.height = `${props.size}px`;
    style.borderRadius = `${Math.max(4, Math.round(props.size * (10 / 36)))}px`;
  }
  return style;
});
</script>

<template>
  <span
    class="channel-glyph"
    :class="`is-${type}`"
    :aria-label="type"
    :style="glyphStyle"
  >
    <QIcon v-if="type === 'web-widget'" name="earth" :size="iconSize" />
    <QIcon v-else-if="type === 'line'" name="brand-line" :size="iconSize" />
    <QIcon v-else-if="type === 'messenger'" name="brand-messenger" :size="iconSize" />
    <svg v-else-if="type === 'telegram'" class="telegram-brand-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21.8 4.1 18.5 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1L18 6.5c.4-.4-.1-.6-.6-.2L6 13.4l-4.9-1.5c-1.1-.3-1.1-1.1.2-1.6L20.5 3c.9-.3 1.6.2 1.3 1.1Z" />
    </svg>
    <QIcon v-else name="chat" :size="iconSize" />
  </span>
</template>

<style scoped>
.channel-glyph {
  --glyph-icon-size: 22px;
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  place-items: center;
  overflow: hidden;
  color: #131317;
  background: #f5f5f5;
  border: 1px solid #ececed;
  border-radius: 10px;
}

.channel-glyph :deep(svg) {
  display: block;
}

.channel-glyph .telegram-brand-icon {
  width: var(--glyph-icon-size);
  height: var(--glyph-icon-size);
  fill: currentcolor;
}
</style>
