import type {
  ExportTaskRecord,
  MockChatMessage,
  MockChatSession,
} from './export-types';

import { EXPORT_CHANNEL_LABELS } from './export-types';
import { timezoneOffsetMinutes } from '#/utils/report-time';

const MINUTE_MS = 60_000;
const encoder = new TextEncoder();

const pad2 = (n: number) => String(n).padStart(2, '0');

function toZonedParts(isoOrMs: number | string, offsetMinutes: number) {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  const d = new Date(ms + offsetMinutes * MINUTE_MS);
  return {
    day: pad2(d.getUTCDate()),
    hour: pad2(d.getUTCHours()),
    minute: pad2(d.getUTCMinutes()),
    month: pad2(d.getUTCMonth() + 1),
    second: pad2(d.getUTCSeconds()),
    year: String(d.getUTCFullYear()),
  };
}

export function formatOffsetLabel(timezone: string): string {
  const matched = /^UTC([+-]\d{2}:\d{2})$/.exec(timezone);
  if (matched) return matched[1]!;
  const offset = timezoneOffsetMinutes(timezone);
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/** Escape CSV cell and neutralize spreadsheet formula injection per PRD 3.1.6 */
function escapeCsvCell(raw: string): string {
  let value = raw ?? '';
  if (/^[=+\-@\t\r]/.test(value)) {
    value = `'${value}`;
  }
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function sanitizeFileSegment(raw: string, maxLen = 40): string {
  const cleaned = raw
    .replaceAll(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .replaceAll(/\s+/g, ' ')
    .trim();
  const safe = cleaned || 'unknown';
  return safe.length > maxLen ? safe.slice(0, maxLen).trim() : safe;
}

function formatMessageBody(message: MockChatMessage): string {
  if (message.attachmentType) {
    const caption = message.content?.trim();
    let token = '[不支持的消息类型]';
    switch (message.attachmentType) {
      case 'file': {
        token = message.attachmentName ? `[文件] ${message.attachmentName}` : '[文件]';
        break;
      }
      case 'image': {
        token = '[图片]';
        break;
      }
      case 'location': {
        token = '[位置]';
        break;
      }
      case 'sticker': {
        token = '[贴图]';
        break;
      }
      case 'video': {
        token = '[视频]';
        break;
      }
      case 'voice': {
        token = '[语音]';
        break;
      }
      default: {
        token = '[不支持的消息类型]';
      }
    }
    return caption ? `${token} ${caption}` : token;
  }
  return message.content;
}

function mapSender(
  message: MockChatMessage,
  customerFallbackName: string,
): { name: string; type: 'Account' | 'System' | 'User' } {
  switch (message.kind) {
    case 'customer': {
      return {
        name: message.senderName || customerFallbackName,
        type: 'User',
      };
    }
    case 'system':
    case 'welcome': {
      return { name: 'System', type: 'System' };
    }
    case 'auto-reply': {
      return {
        name: message.senderName || '自动回复',
        type: 'Account',
      };
    }
    case 'ai':
    case 'human':
    default: {
      return {
        name: message.senderName || '客服',
        type: 'Account',
      };
    }
  }
}

function isExportableMessage(message: MockChatMessage): boolean {
  if (message.kind === 'failed' || message.kind === 'internal-note') return false;
  if (message.recalled) return false;
  return true;
}

export function sessionHasValidBusinessMessage(session: MockChatSession): boolean {
  return session.messages.some(
    (msg) =>
      !msg.recalled &&
      (msg.kind === 'customer' || msg.kind === 'human' || msg.kind === 'ai' || msg.kind === 'auto-reply'),
  );
}

export function buildZipFileName(requestedAt: string, timezone: string): string {
  const offset = timezoneOffsetMinutes(timezone);
  const p = toZonedParts(requestedAt, offset);
  return `ChatScale_${p.year}${p.month}${p.day}_${p.hour}${p.minute}${p.second}.zip`;
}

export interface ZipEntryInput {
  content: Uint8Array;
  name: string;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i += 1) {
    crc = crcTable[(crc ^ data[i]!) & 0xFF]! ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Zero-dependency standard ZIP (STORE mode) builder with UTF-8 filename flag (bit 11)
 * so Chinese, English, Thai, and Burmese filenames extract cleanly on Windows/macOS.
 */
export function buildZipBlob(entries: ZipEntryInput[]): Blob {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1F) << 11) |
    ((now.getMinutes() & 0x3F) << 5) |
    ((now.getSeconds() >> 1) & 0x1F);
  const dosDate =
    (((Math.max(now.getFullYear(), 1980) - 1980) & 0x7F) << 9) |
    (((now.getMonth() + 1) & 0x0F) << 5) |
    (now.getDate() & 0x1F);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.content;
    const checksum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034B50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014B50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // compression: STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054B50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], { type: 'application/zip' });
}

/**
 * Generate customer CSV files inside a ZIP archive strictly following PRD 3.1.5 & 3.1.6.
 */
export function buildExportZipForTask(
  task: ExportTaskRecord,
  matchedSessions: MockChatSession[],
): { blob: Blob; customerCount: number; fileName: string } {
  const offset = timezoneOffsetMinutes(task.requesterTimezone);
  const completedAt = task.completedAt || task.requestedAt;
  const completedParts = toZonedParts(completedAt, offset);
  const downloadDateStr = `${completedParts.year}/${completedParts.month}/${completedParts.day} ${completedParts.hour}:${completedParts.minute}:${completedParts.second}`;
  const timezoneLabel = formatOffsetLabel(task.requesterTimezone);

  // Deduplicate sessions by ID then group by customerId
  const uniqueSessions = new Map<string, MockChatSession>();
  for (const session of matchedSessions) {
    if (!uniqueSessions.has(session.id)) {
      uniqueSessions.set(session.id, session);
    }
  }

  const byCustomer = new Map<string, MockChatSession[]>();
  for (const session of uniqueSessions.values()) {
    const list = byCustomer.get(session.customerId) ?? [];
    list.push(session);
    byCustomer.set(session.customerId, list);
  }

  interface CustomerExportItem {
    channelTypeLabel: string;
    csvBytes: Uint8Array;
    customerId: string;
    displayName: string;
    firstDateYmd: string;
    lastDateYmd: string;
    lastMessageMs: number;
  }

  const customerItems: CustomerExportItem[] = [];

  for (const [customerId, sessions] of byCustomer.entries()) {
    const orderedEvents: Array<{
      instanceId: string;
      instanceName: string;
      message: MockChatMessage;
      orderIndex: number;
      sentMs: number;
    }> = [];

    let seq = 0;
    for (const session of sessions) {
      for (const message of session.messages) {
        if (!isExportableMessage(message)) continue;
        orderedEvents.push({
          instanceId: session.channelInstanceId,
          instanceName: session.channelInstanceName,
          message,
          orderIndex: seq++,
          sentMs: Date.parse(message.sentAt),
        });
      }
    }

    if (orderedEvents.length === 0) continue;

    // Sort ascending by sentAt, keeping original order for identical timestamps
    orderedEvents.sort((a, b) => (a.sentMs !== b.sentMs ? a.sentMs - b.sentMs : a.orderIndex - b.orderIndex));

    // Account names: deduplicated by instanceId in order of first appearance
    const seenInstances = new Set<string>();
    const instanceNames: string[] = [];
    for (const ev of orderedEvents) {
      if (!seenInstances.has(ev.instanceId)) {
        seenInstances.add(ev.instanceId);
        instanceNames.push(ev.instanceName);
      }
    }

    const firstSession = sessions[0]!;
    const displayName = firstSession.customerName?.trim() || customerId;
    const firstParts = toZonedParts(orderedEvents[0]!.sentMs, offset);
    const lastParts = toZonedParts(orderedEvents[orderedEvents.length - 1]!.sentMs, offset);

    const rows: string[][] = [
      ['账号名称', instanceNames.join('; '), '', '', ''],
      ['时区', timezoneLabel, '', '', ''],
      ['下载日期', downloadDateStr, '', '', ''],
      ['发送者类型', '发送者名称', '发送日期', '发送时间', '消息内容'],
    ];

    for (const ev of orderedEvents) {
      const p = toZonedParts(ev.sentMs, offset);
      const sender = mapSender(ev.message, displayName);
      rows.push([
        sender.type,
        sender.name,
        `${p.year}/${p.month}/${p.day}`,
        `${p.hour}:${p.minute}:${p.second}`,
        formatMessageBody(ev.message),
      ]);
    }

    const csvText = `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}`;
    customerItems.push({
      channelTypeLabel: EXPORT_CHANNEL_LABELS[firstSession.channelType],
      csvBytes: encoder.encode(csvText),
      customerId,
      displayName,
      firstDateYmd: `${firstParts.year}${firstParts.month}${firstParts.day}`,
      lastDateYmd: `${lastParts.year}${lastParts.month}${lastParts.day}`,
      lastMessageMs: orderedEvents[orderedEvents.length - 1]!.sentMs,
    });
  }

  // Sort customers by last message descending, then customerId ascending
  customerItems.sort((a, b) =>
    b.lastMessageMs !== a.lastMessageMs
      ? b.lastMessageMs - a.lastMessageMs
      : a.customerId.localeCompare(b.customerId),
  );

  const entries: ZipEntryInput[] = customerItems.map((item, idx) => {
    const seqNum = String(idx + 1).padStart(4, '0');
    const safeChannel = sanitizeFileSegment(item.channelTypeLabel, 20);
    const safeCustomer = sanitizeFileSegment(item.displayName, 36);
    const csvName = `${seqNum}_${safeChannel}_${safeCustomer}_${item.firstDateYmd}_${item.lastDateYmd}.csv`;
    return { content: item.csvBytes, name: csvName };
  });

  const fileName = task.fileName || buildZipFileName(task.requestedAt, task.requesterTimezone);
  return {
    blob: buildZipBlob(entries),
    customerCount: entries.length,
    fileName,
  };
}
