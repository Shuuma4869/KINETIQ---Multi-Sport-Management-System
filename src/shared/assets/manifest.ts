import heroKinetiqImg from '../../assets/images/hero_kinetiq_studio_1797328182405.webp';
import gymZoneImg from '../../assets/images/discipline_gym_zone_1797328181228.webp';
import yogaStudioImg from '../../assets/images/discipline_yoga_studio_1797328182477.webp';
import pilatesReformerImg from '../../assets/images/discipline_pilates_reformer_1797328183569.webp';
import shuffleDanceImg from '../../assets/images/discipline_shuffle_dance_1797328184193.webp';
import facilityPtLoungeImg from '../../assets/images/facility_pt_lounge_1797328184115.webp';
import timetableHeroImg from '../../assets/images/hero_timetable_class_1797441104874.webp';
import trainersHeroImg from '../../assets/images/hero_trainers_coaching_1797441113483.webp';
import plansHeroImg from '../../assets/images/hero_plans_membership_1797441124680.webp';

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
    src: heroKinetiqImg,
    altVi: 'Không gian tập luyện đa bộ môn KINETIQ với ánh sáng tự nhiên và đường chạy năng lượng',
    altEn: 'KINETIQ multi-sport architectural training hall in natural morning daylight',
    aspect: '16:9',
    category: 'hero',
  },
  gym: {
    key: 'gym',
    src: gymZoneImg,
    altVi: 'Khu vực Gym & Sức mạnh trang bị giàn rack thi đấu và bánh tạ chuẩn',
    altEn: 'KINETIQ Gym and Strength zone with competition racks and calibrated plates',
    aspect: '4:3',
    category: 'discipline',
  },
  yoga: {
    key: 'yoga',
    src: yogaStudioImg,
    altVi: 'Studio Yoga sàn gỗ sồi đón sáng tự nhiên',
    altEn: 'Daylit natural oak Yoga studio at KINETIQ',
    aspect: '4:3',
    category: 'discipline',
  },
  pilates: {
    key: 'pilates',
    src: pilatesReformerImg,
    altVi: 'Studio Pilates Reformer với hệ thống 8 máy đồng bộ',
    altEn: 'Pilates Reformer studio with aligned oak and graphite machines',
    aspect: '4:3',
    category: 'discipline',
  },
  dance: {
    key: 'dance',
    src: shuffleDanceImg,
    altVi: 'Studio Shuffle Dance với hệ thống gương toàn khổ và sàn đàn hồi',
    altEn: 'Shuffle Dance studio with full-height mirrors and sprung concrete floor',
    aspect: '4:3',
    category: 'discipline',
  },
  facility: {
    key: 'facility',
    src: facilityPtLoungeImg,
    altVi: 'Toàn cảnh tổ hợp KINETIQ: quầy lễ tân đá tự nhiên, đường chạy PT và các studio kính',
    altEn: 'KINETIQ flagship interior showcasing reception desk, PT turf lane, and glass studios',
    aspect: '16:9',
    category: 'facility',
  },
  pt: {
    key: 'pt',
    src: facilityPtLoungeImg,
    altVi: 'Khu vực Huấn luyện cá nhân 1-1 và đường chạy chức năng tại KINETIQ',
    altEn: 'Private 1-on-1 personal training turf lane at KINETIQ',
    aspect: '16:9',
    category: 'facility',
  },
  timetableHero: {
    key: 'timetableHero',
    src: timetableHeroImg,
    altVi: 'Không khí lớp tập nhóm KINETIQ với ánh sáng tự nhiên buổi sáng',
    altEn: 'KINETIQ sunlit group studio class in motion',
    aspect: '16:9',
    category: 'hero',
  },
  trainersHero: {
    key: 'trainersHero',
    src: trainersHeroImg,
    altVi: 'Huấn luyện viên chuyên môn KINETIQ đồng hành hướng dẫn kỹ thuật trực tiếp',
    altEn: 'Certified KINETIQ coaches guiding form during session',
    aspect: '16:9',
    category: 'hero',
  },
  plansHero: {
    key: 'plansHero',
    src: plansHeroImg,
    altVi: 'Không gian sảnh đón tiếp và lounge hội viên KINETIQ',
    altEn: 'KINETIQ concierge reception and athletic member lounge',
    aspect: '16:9',
    category: 'hero',
  },
};

export function getAssetForKey(key?: string): AssetEntry {
  if (key && ASSET_MANIFEST[key]) return ASSET_MANIFEST[key];
  return ASSET_MANIFEST.facility;
}
