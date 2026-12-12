export type Role = 'ADMIN' | 'USER';

export type BagianId =
  | 'security'
  | 'cleaning'
  | 'linen'
  | 'driver'
  | 'hygiene'
  | 'mortuary'
  | 'aset'
  | 'ijin'
  | 'budget';

export type BagianGroup = 'operasional' | 'dukungan';

export interface BagianMeta {
  id: BagianId;
  nama: string;
  kelompok: BagianGroup;
  pic: string;
  ringkasan: string;
  shiftAktif: string;
}

export const BAGIAN_LIST: BagianMeta[] = [
  {
    id: 'security',
    nama: 'Security',
    kelompok: 'operasional',
    pic: 'Komandan Regu A. Pratama',
    ringkasan: 'Pengamanan area RS, patroli zona kritis, kontrol visitor & CCTV 24 jam',
    shiftAktif: 'Shift 2 · 18 Personel',
  },
  {
    id: 'cleaning',
    nama: 'Cleaning Service',
    kelompok: 'operasional',
    pic: 'Supv. Rina Kartika',
    ringkasan: 'Sanitasi ruang rawat, IGD, poli rawat jalan, dan area publik gedung',
    shiftAktif: 'Shift 2 · 32 Personel',
  },
  {
    id: 'linen',
    nama: 'Linen',
    kelompok: 'operasional',
    pic: 'Koord. Hendra Wijaya',
    ringkasan: 'Distribusi linen bersih, pencucian infeksius/non-infeksius, stok ruang',
    shiftAktif: 'Sirkulasi Harian · 8 Personel',
  },
  {
    id: 'driver',
    nama: 'Driver',
    kelompok: 'operasional',
    pic: 'Koord. Dedi Kurniawan',
    ringkasan: 'Operasional ambulans rujukan, kendaraan manajemen, logistik medis',
    shiftAktif: 'Standby 24 Jam · 6 Unit',
  },
  {
    id: 'hygiene',
    nama: 'Hygiene',
    kelompok: 'operasional',
    pic: 'PJ Pest & Hygiene N. Sari',
    ringkasan: 'Pengendalian hama terpadu, kualitas udara ruang, sanitasi pantry & gizi',
    shiftAktif: 'Inspeksi Terjadwal · 4 Personel',
  },
  {
    id: 'mortuary',
    nama: 'Mortuary',
    kelompok: 'dukungan',
    pic: 'PJ Kamar Jenazah B. Santoso',
    ringkasan: 'Pengelolaan kamar jenazah, kesiapan chiller, administrasi serah terima',
    shiftAktif: 'Siaga 24 Jam · 3 Unit Chiller',
  },
  {
    id: 'aset',
    nama: 'Aset',
    kelompok: 'dukungan',
    pic: 'Staf Aset T. Maharani',
    ringkasan: 'Inventarisasi aset non-medis, pelacakan barcode, mutasi & pemeliharaan',
    shiftAktif: 'Jam Kerja · 1.248 Item',
  },
  {
    id: 'ijin',
    nama: 'Ijin',
    kelompok: 'dukungan',
    pic: 'Legal & Perizinan R. Fauzi',
    ringkasan: 'Pemantauan izin operasional RS, perpanjangan SLF, izin lingkungan & parkir',
    shiftAktif: 'Jam Kerja · 24 Dokumen',
  },
  {
    id: 'budget',
    nama: 'Budget',
    kelompok: 'dukungan',
    pic: 'Admin Anggaran M. Putri',
    ringkasan: 'Kontrol pagu operasional GA, realisasi kontrak vendor, pengajuan PO',
    shiftAktif: 'Tahun Anggaran 2026',
  },
];

export interface SlaRecord {
  id: string;
  periode: string;
  bagian: BagianId;
  indikator: string;
  vendor: string;
  target: number;
  capaian: number;
  status: 'Tercapai' | 'Mendekati Batas' | 'Di Bawah Target';
  updatedAt: string;
}

export interface PelaporanRecord {
  id: string;
  bagian: BagianId;
  judul: string;
  kategori: 'Insiden' | 'Operasional' | 'Permintaan' | 'Temuan';
  prioritas: 'Tinggi' | 'Sedang' | 'Rendah';
  lokasi: string;
  pelapor: string;
  status: 'Menunggu Verifikasi' | 'Dalam Proses' | 'Selesai';
  tanggal: string;
  deskripsi: string;
  catatanAdmin?: string;
}

export interface InspeksiCheckItem {
  item: string;
  passed: boolean;
  note?: string;
}

export interface InspeksiRecord {
  id: string;
  bagian: BagianId;
  frekuensi: 'Daily' | 'Weekly' | 'Bulanan';
  area: string;
  checklist: InspeksiCheckItem[];
  skor: number;
  status: 'Memenuhi' | 'Perlu Perhatian' | 'Kritis';
  petugas: string;
  tanggal: string;
}

export interface PatroliRecord {
  id: string;
  checkpoint: string;
  zona: string;
  petugas: string;
  shift: 'Pagi' | 'Siang' | 'Malam';
  waktu: string;
  kondisi: 'Aman' | 'Perlu Tindak Lanjut';
  temuan: string;
}

export interface VisitorRecord {
  id: string;
  nama: string;
  instansi: string;
  keperluan: string;
  tujuanUnit: string;
  nomorKartu: string;
  jamMasuk: string;
  jamKeluar: string | null;
  status: 'Aktif di Area' | 'Sudah Keluar';
}

export interface CctvCamera {
  id: string;
  kode: string;
  nama: string;
  zona: string;
  lantai: string;
  status: 'Online' | 'Gangguan' | 'Maintenance';
  feedImage: string;
  lastChecked: string;
  recording: boolean;
  catatan?: string;
}

export interface AsetRecord {
  id: string;
  kode: string;
  nama: string;
  bagian: BagianId;
  lokasi: string;
  kondisi: 'Baik' | 'Perlu Servis' | 'Rusak';
  tanggalAudit: string;
}

export interface IjinRecord {
  id: string;
  namaIjin: string;
  instansiPenerbit: string;
  nomorDokumen: string;
  berlakuHingga: string;
  status: 'Aktif' | 'Segera Perpanjang' | 'Dalam Pengurusan';
}

export interface BudgetRecord {
  id: string;
  bagian: BagianId;
  posAnggaran: string;
  periode: string;
  pagu: number;
  realisasi: number;
  status: 'Disetujui' | 'Menunggu Persetujuan';
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  assignedBagian: BagianId | 'all';
}

export interface AuthStatus {
  adminClaimed: boolean;
  envAdminConfigured: boolean;
  userCount: number;
}

export interface GaDashboardData {
  bagianList: BagianMeta[];
  sla: SlaRecord[];
  pelaporan: PelaporanRecord[];
  inspeksi: InspeksiRecord[];
  patroli: PatroliRecord[];
  visitor: VisitorRecord[];
  cctv: CctvCamera[];
  aset: AsetRecord[];
  ijin: IjinRecord[];
  budget: BudgetRecord[];
  users?: Array<{
    id: string;
    name: string;
    email: string;
    role: Role;
    assignedBagian: BagianId | 'all';
  }>;
}

export interface PublicPortalSummary {
  hospitalName: string;
  address: string;
  dateLabel: string;
  weather: {
    lokasi: string;
    kondisi: string;
    suhuC: number;
    kelembapan: number;
    angin: string;
    peringatan: string;
  };
  divisions: Array<{
    code: string;
    title: string;
    subtitle: string;
    kpiLabel: string;
    kpiValue: string;
    requiresLogin: boolean;
  }>;
  jadwalHarian: Array<{
    waktu: string;
    unit: string;
    agenda: string;
    pic: string;
  }>;
  pengumuman: Array<{
    id: string;
    tanggal: string;
    unit: string;
    judul: string;
    ringkasan: string;
  }>;
}
