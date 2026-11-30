<script lang="ts" setup>
import { ref, watch } from 'vue';

import QIcon from '#/components/q-icon/QIcon.vue';

const props = withDefaults(defineProps<{
  name?: string;
  size?: number;
  src?: string;
}>(), { name: '', size: 32, src: '' });

/* 头像为空或加载失败时统一回退到默认图标；地址变化后重置失败态，允许重新加载 */
const failed = ref(false);
watch(() => props.src, () => { failed.value = false; });
</script>

<template>
  <span class="page-avatar" :style="{ height: `${size}px`, width: `${size}px` }" aria-hidden="true">
    <img v-if="src && !failed" :src="src" :alt="name" @error="failed = true" />
    <QIcon v-else name="user" :size="Math.round(size * 0.62)" />
  </span>
</template>

<style scoped>
.page-avatar {
  display: inline-grid;
  flex: 0 0 auto;
  overflow: hidden;
  place-items: center;
  color: var(--ui-ink-muted, #8c8c8e);
  background: var(--ui-canvas, #f0f0f1);
  border-radius: 50%;
}
.page-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
