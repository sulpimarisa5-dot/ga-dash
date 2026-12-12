import type {
  AsetRecord,
  AuthStatus,
  AuthUser,
  BagianId,
  BudgetRecord,
  CctvCamera,
  GaDashboardData,
  IjinRecord,
  InspeksiCheckItem,
  InspeksiRecord,
  PatroliRecord,
  PelaporanRecord,
  PublicPortalSummary,
  Role,
  SlaRecord,
  VisitorRecord,
} from '../types/ga';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error : 'Permintaan gagal diproses.';
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export const gaApi = {
  getPublicSummary(): Promise<PublicPortalSummary> {
    return requestJson<PublicPortalSummary>('/api/portal/public-summary');
  },

  getAuthStatus(): Promise<AuthStatus> {
    return requestJson<AuthStatus>('/api/auth/status');
  },

  claimAdmin(payload: { name: string; email: string; password: string }): Promise<{ token: string; user: AuthUser }> {
    return requestJson('/api/auth/admin/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  registerUser(payload: {
    name: string;
    email: string;
    password: string;
    assignedBagian: BagianId;
  }): Promise<{ token: string; user: AuthUser }> {
    return requestJson('/api/auth/register-user', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string; role: Role }): Promise<{ token: string; user: AuthUser }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getDashboard(token: string): Promise<GaDashboardData> {
    return requestJson<GaDashboardData>('/api/ga/dashboard', {}, token);
  },

  createSla(
    token: string,
    payload: { periode: string; bagian: BagianId; indikator: string; vendor: string; target: number; capaian: number },
  ): Promise<SlaRecord> {
    return requestJson('/api/ga/sla', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  updateSla(token: string, id: string, payload: { target?: number; capaian?: number }): Promise<SlaRecord> {
    return requestJson(`/api/ga/sla/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);
  },

  createPelaporan(
    token: string,
    payload: {
      bagian: BagianId;
      judul: string;
      kategori: PelaporanRecord['kategori'];
      prioritas: PelaporanRecord['prioritas'];
      lokasi: string;
      deskripsi: string;
    },
  ): Promise<PelaporanRecord> {
    return requestJson('/api/ga/pelaporan', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  updatePelaporan(
    token: string,
    id: string,
    payload: { status?: PelaporanRecord['status']; catatanAdmin?: string },
  ): Promise<PelaporanRecord> {
    return requestJson(`/api/ga/pelaporan/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);
  },

  deletePelaporan(token: string, id: string): Promise<{ deleted: boolean }> {
    return requestJson(`/api/ga/pelaporan/${id}`, { method: 'DELETE' }, token);
  },

  createInspeksi(
    token: string,
    payload: {
      bagian: BagianId;
      frekuensi: 'Daily' | 'Weekly' | 'Bulanan';
      area: string;
      checklist: InspeksiCheckItem[];
    },
  ): Promise<InspeksiRecord> {
    return requestJson('/api/ga/inspeksi', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  createPatroli(
    token: string,
    payload: {
      checkpoint: string;
      zona: string;
      shift: PatroliRecord['shift'];
      kondisi: PatroliRecord['kondisi'];
      temuan: string;
    },
  ): Promise<PatroliRecord> {
    return requestJson('/api/ga/patroli', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  createVisitor(
    token: string,
    payload: {
      nama: string;
      instansi: string;
      keperluan: string;
      tujuanUnit: string;
      nomorKartu: string;
    },
  ): Promise<VisitorRecord> {
    return requestJson('/api/ga/visitor', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  checkoutVisitor(token: string, id: string): Promise<VisitorRecord> {
    return requestJson(`/api/ga/visitor/${id}/checkout`, { method: 'PATCH' }, token);
  },

  updateCctv(
    token: string,
    id: string,
    payload: { status?: CctvCamera['status']; catatan?: string },
  ): Promise<CctvCamera> {
    return requestJson(`/api/ga/cctv/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);
  },

  createAset(
    token: string,
    payload: { kode: string; nama: string; bagian: BagianId; lokasi: string; kondisi: AsetRecord['kondisi'] },
  ): Promise<AsetRecord> {
    return requestJson('/api/ga/aset', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  createIjin(
    token: string,
    payload: {
      namaIjin: string;
      instansiPenerbit: string;
      nomorDokumen: string;
      berlakuHingga: string;
      status: IjinRecord['status'];
    },
  ): Promise<IjinRecord> {
    return requestJson('/api/ga/ijin', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  createBudget(
    token: string,
    payload: { bagian: BagianId; posAnggaran: string; periode: string; pagu: number; realisasi: number },
  ): Promise<BudgetRecord> {
    return requestJson('/api/ga/budget', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  updateBudget(
    token: string,
    id: string,
    payload: { status?: BudgetRecord['status']; realisasi?: number },
  ): Promise<BudgetRecord> {
    return requestJson(`/api/ga/budget/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);
  },
};
