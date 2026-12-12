import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type Auth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export type GoogleOriginStatus =
  | 'checking'
  | 'authorized'
  | 'unauthorized'
  | 'misconfigured'
  | 'unknown';

export type GoogleAuthErrorCode =
  | 'unauthorized-origin'
  | 'config-error'
  | 'popup-closed'
  | 'popup-blocked'
  | 'auth-error';

export class GoogleAuthError extends Error {
  code: GoogleAuthErrorCode;
  origin?: string;
  cause?: unknown;

  constructor(
    code: GoogleAuthErrorCode,
    message: string,
    options?: { origin?: string; cause?: unknown },
  ) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
    this.origin = options?.origin;
    this.cause = options?.cause;
  }
}

export interface GoogleOriginCheckResult {
  status: GoogleOriginStatus;
  origin: string;
  hostname: string;
  authorizedDomains?: string[];
  reason?: string;
}

export interface GoogleSignInResult {
  accessToken?: string;
  idToken?: string;
}

let cachedAccessToken: string | null = null;
let cachedAuth: Auth | null = null;
let cachedProvider: GoogleAuthProvider | null = null;

export function getCurrentOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin || '';
}

export function getCurrentHostname(): string {
  if (typeof window === 'undefined') return '';
  return window.location.hostname || '';
}

export function getConfiguredGoogleClientId(): string {
  const fromEnv = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  if (fromEnv) return fromEnv;
  const fromConfig =
    typeof (firebaseConfig as { oAuthClientId?: string }).oAuthClientId === 'string'
      ? (firebaseConfig as { oAuthClientId?: string }).oAuthClientId!.trim()
      : '';
  return fromConfig;
}

export function getGoogleAuthMetadata(): {
  projectId: string;
  authDomain: string;
  hasOAuthClientId: boolean;
} {
  return {
    projectId: firebaseConfig.projectId || '',
    authDomain: firebaseConfig.authDomain || '',
    hasOAuthClientId: Boolean(getConfiguredGoogleClientId()),
  };
}

export function isUnauthorizedOriginError(err: unknown): boolean {
  if (err instanceof GoogleAuthError && err.code === 'unauthorized-origin') {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
  return (
    msg.includes('unauthorized-domain') ||
    msg.includes('origin_mismatch') ||
    msg.includes('unauthorized origin') ||
    msg.includes('belum terdaftar') ||
    msg.includes('idpiframe_initialization_failed')
  );
}

function getFirebaseAuthAndProvider(): { auth: Auth; provider: GoogleAuthProvider } {
  if (!firebaseConfig.apiKey || !firebaseConfig.authDomain) {
    throw new GoogleAuthError(
      'config-error',
      'Konfigurasi Google Sign-In belum lengkap. Gunakan Aktivasi Akun Manual di bawah.',
    );
  }
  if (!cachedAuth) {
    try {
      const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
      cachedAuth = getAuth(app);
    } catch (err) {
      throw new GoogleAuthError(
        'config-error',
        'Layanan Google Sign-In tidak dapat diinisialisasi di lingkungan ini. Gunakan Aktivasi Akun Manual.',
        { cause: err },
      );
    }
  }
  if (!cachedProvider) {
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });
    cachedProvider = provider;
  }
  return { auth: cachedAuth, provider: cachedProvider };
}

export async function checkGoogleOriginAuthorization(
  timeoutMs = 2000,
): Promise<GoogleOriginCheckResult> {
  const origin = getCurrentOrigin();
  const hostname = getCurrentHostname();

  if (!firebaseConfig.apiKey) {
    return {
      status: 'misconfigured',
      origin,
      hostname,
      reason: 'Konfigurasi Firebase/Google OAuth belum tersedia.',
    };
  }

  let timerId: number | null = null;
  const timeoutPromise = new Promise<GoogleOriginCheckResult>((resolve) => {
    timerId = window.setTimeout(() => {
      resolve({ status: 'unknown', origin, hostname });
    }, timeoutMs);
  });

  const fetchPromise = (async (): Promise<GoogleOriginCheckResult> => {
    try {
      const url = `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
      const res = await fetch(url);
      if (!res.ok) {
        return { status: 'unknown', origin, hostname };
      }
      const data = (await res.json()) as { authorizedDomains?: string[] };
      const domains = Array.isArray(data.authorizedDomains) ? data.authorizedDomains : [];
      const isAuthorized = domains.some(
        (d) =>
          d.toLowerCase() === hostname.toLowerCase() ||
          (d.startsWith('*.') && hostname.toLowerCase().endsWith(d.slice(1).toLowerCase())),
      );
      return {
        status: isAuthorized ? 'authorized' : 'unauthorized',
        origin,
        hostname,
        authorizedDomains: domains,
      };
    } catch {
      return { status: 'unknown', origin, hostname };
    } finally {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    }
  })();

  return Promise.race([fetchPromise, timeoutPromise]);
}

interface GoogleOAuth2TokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleOAuth2TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleIdentityWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (response: GoogleOAuth2TokenResponse) => void;
          error_callback?: (error: { type?: string; message?: string }) => void;
        }) => GoogleOAuth2TokenClient;
      };
    };
  };
}

function getGisOAuth2() {
  if (typeof window === 'undefined') return null;
  return (window as GoogleIdentityWindow).google?.accounts?.oauth2 ?? null;
}

function signInWithGisTokenClient(clientId: string, origin: string): Promise<GoogleSignInResult> {
  const oauth2 = getGisOAuth2();
  if (!oauth2) {
    return Promise.reject(
      new GoogleAuthError(
        'config-error',
        'Skrip Google Identity Services belum termuat. Silakan coba lagi atau gunakan Aktivasi Akun Manual.',
        { origin },
      ),
    );
  }

  return new Promise<GoogleSignInResult>((resolve, reject) => {
    try {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        callback: (response: GoogleOAuth2TokenResponse) => {
          if (response.error) {
            const errStr = `${response.error} ${response.error_description || ''}`.toLowerCase();
            if (errStr.includes('origin_mismatch') || errStr.includes('redirect_uri_mismatch')) {
              reject(
                new GoogleAuthError(
                  'unauthorized-origin',
                  `Domain/origin saat ini (${origin || 'origin tidak diketahui'}) belum terdaftar pada Google Cloud Console / OAuth Authorized Origins.`,
                  { origin },
                ),
              );
              return;
            }
            if (errStr.includes('access_denied')) {
              reject(
                new GoogleAuthError('popup-closed', 'Proses masuk Google dibatalkan.', { origin }),
              );
              return;
            }
            reject(
              new GoogleAuthError(
                'auth-error',
                'Autentikasi Google tidak dapat diselesaikan saat ini. Silakan gunakan Aktivasi Akun Manual di bawah.',
                { origin },
              ),
            );
            return;
          }
          if (!response.access_token) {
            reject(
              new GoogleAuthError(
                'auth-error',
                'Token akses Google tidak diterima. Silakan coba masuk kembali atau gunakan Aktivasi Akun Manual.',
                { origin },
              ),
            );
            return;
          }
          cachedAccessToken = response.access_token;
          resolve({ accessToken: response.access_token });
        },
        error_callback: (err) => {
          const type = (err?.type || '').toLowerCase();
          if (type === 'popup_closed') {
            reject(
              new GoogleAuthError('popup-closed', 'Proses masuk Google dibatalkan.', { origin }),
            );
            return;
          }
          if (type === 'popup_failed_to_open') {
            reject(
              new GoogleAuthError(
                'popup-blocked',
                'Pop-up Google diblokir oleh browser. Izinkan pop-up untuk halaman ini atau gunakan Aktivasi Akun Manual di bawah.',
                { origin },
              ),
            );
            return;
          }
          reject(
            new GoogleAuthError(
              'auth-error',
              'Autentikasi Google tidak dapat diselesaikan saat ini. Silakan gunakan Aktivasi Akun Manual di bawah.',
              { origin },
            ),
          );
        },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      reject(
        msg.includes('origin')
          ? new GoogleAuthError(
              'unauthorized-origin',
              `Domain/origin saat ini (${origin || 'origin tidak diketahui'}) belum terdaftar pada Google Cloud Console / OAuth Authorized Origins.`,
              { origin, cause: err },
            )
          : new GoogleAuthError(
              'auth-error',
              'Gagal membuka jendela masuk Google. Silakan gunakan Aktivasi Akun Manual di bawah.',
              { origin, cause: err },
            ),
      );
    }
  });
}

export async function signInWithGooglePopup(): Promise<GoogleSignInResult> {
  const origin = getCurrentOrigin();
  // Prefer Google Identity Services (accounts.google.com/gsi/client) when loaded and Client ID is configured
  const oauthClientId = getConfiguredGoogleClientId();
  if (oauthClientId && getGisOAuth2()) {
    return signInWithGisTokenClient(oauthClientId, origin);
  }

  try {
    const { auth, provider } = getFirebaseAuthAndProvider();
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    const idToken = credential?.idToken;
    if (!accessToken && !idToken) {
      throw new GoogleAuthError(
        'auth-error',
        'Token akses Google tidak diterima. Silakan coba masuk kembali atau gunakan Aktivasi Akun Manual.',
        { origin },
      );
    }
    if (accessToken) {
      cachedAccessToken = accessToken;
    }
    return { accessToken, idToken };
  } catch (err) {
    if (err instanceof GoogleAuthError) {
      throw err;
    }
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new GoogleAuthError('popup-closed', 'Proses masuk Google dibatalkan.', {
        origin,
        cause: err,
      });
    }
    if (code === 'auth/popup-blocked') {
      throw new GoogleAuthError(
        'popup-blocked',
        'Pop-up Google diblokir oleh browser. Izinkan pop-up untuk halaman ini atau gunakan Aktivasi Akun Manual di bawah.',
        { origin, cause: err },
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new GoogleAuthError(
        'unauthorized-origin',
        `Domain/origin saat ini (${origin || 'origin tidak diketahui'}) belum terdaftar pada Google Cloud Console / OAuth Authorized Origins.`,
        { origin, cause: err },
      );
    }
    throw new GoogleAuthError(
      'auth-error',
      'Gagal melakukan autentikasi Google. Silakan gunakan Aktivasi Akun Manual di bawah.',
      { origin, cause: err },
    );
  }
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  if (cachedAuth) {
    try {
      await signOut(cachedAuth);
    } catch {
      // ignore
    }
  }
}
