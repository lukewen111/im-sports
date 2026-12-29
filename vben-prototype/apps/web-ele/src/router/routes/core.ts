import type { RouteRecordRaw } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';

import { qicon } from '#/components/q-icon/menu-icons';
import { $t } from '#/locales';

const BasicLayout = () => import('#/layouts/basic.vue');
const AuthPageLayout = () => import('#/layouts/auth.vue');
/** 全局404页面 */
const fallbackNotFoundRoute: RouteRecordRaw = {
  component: () => import('#/views/_core/fallback/not-found.vue'),
  meta: {
    hideInBreadcrumb: true,
    hideInMenu: true,
    hideInTab: true,
    title: '404',
  },
  name: 'FallbackNotFound',
  path: '/:path(.*)*',
};

/** 基本路由，这些路由是必须存在的 */
const coreRoutes: RouteRecordRaw[] = [
  {
    component: () => import('#/views/channels/client.vue'),
    meta: { hideInMenu: true, hideInTab: true, title: '聊天页面' },
    name: 'ChannelChat',
    path: '/chat/:channelId',
  },
  {
    component: () => import('#/views/channels/client.vue'),
    meta: { hideInMenu: true, hideInTab: true, title: '网站小部件' },
    name: 'ChannelWidget',
    path: '/widget/:channelId',
  },
  /**
   * 根路由
   * 使用基础布局，作为所有页面的父级容器，子级就不必配置BasicLayout。
   * 此路由必须存在，且不应修改
   */
  {
    component: BasicLayout,
    meta: {
      hideInBreadcrumb: true,
      title: 'Root',
    },
    name: 'Root',
    path: '/',
    redirect: preferences.app.defaultHomePath,
    children: [
      { name: 'Inbox', path: 'inbox', component: () => import('#/views/inbox/app.vue'), meta: { icon: qicon('chat'), title: '聊天' } },
      { name: 'Customers', path: 'customers', component: () => import('#/views/customers/app.vue'), meta: { icon: qicon('user'), title: '客户' } },
      {
        name: 'Team',
        path: 'team',
        redirect: '/team/members/all',
        meta: { icon: qicon('team'), title: '团队' },
        children: [
          {
            name: 'TeamRoles',
            path: 'roles',
            component: () => import('#/views/team/app.vue'),
            meta: { icon: qicon('team'), title: '角色配置' },
          },
          {
            name: 'TeamRoleCreate',
            path: 'roles/create',
            component: () => import('#/views/team/app.vue'),
            meta: { hideInMenu: true, hideInTab: true, title: '角色创建' },
          },
          {
            name: 'TeamRoleEditor',
            path: 'roles/:id',
            component: () => import('#/views/team/app.vue'),
            meta: { hideInMenu: true, hideInTab: true, title: '编辑角色' },
          },
          {
            name: 'TeamMembers',
            path: 'members',
            redirect: '/team/members/all',
            meta: { icon: qicon('team'), title: '成员' },
            children: [
              {
                name: 'TeamAllMembers',
                path: 'all',
                component: () => import('#/views/team/app.vue'),
                meta: { icon: qicon('team'), title: '全部人员' },
              },
              {
                name: 'TeamHumanMembers',
                path: 'human',
                component: () => import('#/views/team/app.vue'),
                meta: { icon: qicon('user'), title: '人类成员' },
              },
              {
                name: 'TeamAiMembers',
                path: 'ai',
                component: () => import('#/views/team/app.vue'),
                meta: { icon: qicon('robot'), title: 'AI 成员' },
              },
            ],
          },
          {
            name: 'Teams',
            path: 'teams',
            component: () => import('#/views/team/app.vue'),
            meta: { icon: qicon('team'), title: '团队' },
          },
        ],
      },
      {
        name: 'Channels',
        path: 'channels',
        component: () => import('#/views/channels/app.vue'),
        meta: {
          affixTab: true,
          icon: qicon('channel'),
          title: '渠道',
        },
      },
      {
        name: 'FacebookAuth',
        path: 'facebook-auth',
        component: () => import('#/views/channels/FacebookAuthPage.vue'),
        meta: {
          activePath: '/channels',
          hideInMenu: true,
          hideInTab: true,
          title: 'Facebook 授权',
        },
      },
      {
        name: 'Reports',
        path: 'reports',
        redirect: '/reports/overview',
        meta: { icon: qicon('chart'), title: '报告' },
        children: [
          {
            name: 'ReportOverview',
            path: 'overview',
            component: () => import('#/views/reports/overview/app.vue'),
            meta: { icon: qicon('chart'), title: '概览' },
          },
          {
            name: 'ReportService',
            path: 'service',
            component: () => import('#/views/reports/service/app.vue'),
            meta: { icon: qicon('chart'), title: '客服表现' },
          },
          {
            name: 'ReportAiPerformance',
            path: 'ai-performance',
            component: () => import('#/views/reports/ai-performance/app.vue'),
            meta: { icon: qicon('chart'), title: 'AI 表现' },
          },
          {
            name: 'ReportAgentActivity',
            path: 'agent-activity',
            component: () => import('#/views/reports/agent-activity/app.vue'),
            meta: { icon: qicon('clock'), title: '客服活动' },
          },
          {
            name: 'ReportCsat',
            path: 'csat',
            component: () => import('#/views/reports/csat/app.vue'),
            meta: { icon: qicon('star-smile'), title: '客户满意度' },
          },
        ],
      },
      {
        name: 'Campaigns',
        path: 'campaigns',
        redirect: '/campaigns/web-widget',
        meta: { icon: qicon('megaphone'), title: '活动' },
        children: [
          {
            name: 'CampaignByType',
            path: ':type',
            component: () => import('#/views/campaigns/app.vue'),
            meta: { activePath: '/campaigns', hideInMenu: true, hideInTab: true, icon: qicon('megaphone'), title: '活动' },
          },
          {
            name: 'CampaignCreate',
            path: ':type/create',
            component: () => import('#/views/campaigns/app.vue'),
            meta: { activePath: '/campaigns', hideInMenu: true, hideInTab: true, title: '创建活动' },
          },
          {
            name: 'CampaignEdit',
            path: ':type/edit/:id',
            component: () => import('#/views/campaigns/app.vue'),
            meta: { activePath: '/campaigns', hideInMenu: true, hideInTab: true, title: '编辑活动' },
          },
        ],
      },
      {
        name: 'Settings',
        path: 'settings',
        redirect: '/settings/reception/auto-message',
        meta: { icon: qicon('settings'), title: '设置' },
        children: [
          {
            name: 'AutoMessageSettings',
            path: 'reception/auto-message',
            component: () => import('#/views/settings/auto-message/app.vue'),
            meta: { icon: qicon('message-circle-dots'), title: '自动消息设置' },
          },
          {
            name: 'SessionSettings',
            path: 'reception/session',
            component: () => import('#/views/settings/session/app.vue'),
            meta: { icon: qicon('settings'), title: '会话设置' },
          },
          {
            name: 'ResponseAlertSettings',
            path: 'reception/response-alert',
            component: () => import('#/views/settings/response-alert/app.vue'),
            meta: { icon: qicon('clock'), title: '回复超时预警设置' },
          },
          {
            name: 'CsatSettings',
            path: 'reception/csat',
            component: () => import('#/views/settings/csat/app.vue'),
            meta: { icon: qicon('star-smile'), title: '客户满意度' },
          },
          {
            name: 'ChatExportSettings',
            path: 'data/chat-export',
            component: () => import('#/views/settings/chat-export/app.vue'),
            meta: { icon: qicon('arrow-up-bracket'), title: '聊天记录导出' },
          },
        ],
      },
      {
        name: 'Reception',
        path: 'reception',
        redirect: '/settings/reception/auto-message',
        meta: { hideInMenu: true, hideInTab: true, title: '聊天与接待' },
      },
      { name: 'Personal', path: 'personal', component: () => import('#/views/personal/profile.vue'), meta: { hideInMenu: true, icon: qicon('user'), title: '个人设置' } },
    ],
  },
  {
    component: AuthPageLayout,
    meta: {
      hideInTab: true,
      title: 'Authentication',
    },
    name: 'Authentication',
    path: '/auth',
    redirect: LOGIN_PATH,
    children: [
      {
        name: 'Login',
        path: 'login',
        component: () => import('#/views/_core/authentication/login.vue'),
        meta: {
          title: $t('page.auth.login'),
        },
      },
      {
        name: 'CodeLogin',
        path: 'code-login',
        component: () => import('#/views/_core/authentication/code-login.vue'),
        meta: {
          title: $t('page.auth.codeLogin'),
        },
      },
      {
        name: 'QrCodeLogin',
        path: 'qrcode-login',
        component: () =>
          import('#/views/_core/authentication/qrcode-login.vue'),
        meta: {
          title: $t('page.auth.qrcodeLogin'),
        },
      },
      {
        name: 'ForgetPassword',
        path: 'forget-password',
        component: () =>
          import('#/views/_core/authentication/forget-password.vue'),
        meta: {
          title: $t('page.auth.forgetPassword'),
        },
      },
      {
        name: 'Register',
        path: 'register',
        component: () => import('#/views/_core/authentication/register.vue'),
        meta: {
          title: $t('page.auth.register'),
        },
      },
    ],
  },
];

export { coreRoutes, fallbackNotFoundRoute };
