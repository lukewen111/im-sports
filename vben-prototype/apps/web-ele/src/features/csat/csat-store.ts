import type { CsatConfig, CsatInvite } from './csat-data';

import { computed, ref, watch } from 'vue';

import { defineStore } from 'pinia';

import {
  buildCsatSeed,
  CSAT_CONFIG_KEY,
  CSAT_LANGUAGES,
  CSAT_PRESETS,
  defaultCsatConfig,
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

  function demoInviteForChannel(channelId?: string) {
    if (!channelId) return undefined;
    return records.value.find((record) => record.source === 'demo' && record.channelId === channelId);
  }

  function evaluatedForSession(sessionId?: string) {
    if (!sessionId) return undefined;
    return records.value.find((record) => record.sessionId === sessionId && Boolean(record.rating));
  }

  function submitInvite(id: string, rating: number, feedback: string): Promise<CsatInvite> {
    return new Promise((resolve, reject) => {
      window.setTimeout(() => {
        const invite = inviteById(id);
        if (!invite || invite.rating) {
          reject(new Error('该评价已提交或邀请已失效'));
          return;
        }
        if (failOnce.value.has(id)) {
          failOnce.value.delete(id);
          reject(new Error('mock-submit-failed'));
          return;
        }
        invite.rating = rating;
        invite.feedback = feedback;
        invite.submittedAt = new Date().toISOString();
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
    saveConfig,
    submitInvite,
  };
});
