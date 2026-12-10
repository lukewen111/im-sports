<script setup lang="ts">
import type { UploadFile } from 'element-plus';

import { computed, reactive, ref } from 'vue';

import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElUpload,
} from 'element-plus';

import QIcon from '#/components/q-icon/QIcon.vue';
import { DEMO_LOGIN_PASSWORD, useDemoServiceStore } from '#/features/service/demo-store';
import { interfaceMessageLocale } from '#/features/service/interface-locale';
import { usePrototypeAccess } from '#/features/team/access-store';

import { resolveProfileIdentity } from './profile-identity';

type SupportedLocale = 'en-US' | 'zh-CN';

const COPY = {
  'zh-CN': {
    avatar: '头像',
    changeAvatar: '更换头像',
    restoreAvatar: '恢复默认头像',
    avatarSaved: '头像修改成功',
    avatarFailed: '头像修改失败，请重试',
    avatarRestored: '已恢复默认头像',
    avatarRestoreFailed: '恢复默认头像失败，请重试',
    avatarTypeError: '头像仅支持 JPG、PNG、WebP，且不超过 2 MB。',
    nickname: '昵称',
    editNickname: '修改昵称',
    nicknameTitle: '修改昵称',
    nicknamePlaceholder: '请输入昵称',
    nicknameRequired: '请输入昵称。',
    nicknameSaved: '昵称修改成功',
    nicknameFailed: '昵称修改失败，请重试',
    cancel: '取消',
    save: '保存',
    password: '登录密码',
    changePassword: '修改密码',
    passwordTitle: '修改密码',
    currentPassword: '当前密码',
    newPassword: '新密码',
    confirmPassword: '确认新密码',
    currentRequired: '请输入当前密码',
    currentWrong: '当前密码错误',
    passwordHint: '至少 8 位，且同时包含字母和数字',
    passwordFormat: '密码至少 8 位，并同时包含字母和数字。',
    passwordSame: '新密码不能与当前密码相同',
    passwordMismatch: '两次输入的密码不一致。',
    passwordSaved: '密码修改成功',
    passwordFailed: '密码修改失败，请重试',
    confirm: '确认',
  },
  'en-US': {
    avatar: 'Avatar',
    changeAvatar: 'Change avatar',
    restoreAvatar: 'Restore default avatar',
    avatarSaved: 'Avatar updated successfully',
    avatarFailed: 'Failed to update the avatar. Please try again.',
    avatarRestored: 'Default avatar restored',
    avatarRestoreFailed: 'Failed to restore the default avatar. Please try again.',
    avatarTypeError: 'Avatar must be JPG, PNG or WebP and no larger than 2 MB.',
    nickname: 'Nickname',
    editNickname: 'Edit nickname',
    nicknameTitle: 'Edit nickname',
    nicknamePlaceholder: 'Enter a nickname',
    nicknameRequired: 'Please enter a nickname.',
    nicknameSaved: 'Nickname updated successfully',
    nicknameFailed: 'Failed to update the nickname. Please try again.',
    cancel: 'Cancel',
    save: 'Save',
    password: 'Login password',
    changePassword: 'Change password',
    passwordTitle: 'Change password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    confirmPassword: 'Confirm new password',
    currentRequired: 'Please enter the current password',
    currentWrong: 'Current password is incorrect',
    passwordHint: 'At least 8 characters, including both letters and digits',
    passwordFormat: 'Password must be at least 8 characters and include both letters and digits.',
    passwordSame: 'The new password cannot be the same as the current password',
    passwordMismatch: 'The two passwords do not match.',
    passwordSaved: 'Password updated successfully',
    passwordFailed: 'Failed to change the password. Please try again.',
    confirm: 'Confirm',
  },
} as const;

const AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const access = usePrototypeAccess();
const store = useDemoServiceStore();

const member = computed(() => access.current);
const locale = computed<SupportedLocale>(() => interfaceMessageLocale(member.value ? store.settingsFor(member.value.id).locale : 'zh-CN'));
const t = computed(() => COPY[locale.value] || COPY['zh-CN']);
const identity = computed(() => resolveProfileIdentity({ avatar: member.value?.avatar, id: member.value?.id, name: member.value?.name }));
const hasCustomAvatar = computed(() => Boolean(member.value?.avatar?.trim()));
const currentPassword = computed(() => (member.value ? store.settingsFor(member.value.id).password || DEMO_LOGIN_PASSWORD : DEMO_LOGIN_PASSWORD));

const nicknameOpen = ref(false);
const nicknameDraft = ref('');
const nicknameSaving = ref(false);
const nicknameCanSave = computed(() => {
  const value = nicknameDraft.value.trim();
  return Boolean(value) && value !== (member.value?.name || '').trim() && !nicknameSaving.value;
});

const passwordOpen = ref(false);
const passwordSaving = ref(false);
const password = reactive({ confirm: '', current: '', next: '' });

function uploadAvatar(uploadFile: UploadFile) {
  const file = uploadFile.raw;
  if (!file || !member.value) return;
  if (!AVATAR_TYPES.has(file.type) || file.size > 2 * 1024 * 1024) {
    ElMessage.error(t.value.avatarTypeError);
    return;
  }
  const memberId = member.value.id;
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    try {
      store.savePersonal(memberId, { avatar: String(reader.result || '') });
      ElMessage.success(t.value.avatarSaved);
    } catch {
      ElMessage.error(t.value.avatarFailed);
    }
  });
  reader.addEventListener('error', () => ElMessage.error(t.value.avatarFailed));
  reader.readAsDataURL(file);
}

function restoreAvatar() {
  if (!member.value || !hasCustomAvatar.value) return;
  try {
    store.savePersonal(member.value.id, { avatar: '' });
    ElMessage.success(t.value.avatarRestored);
  } catch {
    ElMessage.error(t.value.avatarRestoreFailed);
  }
}

function openNickname() {
  nicknameDraft.value = member.value?.name || '';
  nicknameOpen.value = true;
}

function resetNickname() {
  nicknameDraft.value = '';
  nicknameSaving.value = false;
}

async function saveNickname() {
  if (!member.value || nicknameSaving.value) return;
  const value = nicknameDraft.value.trim();
  if (!value) {
    ElMessage.error(t.value.nicknameRequired);
    return;
  }
  if (value === (member.value.name || '').trim()) return;
  const memberId = member.value.id;
  nicknameSaving.value = true;
  try {
    await new Promise((resolve) => window.setTimeout(resolve, 220));
    if (!nicknameOpen.value) return;
    store.savePersonal(memberId, { nickname: value });
    nicknameOpen.value = false;
    ElMessage.success(t.value.nicknameSaved);
  } catch {
    ElMessage.error(t.value.nicknameFailed);
  } finally {
    nicknameSaving.value = false;
  }
}

function openPassword() {
  password.current = '';
  password.next = '';
  password.confirm = '';
  passwordSaving.value = false;
  passwordOpen.value = true;
}

function resetPassword() {
  password.current = '';
  password.next = '';
  password.confirm = '';
  passwordSaving.value = false;
}

async function submitPassword() {
  if (!member.value || passwordSaving.value) return;
  if (!password.current) {
    ElMessage.error(t.value.currentRequired);
    return;
  }
  if (password.current !== currentPassword.value) {
    ElMessage.error(t.value.currentWrong);
    return;
  }
  if (password.next.length < 8 || !/[A-Za-z]/.test(password.next) || !/\d/.test(password.next)) {
    ElMessage.error(t.value.passwordFormat);
    return;
  }
  if (password.next === currentPassword.value) {
    ElMessage.error(t.value.passwordSame);
    return;
  }
  if (password.next !== password.confirm) {
    ElMessage.error(t.value.passwordMismatch);
    return;
  }
  const memberId = member.value.id;
  passwordSaving.value = true;
  try {
    await new Promise((resolve) => window.setTimeout(resolve, 220));
    if (!passwordOpen.value) return;
    store.savePersonal(memberId, { password: password.next });
    passwordOpen.value = false;
    ElMessage.success(t.value.passwordSaved);
  } catch {
    ElMessage.error(t.value.passwordFailed);
  } finally {
    passwordSaving.value = false;
  }
}
</script>

<template>
  <section class="account-card">
    <div class="account-row">
      <span class="row-label">{{ t.avatar }}</span>
      <div class="avatar-cell">
        <span class="account-avatar" :style="{ backgroundColor: identity.avatarColor }">
          <img v-if="identity.avatarUrl" :src="identity.avatarUrl" :alt="t.avatar" />
          <span v-else>{{ identity.initial }}</span>
        </span>
      </div>
      <div class="row-actions">
        <ElUpload :show-file-list="false" :auto-upload="false" accept="image/jpeg,image/png,image/webp" :on-change="uploadAvatar">
          <ElButton class="ui-btn-outline">{{ t.changeAvatar }}</ElButton>
        </ElUpload>
        <ElButton v-if="hasCustomAvatar" text class="restore-btn" @click="restoreAvatar">{{ t.restoreAvatar }}</ElButton>
      </div>
    </div>

    <div class="account-row">
      <span class="row-label">{{ t.nickname }}</span>
      <div class="value-cell">
        <span class="field-value">{{ member?.name || '—' }}</span>
        <ElButton text class="edit-btn" :aria-label="t.editNickname" @click="openNickname">
          <QIcon name="edit" :size="16" />
        </ElButton>
      </div>
      <div class="row-actions"></div>
    </div>

    <div class="account-row">
      <span class="row-label">{{ t.password }}</span>
      <div class="value-cell"></div>
      <div class="row-actions">
        <ElButton class="ui-btn-outline" @click="openPassword">{{ t.changePassword }}</ElButton>
      </div>
    </div>
  </section>

  <ElDialog
    v-model="nicknameOpen"
    :title="t.nicknameTitle"
    width="440px"
    class="ui-dialog account-dialog"
    destroy-on-close
    @closed="resetNickname"
  >
    <ElForm label-position="top" class="dialog-form">
      <ElFormItem :label="t.nickname" required>
        <ElInput
          v-model="nicknameDraft"
          maxlength="32"
          show-word-limit
          :placeholder="t.nicknamePlaceholder"
          @keyup.enter="saveNickname"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <ElButton class="ui-btn-outline" @click="nicknameOpen = false">{{ t.cancel }}</ElButton>
      <ElButton type="primary" :loading="nicknameSaving" :disabled="!nicknameCanSave" @click="saveNickname">{{ t.save }}</ElButton>
    </template>
  </ElDialog>

  <ElDialog
    v-model="passwordOpen"
    :title="t.passwordTitle"
    width="440px"
    class="ui-dialog account-dialog"
    destroy-on-close
    @closed="resetPassword"
  >
    <ElForm label-position="top" class="dialog-form">
      <ElFormItem :label="t.currentPassword" required>
        <ElInput v-model="password.current" type="password" show-password autocomplete="current-password" />
      </ElFormItem>
      <ElFormItem :label="t.newPassword" required>
        <ElInput v-model="password.next" type="password" show-password autocomplete="new-password" />
        <p class="field-hint">{{ t.passwordHint }}</p>
      </ElFormItem>
      <ElFormItem :label="t.confirmPassword" required>
        <ElInput v-model="password.confirm" type="password" show-password autocomplete="new-password" />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <ElButton class="ui-btn-outline" @click="passwordOpen = false">{{ t.cancel }}</ElButton>
      <ElButton type="primary" :loading="passwordSaving" :disabled="passwordSaving" @click="submitPassword">{{ t.confirm }}</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.account-card {
  overflow: hidden;
  background: #fff;
  border: 1px solid #ececed;
  border-radius: 12px;
}

.account-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  gap: 16px;
  align-items: center;
  min-height: 84px;
  padding: 16px 20px;
}

.account-row + .account-row {
  border-top: 1px solid #ececed;
}

.row-label {
  font-size: 14px;
  line-height: 22px;
  color: var(--ui-ink);
}

.avatar-cell,
.value-cell {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.account-avatar {
  display: grid;
  width: 56px;
  height: 56px;
  overflow: hidden;
  font-size: 18px;
  font-weight: 600;
  color: #fff;
  background: var(--ui-ink);
  border-radius: 50%;
  place-items: center;
}

.account-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.field-value {
  overflow: hidden;
  font-size: 14px;
  color: var(--ui-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.row-actions :deep(.el-upload) {
  display: inline-flex;
}

.restore-btn.el-button,
.edit-btn.el-button {
  color: var(--ui-ink-secondary);
}

.restore-btn.el-button:hover,
.edit-btn.el-button:hover {
  color: var(--ui-ink);
  background: var(--ui-surface-muted);
}

.edit-btn.el-button {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 8px;
}

.dialog-form :deep(.el-form-item:last-child) {
  margin-bottom: 0;
}

.field-hint {
  width: 100%;
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ui-ink-muted);
}
</style>
