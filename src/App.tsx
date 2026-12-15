import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, KeyRound, Lock, Moon, Play, Search, Sun } from 'lucide-react';
import { AdminPanel, type SiteConfigPayload } from './components/AdminPanel';
import { FloatingWhatsApp } from './components/FloatingWhatsApp';
import { ManualKeyPage, type ManualAccessState } from './components/ManualKeyPage';
import { PaymentModal } from './components/PaymentModal';
import { VideoPlayer } from './components/VideoPlayer';
import { VideoThumbnail } from './components/VideoThumbnail';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_LOGO_URL,
  FREE_PREVIEW_SECONDS,
  INITIAL_CATALOG,
  SITE_NAME,
  type VideoItem,
} from './data/catalog';
import { TRANSLATIONS, type Lang } from './i18n';

const STORAGE_UNLOCKED_KEY = 'wakubwatu_unlocked_videos_v1';
const STORAGE_ALL_UNLOCKED_KEY = 'wakubwatu_all_unlocked_v1';
const STORAGE_MANUAL_TOKEN_KEY = 'wakubwatu_manual_token_v1';
const STORAGE_LANG_KEY = 'wakubwatu_lang_v1';
const STORAGE_THEME_KEY = 'wakubwatu_theme_v1';
const STORAGE_VISITOR_ID_KEY = 'wakubwatu_visitor_id_v1';

const SILA_TECH_WHATSAPP_URL = 'https://wa.me/255789661031';

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_VISITOR_ID_KEY);
    if (existing) return existing;
    const created = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(STORAGE_VISITOR_ID_KEY, created);
    return created;
  } catch {
    return `v_${Date.now().toString(36)}`;
  }
}

function loadUnlockedIds(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_UNLOCKED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

function loadAllUnlocked(): boolean {
  try {
    return localStorage.getItem(STORAGE_ALL_UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

function getInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'en' || saved === 'sw') return saved;
  } catch {
    // ignore
  }
  return 'sw';
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

function extractVideoSlugFromLocation(): string | null {
  try {
    const pathname = window.location.pathname;
    if (pathname.startsWith('/video/')) {
      return decodeURIComponent(pathname.slice('/video/'.length).replace(/\/+$/, '')) || null;
    }
    const qSlug = new URLSearchParams(window.location.search).get('slug');
    return qSlug || null;
  } catch {
    return null;
  }
}

export default function App() {
  const [catalog, setCatalog] = useState<VideoItem[]>(INITIAL_CATALOG);
  const [unlockedIds, setUnlockedIds] = useState<number[]>(() => loadUnlockedIds());
  const [allUnlocked, setAllUnlocked] = useState<boolean>(() => loadAllUnlocked());
  const [lang, setLang] = useState<Lang>(() => getInitialLang());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getInitialTheme());
  const [selectedCategory, setSelectedCategory] = useState<string>('Zote');
  const [searchQuery, setSearchQuery] = useState('');
  const [routePath, setRoutePath] = useState<string>(() => window.location.pathname || '/');
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  // Dynamic site config from Admin Panel
  const [siteConfig, setSiteConfig] = useState<SiteConfigPayload>({
    freePreviewEnabled: true,
    freePreviewSeconds: FREE_PREVIEW_SECONDS,
    unlockMode: 'all',
    allAccessPrice: 1000,
    manualKeyPath: '/key',
    logoUrl: DEFAULT_LOGO_URL,
    categories: DEFAULT_CATEGORIES,
  });

  const [manualAccess, setManualAccess] = useState<ManualAccessState | null>(null);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payScope, setPayScope] = useState<'single' | 'all'>('single');

  // Silent 7-tap counter on the website logo icon to open /utamu
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);
  const visitTrackedRef = useRef(false);
  const visitorId = useMemo(() => getOrCreateVisitorId(), []);

  const t = TRANSLATIONS[lang];
  const isUtamuRoute = routePath === '/utamu' || routePath.startsWith('/utamu/');
  const normalizedKeyPath = siteConfig.manualKeyPath || '/key';
  const isManualKeyRoute =
    !isUtamuRoute &&
    (routePath === normalizedKeyPath ||
      routePath.startsWith(`${normalizedKeyPath}/`) ||
      routePath === '/key' ||
      routePath.startsWith('/key/'));
  const isVideoRoute = !isUtamuRoute && !isManualKeyRoute && routePath.startsWith('/video/');

  // Sync dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  // Dynamically sync favicon & apple-touch-icon whenever admin changes logoUrl
  useEffect(() => {
    const href = siteConfig.logoUrl || DEFAULT_LOGO_URL;
    const iconSelectors = ['link[rel="icon"]', 'link[rel="apple-touch-icon"]'];
    iconSelectors.forEach((selector) => {
      let el = document.querySelector<HTMLLinkElement>(selector);
      if (!el) {
        el = document.createElement('link');
        el.rel = selector.includes('apple') ? 'apple-touch-icon' : 'icon';
        document.head.appendChild(el);
      }
      el.href = href;
    });
  }, [siteConfig.logoUrl]);

  // Listen to browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const nextPath = window.location.pathname || '/';
      setRoutePath(nextPath);
      const slug = extractVideoSlugFromLocation();
      if (slug) {
        const idx = catalog.findIndex((v) => v.slug === slug);
        if (idx >= 0) {
          setCurrentIndex(idx);
          setPreviewEnded(false);
          setPayModalOpen(false);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [catalog]);

  const trackVisitorAction = useCallback(
    (
      action: string,
      extra?: { videoId?: number; videoTitle?: string; pagePath?: string; countHit?: boolean }
    ) => {
      fetch('/api/track-visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId,
          action,
          pagePath: extra?.pagePath ?? window.location.pathname,
          videoId: extra?.videoId,
          videoTitle: extra?.videoTitle,
          countHit: extra?.countHit ?? false,
        }),
      }).catch(() => {});
    },
    [visitorId]
  );

  // Load persisted catalog, site config, manual key token status, and track initial visit
  useEffect(() => {
    fetch('/api/site-config')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          setSiteConfig({
            freePreviewEnabled:
              typeof data.freePreviewEnabled === 'boolean' ? data.freePreviewEnabled : true,
            freePreviewSeconds:
              typeof data.freePreviewSeconds === 'number' && data.freePreviewSeconds > 0
                ? data.freePreviewSeconds
                : FREE_PREVIEW_SECONDS,
            unlockMode: data.unlockMode === 'single' ? 'single' : 'all',
            allAccessPrice:
              typeof data.allAccessPrice === 'number' && data.allAccessPrice >= 100
                ? data.allAccessPrice
                : 1000,
            manualKeyPath:
              typeof data.manualKeyPath === 'string' && data.manualKeyPath.trim()
                ? data.manualKeyPath
                : '/key',
            logoUrl: data.logoUrl || DEFAULT_LOGO_URL,
            categories:
              Array.isArray(data.categories) && data.categories.length > 0
                ? data.categories
                : DEFAULT_CATEGORIES,
          });
        }
      })
      .catch(() => {});

    fetch('/api/videos')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok && Array.isArray(data.videos) && data.videos.length > 0) {
          setCatalog(data.videos);
          const slug = extractVideoSlugFromLocation();
          if (slug) {
            const idx = data.videos.findIndex((v: VideoItem) => v.slug === slug);
            if (idx >= 0) setCurrentIndex(idx);
          }
        }
      })
      .catch(() => {});

    try {
      const savedToken = localStorage.getItem(STORAGE_MANUAL_TOKEN_KEY);
      if (savedToken) {
        fetch(`/api/manual-requests/status?token=${encodeURIComponent(savedToken)}`)
          .then((r) => r.json())
          .then((data) => {
            if (data?.ok && data?.request) {
              setManualAccess(data.request);
            }
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }

    if (!visitTrackedRef.current) {
      visitTrackedRef.current = true;
      const p = window.location.pathname || '/';
      const initialAction =
        p === '/utamu'
          ? 'Amefungua Admin'
          : p.startsWith('/video/')
          ? 'Amefungua Video Link'
          : p === '/key' || p.startsWith('/key/')
          ? 'Amefungua Link ya Key'
          : 'Amefungua Tovuti';
      trackVisitorAction(initialAction, { pagePath: p, countHit: true });
    }
  }, [trackVisitorAction]);

  const currentVideo: VideoItem = catalog[currentIndex] || catalog[0] || INITIAL_CATALOG[0];
  const isVideoFree = (v: VideoItem) => Boolean(v.isFree || v.price === 0);

  const hasManualAllAccess =
    manualAccess?.status === 'approved' &&
    (manualAccess.grantType === 'all' || !manualAccess.videoLimit);
  const hasManualLimitedAccess =
    manualAccess?.status === 'approved' &&
    manualAccess.grantType === 'limited' &&
    Boolean(manualAccess.videoLimit);

  const isManualVideoAllowed = (videoId: number) => {
    if (!hasManualLimitedAccess || !manualAccess) return false;
    if (manualAccess.watchedVideoIds.includes(videoId)) return true;
    return manualAccess.watchedVideoIds.length < (manualAccess.videoLimit || 0);
  };

  const isVideoUnlocked = (v: VideoItem) =>
    isVideoFree(v) ||
    hasManualAllAccess ||
    isManualVideoAllowed(v.id) ||
    allUnlocked ||
    unlockedIds.includes(v.id);

  const isCurrentPaid = isVideoUnlocked(currentVideo);
  const isCurrentFree = isVideoFree(currentVideo);

  const allAccessPriceNum = Math.max(100, siteConfig.allAccessPrice || 1000);
  const allAccessPriceLabel = `TSh ${allAccessPriceNum.toLocaleString()}`;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(unlockedIds));
    } catch {
      // ignore
    }
  }, [unlockedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ALL_UNLOCKED_KEY, allUnlocked ? '1' : '0');
    } catch {
      // ignore
    }
  }, [allUnlocked]);

  const navigateTo = (nextPath: string) => {
    try {
      window.history.pushState({}, '', nextPath);
    } catch {
      // ignore
    }
    setRoutePath(nextPath);
  };

  const handleLogoTap = (e: React.MouseEvent) => {
    e.preventDefault();
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current) {
      window.clearTimeout(logoTapTimerRef.current);
    }

    if (logoTapCountRef.current >= 7) {
      logoTapCountRef.current = 0;
      navigateTo('/utamu');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 2500);

    // Normal single tap navigates home if on another route
    if (isUtamuRoute || isVideoRoute || isManualKeyRoute) {
      navigateTo('/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filterCategories = useMemo(
    () => ['Zote', ...siteConfig.categories],
    [siteConfig.categories]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      const catMatch = selectedCategory === 'Zote' || item.category === selectedCategory;
      const searchMatch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return catMatch && searchMatch;
    });
  }, [catalog, selectedCategory, searchQuery]);

  const handleOpenPay = (preferredScope?: 'single' | 'all') => {
    if (isCurrentPaid) return;
    setPayScope(preferredScope || siteConfig.unlockMode || 'single');
    setPayModalOpen(true);
    trackVisitorAction('Amefungua Malipo', {
      videoTitle: currentVideo.title,
      pagePath: routePath,
    });
  };

  const handleSelectVideo = (index: number) => {
    if (index < 0 || index >= catalog.length) return;
    const nextVideo = catalog[index];
    const nextPath = `/video/${encodeURIComponent(nextVideo.slug)}`;
    setCurrentIndex(index);
    setPreviewEnded(false);
    setPayModalOpen(false);
    navigateTo(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    trackVisitorAction('Amechagua Video', {
      videoId: nextVideo.id,
      videoTitle: nextVideo.title,
      pagePath: nextPath,
      countHit: true,
    });
  };

  const handlePlayStarted = (video: VideoItem) => {
    trackVisitorAction('Anaplay Video', {
      videoTitle: video.title,
      pagePath: routePath,
    });

    if (
      !isVideoFree(video) &&
      hasManualLimitedAccess &&
      manualAccess?.requestToken &&
      !manualAccess.watchedVideoIds.includes(video.id)
    ) {
      fetch('/api/manual-requests/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: manualAccess.requestToken,
          videoId: video.id,
        }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.request) {
            setManualAccess(data.request);
          }
        })
        .catch(() => {});
    }
  };

  const handlePreviewEnded = () => {
    if (isCurrentPaid) return;
    setPreviewEnded(true);
    setPayScope(siteConfig.unlockMode || 'single');
    setPayModalOpen(true);
    trackVisitorAction('Preview Imeisha (Anaombwa Malipo)', {
      videoTitle: currentVideo.title,
      pagePath: routePath,
    });
  };

  const handlePaymentSuccess = (videoId: number, purchaseType: 'single' | 'all') => {
    setUnlockedIds((prev) => (prev.includes(videoId) ? prev : [...prev, videoId]));
    if (purchaseType === 'all') {
      setAllUnlocked(true);
    }
    setPreviewEnded(false);
    setPayModalOpen(false);
    trackVisitorAction(
      purchaseType === 'all' ? 'Amefanikiwa Kulipia Zote' : 'Amefanikiwa Kulipia Video',
      {
        videoTitle: currentVideo.title,
        pagePath: routePath,
      }
    );
  };

  const handleManualRequestSaved = useCallback((req: ManualAccessState) => {
    setManualAccess(req);
    try {
      localStorage.setItem(STORAGE_MANUAL_TOKEN_KEY, req.requestToken);
    } catch {
      // ignore
    }
  }, []);

  const handleNavFilter = (cat: string) => {
    if (isUtamuRoute || isManualKeyRoute) {
      navigateTo('/');
    }
    setSelectedCategory(cat);
    window.setTimeout(() => {
      const el = document.getElementById('video-catalog-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 40);
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-[#f9f9f9] dark:bg-[#090B0D] text-[#0f0f0f] dark:text-[#f4f6f8] pb-16 md:pb-0 transition-colors">
      {/* Top Navigation Bar — Android-friendly 3-Zone Contract (NO public Admin/Key links) */}
      <header className="sticky top-0 z-40 h-14 bg-white dark:bg-[#121619] border-b border-[#e5e5e5] dark:border-white/10">
        <div className="max-w-[1280px] h-full mx-auto px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Wordmark + Dynamic Logo (7 taps opens /utamu silently) */}
          <a
            href="/"
            onClick={handleLogoTap}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27aa4c] rounded-lg select-none"
          >
            <img
              src={siteConfig.logoUrl || DEFAULT_LOGO_URL}
              alt={`${SITE_NAME} logo`}
              className="w-8 h-8 rounded-full object-cover border border-[#e5e5e5] dark:border-white/15 shrink-0"
            />
            <span className="font-display font-bold text-sm sm:text-base md:text-lg tracking-tight text-[#0f0f0f] dark:text-white whitespace-nowrap">
              {SITE_NAME}
            </span>
          </a>

          {/* Zone 2: Clean Public Nav Links (NO Admin/Key links!) */}
          <nav
            aria-label="Categories"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#606060] dark:text-zinc-400"
          >
            {siteConfig.categories.slice(0, 2).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleNavFilter(cat)}
                className="hover:text-[#0f0f0f] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {cat}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNavFilter('Zote')}
              className="hover:text-[#0f0f0f] dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.navAll}
            </button>
          </nav>

          {/* Zone 3: Compact Language + Theme Switchers & Primary Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'sw' ? 'en' : 'sw'))}
              aria-label="Switch language"
              className="h-8 px-2.5 rounded-lg bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-[11px] font-bold text-[#0f0f0f] dark:text-white cursor-pointer whitespace-nowrap"
            >
              {lang === 'sw' ? 'SW' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
              aria-label="Switch theme"
              className="w-8 h-8 rounded-lg bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-[#0f0f0f] dark:text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {!isUtamuRoute &&
              !isManualKeyRoute &&
              (isCurrentPaid ? (
                <button
                  type="button"
                  onClick={() => handleNavFilter('Zote')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#27aa4c]/40 text-xs font-bold text-[#27aa4c] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {isCurrentFree ? t.freeBadge : t.unlocked}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleOpenPay('single')}
                  style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                  className="px-3 sm:px-4 py-1.5 rounded-full text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer hover:opacity-95 transition-opacity"
                >
                  {`${t.pay} · ${currentVideo.priceLabel}`}
                </button>
              ))}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 w-full">
        {isUtamuRoute ? (
          <AdminPanel
            lang={lang}
            videos={catalog}
            categories={siteConfig.categories}
            freePreviewEnabled={siteConfig.freePreviewEnabled}
            unlockMode={siteConfig.unlockMode}
            allAccessPrice={siteConfig.allAccessPrice}
            manualKeyPath={siteConfig.manualKeyPath}
            logoUrl={siteConfig.logoUrl}
            onVideoAdded={(updated, created) => {
              setCatalog(updated);
              const idx = updated.findIndex((v) => v.id === created.id);
              if (idx >= 0) setCurrentIndex(idx);
            }}
            onVideoUpdated={(updated) => {
              setCatalog(updated);
            }}
            onVideoDeleted={(updated) => {
              setCatalog(updated);
              if (currentIndex >= updated.length) {
                setCurrentIndex(0);
              }
            }}
            onSiteConfigChange={(cfg) => setSiteConfig(cfg)}
            onSelectVideo={(videoId) => {
              const idx = catalog.findIndex((v) => v.id === videoId);
              if (idx >= 0) handleSelectVideo(idx);
            }}
            onBack={() => navigateTo('/')}
          />
        ) : isManualKeyRoute ? (
          <ManualKeyPage
            lang={lang}
            logoUrl={siteConfig.logoUrl}
            visitorId={visitorId}
            existingRequest={manualAccess}
            onRequestSaved={handleManualRequestSaved}
            onEnterVideos={() => navigateTo('/')}
          />
        ) : (
          <div className="max-w-[1280px] mx-auto px-3 sm:px-5 pt-3 sm:pt-5 pb-10">
            {manualAccess?.status === 'approved' && (
              <div className="mb-3 px-3.5 py-2.5 rounded-[10px] bg-[#f0fff4] dark:bg-emerald-500/12 border border-[#bbf7d0] dark:border-emerald-500/30 text-[#166534] dark:text-emerald-200 text-xs md:text-sm flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <KeyRound className="w-4 h-4 text-[#27aa4c] shrink-0" />
                  {hasManualAllAccess
                    ? 'Ruhusa ya Admin: Video Zote Zimefunguliwa!'
                    : `Ruhusa ya Admin: Video ${manualAccess.watchedVideoIds.length} / ${manualAccess.videoLimit} zimetumika`}
                </span>
              </div>
            )}

            {!isCurrentPaid && (
              <div className="mb-3 px-3.5 py-2.5 rounded-[10px] bg-[#fff3cd] dark:bg-amber-500/12 border border-[#ffe69c] dark:border-amber-500/25 text-[#664d03] dark:text-amber-200 text-xs md:text-sm flex items-center justify-between gap-4">
                <p>
                  {siteConfig.freePreviewEnabled ? (
                    <>
                      {t.previewHintPrefix}{' '}
                      <strong>
                        {t.previewHintSec} {siteConfig.freePreviewSeconds}
                      </strong>{' '}
                      →{' '}
                      {siteConfig.unlockMode === 'all'
                        ? t.previewHintSuffix
                        : t.previewHintSingleSuffix}
                    </>
                  ) : (
                    t.noPreviewHint
                  )}
                </p>
                <span className="hidden sm:inline text-xs font-semibold tabular-nums whitespace-nowrap shrink-0">
                  {catalog.length} videos
                </span>
              </div>
            )}

            {/* Primary Layout: Clean Wide Player (Choose Video sidebar removed) */}
            <section className="max-w-[980px] mx-auto">
              <div className="min-w-0">
                <VideoPlayer
                  lang={lang}
                  video={currentVideo}
                  isPaid={isCurrentPaid}
                  freePreviewEnabled={siteConfig.freePreviewEnabled}
                  freePreviewSeconds={siteConfig.freePreviewSeconds}
                  previewEnded={previewEnded}
                  onPreviewEnded={handlePreviewEnded}
                  onOpenPay={() => handleOpenPay()}
                  onPlayStarted={handlePlayStarted}
                />

                <div className="pt-3.5 pb-4 border-b border-[#e5e5e5] dark:border-white/10">
                  <h1 className="font-display text-lg md:text-xl font-bold text-[#0f0f0f] dark:text-white leading-snug text-balance">
                    {currentVideo.title}
                  </h1>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs md:text-sm text-[#606060] dark:text-zinc-400 flex flex-wrap items-center gap-2">
                      <span>{currentVideo.creator}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {currentVideo.views.toLocaleString()} {t.views}
                      </span>
                      <span aria-hidden="true">·</span>
                      <strong
                        className={`tabular-nums ${
                          isCurrentFree ? 'text-[#27aa4c]' : 'text-[#0f0f0f] dark:text-white'
                        }`}
                      >
                        {isCurrentFree ? t.freeBadge : currentVideo.priceLabel}
                      </strong>
                    </div>

                    {isCurrentPaid ? (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#27aa4c]/30 text-xs font-bold text-[#27aa4c] whitespace-nowrap">
                        <CheckCircle2 className="w-4 h-4" />
                        {isCurrentFree
                          ? t.watchFree
                          : allUnlocked || hasManualAllAccess
                          ? t.allUnlockedBadge
                          : t.videoUnlocked}
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenPay('single')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-[#0f0f0f] dark:text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5 text-[#27aa4c]" />
                          {t.pay} · {currentVideo.priceLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenPay('all')}
                          style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-white text-xs font-bold whitespace-nowrap cursor-pointer hover:opacity-95 transition-opacity"
                        >
                          {t.payAll} · {allAccessPriceLabel}
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="mt-2.5 text-xs md:text-sm text-[#606060] dark:text-zinc-400 leading-relaxed">
                    {currentVideo.description}
                  </p>
                </div>
              </div>
            </section>

            {/* Full Catalog Grid — Video zote (NO duration or ratio badges on cards) */}
            <section
              id="video-catalog-section"
              className="mt-8 pt-6 border-t border-[#e5e5e5] dark:border-white/10"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                <h2 className="font-display text-lg md:text-xl font-bold text-[#0f0f0f] dark:text-white">
                  {t.allVideos}
                </h2>

                <div className="relative w-full md:w-64">
                  <Search className="w-4 h-4 text-[#606060] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    aria-label={t.searchPlaceholder}
                    className="w-full rounded-lg bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 pl-9 pr-3 py-2 text-sm text-[#0f0f0f] dark:text-white placeholder:text-[#606060] dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#27aa4c]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#efefef] dark:bg-[#121619]">
                  {filterCategories.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#1e242a] text-[#0f0f0f] dark:text-white shadow-xs'
                            : 'text-[#606060] dark:text-zinc-400 hover:text-[#0f0f0f] dark:hover:text-white'
                        }`}
                      >
                        {cat === 'Zote' ? t.allCategoryLabel : cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="rounded-xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 p-8 text-center">
                  <p className="text-sm text-[#606060] dark:text-zinc-400">{t.noVideosFound}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('Zote');
                      setSearchQuery('');
                    }}
                    className="mt-3 px-4 py-2 rounded-lg bg-[#0f0f0f] dark:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    {t.showAllVideos}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:gap-5 md:gap-6">
                  {filteredCatalog.map((item) => {
                    const realIdx = catalog.findIndex((v) => v.id === item.id);
                    const isActive = realIdx === currentIndex;
                    const itemFree = isVideoFree(item);
                    const itemUnlocked = isVideoUnlocked(item);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectVideo(realIdx)}
                        className="group text-left cursor-pointer flex flex-col min-w-0"
                      >
                        {/* Tall Full-Bleed Poster Card */}
                        <div
                          className={`relative w-full aspect-[2/3] sm:aspect-[3/4] rounded-2xl overflow-hidden bg-[#111] border-2 shadow-sm transition-all duration-150 group-hover:-translate-y-0.5 ${
                            isActive
                              ? 'border-[#ff0000]'
                              : 'border-transparent group-hover:border-[#e5e5e5] dark:group-hover:border-white/25'
                          }`}
                        >
                          <VideoThumbnail video={item} posterOnly />
                          <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 bg-black/20">
                            <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/95 text-[#ff0000] flex items-center justify-center shadow-md">
                              <Play className="w-5 h-5 fill-current ml-0.5" />
                            </span>
                          </span>
                        </div>

                        {/* Caption & Price Outside Below the Card */}
                        <div className="pt-2 sm:pt-2.5 px-0.5 space-y-1 min-w-0">
                          <h3 className="font-display font-semibold text-xs sm:text-sm md:text-[15px] text-[#0f0f0f] dark:text-white leading-snug line-clamp-2">
                            {item.title}
                          </h3>
                          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs">
                            <span className="text-[#606060] dark:text-zinc-400 truncate">
                              {item.category} · {item.views.toLocaleString()} {t.views}
                            </span>
                            <span
                              className={`font-bold tabular-nums whitespace-nowrap shrink-0 ${
                                itemUnlocked ? 'text-[#27aa4c]' : 'text-[#ff0000]'
                              }`}
                            >
                              {itemFree
                                ? t.freeBadge
                                : itemUnlocked
                                ? t.unlocked
                                : item.priceLabel}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Footer — Powered by WAKUBWA TU · Sila Tech (WhatsApp 255789661031) */}
      <footer className="py-5 px-4 text-center text-xs text-[#888] dark:text-zinc-500">
        {t.footerPowered} {SITE_NAME} ·{' '}
        <a
          href={SILA_TECH_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-[#27aa4c] hover:underline"
        >
          Sila Tech
        </a>
      </footer>

      {/* Mobile Compact Sticky Pay Bar (Individual Video Price + All-Access Price) */}
      {!isCurrentPaid && !isUtamuRoute && !isManualKeyRoute && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 px-3 bg-white/97 dark:bg-[#121619]/97 border-t border-[#e5e5e5] dark:border-white/10 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => handleOpenPay('single')}
            className="flex-1 py-2 px-3 rounded-full bg-[#f0f0f0] dark:bg-white/10 text-[#0f0f0f] dark:text-white font-bold text-xs whitespace-nowrap cursor-pointer truncate"
          >
            {t.pay} · {currentVideo.priceLabel}
          </button>
          <button
            type="button"
            onClick={() => handleOpenPay('all')}
            style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
            className="flex-1 py-2 px-3 rounded-full text-white font-bold text-xs whitespace-nowrap cursor-pointer truncate"
          >
            {t.unlockFull} · {allAccessPriceLabel}
          </button>
        </div>
      )}

      {/* Floating WhatsApp Button (Channel + Support) */}
      {!isUtamuRoute && !isManualKeyRoute && <FloatingWhatsApp lang={lang} />}

      {/* Centered Payment Modal with working Back Button */}
      <PaymentModal
        isOpen={payModalOpen}
        lang={lang}
        video={currentVideo}
        logoUrl={siteConfig.logoUrl}
        unlockMode={siteConfig.unlockMode}
        allAccessPrice={allAccessPriceNum}
        initialPurchaseType={payScope}
        onBack={() => setPayModalOpen(false)}
        onSuccess={handlePaymentSuccess}
      />
    </div>
  );
}
