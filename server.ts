import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  BAGIAN_LIST,
  type AsetRecord,
  type BagianId,
  type BudgetRecord,
  type IjinRecord,
  type InspeksiCheckItem,
  type PatroliRecord,
  type PelaporanRecord,
  type Role,
} from './src/types/ga';
import {
  computeInspectionScore,
  deriveSlaStatus,
} from './src/utils/gaLogic';
import {
  getPublicSummary,
  hashPassword,
  loadStore,
  saveStore,
  verifyPassword,
  type StoredUser,
} from './server/store';
import { getDb } from './server/db';
import { erpCoreRouter } from './server/routes/erpCoreRoutes';
import { erpOpsRouter } from './server/routes/erpOpsRoutes';

dotenv.config();

const PORT = 3000;
const SESSION_SECRET =
  process.env.GA_SESSION_SECRET && process.env.GA_SESSION_SECRET.trim().length > 0
    ? process.env.GA_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  sub: string;
  name: string;
  email: string;
  role: Role;
  assignedBagian: BagianId | 'all';
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: TokenPayload;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi GA diperlukan.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi login GA tidak valid atau kedaluwarsa.' });
    return;
  }
  req.authUser = payload;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'ADMIN') {
    res.status(403).json({ error: 'Akses khusus Admin Divisi GA.' });
    return;
  }
  next();
}

function isValidBagian(val: unknown): val is BagianId {
  return typeof val === 'string' && BAGIAN_LIST.some((b) => b.id === val);
}

async function startServer() {
  getDb();
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // GA Operations Center ERP API (Relational SQLite + RBAC)
  app.use('/api/erp', erpCoreRouter);
  app.use('/api/erp', erpOpsRouter);

  // Public summary for Portal FMSGA landing screen
  app.get('/api/portal/public-summary', (_req, res) => {
    const store = loadStore();
    res.json(getPublicSummary(store));
  });

  // Real-time local weather proxy (supports device geolocation with default Mayapada Hospital Kuningan fallback)
  const mapWmoWeather = (code: number, isDay: boolean): { condition: string; icon: string } => {
    if (code === 0) return { condition: isDay ? 'Cerah' : 'Cerah Malam', icon: isDay ? 'clear-day' : 'clear-night' };
    if (code === 1) return { condition: 'Cerah Berawan', icon: isDay ? 'partly-cloudy' : 'clear-night' };
    if (code === 2) return { condition: 'Berawan Sebagian', icon: isDay ? 'partly-cloudy' : 'cloudy' };
    if (code === 3) return { condition: 'Mendung', icon: 'cloudy' };
    if (code === 45 || code === 48) return { condition: 'Berkabut', icon: 'fog' };
    if (code >= 51 && code <= 57) return { condition: 'Gerimis', icon: 'drizzle' };
    if (code === 61 || code === 80) return { condition: 'Hujan Ringan', icon: 'rain' };
    if (code === 63 || code === 81) return { condition: 'Hujan Sedang', icon: 'rain' };
    if (code === 65 || code === 66 || code === 67 || code === 82) return { condition: 'Hujan Lebat', icon: 'rain' };
    if (code >= 95) return { condition: 'Hujan Petir', icon: 'storm' };
    return { condition: 'Berawan', icon: 'cloudy' };
  };

  const mapMetNoSymbol = (symbolCode: string, isDay: boolean): { condition: string; icon: string } => {
    const s = symbolCode.toLowerCase();
    if (s.includes('thunder')) return { condition: 'Hujan Petir', icon: 'storm' };
    if (s.includes('heavyrain')) return { condition: 'Hujan Lebat', icon: 'rain' };
    if (s.includes('lightrain')) return { condition: 'Hujan Ringan', icon: 'drizzle' };
    if (s.includes('rain')) return { condition: 'Hujan Sedang', icon: 'rain' };
    if (s.includes('fog')) return { condition: 'Berkabut', icon: 'fog' };
    if (s.includes('clearsky')) {
      return { condition: isDay ? 'Cerah' : 'Cerah Malam', icon: isDay ? 'clear-day' : 'clear-night' };
    }
    if (s.includes('fair') || s.includes('partlycloudy')) {
      return { condition: 'Cerah Berawan', icon: isDay ? 'partly-cloudy' : 'cloudy' };
    }
    if (s.includes('cloudy')) return { condition: 'Berawan', icon: 'cloudy' };
    return { condition: 'Berawan', icon: 'cloudy' };
  };

  const weatherCacheByKey = new Map<
    string,
    {
      fetchedAt: number;
      payload: {
        location: string;
        temperatureC: number;
        feelsLikeC: number;
        humidityPct: number;
        windKmh: number;
        condition: string;
        icon: string;
        isDay: boolean;
        source: 'device' | 'ip' | 'default';
        updatedAt: string;
      };
    }
  >();

  const isPrivateOrLocalIp = (ip: string): boolean => {
    const cleaned = ip.replace(/^::ffff:/, '').trim();
    if (!cleaned || cleaned === '::1' || cleaned === 'localhost') return true;
    if (cleaned.startsWith('127.') || cleaned.startsWith('10.') || cleaned.startsWith('192.168.')) {
      return true;
    }
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(cleaned)) return true;
    if (cleaned.startsWith('fe80:') || cleaned.startsWith('fc') || cleaned.startsWith('fd')) {
      return true;
    }
    return false;
  };

  const extractClientPublicIp = (req: express.Request): string | null => {
    const xff = req.headers['x-forwarded-for'];
    const candidates: string[] = [];
    if (typeof xff === 'string') {
      candidates.push(...xff.split(',').map((s) => s.trim()));
    } else if (Array.isArray(xff)) {
      for (const item of xff) {
        candidates.push(...item.split(',').map((s) => s.trim()));
      }
    }
    if (typeof req.ip === 'string' && req.ip) {
      candidates.push(req.ip.trim());
    }
    for (const raw of candidates) {
      const cleaned = raw.replace(/^::ffff:/, '').trim();
      if (cleaned && /^[0-9a-fA-F.:]+$/.test(cleaned) && !isPrivateOrLocalIp(cleaned)) {
        return cleaned;
      }
    }
    return null;
  };

  const resolveIpDeviceLocation = async (
    clientIp: string,
    signal: AbortSignal,
  ): Promise<{ lat: number; lon: number; label: string } | null> => {
    try {
      const geoRes = await fetch(
        `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(clientIp)}.json`,
        { signal },
      );
      if (geoRes.ok) {
        const g = (await geoRes.json()) as {
          latitude?: string | number;
          longitude?: string | number;
          city?: string;
          region?: string;
          country?: string;
        };
        const lat = Number(g.latitude);
        const lon = Number(g.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
          const parts = [g.city, g.region || g.country]
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter(Boolean);
          const unique = Array.from(new Set(parts));
          return {
            lat: Number(lat.toFixed(4)),
            lon: Number(lon.toFixed(4)),
            label: unique.length > 0 ? unique.slice(0, 2).join(', ') : 'Lokasi Perangkat',
          };
        }
      }
    } catch {
      // ignore and try ipwho.is below
    }

    try {
      const whoRes = await fetch(`https://ipwho.is/${encodeURIComponent(clientIp)}`, { signal });
      if (whoRes.ok) {
        const w = (await whoRes.json()) as {
          success?: boolean;
          latitude?: number;
          longitude?: number;
          city?: string;
          region?: string;
          country?: string;
        };
        if (w.success && typeof w.latitude === 'number' && typeof w.longitude === 'number') {
          const parts = [w.city, w.region || w.country]
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter(Boolean);
          const unique = Array.from(new Set(parts));
          return {
            lat: Number(w.latitude.toFixed(4)),
            lon: Number(w.longitude.toFixed(4)),
            label: unique.length > 0 ? unique.slice(0, 2).join(', ') : 'Lokasi Perangkat',
          };
        }
      }
    } catch {
      // ignore
    }

    return null;
  };

  const resolveReverseLocationName = async (
    lat: number,
    lon: number,
    signal: AbortSignal,
  ): Promise<string> => {
    try {
      const bdcRes = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(String(lat))}&longitude=${encodeURIComponent(String(lon))}&localityLanguage=id`,
        { signal },
      );
      if (bdcRes.ok) {
        const bdc = (await bdcRes.json()) as {
          locality?: string;
          city?: string;
          principalSubdivision?: string;
        };
        const parts = [bdc.locality, bdc.city || bdc.principalSubdivision]
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean);
        const unique = Array.from(new Set(parts));
        if (unique.length > 0) {
          return unique.slice(0, 2).join(', ');
        }
      }
    } catch {
      // Fallback to Nominatim below
    }

    try {
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&accept-language=id`,
        {
          headers: { 'User-Agent': 'MayapadaHospitalKuningan-GA-Dashboard/1.0' },
          signal,
        },
      );
      if (nomRes.ok) {
        const nom = (await nomRes.json()) as {
          address?: {
            suburb?: string;
            village?: string;
            neighbourhood?: string;
            city_district?: string;
            city?: string;
            town?: string;
            county?: string;
            state?: string;
          };
        };
        const a = nom.address;
        if (a) {
          const primary = a.suburb || a.village || a.neighbourhood || a.city_district || a.town || '';
          const secondary = a.city || a.county || a.state || '';
          const parts = [primary, secondary].map((s) => s.trim()).filter(Boolean);
          const unique = Array.from(new Set(parts));
          if (unique.length > 0) {
            return unique.slice(0, 2).join(', ');
          }
        }
      }
    } catch {
      // ignore
    }

    return 'Lokasi Perangkat';
  };

  app.get('/api/weather/kuningan', async (req, res) => {
    const force = req.query.force === '1';
    const rawLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
    const rawLon = typeof req.query.lon === 'string' ? Number(req.query.lon) : NaN;
    const hasDeviceCoords =
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLon) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLon >= -180 &&
      rawLon <= 180;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8500);

    let lat = hasDeviceCoords ? Number(rawLat.toFixed(4)) : -6.2241;
    let lon = hasDeviceCoords ? Number(rawLon.toFixed(4)) : 106.8326;
    let resolvedSource: 'device' | 'ip' | 'default' = hasDeviceCoords ? 'device' : 'default';
    let ipFallbackLabel: string | null = null;

    if (!hasDeviceCoords) {
      const clientIp = extractClientPublicIp(req);
      if (clientIp) {
        const ipGeo = await resolveIpDeviceLocation(clientIp, controller.signal);
        if (ipGeo) {
          lat = ipGeo.lat;
          lon = ipGeo.lon;
          ipFallbackLabel = ipGeo.label;
          resolvedSource = 'ip';
        }
      }
    }

    const cacheKey =
      resolvedSource === 'default' ? 'default-kuningan' : `${resolvedSource}:${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cachedEntry = weatherCacheByKey.get(cacheKey);
    const now = Date.now();
    if (!force && cachedEntry && now - cachedEntry.fetchedAt < 10 * 60 * 1000) {
      clearTimeout(timeout);
      res.json(cachedEntry.payload);
      return;
    }

    try {
      const approxLocalHour =
        resolvedSource !== 'default'
          ? (new Date().getUTCHours() + Math.round(lon / 15) + 24) % 24
          : Number(
              new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Asia/Jakarta',
                hour: '2-digit',
                hour12: false,
              }).format(new Date()),
            );
      const isDayApprox = approxLocalHour >= 6 && approxLocalHour < 18;

      const locationPromise =
        resolvedSource === 'device'
          ? resolveReverseLocationName(lat, lon, controller.signal)
          : resolvedSource === 'ip' && ipFallbackLabel
            ? Promise.resolve(ipFallbackLabel)
            : Promise.resolve('Kuningan, Jakarta Selatan');

      // Primary: MET Norway official meteorological forecast API
      const metRes = await fetch(
        `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`,
        {
          headers: { 'User-Agent': 'MayapadaHospitalKuningan-GA-Dashboard/1.0' },
          signal: controller.signal,
        },
      );
      if (metRes.ok) {
        const metData = (await metRes.json()) as {
          properties?: {
            timeseries?: Array<{
              time?: string;
              data?: {
                instant?: {
                  details?: {
                    air_temperature?: number;
                    relative_humidity?: number;
                    wind_speed?: number;
                  };
                };
                next_1_hours?: { summary?: { symbol_code?: string } };
                next_6_hours?: { summary?: { symbol_code?: string } };
              };
            }>;
          };
        };
        const first = metData.properties?.timeseries?.[0];
        const details = first?.data?.instant?.details;
        if (details && typeof details.air_temperature === 'number') {
          const symbolCode =
            first?.data?.next_1_hours?.summary?.symbol_code ||
            first?.data?.next_6_hours?.summary?.symbol_code ||
            'cloudy';
          const isNightSymbol = symbolCode.toLowerCase().includes('_night');
          const isDaySymbol = symbolCode.toLowerCase().includes('_day');
          const isDay = isDaySymbol ? true : isNightSymbol ? false : isDayApprox;
          const mapped = mapMetNoSymbol(symbolCode, isDay);
          const locationName = await locationPromise;
          const payload = {
            location: locationName,
            temperatureC: details.air_temperature,
            feelsLikeC: details.air_temperature,
            humidityPct: typeof details.relative_humidity === 'number' ? details.relative_humidity : 0,
            windKmh: typeof details.wind_speed === 'number' ? details.wind_speed * 3.6 : 0,
            condition: mapped.condition,
            icon: mapped.icon,
            isDay,
            source: resolvedSource,
            updatedAt: first?.time || new Date().toISOString(),
          };
          if (weatherCacheByKey.size >= 50) {
            const oldestKey = weatherCacheByKey.keys().next().value;
            if (oldestKey) weatherCacheByKey.delete(oldestKey);
          }
          weatherCacheByKey.set(cacheKey, { fetchedAt: now, payload });
          res.json(payload);
          return;
        }
      }

      // Fallback: Open-Meteo
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&timezone=auto`;
      const upstream = await fetch(url, { signal: controller.signal });
      if (!upstream.ok) {
        throw new Error(`Open-Meteo HTTP ${upstream.status}`);
      }
      const data = (await upstream.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          apparent_temperature?: number;
          is_day?: number;
          weather_code?: number;
          wind_speed_10m?: number;
          time?: string;
        };
      };
      const cur = data.current;
      if (!cur || typeof cur.temperature_2m !== 'number') {
        throw new Error('Data cuaca tidak valid');
      }
      const mapped = mapWmoWeather(Number(cur.weather_code ?? 2), cur.is_day !== 0);
      const locationName = await locationPromise;
      const payload = {
        location: locationName,
        temperatureC: cur.temperature_2m,
        feelsLikeC: typeof cur.apparent_temperature === 'number' ? cur.apparent_temperature : cur.temperature_2m,
        humidityPct: typeof cur.relative_humidity_2m === 'number' ? cur.relative_humidity_2m : 0,
        windKmh: typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : 0,
        condition: mapped.condition,
        icon: mapped.icon,
        isDay: cur.is_day !== 0,
        source: resolvedSource,
        updatedAt: cur.time || new Date().toISOString(),
      };
      if (weatherCacheByKey.size >= 50) {
        const oldestKey = weatherCacheByKey.keys().next().value;
        if (oldestKey) weatherCacheByKey.delete(oldestKey);
      }
      weatherCacheByKey.set(cacheKey, { fetchedAt: now, payload });
      res.json(payload);
    } catch {
      if (cachedEntry) {
        res.json(cachedEntry.payload);
        return;
      }
      res.status(503).json({ error: 'Layanan cuaca sementara tidak dapat dijangkau.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Auth status
  app.get('/api/auth/status', (_req, res) => {
    const store = loadStore();
    const envAdminConfigured = Boolean(
      process.env.GA_ADMIN_PASSCODE && process.env.GA_ADMIN_PASSCODE.trim().length > 0,
    );
    const adminExists = store.users.some((u) => u.role === 'ADMIN');
    res.json({
      adminClaimed: envAdminConfigured || adminExists,
      envAdminConfigured,
      userCount: store.users.filter((u) => u.role === 'USER').length,
    });
  });

  // One-time first-run Admin activation when GA_ADMIN_PASSCODE is unset
  app.post('/api/auth/admin/claim', (req, res) => {
    const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(409).json({ error: 'Password Admin sudah dikelola melalui konfigurasi server.' });
      return;
    }

    const store = loadStore();
    if (store.users.some((u) => u.role === 'ADMIN')) {
      res.status(409).json({ error: 'Akun Admin GA sudah diaktivasi sebelumnya.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Kepala Divisi GA';
    const email =
      typeof req.body?.email === 'string' && req.body.email.trim().length > 3
        ? req.body.email.trim().toLowerCase()
        : 'admin.ga@mayapada.co.id';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (password.length < 6) {
      res.status(400).json({ error: 'Kata sandi Admin minimal 6 karakter.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const adminUser: StoredUser = {
      id: 'usr-admin-01',
      name: name || 'Kepala Divisi GA',
      email,
      role: 'ADMIN',
      assignedBagian: 'all',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };

    store.users.push(adminUser);
    saveStore(store);

    const token = signToken({
      sub: adminUser.id,
      name: adminUser.name,
      email: adminUser.email,
      role: 'ADMIN',
      assignedBagian: 'all',
    });

    res.status(201).json({
      token,
      user: {
        id: adminUser.id,
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
        assignedBagian: adminUser.assignedBagian,
      },
    });
  });

  // Register USER (PIC Bagian GA)
  app.post('/api/auth/register-user', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const assignedBagian = req.body?.assignedBagian;

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!email.includes('@') || email.length < 5) {
      res.status(400).json({ error: 'Masukkan alamat email kantor yang valid.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }
    if (!isValidBagian(assignedBagian)) {
      res.status(400).json({ error: 'Pilih salah satu dari 9 Bagian GA.' });
      return;
    }

    const store = loadStore();
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar. Silakan masuk.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role: 'USER',
      assignedBagian,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    saveStore(store);

    const token = signToken({
      sub: newUser.id,
      name: newUser.name,
      email: newUser.email,
      role: 'USER',
      assignedBagian: newUser.assignedBagian,
    });

    res.status(201).json({
      token,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        assignedBagian: newUser.assignedBagian,
      },
    });
  });

  // Login for ADMIN or USER
  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const requestedRole: Role = req.body?.role === 'ADMIN' ? 'ADMIN' : 'USER';

    if (!email || !password) {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }

    const store = loadStore();
    const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();

    // If GA_ADMIN_PASSCODE is configured on server and user logs into ADMIN role
    if (requestedRole === 'ADMIN' && envPasscode) {
      const passBuf = Buffer.from(password);
      const envBuf = Buffer.from(envPasscode);
      if (passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf)) {
        const token = signToken({
          sub: 'usr-admin-env',
          name: 'Admin Divisi GA',
          email,
          role: 'ADMIN',
          assignedBagian: 'all',
        });
        res.json({
          token,
          user: {
            id: 'usr-admin-env',
            name: 'Admin Divisi GA',
            email,
            role: 'ADMIN',
            assignedBagian: 'all',
          },
        });
        return;
      }
      res.status(401).json({ error: 'Kata sandi Admin tidak sesuai.' });
      return;
    }

    const user = store.users.find((u) => u.email === email && u.role === requestedRole);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai untuk peran ini.' });
      return;
    }

    const token = signToken({
      sub: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      assignedBagian: user.assignedBagian,
    });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        assignedBagian: user.assignedBagian,
      },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Protected GA Dashboard Payload
  app.get('/api/ga/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const isAdmin = req.authUser?.role === 'ADMIN';
    res.json({
      bagianList: BAGIAN_LIST,
      sla: store.sla,
      pelaporan: store.pelaporan,
      inspeksi: store.inspeksi,
      patroli: store.patroli,
      visitor: store.visitor,
      cctv: store.cctv,
      aset: store.aset,
      ijin: store.ijin,
      budget: store.budget,
      users: isAdmin
        ? store.users.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            assignedBagian: u.assignedBagian,
          }))
        : undefined,
    });
  });

  // SLA -> Periode (ADMIN create/update)
  app.post('/api/ga/sla', requireAuth, requireAdmin, (req, res) => {
    const { periode, bagian, indikator, vendor, target, capaian } = req.body ?? {};
    if (
      typeof periode !== 'string' ||
      !isValidBagian(bagian) ||
      typeof indikator !== 'string' ||
      indikator.trim().length < 3 ||
      typeof target !== 'number' ||
      typeof capaian !== 'number'
    ) {
      res.status(400).json({ error: 'Data SLA tidak valid.' });
      return;
    }
    const store = loadStore();
    const newRow = {
      id: `sla-${crypto.randomUUID().slice(0, 6)}`,
      periode: periode.trim(),
      bagian,
      indikator: indikator.trim(),
      vendor: typeof vendor === 'string' && vendor.trim() ? vendor.trim() : 'Internal Divisi GA',
      target: Math.min(100, Math.max(0, target)),
      capaian: Math.min(100, Math.max(0, capaian)),
      status: deriveSlaStatus(target, capaian),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    store.sla.unshift(newRow);
    saveStore(store);
    res.status(201).json(newRow);
  });

  app.patch('/api/ga/sla/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const row = store.sla.find((s) => s.id === req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Data SLA tidak ditemukan.' });
      return;
    }
    if (typeof req.body?.target === 'number') row.target = Math.min(100, Math.max(0, req.body.target));
    if (typeof req.body?.capaian === 'number') row.capaian = Math.min(100, Math.max(0, req.body.capaian));
    row.status = deriveSlaStatus(row.target, row.capaian);
    row.updatedAt = new Date().toISOString().slice(0, 10);
    saveStore(store);
    res.json(row);
  });

  // Pelaporan -> Bagian
  app.post('/api/ga/pelaporan', requireAuth, (req: AuthenticatedRequest, res) => {
    const { bagian, judul, kategori, prioritas, lokasi, deskripsi } = req.body ?? {};
    if (
      !isValidBagian(bagian) ||
      typeof judul !== 'string' ||
      judul.trim().length < 4 ||
      typeof lokasi !== 'string' ||
      lokasi.trim().length < 2
    ) {
      res.status(400).json({ error: 'Lengkapi bagian, judul laporan, dan lokasi.' });
      return;
    }
    const validCategories: PelaporanRecord['kategori'][] = ['Insiden', 'Operasional', 'Permintaan', 'Temuan'];
    const validPriorities: PelaporanRecord['prioritas'][] = ['Tinggi', 'Sedang', 'Rendah'];

    const store = loadStore();
    const record: PelaporanRecord = {
      id: `LAP-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(store.pelaporan.length + 1).padStart(2, '0')}`,
      bagian,
      judul: judul.trim(),
      kategori: validCategories.includes(kategori) ? kategori : 'Operasional',
      prioritas: validPriorities.includes(prioritas) ? prioritas : 'Sedang',
      lokasi: lokasi.trim(),
      pelapor: req.authUser?.name ?? 'Petugas GA',
      status: 'Menunggu Verifikasi',
      tanggal: new Date().toISOString().slice(0, 10),
      deskripsi: typeof deskripsi === 'string' ? deskripsi.trim() : '',
    };
    store.pelaporan.unshift(record);
    saveStore(store);
    res.status(201).json(record);
  });

  app.patch('/api/ga/pelaporan/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const item = store.pelaporan.find((p) => p.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Laporan tidak ditemukan.' });
      return;
    }
    const validStatus: PelaporanRecord['status'][] = ['Menunggu Verifikasi', 'Dalam Proses', 'Selesai'];
    if (validStatus.includes(req.body?.status)) {
      item.status = req.body.status;
    }
    if (typeof req.body?.catatanAdmin === 'string') {
      item.catatanAdmin = req.body.catatanAdmin.trim();
    }
    saveStore(store);
    res.json(item);
  });

  app.delete('/api/ga/pelaporan/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const idx = store.pelaporan.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Laporan tidak ditemukan.' });
      return;
    }
    store.pelaporan.splice(idx, 1);
    saveStore(store);
    res.json({ deleted: true });
  });

  // Inspeksi -> Daily / Weekly / Bulanan
  app.post('/api/ga/inspeksi', requireAuth, (req: AuthenticatedRequest, res) => {
    const { bagian, frekuensi, area, checklist } = req.body ?? {};
    if (
      !isValidBagian(bagian) ||
      (frekuensi !== 'Daily' && frekuensi !== 'Weekly' && frekuensi !== 'Bulanan') ||
      typeof area !== 'string' ||
      area.trim().length < 3 ||
      !Array.isArray(checklist) ||
      checklist.length === 0
    ) {
      res.status(400).json({ error: 'Data inspeksi dan checklist tidak valid.' });
      return;
    }

    const sanitizedChecklist: InspeksiCheckItem[] = checklist
      .filter((c): c is InspeksiCheckItem => typeof c?.item === 'string' && c.item.trim().length > 0)
      .map((c) => ({
        item: c.item.trim(),
        passed: Boolean(c.passed),
        note: typeof c.note === 'string' && c.note.trim() ? c.note.trim() : undefined,
      }));

    if (sanitizedChecklist.length === 0) {
      res.status(400).json({ error: 'Minimal 1 poin checklist wajib diisi.' });
      return;
    }

    const { skor, status } = computeInspectionScore(sanitizedChecklist);
    const store = loadStore();
    const newRecord = {
      id: `INS-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      bagian,
      frekuensi: frekuensi as 'Daily' | 'Weekly' | 'Bulanan',
      area: area.trim(),
      checklist: sanitizedChecklist,
      skor,
      status,
      petugas: req.authUser?.name ?? 'Petugas GA',
      tanggal: new Date().toISOString().slice(0, 10),
    };
    store.inspeksi.unshift(newRecord);
    saveStore(store);
    res.status(201).json(newRecord);
  });

  // Patroli Security
  app.post('/api/ga/patroli', requireAuth, (req: AuthenticatedRequest, res) => {
    const { checkpoint, zona, shift, kondisi, temuan } = req.body ?? {};
    if (typeof checkpoint !== 'string' || checkpoint.trim().length < 3 || typeof zona !== 'string') {
      res.status(400).json({ error: 'Checkpoint dan zona patroli wajib diisi.' });
      return;
    }
    const validShifts: PatroliRecord['shift'][] = ['Pagi', 'Siang', 'Malam'];
    const store = loadStore();
    const now = new Date();
    const waktu = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
    const record: PatroliRecord = {
      id: `PTR-${String(store.patroli.length + 1).padStart(2, '0')}`,
      checkpoint: checkpoint.trim(),
      zona: zona.trim(),
      petugas: req.authUser?.name ?? 'Petugas Security',
      shift: validShifts.includes(shift) ? shift : 'Siang',
      waktu,
      kondisi: kondisi === 'Perlu Tindak Lanjut' ? 'Perlu Tindak Lanjut' : 'Aman',
      temuan: typeof temuan === 'string' ? temuan.trim() : 'Area terpantau aman.',
    };
    store.patroli.unshift(record);
    saveStore(store);
    res.status(201).json(record);
  });

  // Visitor
  app.post('/api/ga/visitor', requireAuth, (req, res) => {
    const { nama, instansi, keperluan, tujuanUnit, nomorKartu } = req.body ?? {};
    if (
      typeof nama !== 'string' ||
      nama.trim().length < 2 ||
      typeof instansi !== 'string' ||
      typeof keperluan !== 'string'
    ) {
      res.status(400).json({ error: 'Nama pengunjung, instansi, dan keperluan wajib diisi.' });
      return;
    }
    const store = loadStore();
    const now = new Date();
    const jamMasuk = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
    const newVisitor = {
      id: `VIS-${String(store.visitor.length + 1).padStart(2, '0')}`,
      nama: nama.trim(),
      instansi: instansi.trim() || 'Umum',
      keperluan: keperluan.trim(),
      tujuanUnit: typeof tujuanUnit === 'string' && tujuanUnit.trim() ? tujuanUnit.trim() : 'Area GA / Umum',
      nomorKartu: typeof nomorKartu === 'string' && nomorKartu.trim() ? nomorKartu.trim() : `V-${Math.floor(100 + Math.random() * 899)}`,
      jamMasuk,
      jamKeluar: null,
      status: 'Aktif di Area' as const,
    };
    store.visitor.unshift(newVisitor);
    saveStore(store);
    res.status(201).json(newVisitor);
  });

  app.patch('/api/ga/visitor/:id/checkout', requireAuth, (req, res) => {
    const store = loadStore();
    const v = store.visitor.find((item) => item.id === req.params.id);
    if (!v) {
      res.status(404).json({ error: 'Data visitor tidak ditemukan.' });
      return;
    }
    const now = new Date();
    v.jamKeluar = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
    v.status = 'Sudah Keluar';
    saveStore(store);
    res.json(v);
  });

  // Monitoring CCTV
  app.patch('/api/ga/cctv/:id', requireAuth, (req, res) => {
    const store = loadStore();
    const cam = store.cctv.find((c) => c.id === req.params.id);
    if (!cam) {
      res.status(404).json({ error: 'Kamera CCTV tidak ditemukan.' });
      return;
    }
    const validStatus = ['Online', 'Gangguan', 'Maintenance'] as const;
    if (validStatus.includes(req.body?.status)) {
      cam.status = req.body.status;
      cam.recording = cam.status === 'Online';
    }
    if (typeof req.body?.catatan === 'string') {
      cam.catatan = req.body.catatan.trim();
    }
    const now = new Date();
    cam.lastChecked = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
    saveStore(store);
    res.json(cam);
  });

  // Aset, Ijin & Budget (Admin-guarded mutations)
  app.post('/api/ga/aset', requireAuth, requireAdmin, (req, res) => {
    const { kode, nama, bagian, lokasi, kondisi } = req.body ?? {};
    if (typeof kode !== 'string' || typeof nama !== 'string' || !isValidBagian(bagian)) {
      res.status(400).json({ error: 'Kode, nama aset, dan bagian wajib valid.' });
      return;
    }
    const validKondisi: AsetRecord['kondisi'][] = ['Baik', 'Perlu Servis', 'Rusak'];
    const store = loadStore();
    const record: AsetRecord = {
      id: `AST-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
      kode: kode.trim(),
      nama: nama.trim(),
      bagian,
      lokasi: typeof lokasi === 'string' && lokasi.trim() ? lokasi.trim() : 'Gudang GA',
      kondisi: validKondisi.includes(kondisi) ? kondisi : 'Baik',
      tanggalAudit: new Date().toISOString().slice(0, 10),
    };
    store.aset.unshift(record);
    saveStore(store);
    res.status(201).json(record);
  });

  app.post('/api/ga/ijin', requireAuth, requireAdmin, (req, res) => {
    const { namaIjin, instansiPenerbit, nomorDokumen, berlakuHingga, status } = req.body ?? {};
    if (typeof namaIjin !== 'string' || typeof nomorDokumen !== 'string' || typeof berlakuHingga !== 'string') {
      res.status(400).json({ error: 'Data perizinan belum lengkap.' });
      return;
    }
    const validStatus: IjinRecord['status'][] = ['Aktif', 'Segera Perpanjang', 'Dalam Pengurusan'];
    const store = loadStore();
    const record: IjinRecord = {
      id: `IJN-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
      namaIjin: namaIjin.trim(),
      instansiPenerbit: typeof instansiPenerbit === 'string' ? instansiPenerbit.trim() : 'Instansi Terkait',
      nomorDokumen: nomorDokumen.trim(),
      berlakuHingga: berlakuHingga.trim(),
      status: validStatus.includes(status) ? status : 'Aktif',
    };
    store.ijin.unshift(record);
    saveStore(store);
    res.status(201).json(record);
  });

  app.patch('/api/ga/budget/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const b = store.budget.find((item) => item.id === req.params.id);
    if (!b) {
      res.status(404).json({ error: 'Pos anggaran tidak ditemukan.' });
      return;
    }
    if (req.body?.status === 'Disetujui' || req.body?.status === 'Menunggu Persetujuan') {
      b.status = req.body.status;
    }
    if (typeof req.body?.realisasi === 'number' && req.body.realisasi >= 0) {
      b.realisasi = req.body.realisasi;
    }
    saveStore(store);
    res.json(b);
  });

  app.post('/api/ga/budget', requireAuth, requireAdmin, (req, res) => {
    const { bagian, posAnggaran, periode, pagu, realisasi } = req.body ?? {};
    if (!isValidBagian(bagian) || typeof posAnggaran !== 'string' || typeof pagu !== 'number') {
      res.status(400).json({ error: 'Bagian, pos anggaran, dan nilai pagu wajib diisi.' });
      return;
    }
    const store = loadStore();
    const record: BudgetRecord = {
      id: `BDG-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
      bagian,
      posAnggaran: posAnggaran.trim(),
      periode: typeof periode === 'string' && periode.trim() ? periode.trim() : 'Nov 2026',
      pagu: Math.max(0, pagu),
      realisasi: typeof realisasi === 'number' ? Math.max(0, realisasi) : 0,
      status: 'Menunggu Persetujuan',
    };
    store.budget.unshift(record);
    saveStore(store);
    res.status(201).json(record);
  });

  // Vite or Static Hosting
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Serve a WebSocket-free /@vite/client shim because HMR is disabled in middlewareMode
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FMSGA GA Portal server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
