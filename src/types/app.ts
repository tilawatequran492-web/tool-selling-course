export type VideoCategory = 'daily' | 'extra';
export type DevicePolicy = 'replace_old' | 'block_new';

export interface PublicCourseVideo {
  id: string;
  category: VideoCategory;
  customLabel: string;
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
  hasVideo: boolean;
  isUnlocked: boolean;
}

export interface ClientUser {
  email: string;
  isApproved: boolean;
  isGloballyUnlocked: boolean;
  unlockedCount?: number;
  totalPublished?: number;
  maxDevices?: number;
  activeDeviceCount?: number;
}

export interface PlaybackPayload {
  streamUrl: string;
  expiresAt: string;
  watermarkEmail: string;
  watermarkDevice?: string;
  qualities: string[];
  activeQuality: string;
  isExternalStream: boolean;
  externalUrl: string | null;
  video: PublicCourseVideo;
  prevVideo: PublicCourseVideo | null;
  nextVideo: PublicCourseVideo | null;
}

export interface AdminVideoRecord {
  id: string;
  category: VideoCategory;
  customLabel: string;
  dayNumber: number;
  videoNumber: number;
  title: string;
  description: string;
  thumbnailUrl: string;
  videoAssetType: 'local' | 'external';
  videoAssetId: string;
  hasVideo: boolean;
  duration: string;
  resolutionLabel: '1080p HD' | '4K UHD';
  qualities: string[];
  sortOrder: number;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminDeviceRecord {
  id: string;
  label: string;
  firstSeenAt: string;
  lastSeenAt: string;
  blocked: boolean;
}

export interface AdminClientRecord {
  id: string;
  email: string;
  isGloballyUnlocked: boolean;
  maxDevices: number;
  devicePolicy: DevicePolicy;
  devices: AdminDeviceRecord[];
  unlockedVideoIds: string[];
  unlockedCount: number;
  activeSessionCount: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminOverviewResponse {
  videos: AdminVideoRecord[];
  clients: AdminClientRecord[];
  envOverride: boolean;
  adminUpdatedAt: string | null;
  activeClientSessions: number;
}

