import heroRoyalHallImg from '../assets/images/hero_royal_hall_1796558067651.jpg';
import newsPortalLaunchImg from '../assets/images/news_portal_launch_1796558066140.jpg';
import newsCommunityAidImg from '../assets/images/news_community_aid_1796558066014.jpg';
import newsInclusionRegistryImg from '../assets/images/news_inclusion_registry_1796558067897.jpg';
import newsOfficialGatheringImg from '../assets/images/news_official_gathering_1796558067651.jpg';

export {
  heroRoyalHallImg,
  newsPortalLaunchImg,
  newsCommunityAidImg,
  newsInclusionRegistryImg,
  newsOfficialGatheringImg,
};

export interface NewsImagePreset {
  id: string;
  label: string;
  url: string;
}

export const NEWS_IMAGE_PRESETS: NewsImagePreset[] = [
  {
    id: 'portal-launch',
    label: 'قاعة البوابة المركزية',
    url: newsPortalLaunchImg,
  },
  {
    id: 'community-aid',
    label: 'خدمة المواطنين والاستقبال',
    url: newsCommunityAidImg,
  },
  {
    id: 'inclusion-registry',
    label: 'سجلات الشمول والمعاملات',
    url: newsInclusionRegistryImg,
  },
  {
    id: 'official-gathering',
    label: 'اللقاءات الرسمية والبيانات',
    url: newsOfficialGatheringImg,
  },
];

const FALLBACK_GALLERY = [
  newsPortalLaunchImg,
  newsCommunityAidImg,
  newsInclusionRegistryImg,
  newsOfficialGatheringImg,
];

/**
 * Ensures every news & announcement card always resolves to a high-craft image.
 */
export function resolveNewsImage(image?: string | null, index = 0): string {
  const trimmed = String(image || '').trim();
  if (trimmed) return trimmed;
  return FALLBACK_GALLERY[Math.abs(index) % FALLBACK_GALLERY.length];
}

export function sanitizeLogoUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.length > 150000) return '';
  if (
    /^https?:\/\//i.test(value) ||
    value.startsWith('/assets/') ||
    value.startsWith('./')
  ) {
    return value;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(value)) {
    return value;
  }
  return '';
}

export function sanitizeChantAudioUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.length > 1500) return '';
  if (
    /^https?:\/\//i.test(value) ||
    value.startsWith('/assets/') ||
    value.startsWith('./')
  ) {
    return value;
  }
  return '';
}

export async function optimizeLogoImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_FILE');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('IMAGE_READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    el.src = dataUrl;
  });

  const maxSide = 256;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round((img.width || maxSide) * scale));
  const height = Math.max(1, Math.round((img.height || maxSide) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS_UNAVAILABLE');
  }
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  // Prefer crisp PNG (preserves transparency); fall back to compressed WebP/JPEG if needed
  const pngOut = canvas.toDataURL('image/png');
  if (pngOut.length <= 135000) return pngOut;

  for (const quality of [0.9, 0.8, 0.68]) {
    const webpOut = canvas.toDataURL('image/webp', quality);
    if (webpOut.length <= 135000 && webpOut.startsWith('data:image/webp')) {
      return webpOut;
    }
  }

  for (const quality of [0.88, 0.75, 0.6]) {
    const jpgOut = canvas.toDataURL('image/jpeg', quality);
    if (jpgOut.length <= 135000) return jpgOut;
  }

  throw new Error('IMAGE_TOO_LARGE');
}

export function sanitizeNotificationImageUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.length > 150000) return '';
  if (
    /^https?:\/\//i.test(value) ||
    value.startsWith('/assets/') ||
    value.startsWith('./') ||
    value.startsWith('/pwa-')
  ) {
    return value;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(value)) {
    return value;
  }
  return '';
}

export async function optimizeNotificationImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_FILE');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('IMAGE_READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    el.src = dataUrl;
  });

  const maxSide = 720;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round((img.width || maxSide) * scale));
  const height = Math.max(1, Math.round((img.height || maxSide) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS_UNAVAILABLE');
  }
  ctx.fillStyle = '#072219';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  for (const quality of [0.82, 0.72, 0.6, 0.48]) {
    const jpgOut = canvas.toDataURL('image/jpeg', quality);
    if (jpgOut.length <= 95000) return jpgOut;
  }

  throw new Error('IMAGE_TOO_LARGE');
}

export function sanitizeCitizenPhotoUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.length > 150000) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/i.test(value)) {
    return value;
  }
  return '';
}

export async function optimizeCitizenAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_FILE');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('IMAGE_READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    el.src = dataUrl;
  });

  const srcW = Math.max(1, img.naturalWidth || img.width || 1);
  const srcH = Math.max(1, img.naturalHeight || img.height || 1);
  const cropSide = Math.min(srcW, srcH);
  const sx = Math.max(0, Math.floor((srcW - cropSide) / 2));
  const sy = Math.max(0, Math.floor((srcH - cropSide) / 2));

  const targetSide = 360;
  const canvas = document.createElement('canvas');
  canvas.width = targetSide;
  canvas.height = targetSide;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS_UNAVAILABLE');
  }

  ctx.fillStyle = '#072c23';
  ctx.fillRect(0, 0, targetSide, targetSide);
  ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, targetSide, targetSide);

  for (const quality of [0.84, 0.72, 0.58]) {
    const webpOut = canvas.toDataURL('image/webp', quality);
    if (webpOut.length <= 95000 && webpOut.startsWith('data:image/webp')) {
      return webpOut;
    }
  }

  for (const quality of [0.84, 0.72, 0.58, 0.45]) {
    const jpgOut = canvas.toDataURL('image/jpeg', quality);
    if (jpgOut.length <= 95000) {
      return jpgOut;
    }
  }

  throw new Error('IMAGE_TOO_LARGE');
}


