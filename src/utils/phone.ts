export function parseTzPhone(raw: string): string | null {
  const digits = (raw || '').replace(/\D+/g, '');
  if (digits.startsWith('255') && digits.length === 12 && /^255[67]\d{8}$/.test(digits)) {
    return digits;
  }
  if (digits.startsWith('0') && digits.length === 10 && /^0[67]\d{8}$/.test(digits)) {
    return '255' + digits.slice(1);
  }
  if (/^[67]\d{8}$/.test(digits)) {
    return '255' + digits;
  }
  return null;
}

export function displayTzPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.startsWith('255') && digits.length === 12) {
    return '0' + digits.slice(3);
  }
  return phone || '—';
}

export function detectMobileNetwork(phone255: string | null): string | null {
  if (!phone255 || phone255.length !== 12) return null;
  const prefix = phone255.slice(3, 5);
  if (['74', '75', '76'].includes(prefix)) return 'M-Pesa';
  if (['71', '65', '67'].includes(prefix)) return 'Tigo Pesa';
  if (['78', '68', '69'].includes(prefix)) return 'Airtel Money';
  if (['62'].includes(prefix)) return 'HaloPesa';
  return 'Mobile Money';
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
