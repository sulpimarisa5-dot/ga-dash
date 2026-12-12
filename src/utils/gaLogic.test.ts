import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBudgetSummary,
  calculateSlaSummary,
  canPerformAction,
  computeInspectionScore,
  deriveSlaStatus,
  filterPelaporan,
} from './gaLogic';
import type { BudgetRecord, PelaporanRecord, SlaRecord } from '../types/ga';

test('deriveSlaStatus classifies target attainment accurately', () => {
  assert.equal(deriveSlaStatus(95, 97), 'Tercapai');
  assert.equal(deriveSlaStatus(95, 93), 'Mendekati Batas');
  assert.equal(deriveSlaStatus(95, 88), 'Di Bawah Target');
});

test('calculateSlaSummary filters by periode and bagian', () => {
  const sample: SlaRecord[] = [
    {
      id: '1',
      periode: 'Nov 2026',
      bagian: 'security',
      indikator: 'Waktu Tanggap Darurat',
      vendor: 'PT Garda Nusantara',
      target: 98,
      capaian: 99,
      status: 'Tercapai',
      updatedAt: '2026-11-26',
    },
    {
      id: '2',
      periode: 'Nov 2026',
      bagian: 'cleaning',
      indikator: 'Kepatuhan Sanitasi IGD',
      vendor: 'PT Bersih Mandiri',
      target: 95,
      capaian: 93,
      status: 'Mendekati Batas',
      updatedAt: '2026-11-26',
    },
    {
      id: '3',
      periode: 'Okt 2026',
      bagian: 'security',
      indikator: 'Patroli Checkpoint',
      vendor: 'PT Garda Nusantara',
      target: 98,
      capaian: 92,
      status: 'Di Bawah Target',
      updatedAt: '2026-10-31',
    },
  ];

  const novSummary = calculateSlaSummary(sample, 'Nov 2026', 'all');
  assert.equal(novSummary.total, 2);
  assert.equal(novSummary.rataRataCapaian, 96);
  assert.equal(novSummary.tercapai, 1);
  assert.equal(novSummary.mendekatiBatas, 1);

  const secOnly = calculateSlaSummary(sample, 'all', 'security');
  assert.equal(secOnly.total, 2);
  assert.equal(secOnly.diBawahTarget, 1);
});

test('computeInspectionScore calculates percentage and status tier', () => {
  const perfect = computeInspectionScore([
    { item: 'Pintu darurat bebas hambatan', passed: true },
    { item: 'APAR tersegel', passed: true },
  ]);
  assert.deepEqual(perfect, { skor: 100, status: 'Memenuhi' });

  const warning = computeInspectionScore([
    { item: 'Item 1', passed: true },
    { item: 'Item 2', passed: true },
    { item: 'Item 3', passed: true },
    { item: 'Item 4', passed: true },
    { item: 'Item 5', passed: false },
  ]);
  assert.deepEqual(warning, { skor: 80, status: 'Perlu Perhatian' });

  const critical = computeInspectionScore([
    { item: 'Item 1', passed: false },
    { item: 'Item 2', passed: true },
    { item: 'Item 3', passed: false },
  ]);
  assert.deepEqual(critical, { skor: 33, status: 'Kritis' });
});

test('filterPelaporan matches bagian, status, and search text', () => {
  const reports: PelaporanRecord[] = [
    {
      id: 'R1',
      bagian: 'security',
      judul: 'Kamera Lobby Timur buram',
      kategori: 'Temuan',
      prioritas: 'Tinggi',
      lokasi: 'Lobby Utama Lt. 1',
      pelapor: 'Danru Pratama',
      status: 'Menunggu Verifikasi',
      tanggal: '2026-11-26',
      deskripsi: 'Lensa kamera berembun setelah hujan deras',
    },
    {
      id: 'R2',
      bagian: 'linen',
      judul: 'Stok sprei ruang ICU menipis',
      kategori: 'Operasional',
      prioritas: 'Sedang',
      lokasi: 'Unit Linen Lt. B1',
      pelapor: 'Hendra Wijaya',
      status: 'Selesai',
      tanggal: '2026-11-25',
      deskripsi: 'Pengiriman tambahan sudah dilakukan',
    },
  ];

  assert.equal(filterPelaporan(reports, { bagian: 'security' }).length, 1);
  assert.equal(filterPelaporan(reports, { status: 'Selesai' }).length, 1);
  assert.equal(filterPelaporan(reports, { query: 'lobby' }).length, 1);
  assert.equal(filterPelaporan(reports, { query: 'tidak-ada' }).length, 0);
});

test('calculateBudgetSummary aggregates pagu and realisasi', () => {
  const rows: BudgetRecord[] = [
    {
      id: 'B1',
      bagian: 'security',
      posAnggaran: 'Jasa Pengamanan Shift',
      periode: 'Nov 2026',
      pagu: 100_000_000,
      realisasi: 75_000_000,
      status: 'Disetujui',
    },
    {
      id: 'B2',
      bagian: 'cleaning',
      posAnggaran: 'Bahan Kimia Sanitasi',
      periode: 'Nov 2026',
      pagu: 50_000_000,
      realisasi: 45_000_000,
      status: 'Disetujui',
    },
  ];

  const sum = calculateBudgetSummary(rows);
  assert.equal(sum.totalPagu, 150_000_000);
  assert.equal(sum.totalRealisasi, 120_000_000);
  assert.equal(sum.sisaAnggaran, 30_000_000);
  assert.equal(sum.persentaseSerapan, 80);
});

test('canPerformAction enforces ADMIN vs USER RBAC boundaries', () => {
  assert.equal(canPerformAction('ADMIN', 'configure_sla'), true);
  assert.equal(canPerformAction('ADMIN', 'approve_budget'), true);
  assert.equal(canPerformAction('ADMIN', 'delete_pelaporan'), true);

  assert.equal(canPerformAction('USER', 'submit_inspeksi'), true);
  assert.equal(canPerformAction('USER', 'submit_pelaporan'), true);
  assert.equal(canPerformAction('USER', 'log_patroli'), true);
  assert.equal(canPerformAction('USER', 'manage_visitor'), true);
  assert.equal(canPerformAction('USER', 'configure_sla'), false);
  assert.equal(canPerformAction('USER', 'approve_budget'), false);
  assert.equal(canPerformAction('USER', 'delete_pelaporan'), false);
});
