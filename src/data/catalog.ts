export type VideoAspectRatio = 'landscape' | 'portrait' | 'square';
export type VideoSourceType = 'mp4' | 'm3u8' | 'gdrive' | 'upload' | 'demo';

export interface VideoItem {
  id: number;
  slug: string;
  title: string;
  creator: string;
  category: string;
  description: string;
  isFree?: boolean;
  price: number;
  currency: string;
  priceLabel: string;
  views: number;
  durationSec: number;
  durationLabel: string;
  aspectRatio: VideoAspectRatio;
  sourceType?: VideoSourceType;
  videoUrl?: string;
  originalUrl?: string;
  thumbUrl?: string;
  coverAccent: string;
  coverSecondary: string;
}

export const SITE_NAME = 'WAKUBWA TU';
export const DEFAULT_LOGO_URL = '/assets/aistudio/IMG-20261213-WA0065_7abcd57e.jpg';
export const FREE_PREVIEW_SECONDS = 3;

export const DEFAULT_CATEGORIES: string[] = [
  'Wakubwa Tu',
  'Trending',
  'Bongo Flava',
  'Vichekesho',
  'Burudani',
];

export const INITIAL_CATALOG: VideoItem[] = [
  {
    id: 5006,
    slug: 'kung-fuu-soccer-prabhas-empire',
    title: 'Kung fuu Soccer — Prabhas Empire',
    creator: 'Wakubwa Tu',
    category: 'Trending',
    description:
      'Tazama video kamili moja kwa moja ndani ya app. Preview bure sekunde 3 kisha lipia kufungua.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 15420,
    durationSec: 0,
    durationLabel: 'Auto',
    aspectRatio: 'landscape',
    sourceType: 'gdrive',
    videoUrl: '/api/gdrive-stream/18CpmGubfqKe0SX5kFi5kw1RrHcpFDC-u',
    originalUrl:
      'https://drive.google.com/file/d/18CpmGubfqKe0SX5kFi5kw1RrHcpFDC-u/view?usp=drivesdk',
    thumbUrl: '/api/gdrive-thumb/18CpmGubfqKe0SX5kFi5kw1RrHcpFDC-u',
    coverAccent: '#ff0000',
    coverSecondary: '#18181b',
  },
  {
    id: 5005,
    slug: 'bongo-studio-exclusive-dar',
    title: 'Studio Session ya Usiku — Mazungumzo & Wimbo wa Wakubwa Tu Dar',
    creator: 'Konde & Wana Studio',
    category: 'Wakubwa Tu',
    description:
      'Matukio kamili ndani ya studio usiku wa manane — maongezi mazito ya watu wazima na wimbo mpya usio na udhibiti.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 13886,
    durationSec: 215,
    durationLabel: '03:35',
    aspectRatio: 'landscape',
    sourceType: 'demo',
    thumbUrl: '/src/assets/images/bongo_studio_session_1797193115804.jpg',
    coverAccent: '#10B981',
    coverSecondary: '#064E3B',
  },
  {
    id: 5004,
    slug: 'dar-live-concert-backstage',
    title: 'Tamasha la Usiku Dar — Matukio ya Backstage (18+)',
    creator: 'Bongo Live TV',
    category: 'Trending',
    description:
      'Shangwe la mashabiki usiku mzima na matukio ya kipekee ya nyuma ya pazia kabla ya kupanda jukwaani.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 9420,
    durationSec: 280,
    durationLabel: '04:40',
    aspectRatio: 'landscape',
    sourceType: 'demo',
    thumbUrl: '/src/assets/images/bongo_live_concert_1797193114454.jpg',
    coverAccent: '#059669',
    coverSecondary: '#0F172A',
  },
  {
    id: 5003,
    slug: 'dar-street-dance-challenge',
    title: 'Vijana wa Dar Wakichana Rooftop — Dance Battle Kali',
    creator: 'Dar Street Vibes',
    category: 'Trending',
    description:
      'Pambano la dance juu ya ghorofa katikati ya jiji la Dar es Salaam jua likizama.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 7815,
    durationSec: 190,
    durationLabel: '03:10',
    aspectRatio: 'portrait',
    sourceType: 'demo',
    thumbUrl: '/src/assets/images/bongo_street_dance_1797193115489.jpg',
    coverAccent: '#D97706',
    coverSecondary: '#1C1917',
  },
  {
    id: 5002,
    slug: 'vichekesho-usiku-wa-kicheko',
    title: 'Stand-Up Comedy Dar (18+) — Utani Mpya Usio na Kichujio',
    creator: 'Cheka Bongo Club',
    category: 'Vichekesho',
    description:
      'Onyesho maalum la usiku la vichekesho vya watu wazima kuhusu maisha ya mjini na mahusiano.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 6540,
    durationSec: 245,
    durationLabel: '04:05',
    aspectRatio: 'landscape',
    sourceType: 'demo',
    thumbUrl: '/src/assets/images/bongo_comedy_stage_1797193115590.jpg',
    coverAccent: '#E11D48',
    coverSecondary: '#1F1218',
  },
  {
    id: 5001,
    slug: 'ocean-beats-rooftop-dj-set',
    title: 'Ocean Beats After-Hours Mix — Amapiano & Bongo Mixtape',
    creator: 'DJ Mzuka Official',
    category: 'Bongo Flava',
    description:
      'Mixtape ya usiku pembeni ya Bahari ya Hindi yenye midundo mikali ya klabu.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 5390,
    durationSec: 320,
    durationLabel: '05:20',
    aspectRatio: 'landscape',
    sourceType: 'demo',
    thumbUrl: '/src/assets/images/bongo_dj_rooftop_1797193114268.jpg',
    coverAccent: '#10B981',
    coverSecondary: '#0C192C',
  },
  {
    id: 5000,
    slug: 'kariakoo-cinema-bts-shoot',
    title: 'Nyuma ya Kamera Kariakoo — Utengenezaji wa Filamu Mpya',
    creator: 'Swahili Cinema Lab',
    category: 'Burudani',
    description:
      'Tazama jinsi timu ya waongozaji ilivyorekodi kipande cha filamu katikati ya mitaa ya jiji.',
    price: 1000,
    currency: 'TZS',
    priceLabel: 'TSh 1,000',
    views: 4920,
    durationSec: 205,
    durationLabel: '03:25',
    aspectRatio: 'landscape',
    sourceType: 'demo',
    thumbUrl: '/src/assets/images/bongo_cinema_bts_1797193115415.jpg',
    coverAccent: '#F59E0B',
    coverSecondary: '#171717',
  },
];
