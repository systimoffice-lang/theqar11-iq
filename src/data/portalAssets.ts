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
