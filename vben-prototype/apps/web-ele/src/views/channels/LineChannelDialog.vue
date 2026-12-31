<script lang="ts" setup>
import type { Channel } from '#/features/channels/channel-data';
import type { Team } from '#/features/channels/channel-data';

import { computed, reactive, ref, toRaw, watch } from 'vue';

import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElSwitch,
} from 'element-plus';
import { QiCopy } from 'qingicon-vue';

import { buildLineWebhookUrl, countVisibleCharacters, createChannelDraft } from '#/features/channels/channel-data';
import { useChannelStore } from '#/features/channels/channel-store';
import {
  isValidLineChannelId,
  isValidLineSecret,
  LINE_DUPLICATE_MESSAGE,
  maskLineSecret,
} from '#/features/channels/line-data';
import { DEFAULT_TEAM_ID } from '#/features/team/team-constants';

import ChannelGlyph from './ChannelGlyph.vue';
import ChannelOptionSelect from './ChannelOptionSelect.vue';

const props = defineProps<{
  channel?: Channel;
  modelValue: boolean;
  teams: Team[];
}>();

const emit = defineEmits<{
  'created': [channel: Channel];
  'saved': [channel: Channel];
  'update:modelValue': [value: boolean];
}>();

const store = useChannelStore();
const form = reactive({ aiPriorityReception: true, channelId: '', name: '', secret: '', teamId: DEFAULT_TEAM_ID });
const secretEditing = ref(true);
const error = ref('');
const submitting = ref(false);
const baseline = ref('');

const isEdit = computed(() => Boolean(props.channel));
const teamOptions = computed(() => props.teams.map((team) => ({ label: team.name || '未命名', team, value: team.id })));
const webhookUrl = computed(() => {
  const channelId = props.channel?.lineChannelId || form.channelId.trim();
  if (channelId) return buildLineWebhookUrl(channelId);
  return props.channel?.lineWebhookUrl || '';
});
const maskedSecret = computed(() => props.channel?.lineChannelSecretMasked || maskLineSecret(props.channel?.lineChannelSecret));

function snapshot() {
  return JSON.stringify({ ...form, secretEditing: secretEditing.value });
}

function hydrate() {
  const channel = props.channel;
  error.value = '';
  submitting.value = false;
  secretEditing.value = !channel;
  Object.assign(form, {
    aiPriorityReception: channel?.aiPriorityReception ?? true,
    channelId: channel?.lineChannelId || '',
    name: channel?.name || '',
    secret: '',
    teamId: channel?.teamId || DEFAULT_TEAM_ID,
  });
  baseline.value = snapshot();
}

watch(() => props.modelValue, (visible) => {
  if (visible) hydrate();
});
watch(() => props.channel, () => {
  if (props.modelValue) hydrate();
});

async function beforeClose(done: () => void) {
  if (snapshot() !== baseline.value) {
    try {
      await ElMessageBox.confirm('关闭后未保存的内容将丢失。', '放弃未保存的内容？', {
        cancelButtonText: '继续编辑',
        confirmButtonText: '放弃内容',
      });
    } catch {
      return;
    }
  }
  done();
}

function requestClose() {
  void beforeClose(() => emit('update:modelValue', false));
}

async function copyWebhook() {
  if (!webhookUrl.value) return;
  try {
    await navigator.clipboard.writeText(webhookUrl.value);
    ElMessage.success('Webhook URL 已复制');
  } catch {
    ElMessage.error('复制失败，请重试');
  }
}

async function submit() {
  if (submitting.value) return;
  error.value = '';
  const name = form.name.trim();
  if (!name) { error.value = '请输入渠道名称'; return; }
  if (countVisibleCharacters(name) > 50) { error.value = '渠道名称不能超过 50 个字符'; return; }
  if (store.channels.some((item) => item.id !== props.channel?.id && item.name.trim().toLowerCase() === name.toLowerCase())) {
    error.value = '渠道名称已存在，请重新输入';
    return;
  }
  if (!form.teamId || !props.teams.some((team) => team.id === form.teamId)) {
    error.value = '请选择有效接待团队';
    return;
  }
  const channelId = form.channelId.trim();
  if (!isEdit.value) {
    if (!isValidLineChannelId(channelId)) { error.value = '请输入有效的 10 位 Channel ID'; return; }
    if (store.lineDuplicate(channelId)) { error.value = LINE_DUPLICATE_MESSAGE; return; }
  }
  if ((!isEdit.value || secretEditing.value) && !isValidLineSecret(form.secret)) {
    error.value = '请输入有效的 Channel Secret';
    return;
  }

  submitting.value = true;
  try {
    await new Promise((resolve) => window.setTimeout(resolve, 260));
    if (isEdit.value && props.channel) {
      const current = store.channels.find((item) => item.id === props.channel?.id);
      if (!current) { error.value = '渠道不存在'; return; }
      const value: Channel = { ...toRaw(current), aiPriorityReception: form.aiPriorityReception, name, teamId: form.teamId };
      if (current.lineChannelId) value.lineWebhookUrl = buildLineWebhookUrl(current.lineChannelId);
      if (secretEditing.value) {
        const secret = form.secret.trim();
        value.lineChannelSecret = secret;
        value.lineChannelSecretMasked = maskLineSecret(secret);
      }
      const saved = store.save(value);
      emit('saved', saved);
      if (secretEditing.value) {
        const detection = store.detectLine(saved.id);
        if (detection.kind === 'success') ElMessage.success('渠道已保存，连接检测通过');
        else ElMessage.warning(`渠道已保存，但连接检测失败：${detection.reason}`);
      } else {
        ElMessage.success('渠道已保存');
      }
    } else {
      const draft = createChannelDraft('line');
      const value: Channel = {
        ...draft,
        aiPriorityReception: form.aiPriorityReception,
        lineChannelId: channelId,
        lineChannelSecret: form.secret.trim(),
        lineChannelSecretMasked: maskLineSecret(form.secret),
        lineConnectionStatus: 'pending',
        lineWebhookUrl: buildLineWebhookUrl(channelId),
        name,
        teamId: form.teamId,
      };
      const saved = store.save(value);
      emit('saved', saved);
      emit('created', saved);
    }
    emit('update:modelValue', false);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <ElDialog
    :model-value="modelValue"
    class="channel-config-dialog line-config-dialog"
    width="560px"
    :before-close="beforeClose"
    destroy-on-close
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
  >
    <template #header>
      <div class="dialog-title">
        <ChannelGlyph type="line" />
        <span>{{ isEdit ? '编辑 LINE' : '接入 LINE' }}</span>
      </div>
    </template>

    <ElForm label-position="top">
      <ElFormItem label="渠道名称">
        <ElInput v-model="form.name" maxlength="50" show-word-limit placeholder="例如：LINE 官方客服" />
      </ElFormItem>

      <ElFormItem label="Channel ID">
        <ElInput
          v-model="form.channelId"
          :disabled="isEdit"
          placeholder="请输入 LINE Developers 中的 10 位 Channel ID"
        />
        <small v-if="isEdit" class="line-field-tip">Channel ID 创建后不可修改；如需换绑请重新创建渠道。</small>
      </ElFormItem>

      <ElFormItem label="Channel Secret">
        <div v-if="isEdit && !secretEditing" class="line-secret-row">
          <ElInput :model-value="maskedSecret" readonly />
          <ElButton link class="line-inline-button" @click="secretEditing = true">重新输入</ElButton>
        </div>
        <ElInput
          v-else
          v-model="form.secret"
          type="password"
          show-password
          :placeholder="isEdit ? '请输入完整的新 Channel Secret' : '请输入 Channel Secret'"
        />
        <small class="line-field-tip">已保存凭证默认脱敏；更新时需重新输入完整新凭证。</small>
      </ElFormItem>

      <ElFormItem v-if="isEdit" label="Webhook URL">
        <div class="line-webhook-row">
          <ElInput :model-value="webhookUrl" readonly />
          <button
            type="button"
            class="line-copy-button"
            aria-label="复制"
            title="复制"
            @click="copyWebhook"
          >
            <QiCopy :size="13" />
          </button>
        </div>
        <small class="line-field-tip">请将该地址配置到 LINE Developers，并开启 Use webhook。</small>
      </ElFormItem>

      <ElFormItem label="接待团队">
        <ChannelOptionSelect v-model="form.teamId" :options="teamOptions" placeholder="选择接待团队" variant="team" />
      </ElFormItem>

      <div class="channel-ai-priority-row">
        <div class="channel-ai-priority-copy">
          <strong>AI 成员优先接待</strong>
          <p>开启后客户进线优先由可用 AI 成员接待，关闭后仅由人工接待。</p>
        </div>
        <ElSwitch v-model="form.aiPriorityReception" />
      </div>

      <p v-if="error" class="line-error">{{ error }}</p>
    </ElForm>

    <template #footer>
      <ElButton class="ui-btn-outline" @click="requestClose">取消</ElButton>
      <ElButton type="primary" :loading="submitting" @click="submit">{{ isEdit ? '保存' : '添加新连接' }}</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.line-field-tip {
  display: block;
  margin-top: 6px;
  color: var(--ui-ink-muted);
  font-size: 12px;
  line-height: 1.5;
}
.line-secret-row,
.line-webhook-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
}
.line-secret-row :deep(.el-input),
.line-webhook-row :deep(.el-input) {
  min-width: 0;
  flex: 1;
}
.line-inline-button {
  flex: 0 0 auto;
  padding: 0;
  color: var(--ui-ink-secondary);
}
.line-inline-button:hover {
  color: var(--ui-ink);
}
.line-copy-button {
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
.line-copy-button:hover {
  color: #1664ff;
  background: #f2f3f5;
}
.line-error {
  margin: 0 0 8px;
  color: var(--ui-danger);
  font-size: 13px;
  line-height: 1.5;
}
</style>
