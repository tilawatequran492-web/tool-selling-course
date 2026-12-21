export interface PublicCourseItem {
  id: string;
  dayNumber: number;
  videoNumber: number;
  title: string;
  description: string;
  thumbnailUrl: string;
  duration: string;
  resolutionLabel: '1080p HD' | '4K UHD';
  qualities: string[];
  sortOrder: number;
  isPublished: boolean;
  isUnlocked: boolean;
}

export function formatDayVideoLabel(dayNumber: number, videoNumber: number): string {
  return `DAY ${dayNumber} · VIDEO ${videoNumber}`;
}

export function formatLessonBadge(video: {
  category?: 'daily' | 'extra';
  customLabel?: string;
  dayNumber: number;
  videoNumber: number;
}): string {
  if (video.category === 'extra') {
    const label = (video.customLabel || '').trim();
    return (label || 'Extra Class').toUpperCase();
  }
  return formatDayVideoLabel(video.dayNumber, video.videoNumber);
}

export function buildDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';
  let os = 'Device';
  if (/android/i.test(ua)) os = 'Android Phone';
  else if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipad/i.test(ua)) os = 'iPad';
  else if (/windows/i.test(ua)) os = 'Windows PC';
  else if (/macintosh|mac os/i.test(ua)) os = 'Mac';
  else if (/linux/i.test(ua)) os = 'Linux PC';

  let browser = 'Browser';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = 'Opera';
  else if (/firefox/i.test(ua)) browser = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

export function sortVideosSequentially<T extends { sortOrder: number; dayNumber: number; videoNumber: number }>(
  videos: T[]
): T[] {
  return [...videos].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    if (a.dayNumber !== b.dayNumber) return a.dayNumber - b.dayNumber;
    return a.videoNumber - b.videoNumber;
  });
}

export function calculateUnlockProgress(videos: { isUnlocked: boolean }[]): {
  unlocked: number;
  total: number;
  percent: number;
} {
  const total = videos.length;
  if (total === 0) return { unlocked: 0, total: 0, percent: 0 };
  const unlocked = videos.filter((v) => v.isUnlocked).length;
  return {
    unlocked,
    total,
    percent: Math.round((unlocked / total) * 100),
  };
}

export function getClientStatus(client: {
  isGloballyUnlocked: boolean;
  unlockedCount: number;
  lastLoginAt: string | null;
}): 'unlocked' | 'partial' | 'locked' {
  if (client.isGloballyUnlocked) return 'unlocked';
  if (client.unlockedCount > 0) return 'partial';
  return 'locked';
}

export function filterClientsByQueryAndStatus<
  T extends { email: string; isGloballyUnlocked: boolean; unlockedCount: number; lastLoginAt: string | null }
>(clients: T[], query: string, filter: 'all' | 'unlocked' | 'locked' | 'active'): T[] {
  const q = query.trim().toLowerCase();
  return clients.filter((client) => {
    if (q && !client.email.toLowerCase().includes(q)) return false;
    if (filter === 'unlocked') return client.isGloballyUnlocked || client.unlockedCount > 0;
    if (filter === 'locked') return !client.isGloballyUnlocked && client.unlockedCount === 0;
    if (filter === 'active') return Boolean(client.lastLoginAt);
    return true;
  });
}

export function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function isValidCourseEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 254;
}
