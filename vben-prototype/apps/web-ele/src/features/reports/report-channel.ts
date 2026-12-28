import type { ChannelType } from '#/features/channels/channel-data';

import { channelMeta } from '#/features/channels/channel-data';
import { useChannelStore } from '#/features/channels/channel-store';

export interface ReportChannelOption {
  deleted?: boolean;
  enabled?: boolean;
  id: string;
  name: string;
  type: ChannelType;
}

/** 演示用历史已删除渠道实例：用于验证 3.8.3「正常、停用及已删除渠道均可选，已删除标识已删除」 */
export const DEMO_DELETED_REPORT_CHANNEL: ReportChannelOption = {
  deleted: true,
  enabled: false,
  id: 'channel-deleted-promo',
  name: '双十一活动专线',
  type: 'line',
};

/** 历史未映射旧来源（APP/SDK）：不出现在渠道下拉中，仅在「全部渠道」下计入（PRD 3.8.3） */
export const LEGACY_UNMAPPED_CHANNEL_ID = 'legacy-app-sdk';

/** 种子数据使用的渠道实例池（与渠道管理默认实例保持 ID 一致） */
export const REPORT_SEED_CHANNEL_POOL: string[] = [
  'channel-web-widget-main',
  'channel-chat-page-support',
  'channel-telegram-payment',
  'channel-telegram-sales',
  'channel-messenger-imsports',
  'channel-messenger-support',
  'channel-messenger-sea',
  DEMO_DELETED_REPORT_CHANNEL.id,
];

export function buildReportChannelOptions(channelStore = useChannelStore()): ReportChannelOption[] {
  const seen = new Set<string>();
  const options: ReportChannelOption[] = [];

  for (const ch of channelStore.channels) {
    if (seen.has(ch.id)) continue;
    seen.add(ch.id);
    options.push({
      deleted: false,
      enabled: ch.enabled,
      id: ch.id,
      name: ch.name,
      type: ch.type,
    });
  }

  for (const snap of channelStore.deletedChannelSnapshots) {
    if (seen.has(snap.id)) continue;
    seen.add(snap.id);
    options.push({
      deleted: true,
      enabled: false,
      id: snap.id,
      name: snap.name,
      type: snap.type,
    });
  }

  if (!seen.has(DEMO_DELETED_REPORT_CHANNEL.id)) {
    options.push({ ...DEMO_DELETED_REPORT_CHANNEL });
  }

  return options;
}

/** PRD 3.8.4：CSV 导出的渠道文案使用「渠道类型文字 - 渠道名称」，不导出图标 */
export function formatChannelExportName(option: ReportChannelOption): string {
  const typeLabel = channelMeta[option.type]?.label || option.type;
  const deletedTag = option.deleted ? '（已删除）' : '';
  return `${typeLabel} - ${option.name}${deletedTag}`;
}
