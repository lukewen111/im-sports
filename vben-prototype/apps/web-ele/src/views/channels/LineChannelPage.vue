<script lang="ts" setup>
import type { Channel } from '#/features/channels/channel-data';

import { computed, ref } from 'vue';

import {
  ElButton,
  ElDialog,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElPagination,
  ElSwitch,
  ElTable,
  ElTableColumn,
} from 'element-plus';
import QIcon from '#/components/q-icon/QIcon.vue';
import { useChannelStore } from '#/features/channels/channel-store';
import { lineStatusMeta, lineStatusOf } from '#/features/channels/line-data';
import { useDemoServiceStore } from '#/features/service/demo-store';
import { formatChatTime } from '#/utils/chat-time';

import ChannelGlyph from './ChannelGlyph.vue';
import LineChannelDialog from './LineChannelDialog.vue';
import LineWebhookDialog from './LineWebhookDialog.vue';
import TeamAvatar from './TeamAvatar.vue';

const props = defineProps<{
  permissions: { create: boolean; delete: boolean; edit: boolean; toggle: boolean };
}>();

const store = useChannelStore();
const service = useDemoServiceStore();

const query = ref('');
const page = ref(1);
const pageSize = ref(20);
const dialogVisible = ref(false);
const editingChannel = ref<Channel>();
const webhookVisible = ref(false);
const webhookChannelId = ref('');
const detectingId = ref('');
const deleteTarget = ref<Channel>();
const deleteName = ref('');
const dropdownRefs = new Map<string, { handleClose?: () => void }>();

const rows = computed(() => store.channels
  .filter((channel) => channel.type === 'line')
  .toSorted((left, right) => +new Date(right.createdAt) - +new Date(left.createdAt)));
const filtered = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  return keyword ? rows.value.filter((channel) => channel.name.toLowerCase().includes(keyword)) : rows.value;
});
const paged = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const webhookChannel = computed(() => store.channels.find((channel) => channel.id === webhookChannelId.value));

function statusMeta(channel: Channel) {
  return lineStatusMeta[lineStatusOf(channel)];
}
function statusTitle(channel: Channel) {
  return lineStatusOf(channel) === 'connected' ? '最近一次连接检测通过' : channel.lineDetectReason || '';
}
function teamName(channel: Channel) {
  return store.resolveTeam(channel.teamId)?.name || '通用团队';
}
function setDropdownRef(element: unknown, id: string) {
  if (element) dropdownRefs.set(id, element as { handleClose?: () => void });
  else dropdownRefs.delete(id);
}
function closeDropdown(id: string) {
  dropdownRefs.get(id)?.handleClose?.();
}

function openCreate() {
  if (!props.permissions.create) { ElMessage.warning('当前角色无新增渠道权限'); return; }
  editingChannel.value = undefined;
  dialogVisible.value = true;
}
function openEdit(channel: Channel) {
  if (!props.permissions.edit) { ElMessage.warning('当前角色无编辑渠道权限'); return; }
  editingChannel.value = channel;
  dialogVisible.value = true;
}

/** 创建成功后展示 Webhook，并自动执行一次连接检测（结果体现在列表连接状态） */
async function openWebhook(channel: Channel) {
  webhookChannelId.value = channel.id;
  webhookVisible.value = true;
  await new Promise((resolve) => window.setTimeout(resolve, 620));
  if (store.channels.some((item) => item.id === channel.id)) store.detectLine(channel.id);
}

async function detect(channel: Channel) {
  if (!props.permissions.edit) { ElMessage.warning('当前角色无检测渠道权限'); return; }
  if (detectingId.value) return;
  detectingId.value = channel.id;
  try {
    await new Promise((resolve) => window.setTimeout(resolve, 620));
    const result = store.detectLine(channel.id);
    if (result.kind === 'success') ElMessage.success('连接检测通过');
    else if (result.kind === 'timeout') ElMessage.error(result.reason || '检测失败，请稍后重试');
    else ElMessage.error(`连接检测失败：${result.reason || '请检查 LINE 侧配置'}`);
  } finally {
    detectingId.value = '';
    closeDropdown(channel.id);
  }
}

async function toggle(channel: Channel, enabled: boolean) {
  if (!props.permissions.toggle) { ElMessage.warning('当前角色无启停渠道权限'); return; }
  if (!enabled) {
    try {
      await ElMessageBox.confirm('停用后将立即停止接收新的客户消息，已有历史会话仍会保留。', `停用渠道「${channel.name}」？`, {
        cancelButtonText: '取消',
        confirmButtonText: '确认停用',
      });
    } catch {
      return;
    }
  }
  const result = store.toggle(channel.id, enabled);
  if (result.error) ElMessage.warning(result.error);
  else ElMessage.success(enabled ? '渠道已启用' : '渠道已停用');
}

function requestDelete(channel: Channel) {
  if (!props.permissions.delete) { ElMessage.warning('当前角色无删除渠道权限'); return; }
  if (channel.enabled) { ElMessage.warning('请先停用渠道，再执行删除'); return; }
  deleteTarget.value = channel;
  deleteName.value = '';
}
function confirmDelete() {
  if (!deleteTarget.value || deleteName.value !== deleteTarget.value.name) return;
  const target = deleteTarget.value;
  const endedCount = service.endSessionsByChannel(target.id, '渠道已删除');
  store.remove(target.id);
  deleteTarget.value = undefined;
  ElMessage.success(endedCount
    ? `渠道已删除，${endedCount} 个未结束会话已结束归档，历史数据已保留`
    : '渠道已删除，历史会话数据已保留');
}

function onAction(command: string, channel: Channel) {
  closeDropdown(channel.id);
  if (command === 'edit') openEdit(channel);
  if (command === 'delete') requestDelete(channel);
}

defineExpose({ openCreate });
</script>

<template>
  <div class="line-page">
    <header class="channels-panel-header">
      <h1>LINE</h1>
      <ElButton v-if="permissions.create" type="primary" @click="openCreate">
        <QIcon name="plus" :size="16" />添加新连接
      </ElButton>
    </header>

    <div class="channel-list-content">
      <ElInput v-model="query" class="channel-search" clearable placeholder="搜索渠道名称" @input="page = 1">
        <template #prefix><QIcon class="search-icon" name="search" :size="16" /></template>
      </ElInput>

      <div class="ui-table-viewport">
        <ElTable height="100%" :data="paged" class="channel-table" empty-text="暂无渠道">
          <ElTableColumn label="渠道名称" min-width="300" class-name="channel-name-column">
            <template #default="scope">
              <div class="channel-name-cell">
                <ChannelGlyph :type="scope.row.type" />
                <span>
                  <button type="button" class="channel-title-button" @click="openEdit(scope.row)">
                    <strong>{{ scope.row.name }}</strong>
                  </button>
                </span>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="接待团队" min-width="180">
            <template #default="scope">
              <span class="agent-cell"><TeamAvatar :team="store.resolveTeam(scope.row.teamId)" />{{ teamName(scope.row) }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn label="AI 优先接待" width="110">
            <template #default="scope">
              <span class="ui-tag" :class="scope.row.aiPriorityReception !== false ? 'is-soft is-success' : 'is-neutral'">
                {{ scope.row.aiPriorityReception !== false ? '开启' : '关闭' }}
              </span>
            </template>
          </ElTableColumn>
          <ElTableColumn label="创建时间" width="180">
            <template #default="scope">{{ formatChatTime(scope.row.createdAt) }}</template>
          </ElTableColumn>
          <ElTableColumn label="连接状态" width="120">
            <template #default="scope">
              <span class="ui-tag" :class="statusMeta(scope.row).tag" :title="statusTitle(scope.row)">
                <i class="ui-tag__dot" :class="statusMeta(scope.row).dot"></i>{{ statusMeta(scope.row).label }}
              </span>
            </template>
          </ElTableColumn>
          <ElTableColumn label="启用状态" width="110">
            <template #default="scope">
              <ElSwitch
                :model-value="scope.row.enabled"
                :disabled="!permissions.toggle"
                :aria-label="`切换 ${scope.row.name} 启用状态`"
                @change="(value) => toggle(scope.row, Boolean(value))"
              />
            </template>
          </ElTableColumn>
          <ElTableColumn label="操作" width="96">
            <template #default="scope">
              <div class="line-row-actions">
                <ElDropdown
                  v-if="permissions.edit || permissions.delete"
                  :hide-on-click="false"
                  :ref="(element) => setDropdownRef(element, scope.row.id)"
                  trigger="click"
                >
                  <ElButton
                    text
                    class="more-button"
                    :loading="detectingId === scope.row.id"
                    aria-label="更多操作"
                  >
                    <QIcon v-if="detectingId !== scope.row.id" name="more" :size="18" />
                  </ElButton>
                  <template #dropdown>
                    <ElDropdownMenu>
                      <ElDropdownItem
                        v-if="permissions.edit"
                        :disabled="detectingId === scope.row.id"
                        @click="detect(scope.row)"
                      >
                        <span class="line-detect-menu-item">
                          <span v-if="detectingId === scope.row.id" class="line-detect-spinner" aria-hidden="true"></span>
                          {{ detectingId === scope.row.id ? '检测中…' : '检测连接' }}
                        </span>
                      </ElDropdownItem>
                      <ElDropdownItem v-if="permissions.edit" @click="onAction('edit', scope.row)">编辑</ElDropdownItem>
                      <ElDropdownItem v-if="permissions.delete" divided @click="onAction('delete', scope.row)">删除</ElDropdownItem>
                    </ElDropdownMenu>
                  </template>
                </ElDropdown>
              </div>
            </template>
          </ElTableColumn>
          <template #empty>
            <div class="channel-empty">
              <strong>{{ query ? '未找到匹配的渠道' : '暂无渠道' }}</strong>
              <span>{{ query ? '请修改或清空搜索条件。' : '创建第一个 LINE 渠道连接后，将在这里统一管理。' }}</span>
              <ElButton v-if="query" class="ui-btn-outline" @click="query = ''">清空搜索</ElButton>
              <ElButton v-else-if="permissions.create" type="primary" @click="openCreate">添加新连接</ElButton>
            </div>
          </template>
        </ElTable>
      </div>

      <div v-if="filtered.length" class="table-footer">
        <span>共 {{ filtered.length }} 条</span>
        <ElPagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50]"
          layout="sizes, prev, pager, next"
          :total="filtered.length"
        />
      </div>
    </div>

    <LineChannelDialog v-model="dialogVisible" :channel="editingChannel" :teams="store.validTeams" @created="openWebhook" />

    <LineWebhookDialog v-model="webhookVisible" :channel="webhookChannel" />

    <ElDialog
      :model-value="Boolean(deleteTarget)"
      class="channel-delete-dialog"
      title="删除 LINE 渠道？"
      width="480px"
      @update:model-value="(value: boolean) => { if (!value) deleteTarget = undefined }"
    >
      <p class="dialog-copy">
        确定删除该 LINE 渠道吗？删除后，该渠道将无法继续收发消息，所有未结束的会话将自动结束，历史会话及聊天记录将保留。此操作不可撤销。
      </p>
      <label class="delete-label">渠道名称<ElInput v-model="deleteName" :placeholder="deleteTarget?.name" /></label>
      <template #footer>
        <ElButton class="ui-btn-outline" @click="deleteTarget = undefined">取消</ElButton>
        <ElButton type="danger" :disabled="deleteName !== deleteTarget?.name" @click="confirmDelete">确认删除</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
.line-page {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.line-page .channel-search {
  width: 280px;
}
.line-row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
}
.line-detect-menu-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.line-detect-spinner {
  width: 12px;
  height: 12px;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: line-detect-spin 0.7s linear infinite;
}
@keyframes line-detect-spin {
  to { transform: rotate(360deg); }
}
.line-page :deep(.el-switch.is-checked .el-switch__core) {
  border-color: var(--ui-switch-on);
  background: var(--ui-switch-on);
}
</style>
