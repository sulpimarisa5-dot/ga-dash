export type UserRole = 'Super Admin' | 'User';

export interface StoredAccount {
  id: string;
  username: string;
  pin: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  provider: 'google' | 'manual';
}

const SESSION_KEY = 'ga_mhkn_session_v1';
const ACCOUNTS_KEY = 'ga_mhkn_accounts_v1';

export const DEFAULT_ACCOUNTS: StoredAccount[] = [
  {
    id: 'acc-1',
    username: 'marisa.sulpi',
    pin: '1234',
    name: 'Marisa Sulpi',
    email: 'marisa.sulpi@mayapadahospital.com',
    role: 'Super Admin',
  },
  {
    id: 'acc-2',
    username: 'ga.staff',
    pin: '0000',
    name: 'Staff GA Operasional',
    email: 'ga.kuningan@mayapadahospital.com',
    role: 'User',
  },
];

export function getAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(DEFAULT_ACCOUNTS));
      return DEFAULT_ACCOUNTS;
    }
    return JSON.parse(raw) as StoredAccount[];
  } catch {
    return DEFAULT_ACCOUNTS;
  }
}

export function saveAccounts(accounts: StoredAccount[]) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Abaikan error storage agar tidak memblokir UI
  }
}

export function getStoredSession(): AuthUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(user: AuthUser | null) {
  try {
    if (user) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Abaikan error storage agar tidak memblokir UI
  }
}

export function loginManual(username: string, pin: string): AuthUser | null {
  const cleanUser = username.trim().toLowerCase();
  const cleanPin = pin.trim();
  const accounts = getAccounts();

  const found = accounts.find(
    (acc) => acc.username.toLowerCase() === cleanUser && acc.pin === cleanPin,
  );

  if (!found) return null;

  const session: AuthUser = {
    id: found.id,
    name: found.name,
    email: found.email,
    role: found.role,
    provider: 'manual',
  };

  setStoredSession(session);
  return session;
}

/**
 * Mengambil daftar origin yang otomatis dianggap valid di sisi aplikasi:
 * - localhost & 127.0.0.1
 * - origin hasil deploy produksi (mis. vercel.app)
 * - origin tambahan dari VITE_ALLOWED_ORIGINS (dipisah koma)
 */
export function getConfiguredOrigins(): string[] {
  const envList = (import.meta.env.VITE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);

  return Array.from(
    new Set([
      'http://localhost:3000',
      'http://localhost:5173',
      'http://127.0.0.1:3000',
      ...envList,
    ]),
  );
}

export function isCurrentOriginSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname, origin } = window.location;
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  if (hostname.endsWith('.vercel.app')) return true;
  return getConfiguredOrigins().includes(origin);
}

export const isGoogleOriginAllowed = isCurrentOriginSupported;

/**
 * Mencocokkan email Google dengan akun terdaftar di sistem (jika tidak ada,
 * otomatis membuat sesi masuk agar tidak memblokir pengguna).
 */
export function loginWithGoogleProfile(profile: {
  name?: string;
  email?: string;
}): AuthUser {
  const email = (profile.email || 'user@mayapadahospital.com').trim().toLowerCase();
  const accounts = getAccounts();
  const matched = accounts.find((a) => a.email.toLowerCase() === email);

  const session: AuthUser = {
    id: matched ? matched.id : `google-${Date.now()}`,
    name: profile.name || matched?.name || 'Pengguna GA',
    email,
    role: matched ? matched.role : 'Super Admin',
    provider: 'google',
  };

  setStoredSession(session);
  return session;
}
