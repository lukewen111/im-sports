<script lang="ts" setup>
import { computed } from 'vue';

import { ElInput, ElRate } from 'element-plus';

import { countGraphemes, truncateGraphemes } from './csat-data';

interface Props {
  error?: string;
  feedback?: string;
  hint: string;
  maxFeedback?: number;
  mode?: 'agent' | 'client';
  rating: number;
  readonly?: boolean;
  showCounter?: boolean;
  submitting?: boolean;
  submitLabel: string;
  timeText?: string;
  title: string;
}

const props = withDefaults(defineProps<Props>(), {
  error: '',
  feedback: '',
  maxFeedback: 100,
  mode: 'agent',
  readonly: false,
  showCounter: true,
  submitting: false,
  timeText: '',
});

const emit = defineEmits<{
  'update:feedback': [value: string];
  'update:rating': [value: number];
  submit: [];
}>();

const feedbackCount = computed(() => countGraphemes(props.feedback));

function onRating(value: number) {
  if (props.readonly || props.submitting) return;
  emit('update:rating', value);
}

function onFeedback(value: string) {
  if (props.readonly || props.submitting) return;
  emit('update:feedback', props.showCounter ? truncateGraphemes(value, props.maxFeedback) : value);
}
</script>

<template>
  <article class="csat-card" :class="[`is-${props.mode}`, { 'is-readonly': props.readonly }]">
    <header class="csat-card-head">
      <span class="csat-card-title">{{ props.title }}</span>
    </header>

    <div class="csat-stars">
      <ElRate
        :disabled="props.readonly || props.submitting"
        :model-value="props.rating"
        :size="props.mode === 'client' ? 'large' : 'default'"
        color="#ffb400"
        disabled-void-color="#e5e6eb"
        :void-color="'#e5e6eb'"
        @update:model-value="onRating"
      />
    </div>

    <template v-if="props.readonly">
      <p v-if="props.feedback" class="csat-readonly-feedback">{{ props.feedback }}</p>
      <footer v-if="props.timeText" class="csat-readonly-time">{{ props.timeText }}</footer>
    </template>

    <template v-else>
      <ElInput
        class="csat-feedback-input"
        :disabled="props.submitting"
        :model-value="props.feedback"
        :placeholder="props.hint"
        :rows="2"
        resize="none"
        type="textarea"
        @input="onFeedback"
      />
      <div v-if="props.showCounter" class="csat-counter" :class="{ 'is-limit': feedbackCount >= props.maxFeedback }">
        {{ feedbackCount }}/{{ props.maxFeedback }}
      </div>
      <p v-if="props.error" class="csat-error">{{ props.error }}</p>
      <button
        class="csat-submit"
        type="button"
        :disabled="props.rating < 1 || props.submitting"
        @click="emit('submit')"
      >
        <span v-if="props.submitting" class="csat-spinner" aria-hidden="true"></span>
        {{ props.submitting ? '提交中…' : props.submitLabel }}
      </button>
    </template>
  </article>
</template>

<style scoped>
.csat-card {
  box-sizing: border-box;
  width: 100%;
  padding: 14px;
  color: #1d2129;
  background: #fff;
  border: 1px solid #e5e6eb;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgb(29 33 41 / 6%);
}

.csat-card-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.csat-card-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
}

.csat-stars {
  margin-top: 8px;
}

.csat-stars :deep(.el-rate) {
  height: 24px;
}

.csat-stars :deep(.el-rate__item) {
  margin-right: 2px;
}

.csat-feedback-input {
  margin-top: 8px;
}

.csat-feedback-input :deep(.el-textarea__inner) {
  padding: 7px 10px;
  font-size: 13px;
  line-height: 20px;
  border-radius: 8px;
  box-shadow: 0 0 0 1px #e5e6eb inset;
  resize: none;
}

.csat-feedback-input :deep(.el-textarea__inner:focus) {
  box-shadow: 0 0 0 1px var(--csat-accent, #1664ff) inset;
}

.csat-counter {
  margin-top: 4px;
  color: #86909c;
  font-size: 11px;
  line-height: 16px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.csat-counter.is-limit {
  color: #f53f3f;
}

.csat-error {
  margin: 6px 0 0;
  color: #f53f3f;
  font-size: 12px;
  line-height: 18px;
}

.csat-submit {
  display: flex;
  width: 100%;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 10px;
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  background: var(--csat-accent, #1664ff);
  border: 0;
  border-radius: 8px;
  cursor: pointer;
}

.csat-submit:hover:not(:disabled) {
  opacity: 0.9;
}

.csat-submit:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.csat-spinner {
  width: 12px;
  height: 12px;
  border: 2px solid rgb(255 255 255 / 45%);
  border-top-color: #fff;
  border-radius: 50%;
  animation: csat-spin 0.8s linear infinite;
}

.csat-readonly-feedback {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 20px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.csat-readonly-time {
  margin-top: 8px;
  color: #86909c;
  font-size: 11px;
  line-height: 16px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.csat-card.is-readonly {
  box-shadow: none;
}

@keyframes csat-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
