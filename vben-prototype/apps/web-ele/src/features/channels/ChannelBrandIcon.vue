<script lang="ts" setup>
import type { ChannelType } from './channel-data';

import lineLogo from '../../assets/qingicon/brands/line.svg?url';

/**
 * 渠道品牌彩色图标：Messenger / Telegram 使用官方品牌色，网站小部件与聊天页面使用产品自有彩色图形。
 * 尺寸通过 --channel-icon-size 传入，外层容器仍可用 `.channel-glyph svg` 规则统一收敛。
 */
withDefaults(defineProps<{ size?: number; type: ChannelType }>(), { size: 16 });
</script>

<template>
  <svg
    v-if="type === 'web-widget'"
    class="channel-brand-icon"
    :style="{ '--channel-icon-size': `${size}px` }"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="8.9" fill="none" stroke="#3B82F6" stroke-width="1.8" />
    <path d="M3.1 12h17.8M12 3.1c2.9 3.3 2.9 14.5 0 17.8M12 3.1c-2.9 3.3-2.9 14.5 0 17.8" fill="none" stroke="#3B82F6" stroke-width="1.6" />
  </svg>
  <svg
    v-else-if="type === 'chat-page'"
    class="channel-brand-icon"
    :style="{ '--channel-icon-size': `${size}px` }"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path d="M12 3.4c5.1 0 9.2 3.4 9.2 7.7 0 4.2-4.1 7.6-9.2 7.6-1 0-2-.1-2.9-.4L5 20.2l.8-3.6c-1.9-1.4-3-3.4-3-5.5 0-4.3 4.1-7.7 9.2-7.7Z" fill="none" stroke="#7C5CFC" stroke-linejoin="round" stroke-width="1.8" />
    <circle cx="8.5" cy="11.1" r="1.15" fill="#7C5CFC" />
    <circle cx="12" cy="11.1" r="1.15" fill="#7C5CFC" />
    <circle cx="15.5" cy="11.1" r="1.15" fill="#7C5CFC" />
  </svg>
  <img
    v-else-if="type === 'line'"
    class="channel-brand-icon"
    :style="{ '--channel-icon-size': `${size}px` }"
    :src="lineLogo"
    alt=""
  />
  <svg
    v-else-if="type === 'telegram'"
    class="channel-brand-icon"
    :style="{ '--channel-icon-size': `${size}px` }"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="10" fill="#229ED9" />
    <path
      d="M21.8 4.1 18.5 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1L18 6.5c.4-.4-.1-.6-.6-.2L6 13.4l-4.9-1.5c-1.1-.3-1.1-1.1.2-1.6L20.5 3c.9-.3 1.6.2 1.3 1.1Z"
      fill="#fff"
      transform="translate(4 4) scale(0.67)"
    />
  </svg>
  <svg
    v-else
    class="channel-brand-icon"
    :style="{ '--channel-icon-size': `${size}px` }"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="10" fill="#0084FF" />
    <path d="M13 14.47l-2.55-2.72-4.98 2.72L11.3 8.6l2.61 2.72 4.92-2.72L13 14.47Z" fill="#fff" />
  </svg>
</template>

<style scoped>
.channel-brand-icon {
  display: block;
  width: var(--channel-icon-size, 16px);
  height: var(--channel-icon-size, 16px);
  flex: 0 0 auto;
}
</style>
