<script lang="ts" setup>
import type { CsatConfig, CsatTargetType } from '#/features/csat/csat-data';

import { computed, reactive, ref } from 'vue';

import { ElButton, ElInput, ElMessage, ElOption, ElSelect, ElSwitch } from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import CsatCard from '#/features/csat/CsatCard.vue';
import {
  countGraphemes,
  CSAT_LANGUAGES,
  CSAT_PRESETS,
  CSAT_SYSTEM_COPY,
  truncateGraphemes,
} from '#/features/csat/csat-data';
import { useCsatStore } from '#/features/csat/csat-store';
import { usePrototypeAccess } from '#/features/team/access-store';

import PageShell from '../page-shell.vue';

const access = usePrototypeAccess();
const store = useCsatStore();
const member = computed(() => access.current);
const canAccess = computed(() => Boolean(access.permissions.settings));

const limits = { hint: 100, submit: 20, title: 100 } as const;
const errors = reactive({ hint: '', submit: '', title: '' });

function snapshot(config: CsatConfig) {
  return {
    enabled: config.enabled,
    hint: config.hint,
    language: config.language,
    submit: config.submit,
    title: config.title,
  };
}

const draft = ref<CsatConfig>({ ...store.config });
const dirty = computed(() => JSON.stringify(snapshot(draft.value)) !== JSON.stringify(snapshot(store.config)));

const previewRating = ref(0);
const previewFeedback = ref('');
const previewSubmitting = ref(false);
const previewSubmitted = ref(false);
const previewTime = ref('');
const previewTargetType = ref<CsatTargetType>();
const previewTargetMemberIds = ref<string[]>([]);
const previewMembers = [
  { id: 'preview-agent-a', kind: 'human' as const, name: '林晓' },
  { id: 'preview-agent-b', kind: 'human' as const, name: '周楠' },
  { id: 'preview-agent-ai', kind: 'ai' as const, name: '小星' },
];

const previewCopy = computed(() => {
  const preset = CSAT_PRESETS[draft.value.language];
  return {
    hint: draft.value.hint.trim() || preset.hint,
    submit: draft.value.submit.trim() || preset.submit,
    title: draft.value.title.trim() || preset.title,
  };
});
const previewSystemCopy = computed(() => CSAT_SYSTEM_COPY[draft.value.language]);
const previewTargetNames = computed(() => previewTargetMemberIds.value
  .map((id) => previewMembers.find((member) => member.id === id)?.name)
  .filter((name): name is string => Boolean(name)));

const titleCount = computed(() => countGraphemes(draft.value.title));
const hintCount = computed(() => countGraphemes(draft.value.hint));
const submitCount = computed(() => countGraphemes(draft.value.submit));

function clearErrors() {
  errors.hint = '';
  errors.submit = '';
  errors.title = '';
}

function updateField(field: 'hint' | 'submit' | 'title', value: string) {
  draft.value[field] = truncateGraphemes(value, limits[field]);
  errors[field] = '';
}

function applyLanguagePreset() {
  const preset = CSAT_PRESETS[draft.value.language];
  draft.value.title = preset.title;
  draft.value.hint = preset.hint;
  draft.value.submit = preset.submit;
  clearErrors();
}

function restoreDefaults() {
  applyLanguagePreset();
  ElMessage.success(`已恢复「${draft.value.language}」预置文案，保存后生效。`);
}

function validate() {
  clearErrors();
  if (!draft.value.enabled) return true;
  if (!draft.value.title.trim()) errors.title = '请输入评价标题';
  if (!draft.value.hint.trim()) errors.hint = '请输入评价内容提示文案';
  if (!draft.value.submit.trim()) errors.submit = '请输入提交按钮文案';
  return !errors.title && !errors.hint && !errors.submit;
}

function resetDraft() {
  draft.value = { ...store.config };
  clearErrors();
}

function saveSettings() {
  if (!validate()) return;
  store.saveConfig({ ...draft.value });
  draft.value = { ...store.config };
  ElMessage.success('已保存');
}

function resetPreview() {
  previewRating.value = 0;
  previewFeedback.value = '';
  previewSubmitting.value = false;
  previewSubmitted.value = false;
  previewTime.value = '';
  previewTargetType.value = undefined;
  previewTargetMemberIds.value = [];
}

function submitPreview() {
  if (previewRating.value < 1 || previewSubmitting.value) return;
  previewSubmitting.value = true;
  window.setTimeout(() => {
    const date = new Date();
    previewTime.value = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    previewSubmitting.value = false;
    previewSubmitted.value = true;
  }, 400);
}
</script>

<template>
  <PageShell :can-access="canAccess" :member-name="member?.name">
    <div class="csat-settings">
      <section class="ui-card csat-switch-card">
        <div class="csat-switch-copy">
          <h2>启用 CSAT</h2>
          <p>启用后，系统将在符合条件的会话中邀请客户评价服务体验，帮助您了解客户满意度并改进服务质量。</p>
        </div>
        <ElSwitch v-model="draft.enabled" aria-label="启用 CSAT" />
      </section>

      <div class="csat-config">
        <section v-if="draft.enabled" class="ui-card csat-copy-card">
          <header class="csat-copy-head">
            <h2 class="ui-card-title">评价文案配置</h2>
            <ElButton class="csat-restore" link @click="restoreDefaults">
              <QIcon name="refresh" :size="16" />
              <span>恢复默认文案</span>
            </ElButton>
          </header>

          <div class="csat-field">
            <label>默认文案语言 <em>*</em></label>
            <div class="csat-field-control">
              <ElSelect
                v-model="draft.language"
                class="csat-language-select"
                aria-label="默认文案语言"
                @change="applyLanguagePreset"
              >
                <ElOption
                  v-for="language in CSAT_LANGUAGES"
                  :key="language"
                  :label="language"
                  :value="language"
                />
              </ElSelect>
              <small class="csat-field-hint">用于初始化统一文案，并作为 Telegram、Messenger 的评价语言。</small>
            </div>
          </div>

          <div class="csat-field">
            <label>评价标题 <em>*</em></label>
            <div class="csat-field-control">
              <ElInput
                :model-value="draft.title"
                placeholder="请输入评价标题"
                @input="updateField('title', $event)"
              />
              <span class="csat-field-counter">{{ titleCount }}/100</span>
              <span v-if="errors.title" class="csat-field-error">{{ errors.title }}</span>
            </div>
          </div>

          <div class="csat-field">
            <label>评价内容提示文案 <em>*</em></label>
            <div class="csat-field-control">
              <ElInput
                :model-value="draft.hint"
                placeholder="请输入评价内容提示文案"
                @input="updateField('hint', $event)"
              />
              <span class="csat-field-counter">{{ hintCount }}/100</span>
              <span v-if="errors.hint" class="csat-field-error">{{ errors.hint }}</span>
            </div>
          </div>

          <div class="csat-field">
            <label>提交按钮文案 <em>*</em></label>
            <div class="csat-field-control">
              <ElInput
                :model-value="draft.submit"
                placeholder="请输入提交按钮文案"
                @input="updateField('submit', $event)"
              />
              <span class="csat-field-counter">{{ submitCount }}/20</span>
              <span v-if="errors.submit" class="csat-field-error">{{ errors.submit }}</span>
            </div>
          </div>
        </section>
      </div>

      <aside v-if="draft.enabled" class="csat-preview-panel">
        <section class="ui-card csat-preview-card">
          <header class="csat-preview-head">
            <h2 class="ui-card-title">评价组件预览</h2>
          </header>

          <div class="csat-preview-stage">
            <CsatCard
              :error="''"
              :feedback="previewFeedback"
              :hint="previewCopy.hint"
              :rating="previewRating"
              :readonly="previewSubmitted"
              :reception-members="previewMembers"
              :submitting="previewSubmitting"
              :submit-label="previewCopy.submit"
              :system-copy="previewSystemCopy"
              :target-member-ids="previewTargetMemberIds"
              :target-member-names="previewTargetNames"
              :target-type="previewTargetType"
              :time-text="previewTime"
              :title="previewSubmitted ? '客户满意度' : previewCopy.title"
              @update:feedback="previewFeedback = $event"
              @update:rating="previewRating = $event"
              @update:target-member-ids="previewTargetMemberIds = $event"
              @update:target-type="previewTargetType = $event"
              @submit="submitPreview"
            />
          </div>

          <footer v-if="previewSubmitted" class="csat-preview-footer">
            <ElButton link @click="resetPreview">重新预览</ElButton>
          </footer>
        </section>
      </aside>

      <footer v-if="dirty" class="card-actions">
        <div class="btn-group">
          <ElButton class="ui-btn-outline" @click="resetDraft">取消</ElButton>
          <ElButton type="primary" @click="saveSettings">保存</ElButton>
        </div>
      </footer>
    </div>
  </PageShell>
</template>

<style scoped>
.csat-settings {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 420px;
  gap: 16px;
  align-items: start;
}

.csat-config {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 12px;
}

.csat-switch-card {
  display: flex;
  box-sizing: border-box;
  width: 100%;
  min-height: 106px;
  grid-column: 1 / -1;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px;
}

.csat-switch-copy h2 {
  margin: 0;
  color: var(--ui-ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
}

.csat-switch-copy p {
  max-width: 560px;
  margin: 6px 0 0;
  color: var(--ui-ink-muted);
  font-size: 12px;
  line-height: 19px;
}

.csat-copy-card {
  padding: 20px;
}

.csat-copy-head {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.csat-restore {
  flex: none;
  height: 28px;
  padding: 0 6px;
  color: var(--ui-accent);
  font-size: 12px;
  border-radius: 8px;
}

.csat-restore :deep(span) {
  display: inline-flex;
  gap: 4px;
  align-items: center;
}

.csat-field {
  display: grid;
  grid-template-columns: 128px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 8px 0;
}

.csat-field > label {
  padding-top: 7px;
  color: var(--ui-ink-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}

.csat-field > label em {
  color: var(--ui-danger);
  font-style: normal;
}

.csat-field-control {
  position: relative;
  min-width: 0;
}

.csat-field-control :deep(.el-input__wrapper) {
  box-sizing: border-box;
  height: 32px;
  min-height: 32px;
  padding: 4px 12px;
  border-radius: 8px;
  box-shadow: 0 0 0 1px var(--ui-control-line) inset;
}

.csat-field-control :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px var(--ui-accent) inset, 0 0 0 3px var(--ui-accent-ring);
}

.csat-field-control :deep(.el-input__inner) {
  font-size: 13px;
}

.csat-language-select {
  width: 220px;
}

.csat-language-select :deep(.el-select__wrapper) {
  box-sizing: border-box;
  height: 32px;
  min-height: 32px;
  padding: 4px 12px;
  font-size: 13px;
  border-radius: 8px;
  box-shadow: 0 0 0 1px var(--ui-control-line) inset;
}

.csat-field-hint {
  display: block;
  margin-top: 6px;
  color: var(--ui-ink-muted);
  font-size: 12px;
  line-height: 18px;
}

.csat-field-counter {
  display: block;
  margin-top: 4px;
  color: var(--ui-ink-muted);
  font-size: 11px;
  line-height: 16px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.csat-field-error {
  display: block;
  margin-top: 2px;
  color: var(--ui-danger);
  font-size: 12px;
  line-height: 18px;
}

.card-actions {
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  justify-content: flex-end;
  padding: 12px 0 0;
  border-top: 1px solid #ececed;
}

.btn-group {
  display: flex;
  gap: 8px;
}

.card-actions :deep(.el-button) {
  height: 32px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 500;
  border-radius: 8px;
}

.csat-preview-panel {
  min-width: 0;
  align-self: start;
}

.csat-preview-card {
  padding: 20px;
}

.csat-preview-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  align-items: baseline;
  justify-content: space-between;
}

.csat-preview-stage {
  margin-top: 12px;
  padding: 16px;
  border-radius: 12px;
  background: #f5f5f5;
}

.csat-preview-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

@media (max-width: 1180px) {
  .csat-settings {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
