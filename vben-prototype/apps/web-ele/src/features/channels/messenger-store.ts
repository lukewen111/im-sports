import type { Channel } from './channel-data';

import { computed, ref, watch } from 'vue';

import { defineStore } from 'pinia';

import { useDemoServiceStore } from '../service/demo-store';
import { DEFAULT_TEAM_ID } from '../team/team-constants';
import { messengerAccountAvatar, messengerAvatars, normalizeChannel } from './channel-data';
import { useChannelStore } from './channel-store';

interface MessengerAccountState {
  /** 是否已绑定 Facebook 授权账号 */
  bound: boolean;
  /** 授权账号头像；缺失时展示默认头像 */
  avatar?: string;
  name: string;
}

const ACCOUNT_KEY = 'im-support-vben:messenger-account-v3';
const now = () => new Date().toISOString();

const defaultAccount = (): MessengerAccountState => ({ avatar: messengerAccountAvatar, bound: true, name: 'Alex Chen' });

function loadAccount(): MessengerAccountState {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    if (raw) return { ...defaultAccount(), ...(JSON.parse(raw) as Partial<MessengerAccountState>) };
  } catch {
    // 使用默认演示账号
  }
  return defaultAccount();
}

/** 演示用坏头像地址：图片解码失败，用于验证默认头像兜底 */
const BROKEN_AVATAR = 'data:image/jpeg;base64,__broken_avatar__';

interface MessengerPageEntry {
  avatar?: string;
  id: string;
  link: string;
  name: string;
  pageId: string;
}

/** 模拟 Facebook 授权页展示的主页目录：已有实例标记「已添加」，不重复创建 */
const PAGE_CATALOG: MessengerPageEntry[] = [
  { avatar: messengerAvatars.official, id: 'channel-messenger-imsports', link: 'https://m.me/1029384756', name: 'IM Sports 官方主页', pageId: '1029384756' },
  { avatar: messengerAvatars.sea, id: 'channel-messenger-sea', link: 'https://m.me/2048573921', name: 'IM Sports 东南亚', pageId: '2048573921' },
  { id: 'channel-messenger-community', link: 'https://m.me/3057482910', name: 'IM Sports 玩家社区', pageId: '3057482910' },
  { id: 'channel-messenger-brazil', link: 'https://m.me/5273648190', name: 'IM Sports 巴西玩家', pageId: '5273648190' },
  { id: 'channel-messenger-support', link: 'https://m.me/4067583021', name: 'IM Sports 售后支持', pageId: '4067583021' },
  { avatar: messengerAvatars.taiwan, id: 'channel-messenger-taiwan', link: 'https://m.me/5123049987', name: 'IM Sports 台湾玩家', pageId: '5123049987' },
  { avatar: messengerAvatars.japan, id: 'channel-messenger-japan', link: 'https://m.me/6293847150', name: 'IM Sports 日本玩家', pageId: '6293847150' },
  { id: 'channel-messenger-korea', link: 'https://m.me/7319054826', name: 'IM Sports 韩国玩家', pageId: '7319054826' },
  { id: 'channel-messenger-singapore', link: 'https://m.me/8402165937', name: 'IM Sports 新加坡玩家', pageId: '8402165937' },
  { id: 'channel-messenger-malaysia', link: 'https://m.me/9513276048', name: 'IM Sports 马来西亚玩家', pageId: '9513276048' },
  { avatar: BROKEN_AVATAR, id: 'channel-messenger-philippines', link: 'https://m.me/1624387159', name: 'IM Sports 菲律宾玩家', pageId: '1624387159' },
  { id: 'channel-messenger-indonesia', link: 'https://m.me/2735498260', name: 'IM Sports 印尼玩家', pageId: '2735498260' },
  { id: 'channel-messenger-vietnam', link: 'https://m.me/3846509371', name: 'IM Sports 越南玩家', pageId: '3846509371' },
];

export interface MessengerAuthPage extends MessengerPageEntry {
  /** 列表里已存在该主页实例 */
  added: boolean;
}

export const useMessengerStore = defineStore('im-support-messenger', () => {
  const channels = useChannelStore();
  const service = useDemoServiceStore();
  const account = ref<MessengerAccountState>(loadAccount());
  watch(account, (value) => localStorage.setItem(ACCOUNT_KEY, JSON.stringify(value)), { deep: true });

  const pages = computed(() => channels.channels
    .filter((channel) => channel.type === 'messenger')
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()));
  const pageById = (id: string) => channels.channels.find((channel) => channel.id === id && channel.type === 'messenger');
  const connectedCount = computed(() => pages.value.filter((page) => page.messengerFirstConnected).length);

  function save(page: Channel) {
    channels.save({ ...page });
  }

  /** 模拟授权页：目录 + 是否已添加，供页面勾选 */
  const authorizationPages = computed<MessengerAuthPage[]>(() => PAGE_CATALOG.map((entry) => ({
    ...entry,
    added: Boolean(pageById(entry.id)),
  })));

  /** 授权页回跳后由 Messenger 列表消费一次，用于弹出绑定接待团队 */
  const pendingBindIds = ref<string[]>([]);
  function takePendingBind() {
    const ids = pendingBindIds.value;
    pendingBindIds.value = [];
    return ids;
  }

  /** 写入授权结果：已存在的主页恢复连接、不重复创建；返回首次连接成功、需要配置团队的主页 */
  function authorize(pageIds: string[]): string[] {
    account.value.bound = true;
    const firstTime: string[] = [];
    pageIds.forEach((pageId) => {
      const entry = PAGE_CATALOG.find((item) => item.id === pageId);
      if (!entry) return;
      const existing = pageById(entry.id);
      if (existing) {
        existing.connectionStatus = 'connected';
        if (!existing.messengerFirstConnected) {
          existing.messengerFirstConnected = true;
          existing.teamId = existing.teamId || DEFAULT_TEAM_ID;
          firstTime.push(existing.id);
        }
        save(existing);
        return;
      }
      save(normalizeChannel({
        connectionStatus: 'connected', createdAt: now(), enabled: true,
        id: entry.id, messengerPageId: entry.pageId, messengerLink: entry.link,
        messengerAvatar: entry.avatar, messengerFirstConnected: true,
        name: entry.name, teamId: DEFAULT_TEAM_ID, type: 'messenger', updatedAt: now(),
      }));
      firstTime.push(entry.id);
    });
    pendingBindIds.value = firstTime;
    return firstTime;
  }

  function reconnect(pageId: string): { error?: string; firstTime: boolean } {
    const page = pageById(pageId);
    if (!page) return { error: '主页不存在，请刷新后重试', firstTime: false };
    if (!account.value.bound) account.value.bound = true;
    const firstTime = !page.messengerFirstConnected;
    page.connectionStatus = 'connected';
    if (firstTime) {
      page.messengerFirstConnected = true;
      page.teamId = page.teamId || DEFAULT_TEAM_ID;
    }
    save(page);
    return { firstTime };
  }

  function disconnect(pageId: string): { ended?: number; error?: string } {
    const page = pageById(pageId);
    if (!page) return { error: '主页不存在，请刷新后重试' };
    page.connectionStatus = 'disconnected';
    save(page);
    const ended = service.endSessionsByChannel(page.id, '主页连接已断开');
    return { ended };
  }

  function setEnabled(pageId: string, enabled: boolean): { error?: string } {
    return channels.toggle(pageId, enabled);
  }

  function updateTeam(pageId: string, teamId: string, aiPriorityReception?: boolean): { error?: string } {
    const page = pageById(pageId);
    if (!page) return { error: '主页不存在，请刷新后重试' };
    if (!channels.validTeams.some((team) => team.id === teamId)) return { error: '所选团队已不存在，请重新选择' };
    page.teamId = teamId;
    if (aiPriorityReception !== undefined) page.aiPriorityReception = aiPriorityReception;
    save(page);
    return {};
  }

  function deletePage(pageId: string): { error?: string } {
    const page = pageById(pageId);
    if (!page) return { error: '主页不存在，请刷新后重试' };
    service.endSessionsByChannel(page.id, '渠道已删除');
    channels.remove(page.id);
    return {};
  }

  /** 解绑账号：保留主页渠道记录与历史，断开全部主页并结束未结束会话 */
  function unbindAccount() {
    const affected = pages.value.filter((page) => page.messengerFirstConnected || page.connectionStatus === 'connected');
    pages.value.forEach((page) => {
      page.connectionStatus = 'disconnected';
      save(page);
      service.endSessionsByChannel(page.id, 'Facebook 账号已解绑');
    });
    account.value.bound = false;
    return { affected: affected.length };
  }

  return {
    account, authorizationPages, authorize, connectedCount, deletePage, disconnect, pageById, pages,
    reconnect, setEnabled, takePendingBind, unbindAccount, updateTeam,
  };
});
