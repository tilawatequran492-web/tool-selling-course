import { buildDeviceLabel } from '../utils/course';

const DEVICE_STORAGE_KEY = 'tsc_device_id';

function generateOpaqueDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `d_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return `d_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function getClientDeviceInfo(): { deviceId: string; deviceLabel: string } {
  let deviceId = '';
  try {
    deviceId = window.localStorage.getItem(DEVICE_STORAGE_KEY) || '';
    if (!deviceId || deviceId.length < 12) {
      deviceId = generateOpaqueDeviceId();
      window.localStorage.setItem(DEVICE_STORAGE_KEY, deviceId);
    }
  } catch {
    deviceId = generateOpaqueDeviceId();
  }

  const deviceLabel = buildDeviceLabel(typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return { deviceId, deviceLabel };
}
