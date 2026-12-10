<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import QIcon from '#/components/q-icon/QIcon.vue';
import { useDemoServiceStore } from '#/features/service/demo-store';
import { interfaceMessageLocale } from '#/features/service/interface-locale';
import { usePrototypeAccess } from '#/features/team/access-store';

import NotificationPanel from '../settings/notification/app.vue';
import ChatToolsPanel from '../settings/tools/app.vue';
import AccountPanel from './account.vue';

type SectionKey = 'account' | 'notification' | 'tools';
type SupportedLocale = 'en-US' | 'zh-CN';

const COPY = {
  'zh-CN': {
    pageTitle: '个人设置',
    navLabel: '个人设置导航',
    account: '账户信息',
    back: '返回',
  },
  'en-US': {
    pageTitle: 'Personal settings',
    navLabel: 'Personal settings navigation',
    account: 'Account information',
    back: 'Back',
  },
} as const;

const access = usePrototypeAccess();
const store = useDemoServiceStore();
const router = useRouter();

const locale = computed<SupportedLocale>(() => interfaceMessageLocale(access.current ? store.settingsFor(access.current.id).locale : 'zh-CN'));
const t = computed(() => COPY[locale.value] || COPY['zh-CN']);

const activeSection = ref<SectionKey>('account');

const sections = computed(() => [
  { icon: 'user', key: 'account' as const, label: t.value.account },
  { icon: 'bell', key: 'notification' as const, label: '消息通知' },
  { icon: 'message-circle-text', key: 'tools' as const, label: '聊天工具' },
]);

function goBack() {
  if (window.history.state?.back) router.back();
  else void router.push(access.home || '/inbox');
}
</script>

<template>
  <div class="profile-layout">
    <section class="profile-card">
      <header class="profile-header">
        <button type="button" class="back-button" :aria-label="t.back" @click="goBack">
          <QIcon name="arrow-left" :size="20" />
        </button>
        <h1>{{ t.pageTitle }}</h1>
      </header>

      <div class="profile-body">
        <aside class="profile-nav" :aria-label="t.navLabel">
          <button
            v-for="item in sections"
            :key="item.key"
            type="button"
            class="nav-item"
            :class="{ 'is-active': activeSection === item.key }"
            :aria-current="activeSection === item.key ? 'page' : undefined"
            @click="activeSection = item.key"
          >
            <QIcon :name="item.icon" :size="14" />
            <span>{{ item.label }}</span>
          </button>
        </aside>

        <main class="profile-main">
          <section class="profile-content">
            <AccountPanel v-if="activeSection === 'account'" />
            <NotificationPanel v-else-if="activeSection === 'notification'" />
            <ChatToolsPanel v-else />
          </section>
        </main>
      </div>
    </section>
  </div>
</template>

<style scoped>
.profile-layout {
  display: flex;
  box-sizing: border-box;
  height: calc(100vh - var(--ui-header-height, 48px));
  min-height: 0;
  align-items: stretch;
  overflow: hidden;
  color: var(--ui-ink);
  background: var(--ui-canvas);
  font-size: 14px;
}

.profile-card {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  margin: 12px;
  overflow: hidden;
  background: #fff;
  border-radius: var(--ui-radius-card);
}

.profile-header {
  display: flex;
  height: 52px;
  flex: none;
  gap: 10px;
  align-items: center;
  padding: 0 16px;
  border-bottom: 1px solid var(--ui-line);
}

.profile-header h1 {
  margin: 0;
  color: var(--ui-ink);
  font-size: 17px;
  line-height: 24px;
  font-weight: 600;
}

.back-button {
  display: grid;
  width: 32px;
  height: 32px;
  padding: 0;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-control);
  place-items: center;
}

.back-button:hover {
  background: var(--ui-surface-control);
}

.profile-body {
  display: flex;
  min-height: 0;
  flex: 1;
  align-items: stretch;
}

.profile-nav {
  box-sizing: border-box;
  width: 200px;
  flex: none;
  padding: 12px;
  overflow-y: auto;
  background: transparent;
  border-right: 1px solid var(--ui-line);
}

.nav-item {
  display: flex;
  width: 100%;
  height: 32px;
  align-items: center;
  gap: 8px;
  padding: 0 var(--ui-menu-item-padding-right) 0 var(--ui-menu-item-padding-left);
  color: var(--ui-menu-item-color);
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--ui-menu-item-radius);
}

.nav-item + .nav-item {
  margin-top: 2px;
}

.nav-item:hover {
  background: var(--ui-menu-item-bg-hover);
}

.nav-item.is-active {
  color: var(--ui-menu-item-color-active);
  font-weight: var(--ui-menu-item-weight-active);
  background: var(--ui-menu-item-bg-selected);
}

.profile-main {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  background: #fff;
}

.profile-content {
  box-sizing: border-box;
  width: 100%;
  max-width: 1100px;
  min-height: 0;
  flex: 1;
  padding: 16px 24px 24px;
  overflow-y: auto;
}

@media (max-width: 720px) {
  .profile-card {
    margin: 8px;
  }

  .profile-body {
    flex-direction: column;
  }

  .profile-nav {
    display: flex;
    width: 100%;
    gap: 4px;
    align-items: center;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--ui-line);
  }

  .nav-item {
    width: auto;
    flex: none;
  }
}
</style>
