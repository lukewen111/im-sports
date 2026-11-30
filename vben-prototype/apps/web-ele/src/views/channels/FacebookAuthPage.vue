<script lang="ts" setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { ElButton, ElCheckbox, ElMessage } from 'element-plus';
import MessengerPageAvatar from '#/features/channels/MessengerPageAvatar.vue';
import { useMessengerStore } from '#/features/channels/messenger-store';

const route = useRoute();
const router = useRouter();
const messenger = useMessengerStore();

const mode = computed<'connect' | 'grant'>(() => (route.query.mode === 'grant' ? 'grant' : 'connect'));
const pages = computed(() => messenger.authorizationPages);
/* 已添加的主页默认勾选且不可取消；新主页默认勾选前两个，方便直接演示「回跳后主页变多」 */
const selected = ref<string[]>((() => {
  const list = messenger.authorizationPages;
  const added = list.filter((page) => page.added).map((page) => page.id);
  const fresh = list.filter((page) => !page.added).slice(0, 2).map((page) => page.id);
  return [...added, ...fresh];
})());

function toggle(id: string, checked: boolean) {
  selected.value = checked ? [...selected.value, id] : selected.value.filter((item) => item !== id);
}

function cancel() {
  void router.push('/channels?type=messenger');
}

function confirm() {
  if (!selected.value.length) return;
  messenger.authorize(selected.value);
  ElMessage.success(mode.value === 'connect' ? 'Facebook 账号已连接' : 'Facebook 授权已更新');
  void router.push('/channels?type=messenger');
}
</script>

<template>
  <div class="fb-auth-host">
    <Teleport to="body">
      <div class="fb-auth">
      <header class="fb-auth-brand">
      <svg class="fb-logo" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="18" fill="#1877f2" />
        <path d="M24.2 18.2h-4.1v12.1h-5V18.2h-3.1v-4.3h3.1v-2.8c0-3.1 1.8-4.9 4.7-4.9 1.3 0 2.7.1 3.1.2v3.9h-2.2c-1.4 0-1.7.7-1.7 1.7v1.9h3.8l-.6 4.3Z" fill="#fff" />
      </svg>
      <span>facebook</span>
    </header>

    <main class="fb-auth-card">
      <h1 class="fb-auth-title">{{ mode === 'grant' ? '管理 Facebook 授权' : '连接 Facebook 账号' }}</h1>
      <p class="fb-auth-sub">
        {{ mode === 'grant' ? '重新选择要接入 ChatScale 的主页，已添加的主页不会重复创建。' : '登录 Facebook 并选择要接入 ChatScale 的主页。' }}
      </p>

      <section class="fb-account">
        <MessengerPageAvatar :name="messenger.account.name" :size="40" :src="messenger.account.avatar" />
        <div>
          <strong>{{ messenger.account.name }}</strong>
          <span>已登录的 Facebook 账号</span>
        </div>
      </section>

      <section class="fb-section">
        <h2>ChatScale 将获得以下权限</h2>
        <ul class="fb-permissions">
          <li><i>✓</i>查看你的公开主页资料</li>
          <li><i>✓</i>读取你管理的主页列表及主页信息</li>
          <li><i>✓</i>以你的名义接收并回复主页私信</li>
        </ul>
      </section>

      <section class="fb-section">
        <div class="fb-section-head">
          <h2>选择要授权的主页</h2>
          <span>已选 {{ selected.length }} 个</span>
        </div>
        <p class="fb-hint">已添加的主页会恢复连接，不会重复创建。</p>
        <div class="fb-pages">
          <div v-for="page in pages" :key="page.id" class="fb-page" :class="{ 'is-added': page.added }">
            <MessengerPageAvatar :name="page.name" :size="32" :src="page.avatar" />
            <div class="fb-page-info">
              <strong>{{ page.name }}</strong>
              <span>Page ID {{ page.pageId }}</span>
            </div>
            <span v-if="page.added" class="fb-page-tag">已添加</span>
            <ElCheckbox
              :model-value="selected.includes(page.id)"
              :disabled="page.added"
              :aria-label="`选择 ${page.name}`"
              @change="(value) => toggle(page.id, Boolean(value))"
            />
          </div>
        </div>
      </section>

      <footer class="fb-auth-actions">
        <ElButton class="fb-btn is-cancel" @click="cancel">取消</ElButton>
        <ElButton class="fb-btn is-continue" :disabled="!selected.length" @click="confirm">继续</ElButton>
      </footer>
    </main>

    <p class="fb-auth-footnote">演示用模拟授权页，不会连接真实 Facebook。</p>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
/* 路由过渡要求单元素根节点；实际授权页通过 Teleport 全屏渲染 */
.fb-auth-host { display: none; }
.fb-auth {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: safe center;
  gap: 14px;
  padding: 24px 20px;
  overflow: auto;
  color: #1c1e21;
  background: #f0f2f5;
}
.fb-auth-brand { display: flex; align-items: center; gap: 10px; color: #1877f2; font-size: 24px; font-weight: 700; letter-spacing: -0.4px; }
.fb-logo { width: 36px; height: 36px; }
.fb-auth-card {
  width: min(560px, 100%);
  padding: 24px 32px 20px;
  background: #fff;
  border: 1px solid #dddfe2;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 8%);
}
.fb-auth-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; }
.fb-auth-sub { margin: 6px 0 0; color: #65676b; font-size: 13px; line-height: 1.5; }
.fb-account { display: flex; align-items: center; gap: 12px; margin-top: 16px; padding: 12px 14px; background: #f7f8fa; border-radius: 8px; }
.fb-account > div { display: grid; gap: 2px; min-width: 0; }
.fb-account strong { overflow: hidden; font-size: 14px; font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
.fb-account span { color: #65676b; font-size: 12px; }
.fb-section { margin-top: 20px; }
.fb-section h2 { margin: 0; font-size: 14px; font-weight: 600; }
.fb-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.fb-section-head span { color: #65676b; font-size: 12px; }
.fb-hint { margin: 4px 0 10px; color: #65676b; font-size: 12px; }
.fb-permissions { display: grid; gap: 8px; margin: 10px 0 0; padding: 0; list-style: none; }
.fb-permissions li { display: flex; align-items: center; gap: 8px; color: #1c1e21; font-size: 13px; }
.fb-permissions i { display: grid; width: 18px; height: 18px; place-items: center; color: #1877f2; font-size: 11px; font-style: normal; background: #e7f3ff; border-radius: 50%; }
.fb-pages { overflow: hidden auto; max-height: 300px; border: 1px solid #dddfe2; border-radius: 8px; }
.fb-page { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid #ebedf0; }
.fb-page:last-child { border-bottom: 0; }
.fb-page.is-added { background: #fafbfc; }
.fb-page-info { display: grid; flex: 1; gap: 1px; min-width: 0; }
.fb-page-info strong { overflow: hidden; font-size: 13px; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; }
.fb-page-info span { color: #65676b; font-size: 12px; }
.fb-page-tag { flex: 0 0 auto; padding: 2px 8px; color: #1877f2; font-size: 11px; background: #e7f3ff; border-radius: 999px; }
.fb-auth-actions { display: flex; justify-content: flex-end; gap: 12px; margin-top: 24px; padding-top: 16px; border-top: 1px solid #ebedf0; }
.fb-btn { min-width: 96px; height: 38px; padding: 0 18px; font-size: 14px; font-weight: 600; border-radius: 6px; }
.fb-btn.is-cancel { color: #1c1e21; background: #fff; border: 1px solid #ccd0d5; }
.fb-btn.is-cancel:hover { background: #f5f6f7; }
.fb-btn.is-continue { color: #fff; background: #1877f2; border: 1px solid #1877f2; }
.fb-btn.is-continue:hover { background: #166fe5; border-color: #166fe5; }
.fb-auth-footnote { margin: 0; color: #8a8d91; font-size: 12px; text-align: center; }
@media (max-width: 640px) {
  .fb-auth-card { padding: 22px 20px 18px; }
}
</style>
