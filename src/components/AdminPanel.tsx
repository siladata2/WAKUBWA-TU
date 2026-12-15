import Hls from 'hls.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Film,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Menu,
  Minus,
  MonitorSmartphone,
  Pencil,
  Play,
  Plus,
  PlusCircle,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  Video as VideoIcon,
  Wallet,
  X,
} from 'lucide-react';
import {
  DEFAULT_LOGO_URL,
  SITE_NAME,
  type VideoAspectRatio,
  type VideoItem,
  type VideoSourceType,
} from '../data/catalog';
import { TRANSLATIONS, type Lang } from '../i18n';
import { formatTime } from '../utils/phone';
import { detectAspectRatio } from './VideoPlayer';
import { VideoThumbnail } from './VideoThumbnail';

export interface SiteConfigPayload {
  freePreviewEnabled: boolean;
  freePreviewSeconds: number;
  unlockMode: 'all' | 'single';
  allAccessPrice: number;
  manualKeyPath: string;
  logoUrl: string;
  categories: string[];
}

export interface VisitorRecord {
  visitorId: string;
  ip: string;
  device: string;
  userAgent: string;
  action: string;
  pagePath: string;
  videoTitle?: string;
  visitsCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface ManualRequestRecord {
  id: string;
  requestToken: string;
  name: string;
  phone: string;
  visitorId: string;
  ip: string;
  device: string;
  status: 'pending' | 'approved' | 'rejected';
  grantType: 'all' | 'limited';
  videoLimit: number | null;
  watchedVideoIds: number[];
  createdAt: number;
  updatedAt: number;
}

interface OrderRecord {
  orderId: string;
  pageId: number;
  slug: string;
  videoTitle: string;
  phone: string;
  amount: number;
  status: 'pending' | 'completed' | 'failed';
  createdAt: number;
  completedAt?: number;
  sandbox: boolean;
}

interface AdminStatsData {
  totalVisits: number;
  todayVisits: number;
  uniqueVisitorsCount: number;
  paidCount: number;
  pendingCount: number;
  totalRevenue: number;
  orders: OrderRecord[];
  visitors: VisitorRecord[];
}

interface AdminPanelProps {
  lang: Lang;
  videos: VideoItem[];
  categories: string[];
  freePreviewEnabled: boolean;
  unlockMode: 'all' | 'single';
  allAccessPrice: number;
  manualKeyPath: string;
  logoUrl: string;
  onVideoAdded: (updated: VideoItem[], created: VideoItem) => void;
  onVideoUpdated: (updated: VideoItem[], edited: VideoItem) => void;
  onVideoDeleted: (updated: VideoItem[]) => void;
  onSiteConfigChange: (cfg: SiteConfigPayload) => void;
  onSelectVideo: (videoId: number) => void;
  onBack: () => void;
}

type AdminSection =
  | 'catalog'
  | 'editor'
  | 'visitors'
  | 'manualKeys'
  | 'settings'
  | 'stats'
  | 'security';

const ADMIN_TOKEN_KEY = 'wakubwatu_admin_token';
const SAMPLE_DRIVE_URL =
  'https://drive.google.com/file/d/18CpmGubfqKe0SX5kFi5kw1RrHcpFDC-u/view?usp=drivesdk';

export function AdminPanel({
  lang,
  videos,
  categories,
  freePreviewEnabled,
  unlockMode,
  allAccessPrice,
  manualKeyPath,
  logoUrl,
  onVideoAdded,
  onVideoUpdated,
  onVideoDeleted,
  onSiteConfigChange,
  onSelectVideo,
  onBack,
}: AdminPanelProps) {
  const t = TRANSLATIONS[lang];

  const [adminToken, setAdminToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isCheckingSession, setIsCheckingSession] = useState(Boolean(adminToken));
  const [isUnlocked, setIsUnlocked] = useState(false);

  const [activeSection, setActiveSection] = useState<AdminSection>('catalog');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');

  // PIN login state
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  // Change PIN state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinChangeMsg, setPinChangeMsg] = useState<string | null>(null);
  const [pinChangeErr, setPinChangeErr] = useState<string | null>(null);
  const [isChangingPin, setIsChangingPin] = useState(false);

  // Settings & Categories state
  const [logoInput, setLogoInput] = useState(logoUrl);
  const [allPriceInput, setAllPriceInput] = useState(String(allAccessPrice || 1000));
  const [manualPathInput, setManualPathInput] = useState(manualKeyPath || '/key');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsErr, setSettingsErr] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  // Analytics, Visitors & Orders state
  const [stats, setStats] = useState<AdminStatsData | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [orderFilter, setOrderFilter] = useState<'all' | 'completed' | 'pending'>('all');
  const [visitorSearch, setVisitorSearch] = useState('');

  // Manual Key Requests state
  const [manualRequests, setManualRequests] = useState<ManualRequestRecord[]>([]);
  const [isLoadingManual, setIsLoadingManual] = useState(false);
  const [limitInputs, setLimitInputs] = useState<Record<string, string>>({});
  const [manualActionId, setManualActionId] = useState<string | null>(null);
  const [manualMsg, setManualMsg] = useState<string | null>(null);
  const [copiedKeyLink, setCopiedKeyLink] = useState(false);

  // Add / Edit video state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [sourceMode, setSourceMode] = useState<'link' | 'upload'>('link');
  const [rawLink, setRawLink] = useState('');
  const [playableUrl, setPlayableUrl] = useState('');
  const [sourceType, setSourceType] = useState<VideoSourceType>('mp4');

  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('Wakubwa Tu');
  const [category, setCategory] = useState<string>(categories[0] || 'Wakubwa Tu');
  const [isFreeVideo, setIsFreeVideo] = useState(false);
  const [price, setPrice] = useState('1000');
  const [durationSec, setDurationSec] = useState(0);
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('landscape');
  const [description, setDescription] = useState('');

  const [thumbMode, setThumbMode] = useState<'auto' | 'upload' | 'link'>('auto');
  const [thumbUrl, setThumbUrl] = useState('');
  const [thumbLinkInput, setThumbLinkInput] = useState('');

  const [isProbing, setIsProbing] = useState(false);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isUploadingThumb, setIsUploadingThumb] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [updatingVideoId, setUpdatingVideoId] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const probeVideoRef = useRef<HTMLVideoElement | null>(null);
  const hlsProbeRef = useRef<Hls | null>(null);

  useEffect(() => {
    setLogoInput(logoUrl);
  }, [logoUrl]);

  useEffect(() => {
    setAllPriceInput(String(allAccessPrice || 1000));
  }, [allAccessPrice]);

  useEffect(() => {
    setManualPathInput(manualKeyPath || '/key');
  }, [manualKeyPath]);

  useEffect(() => {
    if (categories.length > 0 && !categories.includes(category)) {
      setCategory(categories[0]);
    }
  }, [categories, category]);

  useEffect(() => {
    if (!adminToken) {
      setIsCheckingSession(false);
      setIsUnlocked(false);
      return;
    }
    fetch('/api/admin/check-session', {
      headers: { 'X-Admin-Token': adminToken },
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok) {
          setIsUnlocked(true);
        } else {
          setAdminToken('');
          try {
            sessionStorage.removeItem(ADMIN_TOKEN_KEY);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => setIsUnlocked(false))
      .finally(() => setIsCheckingSession(false));
  }, [adminToken]);

  const authHeaders = useCallback(
    (extra?: Record<string, string>) => ({
      ...(extra || {}),
      'X-Admin-Token': adminToken,
    }),
    [adminToken]
  );

  const fetchStats = useCallback(async () => {
    if (!adminToken) return;
    setIsLoadingStats(true);
    try {
      const res = await fetch('/api/admin/stats', {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data?.ok) {
        setStats({
          totalVisits: Number(data.totalVisits || 0),
          todayVisits: Number(data.todayVisits || 0),
          uniqueVisitorsCount: Number(data.uniqueVisitorsCount || 0),
          paidCount: Number(data.paidCount || 0),
          pendingCount: Number(data.pendingCount || 0),
          totalRevenue: Number(data.totalRevenue || 0),
          orders: Array.isArray(data.orders) ? data.orders : [],
          visitors: Array.isArray(data.visitors) ? data.visitors : [],
        });
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingStats(false);
    }
  }, [adminToken, authHeaders]);

  const fetchManualRequests = useCallback(async () => {
    if (!adminToken) return;
    setIsLoadingManual(true);
    try {
      const res = await fetch('/api/admin/manual-requests', {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.requests)) {
        setManualRequests(data.requests);
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingManual(false);
    }
  }, [adminToken, authHeaders]);

  useEffect(() => {
    if (isUnlocked) {
      fetchStats();
      fetchManualRequests();
    }
  }, [isUnlocked, activeSection, fetchStats, fetchManualRequests]);

  const filteredVideos = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.creator.toLowerCase().includes(q)
    );
  }, [videos, catalogSearch]);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setIsVerifyingPin(true);
    setPinError(null);
    try {
      const res = await fetch('/api/admin/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.token) {
        setPinError(t.pinWrong);
        return;
      }
      setAdminToken(data.token);
      try {
        sessionStorage.setItem(ADMIN_TOKEN_KEY, data.token);
      } catch {
        // ignore
      }
      setIsUnlocked(true);
      setPinInput('');
    } catch {
      setPinError(t.pinWrong);
    } finally {
      setIsVerifyingPin(false);
    }
  };

  const handleLockAdmin = () => {
    setIsUnlocked(false);
    setAdminToken('');
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // ignore
    }
    onBack();
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinChangeErr(null);
    setPinChangeMsg(null);
    if (!currentPin.trim() || newPin.trim().length < 4) {
      setPinChangeErr(
        lang === 'sw'
          ? 'Weka PIN ya sasa na PIN mpya yenye angalau herufi/namba 4.'
          : 'Enter current PIN and a new PIN with at least 4 characters.'
      );
      return;
    }

    setIsChangingPin(true);
    try {
      const res = await fetch('/api/admin/change-pin', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ currentPin: currentPin.trim(), newPin: newPin.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setPinChangeErr(data?.error || t.pinWrong);
        return;
      }
      setCurrentPin('');
      setNewPin('');
      setPinChangeMsg(t.pinSaved);
    } catch {
      setPinChangeErr('Hitilafu imetokea.');
    } finally {
      setIsChangingPin(false);
    }
  };

  const updateSettings = async (patch: Partial<SiteConfigPayload>, successText: string) => {
    setIsSavingSettings(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        onSiteConfigChange({
          freePreviewEnabled: data.freePreviewEnabled,
          freePreviewSeconds: data.freePreviewSeconds,
          unlockMode: data.unlockMode || 'all',
          allAccessPrice: Number(data.allAccessPrice || allAccessPrice || 1000),
          manualKeyPath: data.manualKeyPath || manualKeyPath || '/key',
          logoUrl: data.logoUrl,
          categories: data.categories,
        });
        setSettingsMsg(successText);
        setManualMsg(successText);
      } else {
        setSettingsErr(data?.error || 'Imeshindwa kubadili mpangilio.');
      }
    } catch {
      setSettingsErr('Hitilafu imetokea.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleToggleFreePreview = () => {
    const next = !freePreviewEnabled;
    updateSettings(
      { freePreviewEnabled: next },
      next ? 'Free preview sekunde 3 imewashwa (ON).' : 'Free preview sekunde 3 imezimwa (OFF).'
    );
  };

  const handleSetUnlockMode = (mode: 'all' | 'single') => {
    updateSettings(
      { unlockMode: mode },
      mode === 'all'
        ? 'Malipo sasa yatafungua VIDEO ZOTE kwa malipo moja!'
        : 'Malipo sasa ni ya video moja moja.'
    );
  };

  const handleSaveAllAccessPrice = (nextVal?: number) => {
    const clean = Math.max(100, Math.round(nextVal ?? (Number(allPriceInput) || 1000)));
    setAllPriceInput(String(clean));
    updateSettings(
      { allAccessPrice: clean },
      `Bei ya kufungua video zote sasa ni TSh ${clean.toLocaleString()}!`
    );
  };

  const handleSaveManualKeyPath = () => {
    updateSettings(
      { manualKeyPath: manualPathInput.trim() || '/key' },
      'Path ya Key ya siri imehifadhiwa!'
    );
  };

  const handleApproveManual = async (id: string, grantType: 'all' | 'limited') => {
    setManualActionId(id);
    setManualMsg(null);
    const limitNum = Math.max(1, Math.round(Number(limitInputs[id] || 3) || 3));
    try {
      const res = await fetch(`/api/admin/manual-requests/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          grantType,
          ...(grantType === 'limited' ? { videoLimit: limitNum } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ok && Array.isArray(data.requests)) {
        setManualRequests(data.requests);
        setManualMsg(
          grantType === 'all'
            ? 'Mtumiaji amekubaliwa kufungua VIDEO ZOTE!'
            : `Mtumiaji amekubaliwa kutazama video ${limitNum}.`
        );
      }
    } catch {
      // ignore
    } finally {
      setManualActionId(null);
    }
  };

  const handleRejectManual = async (id: string) => {
    setManualActionId(id);
    setManualMsg(null);
    try {
      const res = await fetch(`/api/admin/manual-requests/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.ok && Array.isArray(data.requests)) {
        setManualRequests(data.requests);
        setManualMsg('Ombi limekataliwa.');
      }
    } catch {
      // ignore
    } finally {
      setManualActionId(null);
    }
  };

  const handleDeleteManual = async (id: string) => {
    setManualActionId(id);
    try {
      const res = await fetch(`/api/admin/manual-requests/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.ok && Array.isArray(data.requests)) {
        setManualRequests(data.requests);
      }
    } catch {
      // ignore
    } finally {
      setManualActionId(null);
    }
  };

  const handleSaveLogoUrl = (targetLogo: string) => {
    const clean = targetLogo.trim();
    if (!clean) return;
    setLogoInput(clean);
    updateSettings({ logoUrl: clean }, 'Logo, Icon na Favicon ya tovuti vimebadilishwa!');
  };

  const handleLogoFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingLogo(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: authHeaders(),
        body: fd,
      });
      const data = await res.json();
      if (data?.ok && data?.url) {
        handleSaveLogoUrl(data.url);
      } else {
        setSettingsErr(data?.error || 'Imeshindwa kupakia logo.');
      }
    } catch {
      setSettingsErr('Hitilafu wakati wa kupakia logo.');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    setIsSavingCategory(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: clean }),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        onSiteConfigChange({
          freePreviewEnabled,
          freePreviewSeconds: 3,
          unlockMode,
          allAccessPrice,
          manualKeyPath,
          logoUrl,
          categories: data.categories,
        });
        setNewCategoryName('');
        setSettingsMsg(`Kategoria "${clean}" imeongezwa.`);
      } else {
        setSettingsErr(data?.error || 'Imeshindwa kuongeza kategoria.');
      }
    } catch {
      setSettingsErr('Hitilafu imetokea.');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (name: string) => {
    setIsSavingCategory(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      const res = await fetch(`/api/admin/categories/${encodeURIComponent(name)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        onSiteConfigChange({
          freePreviewEnabled,
          freePreviewSeconds: 3,
          unlockMode,
          allAccessPrice,
          manualKeyPath,
          logoUrl,
          categories: data.categories,
        });
        setSettingsMsg(`Kategoria "${name}" imefutwa.`);
      } else {
        setSettingsErr(data?.error || 'Imeshindwa kufuta kategoria.');
      }
    } catch {
      setSettingsErr('Hitilafu imetokea.');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const captureFrameFromProbe = async (seekRatio = 0.15): Promise<string | null> => {
    const vid = probeVideoRef.current;
    if (!vid || !vid.videoWidth || !vid.videoHeight) return null;

    const targetTime =
      vid.duration && Number.isFinite(vid.duration)
        ? Math.min(Math.max(0.8, vid.duration * seekRatio), Math.max(0.8, vid.duration - 0.5))
        : 1.5;

    return new Promise((resolve) => {
      let settled = false;
      const finish = async () => {
        if (settled) return;
        settled = true;
        try {
          const canvas = document.createElement('canvas');
          const maxW = 960;
          const scale = Math.min(1, maxW / vid.videoWidth);
          canvas.width = Math.round(vid.videoWidth * scale);
          canvas.height = Math.round(vid.videoHeight * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          const uploadRes = await fetch('/api/upload-thumbnail', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ dataUrl }),
          });
          const uploadJson = await uploadRes.json();
          if (uploadJson?.ok && uploadJson?.url) {
            resolve(uploadJson.url);
          } else {
            resolve(dataUrl);
          }
        } catch {
          resolve(null);
        }
      };

      const onSeeked = () => {
        vid.removeEventListener('seeked', onSeeked);
        finish();
      };
      vid.addEventListener('seeked', onSeeked);
      try {
        vid.currentTime = targetTime;
      } catch {
        finish();
      }
      window.setTimeout(() => {
        vid.removeEventListener('seeked', onSeeked);
        finish();
      }, 3500);
    });
  };

  const inspectMediaElement = async (
    url: string,
    detectedType: VideoSourceType,
    fallbackThumb?: string
  ) => {
    if (hlsProbeRef.current) {
      hlsProbeRef.current.destroy();
      hlsProbeRef.current = null;
    }

    const vid = probeVideoRef.current;
    if (!vid) return;

    setStatusNote(
      lang === 'sw'
        ? 'Inasoma muda, ratio (YouTube/TikTok), na kutengeneza thumbnail…'
        : 'Detecting duration, aspect ratio, and generating thumbnail…'
    );

    return new Promise<void>((resolve) => {
      let done = false;
      const cleanup = () => {
        vid.removeEventListener('loadeddata', onLoaded);
        vid.removeEventListener('error', onErr);
      };

      const onLoaded = async () => {
        if (done) return;
        done = true;
        cleanup();

        const detectedDuration =
          vid.duration && Number.isFinite(vid.duration) ? Math.round(vid.duration) : 0;
        setDurationSec(detectedDuration);

        if (vid.videoWidth && vid.videoHeight) {
          setAspectRatio(detectAspectRatio(vid.videoWidth, vid.videoHeight));
        }

        const captured = await captureFrameFromProbe(0.15);
        if (captured) {
          setThumbUrl(captured);
          setThumbMode('auto');
          setStatusNote(
            `${vid.videoWidth}×${vid.videoHeight} · ${
              detectedDuration > 0 ? formatTime(detectedDuration) : 'Auto'
            }`
          );
        } else if (fallbackThumb) {
          setThumbUrl(fallbackThumb);
          setStatusNote('Thumbnail imewekwa!');
        } else {
          setStatusNote('Video ipo tayari!');
        }
        resolve();
      };

      const onErr = () => {
        if (done) return;
        done = true;
        cleanup();
        setDurationSec(0);
        if (fallbackThumb) {
          setThumbUrl(fallbackThumb);
        }
        setStatusNote('Link imekubaliwa. Muda utasomwa kiotomatiki video ikicheza.');
        resolve();
      };

      vid.addEventListener('loadeddata', onLoaded);
      vid.addEventListener('error', onErr);
      vid.crossOrigin = 'anonymous';
      vid.muted = true;
      vid.preload = 'metadata';

      if (detectedType === 'm3u8' && Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hlsProbeRef.current = hls;
        hls.loadSource(url);
        hls.attachMedia(vid);
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) onErr();
        });
      } else {
        vid.src = url;
        vid.load();
      }

      window.setTimeout(() => {
        if (!done) {
          done = true;
          cleanup();
          if (fallbackThumb && !thumbUrl) setThumbUrl(fallbackThumb);
          resolve();
        }
      }, 10000);
    });
  };

  const handleProbeLink = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? rawLink).trim();
    if (!target) {
      setErrorMsg('Weka link ya MP4, M3U8, au Google Drive kwanza.');
      return;
    }

    setErrorMsg(null);
    setIsProbing(true);
    setDurationSec(0);
    setStatusNote(lang === 'sw' ? 'Inasoma link…' : 'Reading link…');

    try {
      const res = await fetch('/api/probe-link', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ url: target }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Imeshindwa kusoma link.');
        setIsProbing(false);
        return;
      }

      setPlayableUrl(data.playableUrl);
      setSourceType(data.sourceType);
      if (data.title && !editingId) setTitle(data.title);
      if (data.fallbackThumbUrl) setThumbUrl(data.fallbackThumbUrl);

      await inspectMediaElement(data.playableUrl, data.sourceType, data.fallbackThumbUrl);
    } catch {
      setErrorMsg('Hitilafu imetokea wakati wa kusoma link.');
    } finally {
      setIsProbing(false);
    }
  };

  const handleVideoFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setIsUploadingVideo(true);
    setDurationSec(0);
    setStatusNote(`Inapakia "${file.name}"…`);

    const localObjectUrl = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    if (cleanName && !editingId) setTitle(cleanName);
    setSourceType('upload');

    await inspectMediaElement(localObjectUrl, 'upload');

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: authHeaders(),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Imeshindwa kupakia video.');
      } else {
        setPlayableUrl(data.url);
        setRawLink(data.url);
        setStatusNote('Video imepakiwa kikamilifu.');
      }
    } catch {
      setErrorMsg('Hitilafu wakati wa kupakia faili la video.');
    } finally {
      URL.revokeObjectURL(localObjectUrl);
      setIsUploadingVideo(false);
    }
  };

  const handleThumbFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingThumb(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: authHeaders(),
        body: fd,
      });
      const data = await res.json();
      if (data.ok && data.url) {
        setThumbUrl(data.url);
        setThumbMode('upload');
      } else {
        setErrorMsg(data.error || 'Imeshindwa kupakia thumbnail.');
      }
    } catch {
      setErrorMsg('Hitilafu wakati wa kupakia picha ya thumbnail.');
    } finally {
      setIsUploadingThumb(false);
    }
  };

  const handleRegenerateThumb = async () => {
    if (!playableUrl) return;
    setStatusNote('Inatengeneza thumbnail mpya…');
    const captured = await captureFrameFromProbe(0.25 + Math.random() * 0.35);
    if (captured) {
      setThumbUrl(captured);
      setThumbMode('auto');
      setStatusNote('Thumbnail mpya imetengenezwa!');
    } else {
      setStatusNote('Tumia Upload au Link ya thumbnail.');
    }
  };

  const resetVideoForm = () => {
    setEditingId(null);
    setRawLink('');
    setPlayableUrl('');
    setSourceType('mp4');
    setTitle('');
    setCreator('Wakubwa Tu');
    setCategory(categories[0] || 'Wakubwa Tu');
    setIsFreeVideo(false);
    setPrice('1000');
    setDurationSec(0);
    setAspectRatio('landscape');
    setDescription('');
    setThumbMode('auto');
    setThumbUrl('');
    setThumbLinkInput('');
    setErrorMsg(null);
  };

  const startEditVideo = (v: VideoItem) => {
    setEditingId(v.id);
    setSourceMode(v.sourceType === 'upload' ? 'upload' : 'link');
    setRawLink(v.originalUrl || v.videoUrl || '');
    setPlayableUrl(v.videoUrl || '');
    setSourceType(v.sourceType || 'mp4');
    setTitle(v.title);
    setCreator(v.creator || 'Wakubwa Tu');
    setCategory(v.category || categories[0] || 'Wakubwa Tu');
    const freeFlag = Boolean(v.isFree || v.price === 0);
    setIsFreeVideo(freeFlag);
    setPrice(freeFlag ? '1000' : String(v.price || 1000));
    setDurationSec(v.durationSec || 0);
    setAspectRatio(v.aspectRatio || 'landscape');
    setDescription(v.description || '');
    setThumbUrl(v.thumbUrl || '');
    setThumbLinkInput(v.thumbUrl || '');
    setThumbMode('auto');
    setErrorMsg(null);
    setStatusNote(`Unahariri video: "${v.title}"`);
    setActiveSection('editor');
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Weka jina la video kwanza.');
      return;
    }
    if (!editingId && !playableUrl.trim() && !rawLink.trim()) {
      setErrorMsg('Weka link ya video au upload faili kwanza.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    const finalThumb = thumbMode === 'link' ? thumbLinkInput.trim() : thumbUrl.trim();
    const finalVideoUrl = playableUrl.trim() || rawLink.trim();

    try {
      const endpoint = editingId ? `/api/videos/${editingId}` : '/api/videos';
      const method = editingId ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: title.trim(),
          creator: creator.trim() || 'Wakubwa Tu',
          category,
          isFree: isFreeVideo,
          price: isFreeVideo ? 0 : Math.max(100, Number(price) || 1000),
          durationSec,
          aspectRatio,
          sourceType,
          ...(finalVideoUrl ? { videoUrl: finalVideoUrl } : {}),
          ...(rawLink.trim() || finalVideoUrl
            ? { originalUrl: rawLink.trim() || finalVideoUrl }
            : {}),
          ...(finalThumb ? { thumbUrl: finalThumb } : {}),
          description: description.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Imeshindwa kuhifadhi video.');
        return;
      }

      if (editingId) {
        onVideoUpdated(data.videos, data.video);
        setStatusNote(`Video "${data.video.title}" imesasishwa!`);
      } else {
        onVideoAdded(data.videos, data.video);
        setStatusNote(`Video "${data.video.title}" imeongezwa!`);
      }
      resetVideoForm();
      setActiveSection('catalog');
    } catch {
      setErrorMsg('Hitilafu imetokea wakati wa kuhifadhi video.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickAdjustPrice = async (video: VideoItem, delta: number) => {
    const base = video.price > 0 ? video.price : 1000;
    const nextPrice = Math.max(100, base + delta);
    setUpdatingVideoId(video.id);
    try {
      const res = await fetch(`/api/videos/${video.id}`, {
        method: 'PUT',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isFree: false, price: nextPrice }),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        onVideoUpdated(data.videos, data.video);
        if (editingId === video.id) {
          setIsFreeVideo(false);
          setPrice(String(nextPrice));
        }
      }
    } catch {
      // ignore
    } finally {
      setUpdatingVideoId(null);
    }
  };

  const handleToggleVideoFree = async (video: VideoItem) => {
    const currentlyFree = Boolean(video.isFree || video.price === 0);
    setUpdatingVideoId(video.id);
    try {
      const res = await fetch(`/api/videos/${video.id}`, {
        method: 'PUT',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(
          currentlyFree ? { isFree: false, price: 1000 } : { isFree: true, price: 0 }
        ),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        onVideoUpdated(data.videos, data.video);
      }
    } catch {
      // ignore
    } finally {
      setUpdatingVideoId(null);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/videos/${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data.ok && Array.isArray(data.videos)) {
        onVideoDeleted(data.videos);
        if (editingId === id) {
          resetVideoForm();
        }
      }
    } catch {
      setErrorMsg('Imeshindwa kufuta video.');
    }
  };

  if (isCheckingSession) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <Loader2 className="w-7 h-7 animate-spin text-[#27aa4c]" />
      </div>
    );
  }

  // PIN Lock Gate at /utamu
  if (!isUnlocked) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[380px] rounded-2xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 shadow-lg p-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#606060] dark:text-zinc-400 hover:text-[#0f0f0f] dark:hover:text-white mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {t.back}
          </button>

          <div className="flex items-center gap-3 mb-4">
            <img
              src={logoUrl || DEFAULT_LOGO_URL}
              alt={SITE_NAME}
              className="w-10 h-10 rounded-full object-cover border border-[#e5e5e5] dark:border-white/15 shrink-0"
            />
            <div>
              <h1 className="font-display text-lg font-bold text-[#0f0f0f] dark:text-white">
                {t.pinTitle}
              </h1>
              <p className="text-xs text-[#606060] dark:text-zinc-400">{t.pinSub}</p>
            </div>
          </div>

          {pinError && (
            <div className="mb-3 rounded-lg bg-[#fdecea] dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 px-3 py-2 text-xs font-semibold text-[#b71c1c] dark:text-rose-200">
              {pinError}
            </div>
          )}

          <form onSubmit={handleVerifyPin} className="space-y-3">
            <div className="relative">
              <Lock className="w-4 h-4 text-[#606060] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  if (pinError) setPinError(null);
                }}
                placeholder={t.pinPlaceholder}
                className="w-full rounded-xl border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] pl-10 pr-4 py-3 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
              />
            </div>

            <button
              type="submit"
              disabled={isVerifyingPin}
              style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
              className="w-full py-3 rounded-xl text-white font-bold text-sm cursor-pointer hover:opacity-95 disabled:opacity-60"
            >
              {isVerifyingPin ? '...' : t.pinUnlock}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const pendingManualCount = manualRequests.filter((r) => r.status === 'pending').length;

  const navItems: {
    id: AdminSection;
    label: string;
    icon: typeof VideoIcon;
    badge?: string | number;
  }[] = [
    { id: 'catalog', label: 'Video Zilizopo', icon: VideoIcon, badge: videos.length },
    {
      id: 'editor',
      label: editingId ? 'Hariri Video' : 'Ongeza Video',
      icon: PlusCircle,
    },
    {
      id: 'visitors',
      label: 'Visitors (IP & Device)',
      icon: Activity,
      badge: stats?.visitors?.length || undefined,
    },
    {
      id: 'manualKeys',
      label: 'Maombi ya Key',
      icon: KeyRound,
      badge: pendingManualCount || undefined,
    },
    { id: 'settings', label: 'Mipangilio & Kategoria', icon: Settings },
    {
      id: 'stats',
      label: 'Takwimu & Walio Lipia',
      icon: BarChart3,
      badge: stats ? stats.paidCount : undefined,
    },
    { id: 'security', label: 'PIN & Usalama', icon: ShieldCheck },
  ];

  const activeNavMeta = navItems.find((n) => n.id === activeSection) || navItems[0];
  const activeThumbPreview = thumbMode === 'link' ? thumbLinkInput : thumbUrl;
  const filteredOrders =
    stats?.orders.filter((o) => (orderFilter === 'all' ? true : o.status === orderFilter)) || [];
  const filteredVisitors = (stats?.visitors || []).filter((v) => {
    const q = visitorSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      v.ip.toLowerCase().includes(q) ||
      v.device.toLowerCase().includes(q) ||
      v.action.toLowerCase().includes(q) ||
      (v.videoTitle || '').toLowerCase().includes(q)
    );
  });
  const fullManualKeyLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}${manualKeyPath || '/key'}`
      : manualKeyPath || '/key';

  const selectSection = (sec: AdminSection) => {
    if (sec === 'editor' && activeSection !== 'editor' && !editingId) {
      resetVideoForm();
    }
    setActiveSection(sec);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] w-full bg-[#f9f9f9] dark:bg-[#090B0D]">
      {/* Sticky Admin Navigate Bar */}
      <div className="sticky top-14 z-30 bg-white/95 dark:bg-[#121619]/95 backdrop-blur-sm border-b border-[#e5e5e5] dark:border-white/10">
        <div className="max-w-[1320px] mx-auto h-14 px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              aria-label="Toggle admin menu"
              className="lg:hidden w-9 h-9 rounded-lg bg-[#f0f0f0] dark:bg-white/10 text-[#0f0f0f] dark:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="font-display font-bold text-[#0f0f0f] dark:text-white whitespace-nowrap">
                Admin Panel
              </span>
              <span className="text-[#999] dark:text-zinc-500">/</span>
              <span className="font-semibold text-[#27aa4c] truncate">{activeNavMeta.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                resetVideoForm();
                selectSection('editor');
              }}
              style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Ongeza Video
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 rounded-full bg-[#f0f0f0] dark:bg-white/10 text-[#0f0f0f] dark:text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {t.backToSite}
            </button>
            <button
              type="button"
              onClick={handleLockAdmin}
              className="px-3 py-1.5 rounded-full bg-[#0f0f0f] dark:bg-rose-600 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {t.lockAdmin}
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace with Slide Bar + Content Area */}
      <div className="max-w-[1320px] mx-auto px-3 sm:px-5 py-5 flex items-start gap-6">
        {/* Mobile Slidebar Backdrop */}
        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          />
        )}

        {/* Slide Bar (Desktop Sticky Sidebar + Mobile Slide-Over Drawer) */}
        <aside
          aria-label="Admin Navigation Sidebar"
          className={`fixed lg:sticky top-0 lg:top-32 left-0 z-50 lg:z-20 h-full lg:h-auto w-72 lg:w-64 shrink-0 bg-white dark:bg-[#121619] border-r lg:border border-[#e5e5e5] dark:border-white/10 lg:rounded-xl p-4 flex flex-col justify-between transition-transform duration-200 ease-out ${
            drawerOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between lg:hidden pb-3 border-b border-[#e5e5e5] dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <img
                  src={logoUrl || DEFAULT_LOGO_URL}
                  alt={SITE_NAME}
                  className="w-8 h-8 rounded-full object-cover"
                />
                <span className="font-display font-bold text-sm text-[#0f0f0f] dark:text-white">
                  {SITE_NAME} Admin
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 rounded-full bg-[#f0f0f0] dark:bg-white/10 flex items-center justify-center text-[#0f0f0f] dark:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0f0f0f] dark:bg-[#27aa4c] text-white'
                        : 'text-[#4a5568] dark:text-zinc-300 hover:bg-[#f5f5f5] dark:hover:bg-white/8'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[#f0f0f0] dark:bg-white/10 text-[#606060] dark:text-zinc-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Quick Status Summary inside Slidebar */}
            <div className="pt-4 border-t border-[#e5e5e5] dark:border-white/10 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#606060] dark:text-zinc-400">Mfumo wa Kufungua</span>
                <span className="font-bold text-[#27aa4c]">
                  {unlockMode === 'all' ? 'Zote Mara Moja' : 'Moja Moja'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#606060] dark:text-zinc-400">Free Preview 3s</span>
                <span className="font-bold text-[#0f0f0f] dark:text-white">
                  {freePreviewEnabled ? 'ON' : 'OFF'}
                </span>
              </div>
              {stats && (
                <div className="flex items-center justify-between">
                  <span className="text-[#606060] dark:text-zinc-400">Mapato Jumla</span>
                  <span className="font-mono font-bold tabular-nums text-[#0f0f0f] dark:text-white">
                    TSh {stats.totalRevenue.toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 space-y-5">
          {/* Quick KPI Row */}
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#606060] dark:text-zinc-400">
                  <Eye className="w-3.5 h-3.5 text-[#27aa4c]" />
                  Waliotembelea Leo / Jumla
                </div>
                <p className="mt-1 font-display font-bold text-base sm:text-lg tabular-nums text-[#0f0f0f] dark:text-white">
                  {stats.todayVisits.toLocaleString()} / {stats.totalVisits.toLocaleString()}
                </p>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#606060] dark:text-zinc-400">
                  <Users className="w-3.5 h-3.5 text-sky-500" />
                  Wageni Tofauti
                </div>
                <p className="mt-1 font-display font-bold text-base sm:text-lg tabular-nums text-[#0f0f0f] dark:text-white">
                  {stats.uniqueVisitorsCount.toLocaleString()}
                </p>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#606060] dark:text-zinc-400">
                  <Receipt className="w-3.5 h-3.5 text-[#27aa4c]" />
                  Walio Lipia
                </div>
                <p className="mt-1 font-display font-bold text-base sm:text-lg tabular-nums text-[#27aa4c]">
                  {stats.paidCount.toLocaleString()}
                </p>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#606060] dark:text-zinc-400">
                  <Wallet className="w-3.5 h-3.5 text-amber-500" />
                  Mapato (TZS)
                </div>
                <p className="mt-1 font-display font-bold text-base sm:text-lg tabular-nums text-[#0f0f0f] dark:text-white">
                  TSh {stats.totalRevenue.toLocaleString()}
                </p>
              </div>
            </div>
          )}

          {/* SECTION 1: CATALOG LIST */}
          {activeSection === 'catalog' && (
            <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-4 md:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e5e5e5] dark:border-white/10">
                <div>
                  <h2 className="font-display font-bold text-base md:text-lg text-[#0f0f0f] dark:text-white">
                    Video Zilizopo ({videos.length})
                  </h2>
                  <p className="text-xs text-[#606060] dark:text-zinc-400">
                    Badilisha bei, weka video kuwa Bure au ya Kulipia, au hariri video yoyote.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-3.5 h-3.5 text-[#606060] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Tafuta video…"
                      className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-[#f9f9f9] dark:bg-[#0B0D0E] pl-8 pr-3 py-1.5 text-xs text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetVideoForm();
                      selectSection('editor');
                    }}
                    style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Mpya
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredVideos.map((v) => {
                  const isFree = Boolean(v.isFree || v.price === 0);
                  return (
                    <div
                      key={v.id}
                      className="p-3 rounded-xl border border-[#e5e5e5] dark:border-white/10 bg-[#f9f9f9] dark:bg-[#0B0D0E] flex flex-col justify-between gap-3"
                    >
                      <div className="flex gap-3">
                        <div className="w-28 aspect-video rounded-lg overflow-hidden bg-[#111] shrink-0">
                          <VideoThumbnail video={v} compact />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-display font-semibold text-xs sm:text-sm text-[#0f0f0f] dark:text-white line-clamp-2">
                            {v.title}
                          </p>
                          <p className="mt-1 text-[11px] text-[#606060] dark:text-zinc-400">
                            {v.category} · <span className="uppercase">{v.sourceType || 'mp4'}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e5e5e5] dark:border-white/10">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={updatingVideoId === v.id}
                            onClick={() => handleToggleVideoFree(v)}
                            className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                              isFree
                                ? 'bg-[#27aa4c] text-white'
                                : 'bg-white dark:bg-white/10 border border-[#d1d5db] dark:border-white/15 text-[#0f0f0f] dark:text-white'
                            }`}
                          >
                            {isFree ? 'BURE' : 'Kulipia'}
                          </button>

                          {!isFree && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={updatingVideoId === v.id}
                                onClick={() => handleQuickAdjustPrice(v, -100)}
                                className="w-6 h-6 rounded bg-white dark:bg-white/10 border border-[#d1d5db] dark:border-white/15 flex items-center justify-center text-[#0f0f0f] dark:text-white cursor-pointer"
                                title="Punguza TSh 100"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-1 text-xs font-mono font-bold tabular-nums text-[#27aa4c]">
                                {v.priceLabel}
                              </span>
                              <button
                                type="button"
                                disabled={updatingVideoId === v.id}
                                onClick={() => handleQuickAdjustPrice(v, 100)}
                                className="w-6 h-6 rounded bg-white dark:bg-white/10 border border-[#d1d5db] dark:border-white/15 flex items-center justify-center text-[#0f0f0f] dark:text-white cursor-pointer"
                                title="Ongeza TSh 100"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditVideo(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-white/10 border border-[#d1d5db] dark:border-white/15 text-[11px] font-semibold text-[#0f0f0f] dark:text-white cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-sky-500" />
                            Hariri
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectVideo(v.id)}
                            aria-label="Play video"
                            className="inline-flex items-center justify-center w-7 h-7 rounded bg-white dark:bg-white/10 border border-[#d1d5db] dark:border-white/15 text-[#ff0000] cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(v.id)}
                            aria-label="Delete video"
                            className="inline-flex items-center justify-center w-7 h-7 rounded bg-white dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 text-[#b71c1c] dark:text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION 2: ADD / EDIT VIDEO FORM (with Paid vs Free choice) */}
          {activeSection === 'editor' && (
            <form
              onSubmit={handleSaveVideo}
              className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-4 md:p-6 space-y-5"
            >
              <video ref={probeVideoRef} className="hidden" playsInline muted />

              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e5e5e5] dark:border-white/10">
                <div>
                  <h2 className="font-display font-bold text-base md:text-lg text-[#0f0f0f] dark:text-white">
                    {editingId ? `Hariri Video: ${title}` : 'Ongeza Video Mpya'}
                  </h2>
                  <p className="text-xs text-[#606060] dark:text-zinc-400">
                    Chagua kuweka link au upload, kisha chagua kama ni ya Kulipia au Bure.
                  </p>
                </div>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetVideoForm}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f0f0f0] dark:bg-white/10 text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Ghairi Kuhariri
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 p-1 rounded-lg bg-[#f0f0f0] dark:bg-[#0B0D0E] w-full sm:w-fit">
                <button
                  type="button"
                  onClick={() => setSourceMode('link')}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    sourceMode === 'link'
                      ? 'bg-white dark:bg-[#1e242a] text-[#0f0f0f] dark:text-white shadow-xs'
                      : 'text-[#606060] dark:text-zinc-400'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  MP4 / M3U8 / Drive
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('upload')}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    sourceMode === 'upload'
                      ? 'bg-white dark:bg-[#1e242a] text-[#0f0f0f] dark:text-white shadow-xs'
                      : 'text-[#606060] dark:text-zinc-400'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Video
                </button>
              </div>

              {sourceMode === 'link' ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300">
                      Link (MP4, M3U8, Google Drive)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRawLink(SAMPLE_DRIVE_URL);
                        handleProbeLink(SAMPLE_DRIVE_URL);
                      }}
                      className="text-xs font-semibold text-[#27aa4c] hover:underline cursor-pointer"
                    >
                      Sample ya Google Drive
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={rawLink}
                      onChange={(e) => setRawLink(e.target.value)}
                      placeholder="https://drive.google.com/file/d/... au .mp4 / .m3u8"
                      className="flex-1 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2.5 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                    />
                    <button
                      type="button"
                      disabled={isProbing}
                      onClick={() => handleProbeLink()}
                      className="px-4 py-2.5 rounded-lg bg-[#0f0f0f] dark:bg-emerald-600 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                    >
                      {isProbing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Soma Link
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#cbd5e1] dark:border-white/20 hover:border-[#27aa4c] rounded-xl p-6 text-center cursor-pointer bg-[#f9f9f9] dark:bg-[#0B0D0E] transition-colors">
                    {isUploadingVideo ? (
                      <Loader2 className="w-7 h-7 animate-spin text-[#27aa4c] mb-2" />
                    ) : (
                      <Film className="w-7 h-7 text-[#606060] dark:text-zinc-400 mb-2" />
                    )}
                    <span className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                      {isUploadingVideo
                        ? 'Inapakia video…'
                        : 'Chagua faili la video (MP4 / MOV / WebM)'}
                    </span>
                    <span className="text-xs text-[#606060] dark:text-zinc-400 mt-1">
                      Hakuna kikomo cha muda — jina, ratio, muda na thumbnail vinajazwa kiotomatiki
                    </span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm,.m4v"
                      className="hidden"
                      onChange={(e) => handleVideoFileUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>
              )}

              {statusNote && (
                <div className="flex items-center gap-2 rounded-lg bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#bbf7d0] dark:border-emerald-500/30 px-3.5 py-2 text-xs font-medium text-[#166534] dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#27aa4c]" />
                  <span>{statusNote}</span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg bg-[#fdecea] dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 px-3.5 py-2 text-xs font-semibold text-[#b71c1c] dark:text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* Paid vs Free Selection */}
              <div className="p-3.5 rounded-xl bg-[#f9f9f9] dark:bg-[#0B0D0E] border border-[#e5e5e5] dark:border-white/10 space-y-3">
                <span className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300">
                  Aina ya Video (Ya Kulipia au Bure)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFreeVideo(false)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      !isFreeVideo
                        ? 'bg-white dark:bg-[#121619] border-[#ff0000] text-[#ff0000] shadow-xs'
                        : 'border-transparent bg-transparent text-[#606060] dark:text-zinc-400'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Ya Kulipia (Paid)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFreeVideo(true)}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      isFreeVideo
                        ? 'bg-white dark:bg-[#121619] border-[#27aa4c] text-[#27aa4c] shadow-xs'
                        : 'border-transparent bg-transparent text-[#606060] dark:text-zinc-400'
                    }`}
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Bure (Free)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    Jina la Video
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Linajazwa kiotomatiki kutoka kwenye link/faili…"
                    className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    Kategoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3 py-2 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    {isFreeVideo ? 'Bei (Video hii ni BURE)' : 'Bei (TZS) — Ongeza / Punguza'}
                  </label>
                  {isFreeVideo ? (
                    <div className="rounded-lg border border-[#bbf7d0] dark:border-emerald-500/30 bg-[#f0fff4] dark:bg-emerald-500/15 px-3.5 py-2 text-sm font-bold text-[#27aa4c]">
                      BURE — Mtu yeyote atatazama bila kulipia
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPrice((p) => String(Math.max(100, (Number(p) || 1000) - 500)))
                        }
                        className="px-2.5 py-2 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-[#f9f9f9] dark:bg-[#0B0D0E] text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
                      >
                        -500
                      </button>
                      <input
                        type="number"
                        min={100}
                        step={100}
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3 py-2 text-sm font-mono tabular-nums text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPrice((p) => String(Math.max(100, (Number(p) || 1000) + 500)))
                        }
                        className="px-2.5 py-2 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-[#f9f9f9] dark:bg-[#0B0D0E] text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
                      >
                        +500
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    Ratio (Player)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'landscape' as const, label: 'YouTube 16:9' },
                      { id: 'portrait' as const, label: 'TikTok 9:16' },
                      { id: 'square' as const, label: '1:1' },
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setAspectRatio(r.id)}
                        className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                          aspectRatio === r.id
                            ? 'bg-[#fff5f5] dark:bg-rose-500/15 border-[#ff0000] text-[#ff0000]'
                            : 'bg-white dark:bg-[#0B0D0E] border-[#d1d5db] dark:border-white/15 text-[#606060] dark:text-zinc-400'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    {t.autoDurationLabel}
                  </label>
                  <div className="rounded-lg border border-[#e5e5e5] dark:border-white/10 bg-[#f9f9f9] dark:bg-[#0B0D0E] px-3.5 py-2">
                    <p className="text-sm font-mono font-bold tabular-nums text-[#0f0f0f] dark:text-white">
                      {durationSec > 0 ? formatTime(durationSec) : 'Auto'}
                    </p>
                    <p className="text-[11px] text-[#606060] dark:text-zinc-400">
                      {t.autoDurationHint}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    Channel / Creator
                  </label>
                  <input
                    type="text"
                    value={creator}
                    onChange={(e) => setCreator(e.target.value)}
                    className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1">
                    Maelezo
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Maelezo mafupi…"
                    className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                  />
                </div>
              </div>

              {/* Thumbnail Controls */}
              <div className="pt-3 border-t border-[#e5e5e5] dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300">
                    Thumbnail (Auto / Upload / Link)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleRegenerateThumb}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-xs font-semibold text-[#0f0f0f] dark:text-white cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Kutoka Video
                    </button>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-xs font-semibold text-[#0f0f0f] dark:text-white cursor-pointer">
                      {isUploadingThumb ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      Upload Picha
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleThumbFileUpload(e.target.files?.[0])}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setThumbMode('link')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-xs font-semibold text-[#0f0f0f] dark:text-white cursor-pointer"
                    >
                      <Link2 className="w-3 h-3" />
                      Link
                    </button>
                  </div>
                </div>

                {thumbMode === 'link' && (
                  <input
                    type="url"
                    value={thumbLinkInput}
                    onChange={(e) => setThumbLinkInput(e.target.value)}
                    placeholder="https://.../thumbnail.jpg"
                    className="w-full mb-3 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                  />
                )}

                <div className="flex items-center gap-4">
                  <div
                    className={`overflow-hidden rounded-lg border border-[#e5e5e5] dark:border-white/10 bg-[#111] flex items-center justify-center shrink-0 ${
                      aspectRatio === 'portrait' ? 'w-20 aspect-[9/16]' : 'w-40 aspect-video'
                    }`}
                  >
                    {activeThumbPreview ? (
                      <img
                        src={activeThumbPreview}
                        alt="Thumbnail preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-white/40" />
                    )}
                  </div>
                  <div className="text-xs text-[#606060] dark:text-zinc-400 space-y-1">
                    <p>
                      Chanzo:{' '}
                      <strong className="text-[#0f0f0f] dark:text-white uppercase">
                        {sourceType}
                      </strong>
                    </p>
                    <p>
                      Muda:{' '}
                      <strong className="text-[#0f0f0f] dark:text-white font-mono">
                        {durationSec > 0 ? formatTime(durationSec) : 'Auto'}
                      </strong>
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving || isUploadingVideo}
                style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl text-white font-bold text-sm cursor-pointer hover:opacity-95 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : editingId ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingId ? 'Hifadhi Mabadiliko' : 'Hifadhi Video'}
              </button>
            </form>
          )}

          {/* SECTION 3: SETTINGS & CATEGORIES */}
          {activeSection === 'settings' && (
            <div className="space-y-5">
              {settingsMsg && (
                <div className="flex items-center gap-2 rounded-lg bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#bbf7d0] dark:border-emerald-500/30 px-4 py-2.5 text-xs font-semibold text-[#166534] dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-[#27aa4c]" />
                  <span>{settingsMsg}</span>
                </div>
              )}
              {settingsErr && (
                <div className="rounded-lg bg-[#fdecea] dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 px-4 py-2.5 text-xs font-semibold text-[#b71c1c] dark:text-rose-200">
                  {settingsErr}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Unlock Mode & All-Access Price Controls */}
                <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#27aa4c]" />
                    <h2 className="font-display font-bold text-base text-[#0f0f0f] dark:text-white">
                      Mfumo & Bei ya Kufungua Video Zote
                    </h2>
                  </div>
                  <p className="text-xs text-[#606060] dark:text-zinc-400">
                    Chagua kama mteja akilipia afunguliwe video zote mara moja au video moja moja.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isSavingSettings}
                      onClick={() => handleSetUnlockMode('all')}
                      className={`py-2.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        unlockMode === 'all'
                          ? 'bg-[#f0fff4] dark:bg-emerald-500/15 border-[#27aa4c] text-[#27aa4c]'
                          : 'bg-[#f9f9f9] dark:bg-[#0B0D0E] border-[#d1d5db] dark:border-white/15 text-[#606060] dark:text-zinc-400'
                      }`}
                    >
                      Fungua Video Zote (Malipo Moja)
                    </button>
                    <button
                      type="button"
                      disabled={isSavingSettings}
                      onClick={() => handleSetUnlockMode('single')}
                      className={`py-2.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        unlockMode === 'single'
                          ? 'bg-[#fff5f5] dark:bg-rose-500/15 border-[#ff0000] text-[#ff0000]'
                          : 'bg-[#f9f9f9] dark:bg-[#0B0D0E] border-[#d1d5db] dark:border-white/15 text-[#606060] dark:text-zinc-400'
                      }`}
                    >
                      Video Moja Moja
                    </button>
                  </div>

                  {/* All-Access Price Adjuster */}
                  <div className="pt-3 border-t border-[#e5e5e5] dark:border-white/10 space-y-2">
                    <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300">
                      Bei ya Kufungua Video Zote (TZS)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingSettings}
                        onClick={() =>
                          handleSaveAllAccessPrice(Math.max(100, (Number(allPriceInput) || 1000) - 500))
                        }
                        className="px-3 py-2 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-[#f9f9f9] dark:bg-[#0B0D0E] text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
                      >
                        -500
                      </button>
                      <input
                        type="number"
                        min={100}
                        step={100}
                        value={allPriceInput}
                        onChange={(e) => setAllPriceInput(e.target.value)}
                        className="w-28 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3 py-2 text-sm font-mono font-bold tabular-nums text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                      />
                      <button
                        type="button"
                        disabled={isSavingSettings}
                        onClick={() =>
                          handleSaveAllAccessPrice(Math.max(100, (Number(allPriceInput) || 1000) + 500))
                        }
                        className="px-3 py-2 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-[#f9f9f9] dark:bg-[#0B0D0E] text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
                      >
                        +500
                      </button>
                      <button
                        type="button"
                        disabled={isSavingSettings}
                        onClick={() => handleSaveAllAccessPrice()}
                        style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                        className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Hifadhi Bei
                      </button>
                    </div>
                  </div>
                </div>

                {/* Free Preview 3s Toggle */}
                <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-5 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display font-bold text-base text-[#0f0f0f] dark:text-white">
                      Free Preview (Sekunde 3)
                    </h2>
                    <p className="text-xs text-[#606060] dark:text-zinc-400 mt-1">
                      Ikiwa ON, kila video ya kulipia hucheza bure sekunde 3 kisha inaomba malipo.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingSettings}
                    onClick={handleToggleFreePreview}
                    className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                      freePreviewEnabled
                        ? 'bg-[#27aa4c] text-white'
                        : 'bg-[#e5e5e5] dark:bg-white/15 text-[#0f0f0f] dark:text-white'
                    }`}
                  >
                    {freePreviewEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Logo / Icon / Favicon Changer */}
                <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <img
                      src={logoUrl || DEFAULT_LOGO_URL}
                      alt={SITE_NAME}
                      className="w-12 h-12 rounded-full object-cover border border-[#e5e5e5] dark:border-white/15 shrink-0"
                    />
                    <div>
                      <h2 className="font-display font-bold text-base text-[#0f0f0f] dark:text-white">
                        Logo, Icon & Favicon
                      </h2>
                      <p className="text-xs text-[#606060] dark:text-zinc-400">
                        Badilisha icon ya tovuti na favicon ya kivinjari.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={logoInput}
                      onChange={(e) => setLogoInput(e.target.value)}
                      placeholder="https://... au /uploads/..."
                      className="flex-1 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3 py-2 text-xs text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                    />
                    <button
                      type="button"
                      disabled={isSavingSettings}
                      onClick={() => handleSaveLogoUrl(logoInput)}
                      className="px-3.5 py-2 rounded-lg bg-[#0f0f0f] dark:bg-[#27aa4c] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      Hifadhi
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer">
                      {isUploadingLogo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      Upload Logo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleLogoFileUpload(e.target.files?.[0])}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleSaveLogoUrl(DEFAULT_LOGO_URL)}
                      className="px-3 py-2 rounded-lg bg-[#f0f0f0] dark:bg-white/10 text-xs font-semibold text-[#606060] dark:text-zinc-300 cursor-pointer"
                    >
                      Rudisha Logo ya Mwanzo
                    </button>
                  </div>
                </div>

                {/* Categories Manager */}
                <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <FolderPlus className="w-4 h-4 text-[#27aa4c]" />
                    <h2 className="font-display font-bold text-base text-[#0f0f0f] dark:text-white">
                      Kategoria (Ongeza / Futa)
                    </h2>
                  </div>

                  <form onSubmit={handleAddCategory} className="flex gap-2">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Jina la kategoria mpya…"
                      className="flex-1 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3 py-2 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                    />
                    <button
                      type="submit"
                      disabled={isSavingCategory}
                      style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                      className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      Ongeza
                    </button>
                  </form>

                  <div className="flex flex-wrap gap-2">
                    {categories.map((cat) => (
                      <div
                        key={cat}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#f0f0f0] dark:bg-white/10 text-xs font-semibold text-[#0f0f0f] dark:text-white"
                      >
                        <span>{cat}</span>
                        {categories.length > 1 && (
                          <button
                            type="button"
                            disabled={isSavingCategory}
                            onClick={() => handleDeleteCategory(cat)}
                            aria-label={`Futa ${cat}`}
                            className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/15 hover:bg-[#ff0000] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION: VISITORS TRACKING (IP, DEVICE & LIVE ACTIONS) */}
          {activeSection === 'visitors' && (
            <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-4 md:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base md:text-lg text-[#0f0f0f] dark:text-white">
                    Wageni Waliotembelea (IP, Device & Matendo)
                  </h2>
                  <p className="text-xs text-[#606060] dark:text-zinc-400">
                    Fuatilia IP address ya kila mgeni, simu/kifaa anachotumia, na anachofanya kwenye tovuti.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-3.5 h-3.5 text-[#606060] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={visitorSearch}
                      onChange={(e) => setVisitorSearch(e.target.value)}
                      placeholder="Tafuta IP, kifaa, tendo…"
                      className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-[#f9f9f9] dark:bg-[#0B0D0E] pl-8 pr-3 py-1.5 text-xs text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={fetchStats}
                    disabled={isLoadingStats}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0f0f0f] dark:bg-white/15 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStats ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {filteredVisitors.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#606060] dark:text-zinc-400">
                  Hakuna wageni waliorekodiwa bado.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#e5e5e5] dark:border-white/10 text-[11px] uppercase text-[#606060] dark:text-zinc-400">
                        <th className="py-2.5 pr-3">IP Address</th>
                        <th className="py-2.5 pr-3">Device / Browser</th>
                        <th className="py-2.5 pr-3">Anachofanya</th>
                        <th className="py-2.5 pr-3">Ziara</th>
                        <th className="py-2.5">Muda wa Mwisho</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f0f0] dark:divide-white/10">
                      {filteredVisitors.map((v) => (
                        <tr key={`${v.visitorId}-${v.ip}`}>
                          <td className="py-3 pr-3 font-mono font-bold text-[#0f0f0f] dark:text-white whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <Globe className="w-3.5 h-3.5 text-[#27aa4c]" />
                              {v.ip}
                            </span>
                          </td>
                          <td className="py-3 pr-3 text-[#0f0f0f] dark:text-zinc-200 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <MonitorSmartphone className="w-3.5 h-3.5 text-sky-500" />
                              {v.device}
                            </span>
                          </td>
                          <td className="py-3 pr-3 max-w-[260px]">
                            <span className="font-semibold text-[#0f0f0f] dark:text-white block">
                              {v.action}
                            </span>
                            {(v.videoTitle || v.pagePath) && (
                              <span className="text-[11px] text-[#606060] dark:text-zinc-400 truncate block">
                                {v.videoTitle ? `${v.videoTitle} · ` : ''}
                                {v.pagePath}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 font-mono font-bold tabular-nums text-[#27aa4c] whitespace-nowrap">
                            {v.visitsCount}x
                          </td>
                          <td className="py-3 text-xs text-[#606060] dark:text-zinc-400 whitespace-nowrap">
                            {new Date(v.lastSeenAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: MANUAL KEY PATH & REQUEST APPROVALS */}
          {activeSection === 'manualKeys' && (
            <div className="space-y-5">
              {/* Hidden Key Link Configurator */}
              <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#27aa4c]" />
                    <h2 className="font-display font-bold text-base text-[#0f0f0f] dark:text-white">
                      Link ya Siri ya Malipo ya Manual (Key Path)
                    </h2>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#f0fff4] dark:bg-emerald-500/15 text-[#27aa4c]">
                    Imefichwa kwenye Public UI
                  </span>
                </div>

                <p className="text-xs text-[#606060] dark:text-zinc-400">
                  Mpe mteja aliyelipia manual link hii ya siri. Akiifungua ataweka jina na namba yake kisha atabaki Pending mpaka umkubalie hapa chini.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl bg-[#f8fafc] dark:bg-[#0B0D0E] border border-[#e5e5e5] dark:border-white/10">
                  <code className="flex-1 text-xs font-mono font-bold text-[#0f0f0f] dark:text-[#20c691] break-all">
                    {fullManualKeyLink}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(fullManualKeyLink).catch(() => {});
                      setCopiedKeyLink(true);
                      window.setTimeout(() => setCopiedKeyLink(false), 2000);
                    }}
                    style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    {copiedKeyLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKeyLink ? 'Imenakiliwa!' : 'Copy Link'}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={manualPathInput}
                    onChange={(e) => setManualPathInput(e.target.value)}
                    placeholder="/key"
                    className="flex-1 rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2 text-xs font-mono text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                  />
                  <button
                    type="button"
                    disabled={isSavingSettings}
                    onClick={handleSaveManualKeyPath}
                    className="px-4 py-2 rounded-lg bg-[#0f0f0f] dark:bg-white/15 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Hifadhi Path ya Key
                  </button>
                </div>
              </div>

              {manualMsg && (
                <div className="flex items-center gap-2 rounded-lg bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#bbf7d0] dark:border-emerald-500/30 px-4 py-2.5 text-xs font-semibold text-[#166534] dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-[#27aa4c]" />
                  <span>{manualMsg}</span>
                </div>
              )}

              {/* Requests Queue */}
              <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-4 md:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-base md:text-lg text-[#0f0f0f] dark:text-white">
                      Maombi ya Manual Key ({manualRequests.length})
                    </h2>
                    <p className="text-xs text-[#606060] dark:text-zinc-400">
                      Kubali ombi moja moja na umpe ruhusa ya video zote au idadi maalumu (custom).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={fetchManualRequests}
                    disabled={isLoadingManual}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0f0f0f] dark:bg-white/15 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingManual ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {manualRequests.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#606060] dark:text-zinc-400">
                    Hakuna maombi ya manual key yaliyotumwa bado.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {manualRequests.map((req) => {
                      const customVal = limitInputs[req.id] ?? String(req.videoLimit || 3);
                      const busy = manualActionId === req.id;

                      return (
                        <div
                          key={req.id}
                          className="p-4 rounded-xl border border-[#e5e5e5] dark:border-white/10 bg-[#f9f9f9] dark:bg-[#0B0D0E] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display font-bold text-sm text-[#0f0f0f] dark:text-white">
                                {req.name}
                              </span>
                              <span className="font-mono text-xs font-bold text-[#27aa4c]">
                                {req.phone}
                              </span>
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  req.status === 'approved'
                                    ? 'bg-[#f0fff4] dark:bg-emerald-500/15 text-[#27aa4c]'
                                    : req.status === 'rejected'
                                    ? 'bg-[#fdecea] dark:bg-rose-500/15 text-[#b71c1c] dark:text-rose-300'
                                    : 'bg-[#fff7ed] dark:bg-amber-500/15 text-[#9a3412] dark:text-amber-300'
                                }`}
                              >
                                {req.status === 'approved'
                                  ? req.grantType === 'all' || !req.videoLimit
                                    ? 'Approved · Video Zote'
                                    : `Approved · ${req.watchedVideoIds.length}/${req.videoLimit} Video`
                                  : req.status === 'rejected'
                                  ? 'Imekataliwa'
                                  : 'Pending'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#606060] dark:text-zinc-400">
                              IP: <span className="font-mono">{req.ip}</span> · {req.device} ·{' '}
                              {new Date(req.createdAt).toLocaleString()}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApproveManual(req.id, 'all')}
                              style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Video Zote
                            </button>

                            <div className="inline-flex items-center gap-1 bg-white dark:bg-[#121619] border border-[#d1d5db] dark:border-white/15 rounded-lg p-1">
                              <input
                                type="number"
                                min={1}
                                max={999}
                                value={customVal}
                                onChange={(e) =>
                                  setLimitInputs((prev) => ({ ...prev, [req.id]: e.target.value }))
                                }
                                aria-label="Custom video count"
                                className="w-12 px-1.5 py-0.5 text-xs font-mono font-bold text-center bg-transparent text-[#0f0f0f] dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApproveManual(req.id, 'limited')}
                                className="px-2.5 py-1 rounded bg-[#0f0f0f] dark:bg-sky-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                              >
                                Approve Idadi
                              </button>
                            </div>

                            {req.status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRejectManual(req.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/10 border border-[#d1d5db] dark:border-white/15 text-xs font-bold text-[#606060] dark:text-zinc-300 cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5 text-amber-500" />
                                Kataa
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteManual(req.id)}
                              aria-label="Futa ombi"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 text-[#b71c1c] dark:text-rose-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 4: STATS & PAID ORDERS */}
          {activeSection === 'stats' && (
            <div className="bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-4 md:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base md:text-lg text-[#0f0f0f] dark:text-white">
                    Historia ya Malipo & Walio Lipia
                  </h2>
                  <p className="text-xs text-[#606060] dark:text-zinc-400">
                    Waliotembelea tovuti na miamala yote ya wateja.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(['all', 'completed', 'pending'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setOrderFilter(f)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                        orderFilter === f
                          ? 'bg-[#27aa4c] text-white'
                          : 'bg-[#f0f0f0] dark:bg-white/10 text-[#606060] dark:text-zinc-300'
                      }`}
                    >
                      {f === 'all' ? 'Zote' : f === 'completed' ? 'Walio Lipia' : 'Pending'}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={fetchStats}
                    disabled={isLoadingStats}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0f0f0f] dark:bg-white/15 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStats ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#606060] dark:text-zinc-400">
                  Hakuna miamala bado katika kundi hili.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#e5e5e5] dark:border-white/10 text-[11px] uppercase text-[#606060] dark:text-zinc-400">
                        <th className="py-2.5 pr-3">Namba ya Simu</th>
                        <th className="py-2.5 pr-3">Video</th>
                        <th className="py-2.5 pr-3">Kiasi</th>
                        <th className="py-2.5 pr-3">Hali</th>
                        <th className="py-2.5">Muda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f0f0] dark:divide-white/10">
                      {filteredOrders.map((ord) => (
                        <tr key={ord.orderId}>
                          <td className="py-3 pr-3 font-mono font-bold text-[#0f0f0f] dark:text-white whitespace-nowrap">
                            {ord.phone || '-'}
                          </td>
                          <td className="py-3 pr-3 text-[#0f0f0f] dark:text-zinc-200 max-w-[220px] truncate">
                            {ord.videoTitle || `Video #${ord.pageId}`}
                            <span className="block text-[10px] font-mono text-[#606060] dark:text-zinc-400">
                              {ord.orderId}
                            </span>
                          </td>
                          <td className="py-3 pr-3 font-mono font-bold tabular-nums text-[#0f0f0f] dark:text-white whitespace-nowrap">
                            TSh {Number(ord.amount || 0).toLocaleString()}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                ord.status === 'completed'
                                  ? 'bg-[#f0fff4] dark:bg-emerald-500/15 text-[#27aa4c]'
                                  : ord.status === 'failed'
                                  ? 'bg-[#fdecea] dark:bg-rose-500/15 text-[#b71c1c] dark:text-rose-300'
                                  : 'bg-[#fff7ed] dark:bg-amber-500/15 text-[#9a3412] dark:text-amber-300'
                              }`}
                            >
                              {ord.status === 'completed'
                                ? 'Amelipia'
                                : ord.status === 'failed'
                                ? 'Imeshindwa'
                                : 'Anasubiri'}
                            </span>
                          </td>
                          <td className="py-3 text-xs text-[#606060] dark:text-zinc-400 whitespace-nowrap">
                            {new Date(ord.completedAt || ord.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION 5: SECURITY / CHANGE PIN */}
          {activeSection === 'security' && (
            <form
              onSubmit={handleChangePin}
              className="max-w-lg bg-white dark:bg-[#121619] rounded-xl border border-[#e5e5e5] dark:border-white/10 p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#27aa4c]" />
                <h2 className="font-display font-bold text-base text-[#0f0f0f] dark:text-white">
                  {t.changePinTitle}
                </h2>
              </div>

              {pinChangeMsg && (
                <p className="text-xs font-semibold text-[#166534] dark:text-emerald-300">
                  {pinChangeMsg}
                </p>
              )}
              {pinChangeErr && (
                <p className="text-xs font-semibold text-[#b71c1c] dark:text-rose-300">
                  {pinChangeErr}
                </p>
              )}

              <div className="space-y-3">
                <input
                  type="password"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  placeholder={t.currentPin}
                  className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2.5 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                />
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder={t.newPin}
                  className="w-full rounded-lg border border-[#d1d5db] dark:border-white/15 bg-white dark:bg-[#0B0D0E] px-3.5 py-2.5 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
                />
              </div>

              <button
                type="submit"
                disabled={isChangingPin}
                style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                className="px-5 py-2.5 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {t.savePin}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
