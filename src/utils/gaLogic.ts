import type {
  BagianId,
  BudgetRecord,
  InspeksiCheckItem,
  InspeksiRecord,
  PelaporanRecord,
  Role,
  SlaRecord,
} from '../types/ga';

export interface SlaSummary {
  total: number;
  rataRataCapaian: number;
  tercapai: number;
  mendekatiBatas: number;
  diBawahTarget: number;
}

export function deriveSlaStatus(
  target: number,
  capaian: number,
): SlaRecord['status'] {
  if (capaian >= target) return 'Tercapai';
  if (capaian >= target - 3) return 'Mendekati Batas';
  return 'Di Bawah Target';
}

export function calculateSlaSummary(
  records: SlaRecord[],
  periode?: string,
  bagian?: BagianId | 'all',
): SlaSummary {
  const filtered = records.filter((item) => {
    const matchPeriode = !periode || periode === 'all' || item.periode === periode;
    const matchBagian = !bagian || bagian === 'all' || item.bagian === bagian;
    return matchPeriode && matchBagian;
  });

  if (filtered.length === 0) {
    return {
      total: 0,
      rataRataCapaian: 0,
      tercapai: 0,
      mendekatiBatas: 0,
      diBawahTarget: 0,
    };
  }

  let sum = 0;
  let tercapai = 0;
  let mendekatiBatas = 0;
  let diBawahTarget = 0;

  for (const row of filtered) {
    sum += row.capaian;
    if (row.status === 'Tercapai') tercapai += 1;
    else if (row.status === 'Mendekati Batas') mendekatiBatas += 1;
    else diBawahTarget += 1;
  }

  return {
    total: filtered.length,
    rataRataCapaian: Number((sum / filtered.length).toFixed(1)),
    tercapai,
    mendekatiBatas,
    diBawahTarget,
  };
}

export function computeInspectionScore(
  checklist: InspeksiCheckItem[],
): { skor: number; status: InspeksiRecord['status'] } {
  if (checklist.length === 0) {
    return { skor: 0, status: 'Kritis' };
  }
  const passedCount = checklist.filter((c) => c.passed).length;
  const skor = Math.round((passedCount / checklist.length) * 100);
  let status: InspeksiRecord['status'] = 'Memenuhi';
  if (skor < 70) status = 'Kritis';
  else if (skor < 90) status = 'Perlu Perhatian';
  return { skor, status };
}

export function filterPelaporan(
  records: PelaporanRecord[],
  filters: {
    bagian?: BagianId | 'all';
    status?: PelaporanRecord['status'] | 'all';
    query?: string;
  },
): PelaporanRecord[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  return records.filter((item) => {
    if (filters.bagian && filters.bagian !== 'all' && item.bagian !== filters.bagian) {
      return false;
    }
    if (filters.status && filters.status !== 'all' && item.status !== filters.status) {
      return false;
    }
    if (q.length > 0) {
      const hay = `${item.judul} ${item.lokasi} ${item.pelapor} ${item.bagian} ${item.deskripsi}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface BudgetSummary {
  totalPagu: number;
  totalRealisasi: number;
  sisaAnggaran: number;
  persentaseSerapan: number;
}

export function calculateBudgetSummary(records: BudgetRecord[]): BudgetSummary {
  const totalPagu = records.reduce((acc, r) => acc + r.pagu, 0);
  const totalRealisasi = records.reduce((acc, r) => acc + r.realisasi, 0);
  const sisaAnggaran = Math.max(0, totalPagu - totalRealisasi);
  const persentaseSerapan =
    totalPagu > 0 ? Number(((totalRealisasi / totalPagu) * 100).toFixed(1)) : 0;

  return {
    totalPagu,
    totalRealisasi,
    sisaAnggaran,
    persentaseSerapan,
  };
}

export type GaAction =
  | 'submit_pelaporan'
  | 'verify_pelaporan'
  | 'delete_pelaporan'
  | 'submit_inspeksi'
  | 'configure_sla'
  | 'log_patroli'
  | 'manage_visitor'
  | 'update_cctv'
  | 'approve_budget'
  | 'manage_aset_ijin'
  | 'view_admin_panel';

export function canPerformAction(role: Role, action: GaAction): boolean {
  if (role === 'ADMIN') return true;
  const userAllowed: GaAction[] = [
    'submit_pelaporan',
    'submit_inspeksi',
    'log_patroli',
    'manage_visitor',
    'update_cctv',
  ];
  return userAllowed.includes(action);
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
