import { useState } from 'react';
import { Headphones, MessageCircle, Radio, X } from 'lucide-react';
import { TRANSLATIONS, type Lang } from '../i18n';

interface FloatingWhatsAppProps {
  lang: Lang;
}

const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb9XIv27j6g4JVrT6d2u';
const WHATSAPP_SUPPORT_URL = 'https://wa.me/255744938478';

export function FloatingWhatsApp({ lang }: FloatingWhatsAppProps) {
  const [open, setOpen] = useState(false);
  const t = TRANSLATIONS[lang];

  return (
    <div className="fixed bottom-16 right-4 md:bottom-6 md:right-6 z-40 flex flex-col items-end gap-2.5">
      {open && (
        <div
          role="dialog"
          aria-label="WhatsApp Options"
          className="w-72 rounded-2xl bg-white dark:bg-[#121619] border border-[#e5e5e5] dark:border-white/15 shadow-[0_14px_40px_rgba(0,0,0,0.22)] p-3 space-y-2"
        >
          <div className="flex items-center justify-between px-1 pb-1 border-b border-[#f0f0f0] dark:border-white/10">
            <span className="text-xs font-bold text-[#0f0f0f] dark:text-white">WhatsApp</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.back}
              className="w-6 h-6 rounded-full hover:bg-[#f0f0f0] dark:hover:bg-white/10 flex items-center justify-center text-[#606060] dark:text-zinc-400 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <a
            href={WHATSAPP_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 p-2.5 rounded-xl bg-[#f0fff4] dark:bg-emerald-500/12 hover:bg-[#dcfce7] dark:hover:bg-emerald-500/20 border border-[#bbf7d0] dark:border-emerald-500/25 transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0f0f0f] dark:text-white leading-tight">
                {t.whatsappFollowChannel}
              </p>
              <p className="text-[11px] text-[#606060] dark:text-zinc-400 truncate">
                {t.whatsappFollowSub}
              </p>
            </div>
          </a>

          <a
            href={WHATSAPP_SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 p-2.5 rounded-xl bg-[#f8fafc] dark:bg-white/5 hover:bg-[#f1f5f9] dark:hover:bg-white/10 border border-[#e2e8f0] dark:border-white/10 transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-[#128C7E] text-white flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0f0f0f] dark:text-white leading-tight">
                {t.whatsappSupport}
              </p>
              <p className="text-[11px] text-[#606060] dark:text-zinc-400 truncate">
                {t.whatsappSupportSub}
              </p>
            </div>
          </a>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="WhatsApp"
        className="w-13 h-13 rounded-full bg-[#25D366] hover:bg-[#20bd5a] text-white shadow-[0_6px_20px_rgba(37,211,102,0.45)] flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
      >
        {open ? (
          <X className="w-6 h-6" />
        ) : (
          <svg
            viewBox="0 0 32 32"
            className="w-7 h-7 fill-current"
            aria-hidden="true"
          >
            <path d="M16.004 3.2c-7.058 0-12.8 5.742-12.8 12.8 0 2.256.592 4.456 1.716 6.394L3.1 29.05l6.832-1.792a12.74 12.74 0 0 0 6.072 1.542h.006c7.058 0 12.8-5.742 12.8-12.8 0-3.418-1.33-6.632-3.748-9.05A12.717 12.717 0 0 0 16.004 3.2Zm7.468 18.212c-.314.884-1.838 1.69-2.55 1.796-.65.098-1.472.14-2.376-.148-.548-.174-1.252-.406-2.152-.794-3.788-1.636-6.262-5.448-6.45-5.7-.188-.252-1.54-2.048-1.54-3.908 0-1.86.976-2.774 1.322-3.152.346-.378.756-.472 1.008-.472.252 0 .504.002.724.014.232.012.544-.088.852.65.314.756 1.07 2.616 1.164 2.804.094.188.158.41.032.662-.126.252-.188.41-.378.63-.188.22-.396.492-.566.662-.188.188-.384.394-.166.772.22.378.978 1.614 2.1 2.614 1.442 1.286 2.658 1.686 3.036 1.874.378.188.598.158.818-.094.22-.252.944-1.1 1.196-1.478.252-.378.504-.314.85-.188.346.126 2.204 1.04 2.582 1.228.378.188.63.284.724.44.094.158.094.914-.22 1.798Z" />
          </svg>
        )}
      </button>
    </div>
  );
}
