<script lang="ts" setup>
import type { Channel } from '#/features/channels/channel-data';
import type { MessengerAction } from '#/features/channels/messenger-data';

import { computed, onActivated, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  ElButton, ElDialog, ElDropdown, ElDropdownItem, ElDropdownMenu, ElForm, ElFormItem,
  ElMessage, ElPagination, ElSwitch, ElTable, ElTableColumn,
} from 'element-plus';
import QIcon from '#/components/q-icon/QIcon.vue';
import MessengerPageAvatar from '#/features/channels/MessengerPageAvatar.vue';
import { DEFAULT_TEAM_ID } from '#/features/team/team-constants';

import {
  isMessengerFirstConnection, messengerListStatus, messengerMenuActions, messengerStatusMeta,
} from '#/features/channels/messenger-data';
import { useMessengerStore } from '#/features/channels/messenger-store';
import { useChannelStore } from '#/features/channels/channel-store';

import TeamAvatar from './TeamAvatar.vue';
import ChannelOptionSelect from './ChannelOptionSelect.vue';

const props = defineProps<{
  permissions: { create: boolean; delete: boolean; edit: boolean; toggle: boolean };
}>();

const messenger = useMessengerStore();
const channels = useChannelStore();
const router = useRouter();

const page = ref(1);
const pageSize = ref(20);
const bindIds = ref<string[]>([]);
const bindTeams = ref<Record<string, string>>({});
const teamTarget = ref<Channel>();
const teamValue = ref('');
const teamAiPriority = ref(true);
const disconnectTarget = ref<Channel>();
const deleteTarget = ref<Channel>();
const unbindVisible = ref(false);

const rows = computed(() => messenger.pages);
const paged = computed(() => rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const teamOptions = computed(() => channels.validTeams.map((team) => ({ label: team.name || '未命名', team, value: team.id })));
const bindRows = computed(() => bindIds.value.map((id) => messenger.pageById(id)).filter((item): item is Channel => Boolean(item)));
const unbindCount = computed(() => rows.value.filter((item) => item.messengerFirstConnected || item.connectionStatus === 'connected').length);

function statusOf(item: Channel) {
  return messengerListStatus(item);
}
function actionsOf(item: Channel) {
  return messengerMenuActions(item).filter((action) => {
    if (action === 'delete') return props.permissions.delete;
    return props.permissions.edit;
  });
}
function teamName(item: Channel) {
  return channels.resolveTeam(item.teamId)?.name || '通用团队';
}
function pageName(item?: Channel) {
  return item?.name || '主页';
}

function openLink(item: Channel) {
  const link = item.messengerLink || (item.messengerPageId ? `https://m.me/${item.messengerPageId}` : '');
  if (!link) return ElMessage.warning('该主页暂无可打开的 Messenger 链接');
  window.open(link, '_blank', 'noopener,noreferrer');
}

function openBind(ids: string[]) {
  if (!ids.length) return;
  bindTeams.value = Object.fromEntries(ids.map((id) => [id, messenger.pageById(id)?.teamId || DEFAULT_TEAM_ID]));
  bindIds.value = ids;
}
function confirmBind() {
  const invalid = bindRows.value.some((item) => !channels.validTeams.some((team) => team.id === bindTeams.value[item.id]));
  if (invalid) return ElMessage.warning('所选团队已不存在，请重新选择');
  bindRows.value.forEach((item) => messenger.updateTeam(item.id, bindTeams.value[item.id] || DEFAULT_TEAM_ID));
  bindIds.value = [];
  ElMessage.success('接待团队已保存');
}
function cancelBind() {
  bindIds.value = [];
}

/** 连接与重新授权统一进入模拟 Facebook 授权页 */
function openAuth(mode: 'connect' | 'grant') {
  void router.push({ path: '/facebook-auth', query: { mode } });
}

/** 授权页回跳后：消费一次待绑定主页，弹出绑定接待团队 */
function consumeAuthResult() {
  const ids = messenger.takePendingBind();
  if (ids.length) openBind(ids);
}
onMounted(consumeAuthResult);
onActivated(consumeAuthResult);

function openTeamDialog(item: Channel) {
  teamTarget.value = item;
  teamValue.value = item.teamId || DEFAULT_TEAM_ID;
  teamAiPriority.value = item.aiPriorityReception ?? true;
}
function saveTeam() {
  if (!teamTarget.value) return;
  const result = messenger.updateTeam(teamTarget.value.id, teamValue.value, teamAiPriority.value);
  if (result.error) return ElMessage.error(result.error);
  teamTarget.value = undefined;
  ElMessage.success('渠道配置已更新');
}

/* 启用状态：提交期间禁止重复切换，失败时恢复原状态并提示 */
const togglingIds = ref<string[]>([]);
const deletingId = ref('');

function isToggling(id: string) {
  return togglingIds.value.includes(id);
}

async function toggleEnabled(item: Channel, enabled: boolean) {
  if (isToggling(item.id) || deletingId.value === item.id) return;
  const previous = item.enabled;
  togglingIds.value = [...togglingIds.value, item.id];
  const result = messenger.setEnabled(item.id, enabled);
  if (result.error) {
    item.enabled = previous;
    ElMessage.error('操作失败，请重试');
  } else {
    /* 模拟提交耗时，期间开关保持置灰 */
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  togglingIds.value = togglingIds.value.filter((id) => id !== item.id);
}

function confirmDisconnect() {
  if (!disconnectTarget.value) return;
  const result = messenger.disconnect(disconnectTarget.value.id);
  if (result.error) return ElMessage.error(result.error);
  disconnectTarget.value = undefined;
  ElMessage.success(result.ended ? `主页已断开连接，${result.ended} 个未结束会话已结束` : '主页已断开连接');
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target) return;
  deleteTarget.value = undefined;
  /* 删除处理中：行内开关关闭并置灰，处理完成后移除记录 */
  deletingId.value = target.id;
  await new Promise((resolve) => setTimeout(resolve, 500));
  const result = messenger.deletePage(target.id);
  deletingId.value = '';
  if (result.error) return ElMessage.error(result.error);
  ElMessage.success('渠道已删除，历史聊天记录已保留');
}

function onAction(action: MessengerAction, item: Channel) {
  if (action === 'team') return openTeamDialog(item);
  if (action === 'disconnect') { disconnectTarget.value = item; return; }
  if (action === 'delete') { deleteTarget.value = item; return; }
  if (action === 'reconnect') {
    const result = messenger.reconnect(item.id);
    if (result.error) return ElMessage.error(result.error);
    ElMessage.success('主页已重新连接');
    if (result.firstTime) openBind([item.id]);
  }
}

function confirmUnbind() {
  const { affected } = messenger.unbindAccount();
  unbindVisible.value = false;
  ElMessage.success(affected ? `Facebook 账号已解绑，${affected} 个主页已停止收发消息` : 'Facebook 账号已解绑');
}
</script>

<template>
  <div class="messenger-page">
    <header class="channels-panel-header">
      <h1>Messenger</h1>
      <div v-if="!messenger.account.bound" class="messenger-account-actions">
        <ElButton v-if="permissions.create" type="primary" @click="openAuth('connect')">连接 Facebook 账号</ElButton>
      </div>
      <div v-else class="messenger-account-actions">
        <span class="account-label">已连接账号：</span>
        <MessengerPageAvatar :name="messenger.account.name" :size="28" :src="messenger.account.avatar" />
        <strong class="account-name">{{ messenger.account.name }}</strong>
        <ElButton v-if="permissions.edit" class="ui-btn-outline" @click="openAuth('grant')">管理授权</ElButton>
        <ElDropdown v-if="permissions.edit" trigger="click" placement="bottom-end">
          <ElButton text class="more-button" aria-label="更多账号操作"><QIcon name="more" :size="18" /></ElButton>
          <template #dropdown>
            <ElDropdownMenu>
              <ElDropdownItem @click="unbindVisible = true">解绑账号</ElDropdownItem>
            </ElDropdownMenu>
          </template>
        </ElDropdown>
      </div>
    </header>
    <div class="channel-list-content">
      <div class="ui-table-viewport">
        <ElTable height="100%" :data="paged" class="channel-table" empty-text="暂无渠道">
          <ElTableColumn label="主页名称" min-width="200">
            <template #default="scope">
              <div class="channel-name-cell">
                <MessengerPageAvatar :name="scope.row.name" :size="32" :src="scope.row.messengerAvatar" />
                <strong>{{ scope.row.name }}</strong>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="Page ID" min-width="120">
            <template #default="scope"><span class="page-id">{{ scope.row.messengerPageId }}</span></template>
          </ElTableColumn>
          <ElTableColumn label="连接状态" min-width="100">
            <template #default="scope">
              <span class="ui-tag" :class="messengerStatusMeta[statusOf(scope.row)].tag">
                <i class="ui-tag__dot" :class="messengerStatusMeta[statusOf(scope.row)].dot"></i>{{ messengerStatusMeta[statusOf(scope.row)].label }}
              </span>
            </template>
          </ElTableColumn>
          <ElTableColumn label="接待团队" min-width="150">
            <template #default="scope">
              <span v-if="isMessengerFirstConnection(scope.row)" class="cell-dash">-</span>
              <span v-else class="agent-cell"><TeamAvatar :team="channels.resolveTeam(scope.row.teamId)" />{{ teamName(scope.row) }}</span>
            </template>
          </ElTableColumn>
          <ElTableColumn label="AI 优先接待" min-width="110">
            <template #default="scope">
              <span v-if="isMessengerFirstConnection(scope.row)" class="cell-dash">-</span>
              <span v-else class="ui-tag" :class="scope.row.aiPriorityReception !== false ? 'is-soft is-success' : 'is-neutral'">
                {{ scope.row.aiPriorityReception !== false ? '开启' : '关闭' }}
              </span>
            </template>
          </ElTableColumn>
          <ElTableColumn label="Messenger 链接" min-width="110">
            <template #default="scope"><ElButton class="ui-btn-outline" @click="openLink(scope.row)">打开</ElButton></template>
          </ElTableColumn>
          <ElTableColumn label="启用状态" min-width="90">
            <template #default="scope">
              <span v-if="isMessengerFirstConnection(scope.row)" class="cell-dash">-</span>
              <ElSwitch
                v-else
                :model-value="deletingId === scope.row.id ? false : scope.row.enabled"
                :disabled="!permissions.toggle || statusOf(scope.row) !== 'connected' || isToggling(scope.row.id) || deletingId === scope.row.id"
                :aria-label="`切换 ${scope.row.name} 启用状态`"
                @change="(value) => toggleEnabled(scope.row, Boolean(value))"
              />
            </template>
          </ElTableColumn>
          <ElTableColumn label="操作" min-width="72">
            <template #default="scope">
              <ElDropdown trigger="click">
                <ElButton v-if="actionsOf(scope.row).length" text class="more-button" aria-label="更多操作"><QIcon name="more" :size="18" /></ElButton>
                <template #dropdown>
                  <ElDropdownMenu>
                    <ElDropdownItem v-if="actionsOf(scope.row).includes('reconnect')" @click="onAction('reconnect', scope.row)">重新连接</ElDropdownItem>
                    <ElDropdownItem v-if="actionsOf(scope.row).includes('team')" @click="onAction('team', scope.row)">修改接待团队</ElDropdownItem>
                    <ElDropdownItem v-if="actionsOf(scope.row).includes('disconnect')" @click="onAction('disconnect', scope.row)">断开连接</ElDropdownItem>
                    <ElDropdownItem v-if="actionsOf(scope.row).includes('delete')" divided @click="onAction('delete', scope.row)">删除</ElDropdownItem>
                  </ElDropdownMenu>
                </template>
              </ElDropdown>
            </template>
          </ElTableColumn>
          <template #empty>
            <div class="channel-empty">
              <strong>暂无渠道</strong>
              <span>连接 Facebook 账号后，授权的主页将在这里统一管理。</span>
              <ElButton v-if="permissions.create && !messenger.account.bound" type="primary" @click="openAuth('connect')">连接 Facebook 账号</ElButton>
            </div>
          </template>
        </ElTable>
      </div>
      <div v-if="rows.length" class="table-footer">
        <span>共 {{ rows.length }} 条</span>
        <ElPagination v-model:current-page="page" v-model:page-size="pageSize" :page-sizes="[10, 20, 50]" layout="sizes, prev, pager, next" :total="rows.length" />
      </div>
    </div>

    <ElDialog :model-value="bindIds.length > 0" class="channel-config-dialog bind-dialog" width="560px" title="绑定接待团队" @update:model-value="(value: boolean) => { if (!value) cancelBind() }">
      <div class="bind-list">
        <div v-for="item in bindRows" :key="item.id" class="bind-row">
          <div class="bind-page">
            <MessengerPageAvatar :name="item.name" :size="32" :src="item.messengerAvatar" />
            <div><strong>{{ item.name }}</strong><small>{{ item.messengerPageId }}</small></div>
          </div>
          <ChannelOptionSelect v-model="bindTeams[item.id]" :options="teamOptions" placeholder="选择接待团队" variant="team" />
        </div>
      </div>
      <template #footer>
        <ElButton class="ui-btn-outline" @click="cancelBind">取消</ElButton>
        <ElButton type="primary" @click="confirmBind">确认</ElButton>
      </template>
    </ElDialog>

    <ElDialog :model-value="Boolean(teamTarget)" class="channel-config-dialog" width="480px" title="修改接待团队" @update:model-value="(value: boolean) => { if (!value) teamTarget = undefined }">
      <div class="target-page">
        <MessengerPageAvatar :name="pageName(teamTarget)" :size="32" :src="teamTarget?.messengerAvatar" />
        <div><strong>{{ pageName(teamTarget) }}</strong><small>{{ teamTarget?.messengerPageId }}</small></div>
      </div>
      <ElForm label-position="top">
        <ElFormItem label="接待团队">
          <ChannelOptionSelect v-model="teamValue" :options="teamOptions" placeholder="选择接待团队" variant="team" />
        </ElFormItem>
        <div class="channel-ai-priority-row">
          <div class="channel-ai-priority-copy">
            <strong>AI 成员优先接待</strong>
            <p>开启后客户进线优先由可用 AI 成员接待，关闭后仅由人工接待。</p>
          </div>
          <ElSwitch v-model="teamAiPriority" />
        </div>
      </ElForm>
      <template #footer>
        <ElButton class="ui-btn-outline" @click="teamTarget = undefined">取消</ElButton>
        <ElButton type="primary" @click="saveTeam">保存</ElButton>
      </template>
    </ElDialog>

    <ElDialog :model-value="Boolean(disconnectTarget)" class="channel-delete-dialog" width="480px" title="断开连接" @update:model-value="(value: boolean) => { if (!value) disconnectTarget = undefined }">
      <p class="dialog-copy">断开后，该主页将停止收发消息，未结束会话将结束，渠道配置及历史聊天记录仍会保留。</p>
      <template #footer>
        <ElButton class="ui-btn-outline" @click="disconnectTarget = undefined">取消</ElButton>
        <ElButton type="danger" @click="confirmDisconnect">确认断开</ElButton>
      </template>
    </ElDialog>

    <ElDialog :model-value="Boolean(deleteTarget)" class="channel-delete-dialog" width="480px" title="删除渠道" @update:model-value="(value: boolean) => { if (!value) deleteTarget = undefined }">
      <p class="dialog-copy">删除后，该主页将停止接待，未结束会话将结束，历史聊天记录仍会保留。</p>
      <template #footer>
        <ElButton class="ui-btn-outline" @click="deleteTarget = undefined">取消</ElButton>
        <ElButton type="danger" @click="confirmDelete">确认删除</ElButton>
      </template>
    </ElDialog>

    <ElDialog v-model="unbindVisible" class="channel-delete-dialog" width="480px" title="解绑 Facebook 账号">
      <p class="dialog-copy">解绑后，当前账号关联的 {{ unbindCount }} 个 Messenger 主页将停止收发消息，未结束会话将结束，渠道配置及历史聊天记录仍会保留。</p>
      <template #footer>
        <ElButton class="ui-btn-outline" @click="unbindVisible = false">取消</ElButton>
        <ElButton type="danger" @click="confirmUnbind">确认解绑</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
.messenger-page { display: flex; min-height: 0; flex: 1; flex-direction: column; }
.messenger-account-actions { display: flex; align-items: center; min-width: 0; gap: 8px; }
/* 面板头部对 .el-button 统一给了 132px 最小宽度，图标按钮需要收回自身尺寸 */
.messenger-account-actions :deep(.more-button) { width: 32px; min-width: 32px; height: 32px; padding: 0; }
.account-name { overflow: hidden; max-width: 180px; color: var(--ui-ink, #131317); font-size: 13px; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; }
/* 已连接账号说明：位于头像之前，与账号名同号、次级色 */
.account-label { flex: 0 0 auto; color: var(--ui-ink-secondary, #62626d); font-size: 13px; font-weight: 400; white-space: nowrap; }
.page-id { color: var(--ui-ink-secondary, #62626d); font-family: ui-monospace, 'SF Mono', Consolas, monospace; font-size: 12px; }
.cell-dash { color: var(--ui-ink-muted, #8c8c8e); }
/* 启用开关与团队成员管理保持一致：开启为绿色 */
.messenger-page :deep(.el-switch.is-checked .el-switch__core) { background: #2da44e; border-color: #2da44e; }
.bind-list { display: grid; gap: 12px; }
.bind-row { display: grid; grid-template-columns: minmax(0, 1fr) 220px; align-items: center; gap: 12px; }
.bind-page, .target-page { display: flex; align-items: center; gap: 10px; min-width: 0; }
.bind-page > div, .target-page > div { display: grid; min-width: 0; gap: 2px; }
.bind-page strong, .target-page strong { overflow: hidden; color: var(--ui-ink, #131317); font-size: 13px; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; }
.bind-page small, .target-page small { color: var(--ui-ink-muted, #8c8c8e); font-size: 12px; }
.target-page { padding: 12px 14px; background: var(--ui-canvas, #f5f5f5); border-radius: 10px; }
@media (max-width: 960px) {
  .bind-row { grid-template-columns: minmax(0, 1fr); }
}
</style>
