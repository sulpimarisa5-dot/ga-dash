import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  LocateFixed,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

type WeatherIconKey =
  | 'clear-day'
  | 'clear-night'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'storm';

interface WeatherPayload {
  location: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  windKmh: number;
  condition: string;
  icon: WeatherIconKey;
  isDay: boolean;
  source?: 'device' | 'ip' | 'default';
  updatedAt: string;
}

interface DeviceCoords {
  lat: number;
  lon: number;
}

type GeoAccessState = 'unknown' | 'prompt' | 'granted' | 'denied';

function WeatherGlyph({ icon }: { icon: WeatherIconKey }) {
  switch (icon) {
    case 'clear-day':
      return <Sun className="w-5 h-5 text-amber-500 dark:text-amber-400" />;
    case 'clear-night':
      return <Moon className="w-5 h-5 text-[#1D63B8] dark:text-sky-300" />;
    case 'partly-cloudy':
      return <CloudSun className="w-5 h-5 text-amber-500 dark:text-amber-300" />;
    case 'fog':
      return <CloudFog className="w-5 h-5 text-slate-500 dark:text-slate-300" />;
    case 'drizzle':
      return <CloudDrizzle className="w-5 h-5 text-[#1D63B8] dark:text-sky-400" />;
    case 'rain':
      return <CloudRain className="w-5 h-5 text-[#0D3B7A] dark:text-sky-400" />;
    case 'storm':
      return <CloudLightning className="w-5 h-5 text-amber-500 dark:text-amber-400" />;
    case 'cloudy':
    default:
      return <Cloud className="w-5 h-5 text-[#1D63B8] dark:text-sky-300" />;
  }
}

function requestDeviceCoords(timeoutMs = 2000): Promise<{ coords: DeviceCoords | null; denied: boolean }> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ coords: null, denied: false });
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          coords: {
            lat: Number(pos.coords.latitude.toFixed(4)),
            lon: Number(pos.coords.longitude.toFixed(4)),
          },
          denied: false,
        });
      },
      (err) => {
        resolve({
          coords: null,
          denied: err.code === err.PERMISSION_DENIED,
        });
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 5 * 60 * 1000,
      },
    );
  });
}

export function DashboardWeatherWidget() {
  const [weather, setWeather] = useState<WeatherPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [geoState, setGeoState] = useState<GeoAccessState>('unknown');
  const [locationHint, setLocationHint] = useState<string | null>(null);
  const coordsRef = useRef<DeviceCoords | null>(null);

  const fetchWeatherForCoords = useCallback(async (coords: DeviceCoords | null, force = false) => {
    const qs = new URLSearchParams();
    if (coords) {
      qs.set('lat', String(coords.lat));
      qs.set('lon', String(coords.lon));
    }
    if (force) {
      qs.set('force', '1');
    }
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`/api/weather/kuningan${queryStr}`, { signal: controller.signal });
      if (!res.ok) throw new Error('Weather unavailable');
      return (await res.json()) as WeatherPayload;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  const loadWeather = useCallback(
    async (force = false, detectLocation = false, userInitiated = false) => {
      if (force || detectLocation) setRefreshing(true);
      try {
        let coords = coordsRef.current;
        if (detectLocation) {
          const result = await requestDeviceCoords(userInitiated ? 4000 : 1500);
          if (result.coords) {
            coords = result.coords;
            coordsRef.current = result.coords;
            setGeoState('granted');
            setLocationHint(null);
          } else if (result.denied) {
            setGeoState('denied');
            if (userInitiated) {
              setLocationHint('Aktifkan izin lokasi di browser agar titik GPS perangkat terbaca.');
            }
          }
        }
        const data = await fetchWeatherForCoords(coords, force);
        setWeather(data);
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchWeatherForCoords],
  );

  useEffect(() => {
    let active = true;
    // Fetch default weather immediately without waiting on browser GPS prompt
    void loadWeather(false, false, false);

    if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((perm) => {
          if (!active) return;
          setGeoState(perm.state as GeoAccessState);
          if (perm.state === 'granted') {
            void loadWeather(false, true, false);
          }
          perm.onchange = () => {
            if (!active) return;
            setGeoState(perm.state as GeoAccessState);
            if (perm.state === 'granted') {
              void loadWeather(true, true, false);
            }
          };
        })
        .catch(() => {
          // Permissions API not supported in some browsers
        });
    }

    const timer = setInterval(() => void loadWeather(false, false, false), 15 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [loadWeather]);

  if (loading && !weather) {
    return (
      <div
        aria-label="Memuat informasi cuaca lokasi perangkat"
        className="rounded-2xl px-3.5 py-2 flex items-center gap-2.5 bg-white/92 dark:bg-[#081A33]/88 backdrop-blur-xl border border-white/75 dark:border-[#1FA34B]/35 shadow-[0_10px_24px_-8px_rgba(7,26,51,0.32)] shrink-0"
      >
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0D3B7A]/15 via-[#1D63B8]/15 to-[#1FA34B]/20 animate-pulse" />
        <div className="space-y-1">
          <div className="h-3 w-20 rounded bg-slate-200/80 dark:bg-slate-700/70 animate-pulse" />
          <div className="h-2.5 w-28 rounded bg-slate-200/60 dark:bg-slate-800/70 animate-pulse" />
        </div>
      </div>
    );
  }

  if (failed && !weather) {
    return (
      <div className="rounded-2xl px-3.5 py-2 flex items-center gap-2.5 bg-white/92 dark:bg-[#081A33]/88 backdrop-blur-xl border border-white/75 dark:border-[#1FA34B]/35 shadow-[0_10px_24px_-8px_rgba(7,26,51,0.32)] shrink-0">
        <Cloud className="w-4 h-4 text-[#1D63B8] dark:text-[#1FA34B] shrink-0" />
        <span className="text-xs font-semibold text-[#0D3B7A] dark:text-slate-200">
          Cuaca lokasi belum tersedia
        </span>
        <button
          type="button"
          onClick={() => loadWeather(true, true, true)}
          disabled={refreshing}
          aria-label="Muat ulang cuaca sesuai lokasi perangkat"
          className="p-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800/70 text-[#1D63B8] dark:text-[#1FA34B] transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>
    );
  }

  if (!weather) return null;

  const needsLocationPermission = weather.source !== 'device' && geoState !== 'granted';

  return (
    <div className="flex flex-col items-end gap-1 shrink-0 max-w-full">
      <div
        aria-label={`Cuaca ${weather.location}: ${weather.temperatureC} derajat Celsius, ${weather.condition}`}
        className="rounded-2xl px-3.5 py-2 flex items-center gap-3 bg-white/92 dark:bg-[#081A33]/88 backdrop-blur-xl border border-white/80 dark:border-[#1FA34B]/40 shadow-[0_10px_26px_-8px_rgba(7,26,51,0.35),inset_0_1px_0_rgba(255,255,255,0.9)] shrink-0 max-w-full"
      >
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0D3B7A]/12 via-[#1D63B8]/16 to-[#1FA34B]/22 dark:from-[#1D63B8]/30 dark:to-[#1FA34B]/30 border border-[#1D63B8]/20 dark:border-[#1FA34B]/30 flex items-center justify-center shrink-0">
          <WeatherGlyph icon={weather.icon} />
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <div className="leading-tight">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-base font-extrabold tracking-tight text-[#0D3B7A] dark:text-white tabular-nums">
                {Math.round(weather.temperatureC)}°C
              </span>
              <span className="text-xs font-bold text-[#1D63B8] dark:text-sky-300 truncate max-w-[130px]">
                {weather.condition}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
              {weather.source === 'device' ? (
                <LocateFixed className="w-2.5 h-2.5 text-[#16803C] dark:text-[#1FA34B] shrink-0" />
              ) : (
                <MapPin className="w-2.5 h-2.5 text-[#1D63B8] dark:text-sky-400 shrink-0" />
              )}
              <span className="truncate max-w-[170px]">{weather.location}</span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2.5 pl-3 border-l border-slate-200/90 dark:border-slate-700/75 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200">
            <span className="inline-flex items-center gap-1" title="Kelembapan udara">
              <Droplets className="w-3.5 h-3.5 text-[#1D63B8] dark:text-sky-400" />
              {Math.round(weather.humidityPct)}%
            </span>
            <span className="inline-flex items-center gap-1" title="Kecepatan angin">
              <Wind className="w-3.5 h-3.5 text-[#16803C] dark:text-[#1FA34B]" />
              {Math.round(weather.windKmh)} km/j
            </span>
          </div>

          {needsLocationPermission && (
            <button
              type="button"
              onClick={() => loadWeather(true, true, true)}
              disabled={refreshing}
              title="Izinkan akses lokasi perangkat untuk cuaca paling akurat"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] hover:from-[#16803C] hover:to-[#1FA34B] text-[11px] font-bold text-white shadow-sm transition-all shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <LocateFixed className="w-3 h-3 shrink-0" />
              <span>Izinkan Lokasi</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => loadWeather(true, true, true)}
            disabled={refreshing}
            title="Perbarui cuaca sesuai lokasi perangkat"
            aria-label="Perbarui cuaca sesuai lokasi perangkat"
            className="p-1.5 rounded-xl bg-slate-100/90 hover:bg-[#1D63B8]/15 dark:bg-slate-800/80 dark:hover:bg-[#1FA34B]/20 text-[#0D3B7A] hover:text-[#1D63B8] dark:text-slate-300 dark:hover:text-[#1FA34B] border border-slate-200/80 dark:border-slate-700 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {locationHint && (
        <span className="text-[10px] font-semibold text-amber-100 bg-slate-950/35 px-2 py-0.5 rounded-lg backdrop-blur-sm">
          {locationHint}
        </span>
      )}
    </div>
  );
}
