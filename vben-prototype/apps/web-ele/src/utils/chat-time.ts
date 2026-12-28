/* 统一的聊天时间格式：简体中文、24 小时制 */
const pad = (value: number) => String(value).padStart(2, '0');

function toZonedParts(ms: number, offsetMinutes?: number) {
  if (offsetMinutes === undefined) {
    const date = new Date(ms);
    return {
      day: date.getDate(),
      hours: date.getHours(),
      minutes: date.getMinutes(),
      month: date.getMonth() + 1,
      seconds: date.getSeconds(),
      year: date.getFullYear(),
    };
  }
  const shifted = new Date(ms + offsetMinutes * 60_000);
  return {
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    month: shifted.getUTCMonth() + 1,
    seconds: shifted.getUTCSeconds(),
    year: shifted.getUTCFullYear(),
  };
}

function isSameCalendarDay(
  left: { day: number; month: number; year: number },
  right: { day: number; month: number; year: number },
) {
  return left.year === right.year && left.month === right.month && left.day === right.day;
}

function formatWithClock(
  value?: Date | number | string,
  options: { includeSeconds?: boolean; offsetMinutes?: number } = {},
): string {
  if (!value) return '—';
  const date = new Date(value);
  const ms = date.getTime();
  if (Number.isNaN(ms)) return '—';

  const parts = toZonedParts(ms, options.offsetMinutes);
  const nowParts = toZonedParts(Date.now(), options.offsetMinutes);
  const yesterdayParts = toZonedParts(Date.now() - 86_400_000, options.offsetMinutes);
  const clock = options.includeSeconds
    ? `${pad(parts.hours)}:${pad(parts.minutes)}:${pad(parts.seconds)}`
    : `${pad(parts.hours)}:${pad(parts.minutes)}`;

  if (isSameCalendarDay(parts, nowParts)) return clock;
  if (isSameCalendarDay(parts, yesterdayParts)) return `昨天 ${clock}`;
  if (parts.year === nowParts.year) return `${parts.month}月${parts.day}日 ${clock}`;
  return `${parts.year}年${parts.month}月${parts.day}日 ${clock}`;
}

/** 列表摘要与客户侧保持原格式（不含秒） */
export function formatChatTime(value?: Date | number | string, offsetMinutes?: number): string {
  return formatWithClock(value, { includeSeconds: false, offsetMinutes });
}

/** 客服工作台聊天消息区与系统事件时间：精确到 HH:mm:ss，缺秒历史数据保留原精度 */
export function formatChatMessageTime(
  value?: Date | number | string,
  options: { hasSeconds?: boolean; offsetMinutes?: number } = {},
): string {
  return formatWithClock(value, {
    includeSeconds: options.hasSeconds !== false,
    offsetMinutes: options.offsetMinutes,
  });
}
