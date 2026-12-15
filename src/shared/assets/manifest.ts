export interface AssetEntry {
  key: string;
  src: string;
  altVi: string;
  altEn: string;
  aspect: '16:9' | '4:3' | '1:1';
  category: 'hero' | 'discipline' | 'facility';
}

export const ASSET_MANIFEST: Record<string, AssetEntry> = {
  hero: {
    key: 'hero',
    src: '/src/assets/images/hero_kinetiq_studio_1797328182405.jpg',
    altVi: 'Không gian tập luyện đa bộ môn KINETIQ với ánh sáng tự nhiên và đường chạy năng lượng',
    altEn: 'KINETIQ multi-sport architectural training hall in natural morning daylight',
    aspect: '16:9',
    category: 'hero',
  },
  gym: {
    key: 'gym',
    src: '/src/assets/images/discipline_gym_zone_1797328181228.jpg',
    altVi: 'Khu vực Gym & Sức mạnh trang bị giàn rack thi đấu và bánh tạ chuẩn',
    altEn: 'KINETIQ Gym and Strength zone with competition racks and calibrated plates',
    aspect: '4:3',
    category: 'discipline',
  },
  yoga: {
    key: 'yoga',
    src: '/src/assets/images/discipline_yoga_studio_1797328182477.jpg',
    altVi: 'Studio Yoga sàn gỗ sồi đón sáng tự nhiên',
    altEn: 'Daylit natural oak Yoga studio at KINETIQ',
    aspect: '4:3',
    category: 'discipline',
  },
  pilates: {
    key: 'pilates',
    src: '/src/assets/images/discipline_pilates_reformer_1797328183569.jpg',
    altVi: 'Studio Pilates Reformer với hệ thống 8 máy đồng bộ',
    altEn: 'Pilates Reformer studio with aligned oak and graphite machines',
    aspect: '4:3',
    category: 'discipline',
  },
  dance: {
    key: 'dance',
    src: '/src/assets/images/discipline_shuffle_dance_1797328184193.jpg',
    altVi: 'Studio Shuffle Dance với hệ thống gương toàn khổ và sàn đàn hồi',
    altEn: 'Shuffle Dance studio with full-height mirrors and sprung concrete floor',
    aspect: '4:3',
    category: 'discipline',
  },
  facility: {
    key: 'facility',
    src: '/src/assets/images/facility_pt_lounge_1797328184115.jpg',
    altVi: 'Toàn cảnh tổ hợp KINETIQ: quầy lễ tân đá tự nhiên, đường chạy PT và các studio kính',
    altEn: 'KINETIQ flagship interior showcasing reception desk, PT turf lane, and glass studios',
    aspect: '16:9',
    category: 'facility',
  },
};

export function getAssetForKey(key?: string): AssetEntry {
  if (key && ASSET_MANIFEST[key]) return ASSET_MANIFEST[key];
  return ASSET_MANIFEST.facility;
}
