import {
  ArrowUpRight,
  Building2,
  CalendarClock,
  CloudSun,
  Lock,
  Megaphone,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import type { PublicPortalSummary } from '../types/ga';
import type { AppRoute } from './Sidebar';

interface PortalFmsgaViewProps {
  summary: PublicPortalSummary | null;
  loading: boolean;
  activeView: 'portal-fmsga' | 'fms-view' | 'k3l-view';
  searchQuery: string;
  onNavigate: (route: AppRoute) => void;
  onOpenGaPortal: () => void;
}

export function PortalFmsgaView({
  summary,
  loading,
  activeView,
  searchQuery,
  onNavigate,
  onOpenGaPortal,
}: PortalFmsgaViewProps) {
  const [imgError, setImgError] = useState(false);

  if (loading && !summary) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="h-72 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-40 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="h-40 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="h-40 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
        </div>
      </div>
    );
  }

  if (activeView === 'fms-view') {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
              Divisi 01 · Teknik & Utilitas Gedung
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              FMS — Facility Management System & MEP
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
              Ringkasan kesiapan utilitas gedung Mayapada Hospital Kuningan. Untuk pengelolaan layanan umum,
              keamanan, kebersihan, dan aset non-medis, masuk melalui Portal GA.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('portal-fmsga')}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Kembali ke Portal FMSGA
            </button>
            <button
              type="button"
              onClick={onOpenGaPortal}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors inline-flex items-center gap-1.5"
            >
              <Lock className="w-4 h-4" />
              <span>Masuk Portal GA</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: 'Chiller & Tata Udara OK', value: '20.4°C · Normal', sub: 'Tekanan positif ruang bedah terjaga' },
            { label: 'Kesiapan Genset & UPS', value: '100% Standby', sub: 'Bahan bakar solar 4.800 L tersedia' },
            { label: 'Tangki Air Bersih & RO', value: '88% Kapasitas', sub: 'Sirkulasi pompa utama beroperasi' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-2 font-mono tabular-nums">
                {item.value}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{item.sub}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (activeView === 'k3l-view') {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Divisi 03 · Kepatuhan & Keselamatan RS
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              K3L — Kesehatan, Keselamatan Kerja & Lingkungan
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
              Pemantauan kepatuhan proteksi kebakaran, pengelolaan limbah B3 medis, serta kesiapan jalur
              evakuasi rumah sakit.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('portal-fmsga')}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Kembali ke Portal FMSGA
            </button>
            <button
              type="button"
              onClick={onOpenGaPortal}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors inline-flex items-center gap-1.5"
            >
              <Lock className="w-4 h-4" />
              <span>Masuk Portal GA</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: 'Inspeksi APAR & Hidran', value: '142 / 142 Unit', sub: 'Seluruh segel dan tekanan terverifikasi' },
            { label: 'Manifes Limbah B3', value: 'Terkendali', sub: 'Pengangkutan rutin sesuai jadwal KLHK' },
            { label: 'Zero Accident Streak', value: '312 Hari', sub: 'Target keselamatan staf dan pengunjung' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white mt-2 font-mono tabular-nums">
                {item.value}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{item.sub}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredDivisions = (summary?.divisions ?? []).filter((d) => {
    if (!q) return true;
    return `${d.code} ${d.title} ${d.subtitle}`.toLowerCase().includes(q);
  });

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-6">
      {/* Hero Banner matching Mayapada FMSGA reference */}
      <section className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800/90 bg-gradient-to-br from-slate-900 via-[#092340] to-[#0B1528] text-white grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-6">
          <div>
            <p className="text-xs text-sky-200/80 font-medium">
              {summary?.hospitalName ?? 'Mayapada Hospital Kuningan'} · Jakarta Selatan · Portal FMSGA
            </p>
            <h1 className="text-2xl sm:text-3xl lg:text-[2rem] font-bold tracking-tight text-white mt-3 text-balance leading-tight">
              FMSGA — Pusat Kendali Operasional Terpadu
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-200/85 mt-3 leading-relaxed max-w-xl">
              Portal navigasi cepat terpadu untuk Facility Management System (FMS), General Affairs (GA),
              dan K3L beserta indikator mutu prioritas, jadwal tim harian, pengumuman program, dan
              pemantauan cuaca BMKG.
            </p>
          </div>

          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('fms-view')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-white text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Buka Portal FMS</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenGaPortal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-sky-500/25 hover:bg-sky-500/35 text-white border border-sky-400/40 transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Navigasi GA</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('k3l-view')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Navigasi K3L</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-full bg-slate-900">
          {!imgError ? (
            <img
              src="/src/assets/images/mayapada_hospital_building_1795740129659.jpg"
              alt="Gedung Mayapada Hospital Kuningan"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover lg:h-full"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-sky-900 to-slate-950 p-6">
              <Building2 className="w-12 h-12 text-sky-400" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent pointer-events-none" />
          <div className="absolute bottom-4 left-4 right-4 text-white">
            <p className="text-xs text-slate-200/90">
              FMS · Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta · {summary?.dateLabel ?? '26 Nov 2026'}
            </p>
            <p className="text-base font-semibold mt-0.5 leading-snug">
              Gedung Mayapada Hospital Kuningan — Kesiapan Operasional FMSGA
            </p>
          </div>
        </div>
      </section>

      {/* Akses Cepat Sistem Divisi FMSGA */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Akses Cepat Sistem Divisi FMSGA
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Portal GA dilengkapi autentikasi akun Admin & PIC Bagian sebelum masuk ke dasbor
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {filteredDivisions.map((div) => {
            const isGa = div.requiresLogin;
            const icon = isGa ? (
              <Building2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            ) : div.title.startsWith('FMS') ? (
              <Wrench className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            );

            return (
              <div
                key={div.code}
                className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{div.code}</p>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        {div.title}
                      </h3>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 shrink-0">
                      {icon}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {div.subtitle}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {div.kpiLabel}
                    </div>
                    <div className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                      {div.kpiValue}
                    </div>
                  </div>
                  {isGa ? (
                    <button
                      type="button"
                      onClick={onOpenGaPortal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Masuk Portal GA</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate(div.title.startsWith('FMS') ? 'fms-view' : 'k3l-view')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Lihat Ringkasan</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Jadwal Tim Harian, Pengumuman & Cuaca BMKG */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-sky-500" />
              <span>Jadwal Tim Harian & Pengumuman</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {summary?.dateLabel ?? '26 Nov 2026'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Waktu</th>
                  <th className="py-2 pr-3 font-medium">Unit</th>
                  <th className="py-2 pr-3 font-medium">Agenda Operasional</th>
                  <th className="py-2 font-medium">PIC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(summary?.jadwalHarian ?? []).map((row) => (
                  <tr key={row.waktu + row.unit} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-xs font-medium text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      {row.waktu}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {row.unit}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{row.agenda}</td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">{row.pic}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            {(summary?.pengumuman ?? []).map((ann) => (
              <div
                key={ann.id}
                className="flex items-start gap-3 text-sm p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800"
              >
                <Megaphone className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {ann.unit} · {ann.tanggal}
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{ann.judul}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{ann.ringkasan}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CloudSun className="w-4 h-4 text-amber-500" />
                <span>Pemantauan Cuaca BMKG</span>
              </h2>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {summary?.weather.lokasi ?? 'Karet Kuningan, Jakarta Selatan'}
              </p>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {summary?.weather.suhuC ?? 31}°C
                </span>
                <span className="text-sm font-medium text-sky-600 dark:text-sky-400">
                  {summary?.weather.kondisi ?? 'Cerah Berawan'}
                </span>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <div className="flex justify-between">
                  <span>Kelembapan</span>
                  <span className="font-mono tabular-nums">{summary?.weather.kelembapan ?? 68}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Angin</span>
                  <span className="font-mono tabular-nums">{summary?.weather.angin ?? '14 km/jam'}</span>
                </div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg p-3">
              {summary?.weather.peringatan ?? 'Siaga drainase area drop-off sore hari.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenGaPortal}
            className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors inline-flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>Masuk Akun Divisi GA</span>
          </button>
        </div>
      </section>
    </div>
  );
}
