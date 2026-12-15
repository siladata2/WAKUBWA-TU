import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { DEFAULT_LOGO_URL, SITE_NAME, type VideoItem } from '../data/catalog';
import { TRANSLATIONS, type Lang } from '../i18n';
import { detectMobileNetwork, displayTzPhone, parseTzPhone } from '../utils/phone';

interface PaymentModalProps {
  isOpen: boolean;
  lang: Lang;
  video: VideoItem;
  logoUrl?: string;
  unlockMode?: 'all' | 'single';
  allAccessPrice?: number;
  initialPurchaseType?: 'single' | 'all';
  onBack: () => void;
  onSuccess: (videoId: number, purchaseType: 'single' | 'all') => void;
}

const NETWORKS = ['M-Pesa', 'Tigo Pesa', 'Airtel Money', 'HaloPesa'] as const;

export function PaymentModal({
  isOpen,
  lang,
  video,
  logoUrl = DEFAULT_LOGO_URL,
  unlockMode = 'all',
  allAccessPrice = 1000,
  initialPurchaseType,
  onBack,
  onSuccess,
}: PaymentModalProps) {
  const t = TRANSLATIONS[lang];
  const [purchaseType, setPurchaseType] = useState<'single' | 'all'>(
    initialPurchaseType || unlockMode
  );
  const [step, setStep] = useState<'form' | 'wait'>('form');
  const [phoneInput, setPhoneInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [waitPhone, setWaitPhone] = useState('');
  const [waitHint, setWaitHint] = useState(
    lang === 'sw' ? 'Inatuma push kwenye simu…' : 'Sending USSD push to phone…'
  );
  const [countdown, setCountdown] = useState(90);
  const [timedOut, setTimedOut] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const abortedRef = useRef(false);

  const parsedPhone = parseTzPhone(phoneInput);
  const detectedNetwork = detectMobileNetwork(parsedPhone);

  const singlePrice = Math.max(100, video.price || 1000);
  const allPrice = Math.max(100, allAccessPrice || 1000);
  const selectedPrice = purchaseType === 'all' ? allPrice : singlePrice;
  const selectedPriceLabel = `TSh ${selectedPrice.toLocaleString()}`;

  useEffect(() => {
    if (!isOpen) {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
      abortedRef.current = true;
      return;
    }

    abortedRef.current = false;
    setPurchaseType(initialPurchaseType || unlockMode);
    setStep('form');
    setErrorMsg(null);
    setIsSubmitting(false);
    setTimedOut(false);
    setCountdown(90);
    setOrderId(null);

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, video.id, initialPurchaseType, unlockMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleBackButton();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const stopTimers = () => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  };

  const handleBackButton = () => {
    if (step === 'wait') {
      abortedRef.current = true;
      stopTimers();
      setIsSubmitting(false);
      setTimedOut(false);
      setStep('form');
      setErrorMsg(null);
      return;
    }
    abortedRef.current = true;
    stopTimers();
    setIsSubmitting(false);
    onBack();
  };

  const startCountdown = () => {
    if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
    setCountdown(90);
    setTimedOut(false);
    countdownTimerRef.current = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (countdownTimerRef.current) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setTimedOut(true);
          setIsSubmitting(false);
          setWaitHint(t.timeoutMsg);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const pollPayment = (oid: string, attempt = 0, forceConfirm = false) => {
    if (abortedRef.current) return;
    if (attempt > 35) {
      stopTimers();
      setTimedOut(true);
      setIsSubmitting(false);
      setWaitHint(t.timeoutMsg);
      return;
    }

    const delay = forceConfirm ? 250 : attempt === 0 ? 3000 : 3500;
    pollTimerRef.current = window.setTimeout(async () => {
      if (abortedRef.current) return;
      try {
        const res = await fetch(
          `/api/check-payment?order_id=${encodeURIComponent(oid)}${
            forceConfirm ? '&confirm=1' : ''
          }`
        );
        const data = await res.json();
        const status = String(data.status || data.payment?.status || '').toLowerCase();

        if (status === 'completed' || status === 'success' || status === 'paid') {
          stopTimers();
          setIsSubmitting(false);
          onSuccess(video.id, purchaseType);
          return;
        }

        if (status === 'failed' || status === 'cancelled') {
          stopTimers();
          setIsSubmitting(false);
          setStep('form');
          setErrorMsg(
            lang === 'sw'
              ? 'Malipo yameshindwa. Hakikisha una salio, kisha bonyeza Lipia Sasa tena.'
              : 'Payment failed. Check your balance and try again.'
          );
          return;
        }

        pollPayment(oid, attempt + 1, false);
      } catch {
        pollPayment(oid, attempt + 1, false);
      }
    }, delay);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const validPhone255 = parseTzPhone(phoneInput);
    if (!validPhone255) {
      setErrorMsg(t.phoneInvalid);
      inputRef.current?.focus();
      return;
    }

    const phoneLocal = displayTzPhone(validPhone255);
    abortedRef.current = false;
    setErrorMsg(null);
    setIsSubmitting(true);
    setWaitPhone(phoneLocal);
    setWaitHint(lang === 'sw' ? 'Inatuma push kwenye simu…' : 'Sending USSD push to phone…');
    setStep('wait');
    startCountdown();

    try {
      const res = await fetch('/api/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page_id: video.id,
          slug: video.slug,
          phone: phoneLocal,
          amount: selectedPrice,
          purchase_type: purchaseType,
          description: purchaseType === 'all' ? 'Fungua Video Zote' : video.title,
        }),
      });
      const data = await res.json();

      if (abortedRef.current) return;

      if (!res.ok || !data.ok) {
        stopTimers();
        setIsSubmitting(false);
        setStep('form');
        setErrorMsg(data.error || 'Imeshindwa kutuma malipo. Jaribu tena.');
        return;
      }

      setOrderId(data.order_id);
      setWaitPhone(displayTzPhone(data.phone_display || data.phone || phoneLocal));
      setWaitHint(
        lang === 'sw'
          ? 'Push imetumwa! Angalia simu → weka PIN'
          : 'Push sent! Check your phone and enter PIN'
      );
      pollPayment(data.order_id, 0, false);
    } catch {
      if (abortedRef.current) return;
      stopTimers();
      setIsSubmitting(false);
      setStep('form');
      setErrorMsg(
        lang === 'sw'
          ? 'Mtandao mbaya / muda umeisha. Bonyeza «Lipia Sasa» tena.'
          : 'Network error. Please tap Pay Now again.'
      );
    }
  };

  const handleChangePhone = () => {
    abortedRef.current = true;
    stopTimers();
    setIsSubmitting(false);
    setTimedOut(false);
    setStep('form');
    setErrorMsg(null);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
  };

  const handleRefreshCheck = () => {
    if (!orderId) {
      setStep('form');
      setErrorMsg(
        lang === 'sw'
          ? 'Hakuna malipo ya kuangalia. Weka namba tena → Lipia Sasa.'
          : 'No payment order found. Enter number again.'
      );
      return;
    }
    abortedRef.current = false;
    setTimedOut(false);
    setIsSubmitting(true);
    setWaitHint(lang === 'sw' ? 'Tunakagua kama umeshalipa…' : 'Checking payment status…');
    startCountdown();
    pollPayment(orderId, 0, true);
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="harapay-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleBackButton();
        }
      }}
    >
      <div className="relative w-full max-w-[420px] max-h-[90dvh] overflow-y-auto rounded-[24px] bg-white dark:bg-[#121619] text-[#0f0f0f] dark:text-white shadow-[0_20px_60px_rgba(0,0,0,0.4)] p-5 sm:p-7 border border-[#e5e5e5] dark:border-white/10">
        {/* Top Row: Always accessible Back button + Close */}
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            onClick={handleBackButton}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-xs font-bold text-[#0f0f0f] dark:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.back}
          </button>

          <button
            type="button"
            onClick={() => {
              abortedRef.current = true;
              stopTimers();
              setIsSubmitting(false);
              onBack();
            }}
            aria-label={t.back}
            className="w-9 h-9 rounded-full bg-[#f0f0f0] dark:bg-white/10 hover:bg-[#e5e5e5] dark:hover:bg-white/15 text-[#0f0f0f] dark:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Header with uploaded 18+ logo (NO Sila Tech here) */}
        <div className="flex items-center gap-3 mb-4">
          <img
            src={logoUrl}
            alt={SITE_NAME}
            className="w-10 h-10 rounded-full object-cover border border-[#e5e5e5] dark:border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#27aa4c]">
              {SITE_NAME}
            </p>
            <h2
              id="harapay-modal-title"
              className="font-display text-base sm:text-lg font-extrabold text-[#0f0f0f] dark:text-white truncate"
            >
              {purchaseType === 'all' ? t.payAll : video.title}
            </h2>
          </div>
        </div>

        {step === 'form' ? (
          <form onSubmit={handleSubmitPayment} noValidate>
            <p className="text-xs sm:text-sm text-[#6c757d] dark:text-zinc-400 mb-3">
              {purchaseType === 'all' ? t.paySubAll : t.paySubSingle}
            </p>

            {/* Dual Price Option Selector: Video Hii vs Video Zote */}
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setPurchaseType('single')}
                className={`p-2.5 rounded-xl border-2 text-left cursor-pointer transition-colors ${
                  purchaseType === 'single'
                    ? 'border-[#27aa4c] bg-[#f0fff4] dark:bg-emerald-500/15'
                    : 'border-[#e2e8f0] dark:border-white/10 bg-[#f8fafc] dark:bg-[#0B0D0E]'
                }`}
              >
                <span className="block text-[11px] font-bold text-[#606060] dark:text-zinc-400">
                  {lang === 'sw' ? 'Video Hii Pekee' : 'This Video Only'}
                </span>
                <span className="block text-sm font-extrabold font-mono tabular-nums text-[#0f0f0f] dark:text-white mt-0.5">
                  TSh {singlePrice.toLocaleString()}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPurchaseType('all')}
                className={`p-2.5 rounded-xl border-2 text-left cursor-pointer transition-colors ${
                  purchaseType === 'all'
                    ? 'border-[#27aa4c] bg-[#f0fff4] dark:bg-emerald-500/15'
                    : 'border-[#e2e8f0] dark:border-white/10 bg-[#f8fafc] dark:bg-[#0B0D0E]'
                }`}
              >
                <span className="block text-[11px] font-bold text-[#27aa4c]">
                  {lang === 'sw' ? 'Fungua Zote' : 'Unlock All'}
                </span>
                <span className="block text-sm font-extrabold font-mono tabular-nums text-[#0f0f0f] dark:text-white mt-0.5">
                  TSh {allPrice.toLocaleString()}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5 mb-3">
              {NETWORKS.map((net) => {
                const active = detectedNetwork === net;
                return (
                  <span
                    key={net}
                    className={`text-center text-[11px] font-bold px-1.5 py-2 rounded-lg border transition-colors ${
                      active
                        ? 'bg-[#f0fff4] dark:bg-emerald-500/15 border-[#27aa4c] text-[#27aa4c]'
                        : 'bg-[#f1f3f5] dark:bg-white/5 border-transparent text-[#2d3748] dark:text-zinc-300'
                    }`}
                  >
                    {net}
                  </span>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-2 border-[#e2e8f0] dark:border-white/10 rounded-2xl px-4 py-3 mb-4">
              <span className="text-sm font-semibold text-[#4a5568] dark:text-zinc-300">
                {t.priceLabel}
              </span>
              <span
                className="font-display text-[1.35rem] font-extrabold tabular-nums bg-clip-text text-transparent"
                style={{ backgroundImage: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
              >
                {selectedPriceLabel}
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-3 flex items-start gap-2 rounded-xl bg-[#fdecea] dark:bg-rose-500/15 border border-[#f5c2c7] dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-semibold text-[#b71c1c] dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <label
              htmlFor="harapay-phone"
              className="block text-xs font-bold uppercase text-[#2d3748] dark:text-zinc-300 mb-1.5 text-left"
            >
              {t.phoneLabel}
            </label>
            <div className="relative mb-1.5">
              <Smartphone className="w-4 h-4 text-[#6c757d] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                id="harapay-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                maxLength={13}
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="07XXXXXXXX"
                className={`w-full border-2 rounded-xl pl-10 pr-4 py-3 text-base font-mono tabular-nums text-[#0f0f0f] dark:text-white bg-white dark:bg-[#0B0D0E] focus:outline-none transition-colors ${
                  !phoneInput
                    ? 'border-[#e2e8f0] dark:border-white/15 focus:border-[#27aa4c]'
                    : parsedPhone
                    ? 'border-[#28a745]'
                    : 'border-[#dc3545]'
                }`}
              />
            </div>

            <div className="mb-4 min-h-[18px] text-xs text-left">
              {!phoneInput ? (
                <p className="text-[#6c757d] dark:text-zinc-400">{t.phoneHintDefault}</p>
              ) : parsedPhone ? (
                <p className="inline-flex items-center gap-1.5 text-[#198754] dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t.phoneValid}:{' '}
                  <span className="tabular-nums">{displayTzPhone(parsedPhone)}</span>
                  {detectedNetwork ? ` · ${detectedNetwork}` : ''}
                </p>
              ) : (
                <p className="inline-flex items-center gap-1.5 text-[#dc3545] dark:text-rose-400 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {t.phoneInvalid}
                </p>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleBackButton}
                className="px-4 py-3.5 rounded-[14px] bg-[#f0f0f0] dark:bg-white/10 text-[#0f0f0f] dark:text-white font-bold text-sm cursor-pointer shrink-0"
              >
                {t.back}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                className="flex-1 rounded-[14px] py-3.5 px-4 text-white font-extrabold text-base cursor-pointer hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                {t.payNow}
              </button>
            </div>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-[#6c757d] dark:text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-[#27aa4c]" />
              <span>{t.securePay}</span>
            </div>
          </form>
        ) : (
          <div className="text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#f0fff4] dark:bg-emerald-500/15 border border-[#27aa4c]/30 text-[#27aa4c] flex items-center justify-center mx-auto mb-2">
              <Smartphone className="w-6 h-6" />
            </div>

            <h3
              className="font-display text-xl font-extrabold bg-clip-text text-transparent"
              style={{ backgroundImage: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
            >
              {t.waitTitle}
            </h3>
            <p className="text-sm text-[#6c757d] dark:text-zinc-400 mt-1">{t.waitSentTo}</p>

            <div className="mt-2 inline-flex items-center justify-center bg-[#f8f9fa] dark:bg-[#0B0D0E] px-4 py-2 rounded-xl border-2 border-[#e9ecef] dark:border-white/10 font-bold text-lg font-mono tabular-nums text-[#0f0f0f] dark:text-white">
              {waitPhone}
            </div>

            <div className="mt-2">
              <button
                type="button"
                onClick={handleChangePhone}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border-2 border-[#27aa4c] bg-white dark:bg-transparent text-[#27aa4c] text-xs font-bold cursor-pointer hover:bg-[#f0fff4] dark:hover:bg-emerald-500/10 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                {t.changePhone}
              </button>
            </div>

            <p className="mt-3 text-sm font-bold text-[#27aa4c] min-h-[20px]">{waitHint}</p>

            <div className="mt-2 mb-4 inline-flex items-center gap-2 bg-[#f0fff4] dark:bg-emerald-500/15 px-4 py-2 rounded-full border-2 border-[#27aa4c] text-sm text-[#0f0f0f] dark:text-white">
              <span>{t.waitingLabel}</span>
              <span className="font-mono font-extrabold text-xl text-[#27aa4c] tabular-nums">
                {countdown}s
              </span>
            </div>

            <div className="space-y-2 text-left">
              {[
                { num: 1, title: t.step1Title, sub: t.step1Sub },
                { num: 2, title: t.step2Title, sub: t.step2Sub },
                { num: 3, title: t.step3Title, sub: t.step3Sub },
              ].map((item) => (
                <div
                  key={item.num}
                  className="flex items-center p-2.5 rounded-xl bg-[#27aa4c]/6 dark:bg-emerald-500/10 border border-[#27aa4c]/20"
                >
                  <div
                    style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                    className="w-7 h-7 rounded-full text-white flex items-center justify-center font-bold text-xs mr-3 shrink-0"
                  >
                    {item.num}
                  </div>
                  <div>
                    <strong className="text-xs sm:text-sm text-[#0f0f0f] dark:text-white block leading-tight">
                      {item.title}
                    </strong>
                    <small className="text-[11px] text-[#6c757d] dark:text-zinc-400">
                      {item.sub}
                    </small>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 p-3 rounded-xl bg-[#fff7ed] dark:bg-amber-500/10 border border-[#fed7aa] dark:border-amber-500/30">
              <p className="text-xs font-bold text-[#9a3412] dark:text-amber-200 mb-2">
                {timedOut ? t.timeoutMsg : t.paidCheckPrompt}
              </p>
              <button
                type="button"
                onClick={handleRefreshCheck}
                style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 font-extrabold text-sm text-white cursor-pointer hover:opacity-95 transition-opacity"
              >
                <RefreshCw className="w-4 h-4" />
                {timedOut ? t.refreshBtn : t.checkNowBtn}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
