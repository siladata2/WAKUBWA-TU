import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Headphones,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  Smartphone,
  User,
  XCircle,
} from 'lucide-react';
import { DEFAULT_LOGO_URL, SITE_NAME } from '../data/catalog';
import type { Lang } from '../i18n';

export interface ManualAccessState {
  id: string;
  requestToken: string;
  name: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  grantType: 'all' | 'limited';
  videoLimit: number | null;
  watchedVideoIds: number[];
}

interface ManualKeyPageProps {
  lang: Lang;
  logoUrl: string;
  visitorId: string;
  existingRequest: ManualAccessState | null;
  onRequestSaved: (req: ManualAccessState) => void;
  onEnterVideos: () => void;
}

const SUPPORT_WHATSAPP_URL = 'https://wa.me/255744938478';

export function ManualKeyPage({
  lang,
  logoUrl,
  visitorId,
  existingRequest,
  onRequestSaved,
  onEnterVideos,
}: ManualKeyPageProps) {
  const [name, setName] = useState(existingRequest?.name || '');
  const [phone, setPhone] = useState(existingRequest?.phone || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeRequest, setActiveRequest] = useState<ManualAccessState | null>(existingRequest);
  const [popupOpen, setPopupOpen] = useState<boolean>(Boolean(existingRequest));
  const [isChecking, setIsChecking] = useState(false);

  // Sync if existingRequest updates externally
  useEffect(() => {
    if (existingRequest) {
      setActiveRequest(existingRequest);
    }
  }, [existingRequest]);

  // Poll approval status while popup is open and request is pending
  useEffect(() => {
    if (!popupOpen || !activeRequest?.requestToken || activeRequest.status !== 'pending') {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/manual-requests/status?token=${encodeURIComponent(activeRequest.requestToken)}`
        );
        const data = await res.json();
        if (data?.ok && data?.request) {
          setActiveRequest(data.request);
          onRequestSaved(data.request);
        }
      } catch {
        // ignore poll failure
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, [popupOpen, activeRequest?.requestToken, activeRequest?.status, onRequestSaved]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg(lang === 'sw' ? 'Tafadhali weka jina lako.' : 'Please enter your name.');
      return;
    }
    if (phone.replace(/\D+/g, '').length < 9) {
      setErrorMsg(
        lang === 'sw' ? 'Tafadhali weka namba sahihi ya simu.' : 'Please enter a valid phone number.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/manual-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          visitorId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.request) {
        setErrorMsg(data?.error || 'Imeshindwa kutuma ombi.');
        return;
      }

      setActiveRequest(data.request);
      onRequestSaved(data.request);
      setPopupOpen(true);
    } catch {
      setErrorMsg('Hitilafu ya mtandao. Jaribu tena.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualCheck = async () => {
    if (!activeRequest?.requestToken) return;
    setIsChecking(true);
    try {
      const res = await fetch(
        `/api/manual-requests/status?token=${encodeURIComponent(activeRequest.requestToken)}`
      );
      const data = await res.json();
      if (data?.ok && data?.request) {
        setActiveRequest(data.request);
        onRequestSaved(data.request);
      }
    } catch {
      // ignore
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px] rounded-[24px] bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 shadow-xl p-6 sm:p-7">
        <div className="flex items-center gap-3 mb-5">
          <img
            src={logoUrl || DEFAULT_LOGO_URL}
            alt={SITE_NAME}
            className="w-11 h-11 rounded-full object-cover border border-[#e5e5e5] dark:border-white/15 shrink-0"
          />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#27aa4c]">
              {SITE_NAME}
            </p>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#0f0f0f] dark:text-white">
              {lang === 'sw' ? 'Omba Ruhusa ya Kuingia' : 'Request Manual Access'}
            </h1>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-[#606060] dark:text-zinc-400 mb-5 leading-relaxed">
          {lang === 'sw'
            ? 'Kama tayari umelipia au kuwasiliana na Admin, jaza jina lako na namba ya simu hapa chini kisha bonyeza Tuma.'
            : 'If you already arranged manual payment with the Admin, enter your name and phone number below and tap Submit.'}
        </p>

        {errorMsg && (
          <div className="mb-4 rounded-xl bg-[#fdecea] dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-semibold text-[#b71c1c] dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1.5">
              {lang === 'sw' ? 'Jina Lako' : 'Your Name'}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#606060] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'sw' ? 'Mfano: Juma Hassan' : 'Full name…'}
                className="w-full rounded-xl border-2 border-[#e2e8f0] dark:border-white/15 bg-white dark:bg-[#0B0D0E] pl-10 pr-4 py-3 text-sm text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1.5">
              {lang === 'sw' ? 'Namba ya Simu' : 'Phone Number'}
            </label>
            <div className="relative">
              <Smartphone className="w-4 h-4 text-[#606060] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="07XXXXXXXX"
                className="w-full rounded-xl border-2 border-[#e2e8f0] dark:border-white/15 bg-white dark:bg-[#0B0D0E] pl-10 pr-4 py-3 text-sm font-mono text-[#0f0f0f] dark:text-white focus:outline-none focus:border-[#27aa4c]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
            className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-white font-extrabold text-sm cursor-pointer hover:opacity-95 disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {lang === 'sw' ? 'Tuma Ombi' : 'Submit Request'}
          </button>

          {activeRequest && !popupOpen && (
            <button
              type="button"
              onClick={() => setPopupOpen(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#f0f0f0] dark:bg-white/10 text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
            >
              {lang === 'sw' ? 'Angalia Hali ya Ombi Langu' : 'View My Request Status'}
            </button>
          )}
        </form>
      </div>

      {/* Centered Pending / Approved / Rejected Popup */}
      {popupOpen && activeRequest && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
        >
          <div className="w-full max-w-[400px] rounded-[24px] bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/10 shadow-2xl p-6 text-center space-y-4">
            {activeRequest.status === 'pending' && (
              <>
                <div className="w-14 h-14 rounded-2xl bg-[#fff7ed] dark:bg-amber-500/15 border border-[#fed7aa] dark:border-amber-500/30 text-[#d97706] flex items-center justify-center mx-auto">
                  <Clock className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-extrabold text-[#0f0f0f] dark:text-white">
                    {lang === 'sw' ? 'Ombi Lipo Pending' : 'Request Pending'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#606060] dark:text-zinc-400 mt-1.5 leading-relaxed">
                    {lang === 'sw'
                      ? 'Asante! Ombi lako limetumwa. Subiri uthibitisho (Approved) kutoka kwa Admin.'
                      : 'Thank you! Your request has been sent. Please wait for Admin approval.'}
                  </p>
                </div>

                <div className="rounded-xl bg-[#f8fafc] dark:bg-[#0B0D0E] border border-[#e5e5e5] dark:border-white/10 p-3 text-xs space-y-1">
                  <p className="font-bold text-[#0f0f0f] dark:text-white">{activeRequest.name}</p>
                  <p className="font-mono text-[#606060] dark:text-zinc-400">{activeRequest.phone}</p>
                </div>

                <div className="flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleManualCheck}
                    disabled={isChecking}
                    style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-white font-bold text-sm cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
                    {lang === 'sw' ? 'Angalia kama nimekubaliwa' : 'Check Approval Status'}
                  </button>

                  <a
                    href={SUPPORT_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#128C7E] dark:text-[#25D366] font-bold text-sm transition-colors"
                  >
                    <Headphones className="w-4 h-4" />
                    {lang === 'sw' ? 'Msaada WhatsApp (255744938478)' : 'WhatsApp Support'}
                  </a>

                  <button
                    type="button"
                    onClick={() => setPopupOpen(false)}
                    className="text-xs font-semibold text-[#606060] dark:text-zinc-400 hover:underline pt-1 cursor-pointer"
                  >
                    {lang === 'sw' ? 'Funga' : 'Close'}
                  </button>
                </div>
              </>
            )}

            {activeRequest.status === 'approved' && (
              <>
                <div className="w-14 h-14 rounded-2xl bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#bbf7d0] dark:border-emerald-500/30 text-[#27aa4c] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-extrabold text-[#27aa4c]">
                    {lang === 'sw' ? 'Ombi Limekubaliwa!' : 'Approved!'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#606060] dark:text-zinc-400 mt-1.5 leading-relaxed">
                    {activeRequest.grantType === 'all' || !activeRequest.videoLimit
                      ? lang === 'sw'
                        ? 'Umepewa ruhusa ya kufungua na kutazama VIDEO ZOTE bila kikomo.'
                        : 'You have been granted unlimited access to ALL videos.'
                      : lang === 'sw'
                      ? `Umepewa ruhusa ya kufungua video ${activeRequest.videoLimit} unazochagua.`
                      : `You have been granted access to watch ${activeRequest.videoLimit} videos.`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPopupOpen(false);
                    onEnterVideos();
                  }}
                  style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-white font-extrabold text-sm cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  {lang === 'sw' ? 'Ingia Kutazama Video' : 'Watch Videos Now'}
                </button>
              </>
            )}

            {activeRequest.status === 'rejected' && (
              <>
                <div className="w-14 h-14 rounded-2xl bg-[#fdecea] dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 text-[#b71c1c] dark:text-rose-300 flex items-center justify-center mx-auto">
                  <XCircle className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-extrabold text-[#b71c1c] dark:text-rose-300">
                    {lang === 'sw' ? 'Ombi Halikukubaliwa' : 'Request Declined'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#606060] dark:text-zinc-400 mt-1.5">
                    {lang === 'sw'
                      ? 'Wasiliana na Admin kwa msaada zaidi kupitia WhatsApp.'
                      : 'Please contact support on WhatsApp for assistance.'}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <a
                    href={SUPPORT_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#25D366] text-white font-bold text-sm"
                  >
                    <Headphones className="w-4 h-4" />
                    {lang === 'sw' ? 'Msaada WhatsApp' : 'WhatsApp Support'}
                  </a>
                  <button
                    type="button"
                    onClick={() => setPopupOpen(false)}
                    className="text-xs font-semibold text-[#606060] dark:text-zinc-400 hover:underline pt-1 cursor-pointer"
                  >
                    {lang === 'sw' ? 'Jaribu Tena' : 'Try Again'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
