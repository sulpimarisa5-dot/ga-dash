import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AsetRecord,
  BagianId,
  BudgetRecord,
  CctvCamera,
  IjinRecord,
  InspeksiRecord,
  PatroliRecord,
  PelaporanRecord,
  PublicPortalSummary,
  Role,
  SlaRecord,
  VisitorRecord,
} from '../src/types/ga';
import { BAGIAN_LIST } from '../src/types/ga';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  assignedBagian: BagianId | 'all';
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface StoreState {
  users: StoredUser[];
  sla: SlaRecord[];
  pelaporan: PelaporanRecord[];
  inspeksi: InspeksiRecord[];
  patroli: PatroliRecord[];
  visitor: VisitorRecord[];
  cctv: CctvCamera[];
  aset: AsetRecord[];
  ijin: IjinRecord[];
  budget: BudgetRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'ga-store.json');

export function hashPassword(password: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function createInitialState(): StoreState {
  return {
    users: [],
    sla: [
      {
        id: 'sla-01',
        periode: 'Nov 2026',
        bagian: 'security',
        indikator: 'Waktu Tanggap Darurat & Code Red',
        vendor: 'PT Garda Bhakti Nusantara',
        target: 98,
        capaian: 99.2,
        status: 'Tercapai',
        updatedAt: '2026-11-26',
      },
      {
        id: 'sla-02',
        periode: 'Nov 2026',
        bagian: 'cleaning',
        indikator: 'Kepatuhan Sanitasi Area Kritis (IGD & ICU)',
        vendor: 'PT Prima Bersih Medika',
        target: 96,
        capaian: 94.5,
        status: 'Mendekati Batas',
        updatedAt: '2026-11-26',
      },
      {
        id: 'sla-03',
        periode: 'Nov 2026',
        bagian: 'linen',
        indikator: 'Ketepatan Distribusi Linen Bersih < 07.00 WIB',
        vendor: 'PT Steril Linen Indonesia',
        target: 95,
        capaian: 97.4,
        status: 'Tercapai',
        updatedAt: '2026-11-26',
      },
      {
        id: 'sla-04',
        periode: 'Nov 2026',
        bagian: 'driver',
        indikator: 'Kesiapan Ambulans & Mobil Operasional',
        vendor: 'Internal Divisi GA',
        target: 99,
        capaian: 99.5,
        status: 'Tercapai',
        updatedAt: '2026-11-25',
      },
      {
        id: 'sla-05',
        periode: 'Nov 2026',
        bagian: 'hygiene',
        indikator: 'Bebas Hama & Kualitas Udara Ruang Rawat',
        vendor: 'PT Eko Sanitasi Jaya',
        target: 95,
        capaian: 96.8,
        status: 'Tercapai',
        updatedAt: '2026-11-25',
      },
      {
        id: 'sla-06',
        periode: 'Nov 2026',
        bagian: 'mortuary',
        indikator: 'Kesiapan Chiller & Administrasi Serah Terima',
        vendor: 'Internal Divisi GA',
        target: 100,
        capaian: 100,
        status: 'Tercapai',
        updatedAt: '2026-11-24',
      },
      {
        id: 'sla-07',
        periode: 'Nov 2026',
        bagian: 'aset',
        indikator: 'Akurasi Inventarisasi Aset Non-Medis',
        vendor: 'Internal Divisi GA',
        target: 95,
        capaian: 91.2,
        status: 'Di Bawah Target',
        updatedAt: '2026-11-24',
      },
      {
        id: 'sla-08',
        periode: 'Okt 2026',
        bagian: 'security',
        indikator: 'Kepatuhan Patroli 18 Titik Checkpoint',
        vendor: 'PT Garda Bhakti Nusantara',
        target: 98,
        capaian: 98.4,
        status: 'Tercapai',
        updatedAt: '2026-10-31',
      },
      {
        id: 'sla-09',
        periode: 'Okt 2026',
        bagian: 'cleaning',
        indikator: 'Pembersihan Ruang Rawat Inap Pasca Pulang',
        vendor: 'PT Prima Bersih Medika',
        target: 95,
        capaian: 95.8,
        status: 'Tercapai',
        updatedAt: '2026-10-31',
      },
      {
        id: 'sla-10',
        periode: 'Q4 2026',
        bagian: 'ijin',
        indikator: 'Ketepatan Perpanjangan Dokumen Perizinan RS',
        vendor: 'Legal & GA Compliance',
        target: 100,
        capaian: 96.0,
        status: 'Di Bawah Target',
        updatedAt: '2026-11-20',
      },
    ],
    pelaporan: [
      {
        id: 'LAP-2611-01',
        bagian: 'security',
        judul: 'Kendala Kartu Akses Pintu IGD Sisi Selatan',
        kategori: 'Insiden',
        prioritas: 'Tinggi',
        lokasi: 'Pintu Akses IGD Lt. 1',
        pelapor: 'Danru A. Pratama',
        status: 'Dalam Proses',
        tanggal: '2026-11-26',
        deskripsi: 'Reader RFID mengalami jeda respons 4 detik saat tap kartu petugas jaga.',
        catatanAdmin: 'Koordinasi dengan tim MEP & vendor akses kontrol untuk kalibrasi hari ini.',
      },
      {
        id: 'LAP-2611-02',
        bagian: 'cleaning',
        judul: 'Penambahan Jadwal Deep Cleaning Ruang Tunggu Poli Lt. 3',
        kategori: 'Operasional',
        prioritas: 'Sedang',
        lokasi: 'Poliklinik Spesialis Lt. 3',
        pelapor: 'Supv. Rina Kartika',
        status: 'Menunggu Verifikasi',
        tanggal: '2026-11-26',
        deskripsi: 'Lonjakan kunjungan pagi memerlukan 1 siklus pembersihan tambahan pukul 11.30 WIB.',
      },
      {
        id: 'LAP-2611-03',
        bagian: 'linen',
        judul: 'Permintaan Cadangan Selimut Hangat Unit NICU',
        kategori: 'Permintaan',
        prioritas: 'Tinggi',
        lokasi: 'Unit NICU Lt. 4',
        pelapor: 'Hendra Wijaya',
        status: 'Selesai',
        tanggal: '2026-11-25',
        deskripsi: 'Penambahan 30 lembar selimut steril telah dikirimkan dan ditandatangani kepala ruang.',
        catatanAdmin: 'Disetujui dan diselesaikan sesuai jadwal.',
      },
      {
        id: 'LAP-2611-04',
        bagian: 'driver',
        judul: 'Servis Berkala 40.000 km Ambulans Unit 02',
        kategori: 'Operasional',
        prioritas: 'Sedang',
        lokasi: 'Garasi Ambulans B1',
        pelapor: 'Dedi Kurniawan',
        status: 'Menunggu Verifikasi',
        tanggal: '2026-11-25',
        deskripsi: 'Jadwal penggantian oli, kampas rem, dan pengecekan inverter oksigen kabin.',
      },
      {
        id: 'LAP-2611-05',
        bagian: 'hygiene',
        judul: 'Penggantian Glue Trap Area Pantry & Gizi',
        kategori: 'Temuan',
        prioritas: 'Rendah',
        lokasi: 'Instalasi Gizi Lt. B1',
        pelapor: 'N. Sari',
        status: 'Selesai',
        tanggal: '2026-11-24',
        deskripsi: 'Seluruh 12 titik perangkap telah diganti dengan hasil pantauan nihil hama.',
      },
      {
        id: 'LAP-2611-06',
        bagian: 'aset',
        judul: 'Pelabelan Barcode Kursi Roda Baru (15 Unit)',
        kategori: 'Operasional',
        prioritas: 'Rendah',
        lokasi: 'Gudang Aset GA Lt. B2',
        pelapor: 'T. Maharani',
        status: 'Dalam Proses',
        tanggal: '2026-11-24',
        deskripsi: '10 unit sudah terpasang tag aset; 5 unit menunggu penempatan di Lobby Utama.',
      },
      {
        id: 'LAP-2611-07',
        bagian: 'driver',
        judul: 'Realisasi Saldo RFID + Flazz (2x/Minggu) & Cek Pajak/KIR Armada',
        kategori: 'Operasional',
        prioritas: 'Sedang',
        lokasi: 'Pool Kendaraan GA (6 Mobil + 2 Motor)',
        pelapor: 'Dedi Kurniawan',
        status: 'Selesai',
        tanggal: '2026-11-26',
        deskripsi: 'Top-up RFID & Flazz seluruh armada telah direalisasikan sesuai jadwal mingguan.',
      },
      {
        id: 'LAP-2611-08',
        bagian: 'aset',
        judul: 'Monitoring Odoo & Persiapan Stock Opname (SO) Asset Tahunan',
        kategori: 'Operasional',
        prioritas: 'Sedang',
        lokasi: 'Seluruh Lantai RS · Sistem Odoo',
        pelapor: 'T. Maharani',
        status: 'Menunggu Verifikasi',
        tanggal: '2026-11-26',
        deskripsi: 'Sinkronisasi perpindahan asset bulanan di Odoo sebelum pelaksanaan SO Asset tahunan.',
      },
    ],
    inspeksi: [
      {
        id: 'INS-2611-D1',
        bagian: 'security',
        frekuensi: 'Daily',
        area: 'Pos Utama, Lobby & Akses IGD',
        checklist: [
          { item: 'Kelengkapan seragam & HT petugas shift', passed: true },
          { item: 'Fungsi barrier gate & pembaca kartu akses', passed: true },
          { item: 'Pencatatan buku mutasi & kunci cadangan', passed: true },
          { item: 'Kesiapan jalur evakuasi bebas hambatan', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'Danru A. Pratama',
        tanggal: '2026-11-26',
      },
      {
        id: 'INS-2611-D2',
        bagian: 'cleaning',
        frekuensi: 'Daily',
        area: 'Pagi (Lt. 1, 2, 3, 9) & Middle (Lt. B, 5, 6, 7, 8, 10, Outdoor)',
        checklist: [
          { item: 'Cek kebersihan harian (Daily + Periodik) per lantai', passed: true },
          { item: 'Cek kebersihan peralatan CS', passed: true },
          { item: 'Pengecekan kebersihan kendaraan (Mobil + Motor + Ambulans)', passed: true },
          { item: 'Pemakaian tisu hand towel + roll & sabun hand soap', passed: false, note: 'Stok hand soap toilet Lt. 2 perlu isi ulang' },
        ],
        skor: 75,
        status: 'Perlu Perhatian',
        petugas: 'Supv. Rina Kartika',
        tanggal: '2026-11-26',
      },
      {
        id: 'INS-2611-D3',
        bagian: 'linen',
        frekuensi: 'Daily',
        area: 'Unit Linen & Ruang Rawat Inap',
        checklist: [
          { item: 'Retur + Hutang linen ruang rawat', passed: true },
          { item: 'Rekap pencucian linen harian', passed: true },
          { item: 'Pencucian gorden sesuai jadwal', passed: true },
          { item: 'Pencucian sarung troli sesuai jadwal', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'Koord. Hendra Wijaya',
        tanggal: '2026-11-26',
      },
      {
        id: 'INS-2611-D4',
        bagian: 'driver',
        frekuensi: 'Daily',
        area: 'Armada Driver (6 Mobil + 2 Motor)',
        checklist: [
          { item: 'Rekap Kendaraan Operasional (6 mobil + 2 motor)', passed: true },
          { item: 'Pengaturan pergerakan & jadwal driver', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'Koord. Dedi Kurniawan',
        tanggal: '2026-11-26',
      },
      {
        id: 'INS-2611-W1',
        bagian: 'hygiene',
        frekuensi: 'Weekly',
        area: 'Service Hoffmen, Kulkas & Morgan Troli',
        checklist: [
          { item: 'Service Hoffmen (Minggu ke-2 & Minggu ke-4)', passed: true },
          { item: 'Pembersihan kulkas area unit', passed: true },
          { item: 'Pengecekan kelengkapan isi Morgan troli', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'N. Sari',
        tanggal: '2026-11-24',
      },
      {
        id: 'INS-2611-W2',
        bagian: 'mortuary',
        frekuensi: 'Weekly',
        area: 'Ruang Pemulasaraan & Chiller Jenazah',
        checklist: [
          { item: 'Suhu Chiller 1–3 stabil pada 2°C – 4°C', passed: true },
          { item: 'Laporan ceklis APD petugas mortuary', passed: true },
          { item: 'Penerangan cadangan & bel darurat berfungsi', passed: true },
          { item: 'Log serah terima administrasi terdokumentasi', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'B. Santoso',
        tanggal: '2026-11-23',
      },
      {
        id: 'INS-2611-B1',
        bagian: 'linen',
        frekuensi: 'Bulanan',
        area: 'Audit Bulanan Linen & Tagihan',
        checklist: [
          { item: 'Jadwal & realisasi pencucian gorden & sarung troli', passed: true },
          { item: 'SO Linen & BA SO Linen / Pemutihan', passed: true },
          { item: 'Cek Tagihan Linen vendor', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'Koord. Hendra Wijaya',
        tanggal: '2026-11-25',
      },
      {
        id: 'INS-2611-B2',
        bagian: 'aset',
        frekuensi: 'Bulanan',
        area: 'Monitoring Odoo & Asset Non-Medis',
        checklist: [
          { item: 'Monitoring Odoo & kesesuaian mutasi asset', passed: true },
          { item: 'Penerimaan, pencatatan barang masuk & tagging', passed: true },
          { item: 'Kesiapan Stock Opname (SO) Asset tahunan', passed: true },
        ],
        skor: 100,
        status: 'Memenuhi',
        petugas: 'T. Maharani',
        tanggal: '2026-11-24',
      },
    ],
    patroli: [
      {
        id: 'PTR-01',
        checkpoint: 'CP-01 · Lobby Utama & Resepsionis',
        zona: 'Zona A (Publik)',
        petugas: 'R. Hidayat',
        shift: 'Siang',
        waktu: '2026-11-26 14:15',
        kondisi: 'Aman',
        temuan: 'Alur antrean registrasi tertib, petugas jaga lengkap.',
      },
      {
        id: 'PTR-02',
        checkpoint: 'CP-07 · Pintu Masuk Ambulance Bay IGD',
        zona: 'Zona B (Kritis)',
        petugas: 'F. Ramadhan',
        shift: 'Siang',
        waktu: '2026-11-26 14:40',
        kondisi: 'Aman',
        temuan: 'Jalur ambulans steril dari kendaraan pribadi.',
      },
      {
        id: 'PTR-03',
        checkpoint: 'CP-12 · Parkir Basement B1 & Tangga Darurat',
        zona: 'Zona C (Basement)',
        petugas: 'D. Saputra',
        shift: 'Siang',
        waktu: '2026-11-26 15:05',
        kondisi: 'Perlu Tindak Lanjut',
        temuan: '1 lampu lorong lift barang B1 berkedip, sudah dilaporkan ke tim MEP.',
      },
    ],
    visitor: [
      {
        id: 'VIS-01',
        nama: 'Ir. Bagus Permana',
        instansi: 'PT Schneider Electric Indonesia',
        keperluan: 'Kalibrasi Panel ATS Ruang Genset',
        tujuanUnit: 'FMS · Ruang Utilitas B2',
        nomorKartu: 'V-014',
        jamMasuk: '2026-11-26 09:30',
        jamKeluar: null,
        status: 'Aktif di Area',
      },
      {
        id: 'VIS-02',
        nama: 'Siti Aminah',
        instansi: 'Suku Dinas Kesehatan Jakarta Selatan',
        keperluan: 'Verifikasi Dokumen Perizinan Lingkungan',
        tujuanUnit: 'GA · Bagian Ijin Lt. 2',
        nomorKartu: 'V-019',
        jamMasuk: '2026-11-26 13:10',
        jamKeluar: null,
        status: 'Aktif di Area',
      },
      {
        id: 'VIS-03',
        nama: 'Ahmad Fauzan',
        instansi: 'PT Steril Linen Indonesia',
        keperluan: 'Pengiriman Batch Linen Siang',
        tujuanUnit: 'GA · Unit Linen B1',
        nomorKartu: 'V-008',
        jamMasuk: '2026-11-26 11:00',
        jamKeluar: '2026-11-26 12:15',
        status: 'Sudah Keluar',
      },
    ],
    cctv: [
      {
        id: 'cam-01',
        kode: 'CAM-01',
        nama: 'Lobby Utama & Meja Informasi',
        zona: 'Zona A · Publik',
        lantai: 'Lantai 1',
        status: 'Online',
        feedImage: '/src/assets/images/cctv_main_lobby_1795740131585.jpg',
        lastChecked: '2026-11-26 15:30',
        recording: true,
        catatan: 'Rekaman NVR-01 normal, retensi 30 hari.',
      },
      {
        id: 'cam-02',
        kode: 'CAM-07',
        nama: 'Gerbang IGD & Ambulance Bay',
        zona: 'Zona B · Kritis',
        lantai: 'Lantai 1',
        status: 'Online',
        feedImage: '/src/assets/images/cctv_emergency_gate_1795740131873.jpg',
        lastChecked: '2026-11-26 15:30',
        recording: true,
        catatan: 'Sudut pantau jalur ambulans jernih.',
      },
      {
        id: 'cam-03',
        kode: 'CAM-08',
        nama: 'Area Parkir & Akses Lift Basement B1',
        zona: 'Zona C · Basement',
        lantai: 'Basement B1',
        status: 'Online',
        feedImage: '/src/assets/images/cctv_parking_basement_1795740131824.jpg',
        lastChecked: '2026-11-26 15:25',
        recording: true,
        catatan: 'Deteksi gerak aktif di koridor B1-C3.',
      },
      {
        id: 'cam-04',
        kode: 'CAM-12',
        nama: 'Koridor Farmasi & Pintu Belakang',
        zona: 'Zona B · Kritis',
        lantai: 'Lantai 1',
        status: 'Maintenance',
        feedImage: '/src/assets/images/cctv_main_lobby_1795740131585.jpg',
        lastChecked: '2026-11-26 14:00',
        recording: false,
        catatan: 'Penyesuaian bracket kamera pasca pengecatan koridor.',
      },
    ],
    aset: [
      {
        id: 'AST-01',
        kode: 'GA-KNG-0142',
        nama: 'Ambulans Gawat Darurat HiAce Commuter',
        bagian: 'driver',
        lokasi: 'Garasi Ambulans B1',
        kondisi: 'Baik',
        tanggalAudit: '2026-11-20',
      },
      {
        id: 'AST-02',
        kode: 'GA-KNG-0288',
        nama: 'Server NVR CCTV 64-Channel',
        bagian: 'security',
        lokasi: 'Ruang Kontrol Security Lt. 1',
        kondisi: 'Baik',
        tanggalAudit: '2026-11-22',
      },
      {
        id: 'AST-03',
        kode: 'GA-KNG-0315',
        nama: 'Chiller Jenazah 4-Slot Stainless',
        bagian: 'mortuary',
        lokasi: 'Kamar Jenazah Lt. B2',
        kondisi: 'Baik',
        tanggalAudit: '2026-11-18',
      },
      {
        id: 'AST-04',
        kode: 'GA-KNG-0419',
        nama: 'Mesin Scrubber Lantai Ride-On',
        bagian: 'cleaning',
        lokasi: 'Gudang Housekeeping Lt. B1',
        kondisi: 'Perlu Servis',
        tanggalAudit: '2026-11-25',
      },
    ],
    ijin: [
      {
        id: 'IJN-01',
        namaIjin: 'Sertifikat Laik Fungsi (SLF) Gedung Utama',
        instansiPenerbit: 'Pemprov DKI Jakarta',
        nomorDokumen: 'SLF/3174/2025/0912',
        berlakuHingga: '2028-04-15',
        status: 'Aktif',
      },
      {
        id: 'IJN-02',
        namaIjin: 'Izin Penyimpanan Sementara Limbah B3',
        instansiPenerbit: 'Dinas Lingkungan Hidup DKI',
        nomorDokumen: 'DLH-TPS-B3/884/2024',
        berlakuHingga: '2027-01-30',
        status: 'Segera Perpanjang',
      },
      {
        id: 'IJN-03',
        namaIjin: 'Izin Pengelolaan Perparkiran & Rambu Akses',
        instansiPenerbit: 'UP Perparkiran Dishub DKI',
        nomorDokumen: 'PRK/JKTSEL/118/2026',
        berlakuHingga: '2027-08-12',
        status: 'Aktif',
      },
    ],
    budget: [
      {
        id: 'BDG-01',
        bagian: 'security',
        posAnggaran: 'Kontrak Jasa Pengamanan & Patroli 24 Jam',
        periode: 'Nov 2026',
        pagu: 185000000,
        realisasi: 182500000,
        status: 'Disetujui',
      },
      {
        id: 'BDG-02',
        bagian: 'cleaning',
        posAnggaran: 'Kontrak Jasa Kebersihan & Chemical Medis',
        periode: 'Nov 2026',
        pagu: 210000000,
        realisasi: 198400000,
        status: 'Disetujui',
      },
      {
        id: 'BDG-03',
        bagian: 'linen',
        posAnggaran: 'Jasa Laundry Linen Infeksius & Non-Infeksius',
        periode: 'Nov 2026',
        pagu: 95000000,
        realisasi: 88200000,
        status: 'Disetujui',
      },
      {
        id: 'BDG-04',
        bagian: 'aset',
        posAnggaran: 'Pengadaan 15 Unit Kursi Roda & Troli Linen',
        periode: 'Nov 2026',
        pagu: 48000000,
        realisasi: 32500000,
        status: 'Menunggu Persetujuan',
      },
      {
        id: 'BDG-05',
        bagian: 'driver',
        posAnggaran: 'BBM & Perawatan Berkala Armada Ambulans',
        periode: 'Nov 2026',
        pagu: 32000000,
        realisasi: 24900000,
        status: 'Disetujui',
      },
    ],
  };
}

export function loadStore(): StoreState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialState();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    return JSON.parse(raw) as StoreState;
  } catch {
    const fallback = createInitialState();
    fs.writeFileSync(STORE_PATH, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

export function saveStore(state: StoreState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

export function getPublicSummary(state: StoreState): PublicPortalSummary {
  const avgSla =
    state.sla.length > 0
      ? (state.sla.reduce((acc, s) => acc + s.capaian, 0) / state.sla.length).toFixed(1)
      : '97.0';
  const cctvOnline = state.cctv.filter((c) => c.status === 'Online').length;

  return {
    hospitalName: 'Mayapada Hospital Kuningan',
    address: 'Jl. H. R. Rasuna Said Kav. C-17, Karet Kuningan, Jakarta Selatan',
    dateLabel: '26 Nov 2026',
    weather: {
      lokasi: 'Karet Kuningan, Jakarta Selatan (BMKG)',
      kondisi: 'Cerah Berawan',
      suhuC: 31,
      kelembapan: 68,
      angin: '14 km/jam · Timur Laut',
      peringatan: 'Siaga drainase area drop-off sore hari (potensi hujan ringan pukul 17.00)',
    },
    divisions: [
      {
        code: 'Divisi 01 · Teknik & Utilitas Gedung',
        title: 'FMS · Facility Management',
        subtitle: 'Pemeliharaan MEP, chiller, genset, panel listrik, dan tata udara ruang operasi.',
        kpiLabel: 'Kesiapan Utilitas',
        kpiValue: '99.4%',
        requiresLogin: false,
      },
      {
        code: 'Divisi 02 · Layanan Umum & Aset',
        title: 'GA · General Affairs',
        subtitle: '9 Bagian: Security, Cleaning, Linen, Driver, Hygiene, Mortuary, Aset, Ijin & Budget.',
        kpiLabel: 'Rata-rata SLA GA',
        kpiValue: `${avgSla}% · ${BAGIAN_LIST.length} Bagian`,
        requiresLogin: true,
      },
      {
        code: 'Divisi 03 · Kepatuhan & Keselamatan',
        title: 'K3L · Keselamatan RS',
        subtitle: 'Manajemen risiko kebakaran, inspeksi APAR, limbah B3, dan kesiapsiagaan bencana.',
        kpiLabel: 'Kepatuhan K3L',
        kpiValue: `100% · ${cctvOnline}/${state.cctv.length} CCTV`,
        requiresLogin: false,
      },
    ],
    jadwalHarian: [
      {
        waktu: '07.00 WIB',
        unit: 'GA · Security & Cleaning',
        agenda: 'Apel serah terima shift pagi & inspeksi kesiapan Lobby/IGD',
        pic: 'Danru A. Pratama & Supv. Rina',
      },
      {
        waktu: '10.00 WIB',
        unit: 'FMS · Utilitas MEP',
        agenda: 'Uji beban mingguan Genset 1500 kVA & panel ATS',
        pic: 'Chief Eng. Wahyu S.',
      },
      {
        waktu: '13.30 WIB',
        unit: 'GA · Ijin & Legal',
        agenda: 'Verifikasi dokumen TPS Limbah B3 bersama Sudin LH',
        pic: 'R. Fauzi',
      },
      {
        waktu: '16.00 WIB',
        unit: 'K3L & Security',
        agenda: 'Simulasi jalur evakuasi & cek tekanan hidran halaman barat',
        pic: 'Tim Tanggap Darurat',
      },
    ],
    pengumuman: [
      {
        id: 'ANN-01',
        tanggal: '26 Nov 2026',
        unit: 'Divisi GA',
        judul: 'Akses Portal GA Kini Menggunakan Autentikasi Akun Admin & PIC Bagian',
        ringkasan:
          'Seluruh pelaporan, pengisian inspeksi harian/mingguan, dan pemantauan CCTV wajib masuk melalui akun GA masing-masing bagian.',
      },
      {
        id: 'ANN-02',
        tanggal: '25 Nov 2026',
        unit: 'Unit Linen & Hygiene',
        judul: 'Audit Kebersihan & Ketersediaan Linen Triwulan IV',
        ringkasan:
          'Penilaian SLA vendor untuk periode November 2026 ditutup tanggal 30 November pukul 17.00 WIB.',
      },
    ],
  };
}
