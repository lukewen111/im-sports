<script lang="ts" setup>
import type { CsatReceptionMember, CsatSystemCopy, CsatTargetType } from './csat-data';

import { computed, ref } from 'vue';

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
  receptionMembers?: CsatReceptionMember[];
  showCounter?: boolean;
  submitting?: boolean;
  submitLabel: string;
  systemCopy: CsatSystemCopy;
  targetMemberIds?: string[];
  targetMemberNames?: string[];
  targetType?: CsatTargetType;
  timeText?: string;
  title: string;
}

const props = withDefaults(defineProps<Props>(), {
  error: '',
  feedback: '',
  maxFeedback: 100,
  mode: 'agent',
  readonly: false,
  receptionMembers: () => [],
  showCounter: true,
  submitting: false,
  targetMemberIds: () => [],
  targetMemberNames: () => [],
  timeText: '',
});

const emit = defineEmits<{
  'update:feedback': [value: string];
  'update:rating': [value: number];
  'update:targetMemberIds': [value: string[]];
  'update:targetType': [value: CsatTargetType];
  submit: [];
}>();

const validationError = ref('');
const feedbackCount = computed(() => countGraphemes(props.feedback));
const showTarget = computed(() => !props.readonly && props.rating >= 1 && props.rating <= 3);
const selectedMemberIds = computed(() => props.targetMemberIds ?? []);
const feedbackRequired = computed(() => showTarget.value
  && (props.targetType === 'product' || (props.targetType === 'agent' && props.receptionMembers.length === 0)));
const displayError = computed(() => validationError.value || props.error);
const readonlyTarget = computed(() => {
  if (props.rating >= 4 || !props.targetType) return '';
  if (props.targetType === 'product') return props.systemCopy.productOption;
  const names = props.targetMemberNames?.length
    ? props.targetMemberNames
    : selectedMemberIds.value
      .map((id) => props.receptionMembers.find((member) => member.id === id)?.name || id)
      .filter(Boolean);
  return names.length ? `${props.systemCopy.agentOption}：${names.join('、')}` : props.systemCopy.agentOption;
});

function onRating(value: number) {
  if (props.readonly || props.submitting) return;
  validationError.value = '';
  emit('update:rating', value);
}

function onFeedback(value: string) {
  if (props.readonly || props.submitting) return;
  validationError.value = '';
  emit('update:feedback', props.showCounter ? truncateGraphemes(value, props.maxFeedback) : value);
}

function selectTarget(target: CsatTargetType) {
  if (props.readonly || props.submitting) return;
  validationError.value = '';
  emit('update:targetType', target);
}

function toggleMember(id: string) {
  if (props.readonly || props.submitting) return;
  validationError.value = '';
  const next = selectedMemberIds.value.includes(id)
    ? selectedMemberIds.value.filter((item) => item !== id)
    : [...selectedMemberIds.value, id];
  emit('update:targetMemberIds', next);
}

function submit() {
  if (props.readonly || props.submitting) return;
  if (props.rating < 1) return;
  if (showTarget.value) {
    if (!props.targetType) {
      validationError.value = props.systemCopy.targetRequiredHint;
      return;
    }
    if (props.targetType === 'agent' && props.receptionMembers.length > 0 && selectedMemberIds.value.length === 0) {
      validationError.value = props.systemCopy.memberRequiredHint;
      return;
    }
  }
  if (feedbackRequired.value && !props.feedback.trim()) {
    validationError.value = props.systemCopy.feedbackRequiredHint;
    return;
  }
  validationError.value = '';
  emit('submit');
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
      <p v-if="readonlyTarget" class="csat-readonly-target">
        <span>{{ props.systemCopy.targetLabel }}</span>{{ readonlyTarget }}
      </p>
      <p v-if="props.feedback" class="csat-readonly-feedback">{{ props.feedback }}</p>
      <footer v-if="props.timeText" class="csat-readonly-time">{{ props.timeText }}</footer>
    </template>

    <template v-else>
      <section v-if="showTarget" class="csat-target">
        <div class="csat-field-head">
          <span>{{ props.systemCopy.targetLabel }}</span>
          <em class="is-required" :aria-label="props.systemCopy.feedbackRequiredLabel">*</em>
        </div>
        <div class="csat-target-options" role="radiogroup" :aria-label="props.systemCopy.targetLabel">
          <button
            type="button"
            :class="{ 'is-selected': props.targetType === 'agent' }"
            :aria-pressed="props.targetType === 'agent'"
            :disabled="props.submitting"
            @click="selectTarget('agent')"
          >{{ props.systemCopy.agentOption }}</button>
          <button
            type="button"
            :class="{ 'is-selected': props.targetType === 'product' }"
            :aria-pressed="props.targetType === 'product'"
            :disabled="props.submitting"
            @click="selectTarget('product')"
          >{{ props.systemCopy.productOption }}</button>
        </div>

        <div v-if="props.targetType === 'agent' && props.receptionMembers.length > 0" class="csat-members">
          <span class="csat-members-label">{{ props.systemCopy.memberPlaceholder }}<em class="is-required" :aria-label="props.systemCopy.memberRequiredHint">*</em></span>
          <div class="csat-member-list">
            <button
              v-for="member in props.receptionMembers"
              :key="member.id"
              type="button"
              class="csat-member-chip"
              :class="{ 'is-selected': selectedMemberIds.includes(member.id) }"
              :aria-pressed="selectedMemberIds.includes(member.id)"
              :disabled="props.submitting"
              @click="toggleMember(member.id)"
            >
              <i>{{ member.name.slice(0, 1) }}</i>
              <span>{{ member.name }}</span>
              <b v-if="selectedMemberIds.includes(member.id)">✓</b>
            </button>
          </div>
        </div>
      </section>

      <div class="csat-field-head csat-feedback-head">
        <span class="csat-feedback-title">
          {{ props.systemCopy.feedbackLabel }}
          <em v-if="feedbackRequired" class="is-required" :aria-label="props.systemCopy.feedbackRequiredLabel">*</em>
        </span>
      </div>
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
      <p v-if="displayError" class="csat-error">{{ displayError }}</p>
      <button
        class="csat-submit"
        type="button"
        :disabled="props.rating < 1 || props.submitting"
        @click="submit"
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
  padding: 16px;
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
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}

.csat-stars {
  margin-top: 8px;
}

.csat-stars :deep(.el-rate) {
  height: 28px;
}

.csat-stars :deep(.el-rate__item) {
  display: inline-flex;
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
  margin-right: 0;
}

.csat-stars :deep(.el-rate__icon) {
  margin: 0;
  font-size: 22px;
}

.csat-target {
  margin-top: 24px;
  padding-top: 12px;
  border-top: 1px solid #f0f0f1;
}

.csat-field-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  color: #4e5969;
  font-size: 12px;
  line-height: 18px;
}

.csat-target .csat-field-head {
  justify-content: flex-start;
  gap: 3px;
}

.csat-field-head em {
  color: #86909c;
  font-size: 12px;
  font-style: normal;
  line-height: 18px;
}

.csat-field-head em.is-required {
  color: #f53f3f;
}

.csat-feedback-head {
  margin-top: 12px;
  justify-content: flex-start;
}

.csat-feedback-title {
  display: inline-flex;
  gap: 4px;
  align-items: baseline;
}

.csat-target-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.csat-target-options button {
  height: 32px;
  padding: 0 8px;
  color: #4e5969;
  font-size: 12px;
  font-weight: 500;
  background: #f7f8fa;
  border: 1px solid #e5e6eb;
  border-radius: 8px;
  cursor: pointer;
}

.csat-target-options button:hover:not(:disabled) {
  border-color: #c9cdd4;
}

.csat-target-options button.is-selected {
  color: var(--csat-accent, #1664ff);
  font-weight: 500;
  background: #f0f6ff;
  border-color: var(--csat-accent, #1664ff);
}

.csat-target-options button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.csat-members {
  margin-top: 8px;
}

.csat-members-label {
  display: block;
  margin-bottom: 6px;
  color: #86909c;
  font-size: 12px;
  line-height: 18px;
}

.csat-members-label em {
  margin-left: 3px;
  color: #f53f3f;
  font-style: normal;
}

.csat-member-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 112px;
  overflow-y: auto;
}

.csat-member-chip {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  height: 30px;
  padding: 0 10px 0 4px;
  color: #4e5969;
  font-size: 12px;
  background: #fff;
  border: 1px solid #e5e6eb;
  border-radius: 999px;
  cursor: pointer;
}

.csat-member-chip i {
  display: grid;
  width: 20px;
  height: 20px;
  place-items: center;
  color: #fff;
  font-size: 9px;
  font-style: normal;
  font-weight: 600;
  background: #1664ff;
  border-radius: 50%;
}

.csat-member-chip b {
  color: var(--csat-accent, #1664ff);
  font-size: 11px;
}

.csat-member-chip.is-selected {
  color: var(--csat-accent, #1664ff);
  background: #f0f6ff;
  border-color: var(--csat-accent, #1664ff);
}

.csat-member-chip:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.csat-feedback-input {
  margin-top: 4px;
}

.csat-feedback-input :deep(.el-textarea__inner) {
  min-height: 56px;
  padding: 8px 10px;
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
  height: 36px;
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

.csat-readonly-target {
  margin: 24px 0 0;
  color: #4e5969;
  font-size: 12px;
  line-height: 18px;
}

.csat-readonly-target span {
  margin-right: 8px;
  color: #86909c;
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
