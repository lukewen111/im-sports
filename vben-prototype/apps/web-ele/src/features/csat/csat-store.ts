import type { CsatConfig, CsatInvite, CsatLanguage, CsatReceptionMember, CsatTargetType } from './csat-data';

import { computed, ref, watch } from 'vue';

import { defineStore } from 'pinia';

import {
  buildCsatSeed,
  CSAT_CONFIG_KEY,
  CSAT_LANGUAGES,
  CSAT_PRESETS,
  defaultCsatConfig,
  resolveGlobalCsatCopy,
  resolveWebsiteCsatCopy,
  resolveWebsiteInterfaceLanguage,
} from './csat-data';

function loadConfig(): CsatConfig {
  const fallback = defaultCsatConfig();
  try {
    const saved = JSON.parse(localStorage.getItem(CSAT_CONFIG_KEY) || 'null') as Partial<CsatConfig> | null;
    if (!saved) return fallback;
    const language = CSAT_LANGUAGES.includes(saved.language as CsatConfig['language'])
      ? (saved.language as CsatConfig['language'])
      : fallback.language;
    const preset = CSAT_PRESETS[language];
    return {
      enabled: Boolean(saved.enabled),
      hint: typeof saved.hint === 'string' ? saved.hint : preset.hint,
      language,
      submit: typeof saved.submit === 'string' ? saved.submit : preset.submit,
      title: typeof saved.title === 'string' ? saved.title : preset.title,
      updatedAt: saved.updatedAt,
    };
  } catch {
    return fallback;
  }
}

export interface SubmitCsatPayload {
  feedback: string;
  rating: number;
  targetMemberIds?: string[];
  targetMemberNames?: string[];
  targetType?: CsatTargetType;
}

export interface ManualInviteInput {
  channelId: string;
  channelLanguage?: string;
  channelType: string;
  createdAt: string;
  customerId: string;
  customerName: string;
  endedAt?: string;
  endedReason?: string;
  messages?: CsatInvite['messages'];
  receptionMembers: CsatReceptionMember[];
  sessionId: string;
  teamId: string;
}

const alreadyRatedError = () => Object.assign(new Error('本次会话已评价'), { code: 'ALREADY_RATED' });

export const useCsatStore = defineStore('csat', () => {
  const config = ref<CsatConfig>(loadConfig());
  const records = ref<CsatInvite[]>(buildCsatSeed(Date.now()));
  /** 仅用于演示「提交失败可重试」：该邀请第一次提交失败，重试即成功 */
  const failOnce = ref(new Set<string>(['csat-demo-widget-pending']));

  watch(config, (value) => {
    localStorage.setItem(CSAT_CONFIG_KEY, JSON.stringify(value));
  }, { deep: true, flush: 'sync' });

  const enabled = computed(() => config.value.enabled);

  function saveConfig(next: CsatConfig) {
    config.value = { ...next, updatedAt: new Date().toISOString() };
  }

  function inviteById(id: string) {
    return records.value.find((record) => record.id === id);
  }

  /** 客户端演示只展示 demo / manual 邀评，seed 报告数据不进入聊天窗口 */
  function invitesForChannel(channelId?: string) {
    if (!channelId) return [];
    return records.value
      .filter((record) => record.channelId === channelId && record.source !== 'seed')
      .slice()
      .sort((left, right) => +new Date(right.inviteAt) - +new Date(left.inviteAt));
  }

  function demoInviteForChannel(channelId?: string) {
    return invitesForChannel(channelId)[0];
  }

  function evaluatedForSession(sessionId?: string) {
    if (!sessionId) return undefined;
    return records.value.find((record) => record.sessionId === sessionId && Boolean(record.rating));
  }

  function sendManualInvite(input: ManualInviteInput): Promise<CsatInvite> {
    return new Promise((resolve, reject) => {
      window.setTimeout(() => {
        if (!config.value.enabled) {
          reject(new Error('CSAT 未启用'));
          return;
        }
        if (evaluatedForSession(input.sessionId)) {
          reject(alreadyRatedError());
          return;
        }
        const isWebsite = input.channelType === 'web-widget' || input.channelType === 'chat-page';
        const resolved = isWebsite
          ? resolveWebsiteCsatCopy(resolveWebsiteInterfaceLanguage(input.channelLanguage), config.value)
          : { copy: resolveGlobalCsatCopy(config.value, config.value.language), language: config.value.language };
        const invite: CsatInvite = {
          channelId: input.channelId,
          copy: resolved.copy,
          createdAt: input.createdAt,
          customerId: input.customerId,
          customerName: input.customerName,
          endedAt: input.endedAt ?? '',
          endedReason: input.endedReason ?? '',
          feedback: '',
          id: `csat-manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          inviteAt: new Date().toISOString(),
          inviteStatus: 'success',
          language: resolved.language as CsatLanguage,
          messages: input.messages ?? [],
          participantIds: [],
          receptionMembers: input.receptionMembers,
          sessionId: input.sessionId,
          sessionStatus: input.endedAt ? 'ended' : 'active',
          source: 'manual',
          teamId: input.teamId,
        };
        records.value.unshift(invite);
        resolve(invite);
      }, 350);
    });
  }

  function submitInvite(id: string, payload: SubmitCsatPayload): Promise<CsatInvite> {
    return new Promise((resolve, reject) => {
      window.setTimeout(() => {
        const invite = inviteById(id);
        if (!invite) {
          reject(new Error('邀评不存在或已失效'));
          return;
        }
        if (invite.rating || evaluatedForSession(invite.sessionId)) {
          reject(alreadyRatedError());
          return;
        }
        if (failOnce.value.has(id)) {
          failOnce.value.delete(id);
          reject(new Error('mock-submit-failed'));
          return;
        }
        invite.rating = payload.rating;
        invite.feedback = payload.feedback;
        invite.targetType = payload.targetType;
        invite.targetMemberIds = payload.targetMemberIds;
        invite.targetMemberNames = payload.targetMemberNames;
        invite.submittedAt = new Date().toISOString();
        // 同一会话任一评价提交成功后，其余未提交邀评全部失效但保留历史展示
        for (const record of records.value) {
          if (record.sessionId === invite.sessionId && record.id !== invite.id && !record.rating) {
            record.invalidatedByInviteId = invite.id;
          }
        }
        resolve(invite);
      }, 450);
    });
  }

  return {
    config,
    enabled,
    records,
    demoInviteForChannel,
    evaluatedForSession,
    inviteById,
    invitesForChannel,
    saveConfig,
    sendManualInvite,
    submitInvite,
  };
});
