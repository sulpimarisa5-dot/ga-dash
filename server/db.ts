import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ErpRoleCode } from '../src/types/erp';
import {
  getDefaultDashboardAccessRules,
  getDefaultPermissionForRoleModule,
  getMortuaryMissingFields,
} from '../src/utils/erpLogic';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'ga-operations.db');

let dbInstance: DatabaseSync | null = null;

export const ERP_MODULE_KEYS = [
  'dashboard',
  'dashboard-rapor-kendaraan',
  'dashboard-operational-checklist',
  'dashboard-facility-tour',
  'dashboard-work-program',
  'dashboard-risk-register',
  'dashboard-meeting-room',
  'dashboard-budget-monitoring',
  'dashboard-warning-list',
  'mortuary',
  'mortuary-history',
  'assets',
  'parking-cards',
  'access-cards',
  'parking-revenue',
  'audits',
  'fleet',
  'fleet-usage',
  'vehicle-maintenance',
  'vehicle-tax',
  'sla',
  'inspections',
  'security',
  'cleaning',
  'linen',
  'hygiene',
  'division-ops',
  'perizinan',
  'perizinan-outsource',
  'perizinan-tenant',
  'budget',
  'reports',
  'master-data',
  'users',
  'settings',
] as const;

function isHealthyDb(db: DatabaseSync): boolean {
  try {
    const rows = db.prepare('PRAGMA integrity_check(10);').all() as Array<{ integrity_check?: string }>;
    return rows.length === 1 && rows[0]?.integrity_check === 'ok';
  } catch {
    return false;
  }
}

function initializeOpenedDb(db: DatabaseSync): void {
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  if (!isHealthyDb(db)) {
    try {
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('REINDEX;');
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      db.exec('PRAGMA foreign_keys = ON;');
    } catch {
      // Handled by caller fallback if still unhealthy
    }
    if (!isHealthyDb(db)) {
      throw new Error('database disk image is malformed');
    }
  }
  initSchema(db);
  seedDatabaseIfEmpty(db);
  ensureDivisionOpsAndAddress(db);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  let db = new DatabaseSync(DB_PATH);
  try {
    initializeOpenedDb(db);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isCorrupt =
      msg.toLowerCase().includes('malformed') ||
      msg.toLowerCase().includes('corrupt') ||
      (err as { errcode?: number })?.errcode === 11;
    try {
      db.close();
    } catch {
      // ignore close error
    }
    if (!isCorrupt) {
      throw err;
    }
    const stamp = Date.now();
    for (const suffix of ['', '-wal', '-shm']) {
      const src = `${DB_PATH}${suffix}`;
      if (fs.existsSync(src)) {
        fs.renameSync(src, `${DB_PATH}.corrupt-${stamp}${suffix}`);
      }
    }
    db = new DatabaseSync(DB_PATH);
    initializeOpenedDb(db);
  }
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      can_view INTEGER NOT NULL DEFAULT 1,
      can_create INTEGER NOT NULL DEFAULT 0,
      can_edit INTEGER NOT NULL DEFAULT 0,
      can_delete INTEGER NOT NULL DEFAULT 0,
      can_approve INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(role_id, module_key)
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      head_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      floor TEXT NOT NULL DEFAULT '',
      building TEXT NOT NULL DEFAULT 'Gedung Utama',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      employee_id TEXT NOT NULL DEFAULT '',
      role_id TEXT NOT NULL REFERENCES roles(id),
      department_id TEXT REFERENCES departments(id),
      division_scope TEXT NOT NULL DEFAULT 'Semua Bagian',
      sub_division_scope TEXT NOT NULL DEFAULT 'Seluruh Sub-Bagian',
      status TEXT NOT NULL DEFAULT 'Aktif' CHECK(status IN ('Aktif','Nonaktif')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS master_items (
      id TEXT PRIMARY KEY,
      category_type TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(category_type, code)
    );

    CREATE TABLE IF NOT EXISTS asset_categories (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      asset_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES asset_categories(id),
      description TEXT NOT NULL DEFAULT '',
      location_id TEXT NOT NULL REFERENCES locations(id),
      department_id TEXT NOT NULL REFERENCES departments(id),
      purchase_date TEXT NOT NULL,
      purchase_value REAL NOT NULL DEFAULT 0,
      condition TEXT NOT NULL DEFAULT 'Baik',
      responsible_person TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Aktif',
      photo_url TEXT NOT NULL DEFAULT '',
      qr_code TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS asset_transfers (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      from_location TEXT NOT NULL,
      to_location TEXT NOT NULL,
      from_department TEXT NOT NULL,
      to_department TEXT NOT NULL,
      transfer_date TEXT NOT NULL,
      transferred_by TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS asset_maintenance (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      maintenance_date TEXT NOT NULL,
      maintenance_type TEXT NOT NULL,
      vendor TEXT NOT NULL DEFAULT '',
      cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Terjadwal',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parking_cards (
      id TEXT PRIMARY KEY,
      card_number TEXT NOT NULL UNIQUE,
      holder_name TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      department_id TEXT NOT NULL REFERENCES departments(id),
      vehicle_plate TEXT NOT NULL,
      card_type TEXT NOT NULL,
      registration_date TEXT NOT NULL,
      activation_date TEXT,
      expiration_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      responsible_staff TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS access_cards (
      id TEXT PRIMARY KEY,
      card_number TEXT NOT NULL UNIQUE,
      holder_name TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      department_id TEXT NOT NULL REFERENCES departments(id),
      access_level TEXT NOT NULL,
      access_location TEXT NOT NULL,
      registration_date TEXT NOT NULL,
      activation_date TEXT,
      expiration_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      responsible_staff TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS card_history (
      id TEXT PRIMARY KEY,
      card_kind TEXT NOT NULL CHECK(card_kind IN ('parking','access')),
      card_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      vehicle_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      plate_number TEXT NOT NULL UNIQUE,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      vehicle_type TEXT NOT NULL,
      year INTEGER NOT NULL,
      driver TEXT NOT NULL DEFAULT '',
      department_id TEXT NOT NULL REFERENCES departments(id),
      fuel_type TEXT NOT NULL DEFAULT 'Pertamax',
      current_odometer INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available','In Use','Maintenance','Unavailable')),
      tax_due_date TEXT NOT NULL,
      service_due_date TEXT NOT NULL,
      insurance TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_usage (
      id TEXT PRIMARY KEY,
      usage_code TEXT NOT NULL UNIQUE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      driver TEXT NOT NULL,
      requester TEXT NOT NULL,
      department_id TEXT NOT NULL REFERENCES departments(id),
      destination TEXT NOT NULL,
      purpose TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      return_time TEXT NOT NULL DEFAULT '',
      initial_odometer INTEGER NOT NULL,
      final_odometer INTEGER NOT NULL,
      distance INTEGER NOT NULL,
      fuel_liters REAL NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      approval_status TEXT NOT NULL DEFAULT 'Menunggu',
      remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_maintenance (
      id TEXT PRIMARY KEY,
      maintenance_code TEXT NOT NULL UNIQUE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      service_type TEXT NOT NULL,
      service_date TEXT NOT NULL,
      odometer INTEGER NOT NULL DEFAULT 0,
      workshop TEXT NOT NULL DEFAULT '',
      service_cost REAL NOT NULL DEFAULT 0,
      next_service_date TEXT NOT NULL,
      next_service_odometer INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Planned' CHECK(status IN ('Planned','In Progress','Completed','Overdue')),
      invoice_ref TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_tax (
      id TEXT PRIMARY KEY,
      tax_code TEXT NOT NULL UNIQUE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      plate_number TEXT NOT NULL,
      tax_type TEXT NOT NULL,
      due_date TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'Belum Bayar' CHECK(payment_status IN ('Belum Bayar','Diproses','Lunas')),
      payment_date TEXT,
      payment_evidence TEXT NOT NULL DEFAULT '',
      pic TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_wash_schedules (
      id TEXT PRIMARY KEY,
      wash_code TEXT NOT NULL UNIQUE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      wash_date TEXT NOT NULL,
      wash_type TEXT NOT NULL DEFAULT 'Cuci Eksterior & Interior',
      location TEXT NOT NULL DEFAULT '',
      pic TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Terjadwal' CHECK(status IN ('Terjadwal','Selesai','Belum Terlaksana','Tidak Sesuai')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_card_usage (
      id TEXT PRIMARY KEY,
      record_code TEXT NOT NULL UNIQUE,
      card_type TEXT NOT NULL CHECK(card_type IN ('RFID','Elektronik')),
      card_number TEXT NOT NULL DEFAULT '',
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      driver TEXT NOT NULL DEFAULT '',
      usage_date TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      purpose TEXT NOT NULL DEFAULT '',
      fuel_liters REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      balance_after REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Selesai' CHECK(status IN ('Selesai','Belum Terlaksana','Tidak Sesuai')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parking_transactions (
      id TEXT PRIMARY KEY,
      tx_code TEXT NOT NULL UNIQUE,
      tx_date TEXT NOT NULL,
      shift TEXT NOT NULL CHECK(shift IN ('Pagi','Siang','Malam')),
      cashier TEXT NOT NULL,
      parking_type TEXT NOT NULL,
      transaction_count INTEGER NOT NULL DEFAULT 0,
      gross_revenue REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      refund REAL NOT NULL DEFAULT 0,
      net_revenue REAL NOT NULL DEFAULT 0,
      cash_payment REAL NOT NULL DEFAULT 0,
      non_cash_payment REAL NOT NULL DEFAULT 0,
      settlement_status TEXT NOT NULL DEFAULT 'Settled',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parking_revenue (
      id TEXT PRIMARY KEY,
      summary_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      total_transactions INTEGER NOT NULL DEFAULT 0,
      gross_total REAL NOT NULL DEFAULT 0,
      net_total REAL NOT NULL DEFAULT 0,
      cash_total REAL NOT NULL DEFAULT 0,
      non_cash_total REAL NOT NULL DEFAULT 0,
      settlement_status TEXT NOT NULL DEFAULT 'Settled',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(summary_date, shift)
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      data_base64 TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mortuary_records (
      id TEXT PRIMARY KEY,
      registration_id TEXT NOT NULL UNIQUE,
      record_date TEXT NOT NULL,
      record_time TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      unit TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu',
      responsible_staff TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      attachment_id TEXT REFERENCES attachments(id) ON DELETE SET NULL,
      completion_status TEXT NOT NULL DEFAULT 'Belum Selesai',
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mortuary_apd_checklists (
      id TEXT PRIMARY KEY,
      checklist_code TEXT NOT NULL UNIQUE,
      check_date TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Pagi' CHECK(shift IN ('Pagi','Siang','Malam')),
      inspector TEXT NOT NULL,
      officer_name TEXT NOT NULL,
      items_json TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'Lengkap' CHECK(status IN ('Lengkap','Perlu Penggantian','Tidak Lengkap')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audits (
      id TEXT PRIMARY KEY,
      audit_code TEXT NOT NULL UNIQUE,
      audit_type TEXT NOT NULL CHECK(audit_type IN ('Parking Audit','Registration Audit','Cashier Audit')),
      audit_date TEXT NOT NULL,
      auditor TEXT NOT NULL,
      location TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Pagi',
      corrective_action TEXT NOT NULL DEFAULT '',
      pic TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Closed','Overdue')),
      closing_date TEXT,
      evidence_ref TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_checklists (
      id TEXT PRIMARY KEY,
      audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
      item_text TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      remarks TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS audit_findings (
      id TEXT PRIMARY KEY,
      audit_id TEXT NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
      finding_text TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Sedang',
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Closed')),
      corrective_action TEXT NOT NULL DEFAULT '',
      pic TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id TEXT PRIMARY KEY,
      inspection_code TEXT NOT NULL UNIQUE,
      inspection_type TEXT NOT NULL CHECK(inspection_type IN ('Daily','Weekly')),
      inspection_date TEXT NOT NULL,
      inspector TEXT NOT NULL,
      location TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      findings TEXT NOT NULL DEFAULT '',
      evidence_ref TEXT NOT NULL DEFAULT '',
      corrective_action TEXT NOT NULL DEFAULT '',
      pic TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Closed','Overdue')),
      score INTEGER NOT NULL DEFAULT 100,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sla_records (
      id TEXT PRIMARY KEY,
      sla_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      department_id TEXT NOT NULL REFERENCES departments(id),
      request_date TEXT NOT NULL,
      target_date TEXT NOT NULL,
      actual_date TEXT,
      responsible_person TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu' CHECK(status IN ('Tercapai','Terlewat','Menunggu')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'system',
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      module_key TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS report_history (
      id TEXT PRIMARY KEY,
      report_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      period_type TEXT NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      filters_json TEXT NOT NULL DEFAULT '{}',
      summary_json TEXT NOT NULL DEFAULT '{}',
      generated_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ga_division_ops (
      id TEXT PRIMARY KEY,
      record_code TEXT NOT NULL UNIQUE,
      division TEXT NOT NULL CHECK(division IN ('security','cleaning','linen','driver','hygiene')),
      sub_module TEXT NOT NULL,
      record_date TEXT NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Pagi',
      area TEXT NOT NULL,
      title TEXT NOT NULL,
      pic TEXT NOT NULL DEFAULT '',
      metric_value TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Normal' CHECK(status IN ('Normal','Perlu Tindak Lanjut','Urgent','Selesai')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ga_licenses (
      id TEXT PRIMARY KEY,
      license_code TEXT NOT NULL UNIQUE,
      license_name TEXT NOT NULL,
      issuer TEXT NOT NULL,
      category TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      pic TEXT NOT NULL DEFAULT '',
      renewal_status TEXT NOT NULL DEFAULT 'Aktif' CHECK(renewal_status IN ('Aktif','Proses Perpanjangan','Menunggu Verifikasi','Kadaluarsa')),
      sla_days INTEGER NOT NULL DEFAULT 30,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ga_budgets (
      id TEXT PRIMARY KEY,
      budget_code TEXT NOT NULL UNIQUE,
      division_name TEXT NOT NULL,
      period TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Alokasi Rutin','Pengajuan RAB Perbaikan','Pengadaan Sarana')),
      title TEXT NOT NULL,
      allocated_amount REAL NOT NULL DEFAULT 0,
      realized_amount REAL NOT NULL DEFAULT 0,
      requester TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'Menunggu Verifikasi' CHECK(verification_status IN ('Draft','Menunggu Verifikasi','Disetujui','Ditolak')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS google_account_requests (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      department_id TEXT REFERENCES departments(id),
      pin_hash TEXT NOT NULL,
      pin_salt TEXT NOT NULL,
      otp_hash TEXT,
      otp_salt TEXT,
      otp_expires_at TEXT,
      otp_verified INTEGER NOT NULL DEFAULT 0,
      admin_status TEXT NOT NULL DEFAULT 'Menunggu Persetujuan' CHECK(admin_status IN ('Menunggu Persetujuan','Disetujui','Ditolak')),
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS facility_tours (
      id TEXT PRIMARY KEY,
      tour_code TEXT NOT NULL UNIQUE,
      tour_date TEXT NOT NULL,
      due_date TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL,
      division_scope TEXT NOT NULL DEFAULT 'Security',
      sub_division_scope TEXT NOT NULL DEFAULT '',
      responsible_unit TEXT NOT NULL DEFAULT '',
      finding_title TEXT NOT NULL,
      pic TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Sedang' CHECK(priority IN ('Rendah','Sedang','Tinggi')),
      follow_up_action TEXT NOT NULL DEFAULT '',
      photo_attachment_id TEXT REFERENCES attachments(id) ON DELETE SET NULL,
      photo_name TEXT NOT NULL DEFAULT '',
      photo_attachments_json TEXT NOT NULL DEFAULT '[]',
      signature_data TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Temuan Baru' CHECK(status IN ('Temuan Baru','Dalam Proses','Selesai')),
      completed_at TEXT,
      completed_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS operational_checklists (
      id TEXT PRIMARY KEY,
      checklist_code TEXT NOT NULL UNIQUE,
      cadence TEXT NOT NULL CHECK(cadence IN ('Harian','Mingguan','Bulanan')),
      division_scope TEXT NOT NULL,
      sub_division_scope TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      pic TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL,
      completed_items INTEGER NOT NULL DEFAULT 0,
      total_items INTEGER NOT NULL DEFAULT 1,
      items_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'Berjalan' CHECK(status IN ('Belum Mulai','Berjalan','Selesai')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS monthly_work_programs (
      id TEXT PRIMARY KEY,
      program_code TEXT NOT NULL UNIQUE,
      month_period TEXT NOT NULL,
      division_scope TEXT NOT NULL,
      title TEXT NOT NULL,
      pic TEXT NOT NULL DEFAULT '',
      target_date TEXT NOT NULL,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Belum Mulai' CHECK(status IN ('Belum Mulai','Berjalan','Selesai')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS monthly_risk_register (
      id TEXT PRIMARY KEY,
      risk_code TEXT NOT NULL UNIQUE,
      month_period TEXT NOT NULL,
      division_scope TEXT NOT NULL,
      risk_title TEXT NOT NULL,
      risk_level TEXT NOT NULL DEFAULT 'Sedang' CHECK(risk_level IN ('Rendah','Sedang','Tinggi','Kritis')),
      impact TEXT NOT NULL DEFAULT '',
      mitigation_plan TEXT NOT NULL DEFAULT '',
      mitigation_status TEXT NOT NULL DEFAULT 'Terbuka' CHECK(mitigation_status IN ('Terbuka','Dalam Mitigasi','Terkendali')),
      follow_up TEXT NOT NULL DEFAULT '',
      pic TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meeting_rooms (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      floor TEXT NOT NULL DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 10
    );

    CREATE TABLE IF NOT EXISTS meeting_room_bookings (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES meeting_rooms(id) ON DELETE CASCADE,
      booking_date TEXT NOT NULL,
      slot_label TEXT NOT NULL,
      title TEXT NOT NULL,
      organizer TEXT NOT NULL,
      division_scope TEXT NOT NULL DEFAULT 'Semua Bagian',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Terpakai' CHECK(status IN ('Terpakai','Selesai')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(room_id, booking_date, slot_label)
    );

    CREATE TABLE IF NOT EXISTS vehicle_hygiene_logs (
      id TEXT PRIMARY KEY,
      log_date TEXT NOT NULL,
      vehicle_category TEXT NOT NULL CHECK(vehicle_category IN ('Motor','Mobil','Ambulance')),
      plate_number TEXT NOT NULL,
      vehicle_brand TEXT NOT NULL DEFAULT '',
      manufacture_year TEXT NOT NULL DEFAULT '',
      month_label TEXT NOT NULL DEFAULT '',
      shift TEXT NOT NULL CHECK(shift IN ('P','S','M')),
      items_json TEXT NOT NULL DEFAULT '[]',
      photo_attachment_id TEXT REFERENCES attachments(id) ON DELETE SET NULL,
      photo_name TEXT NOT NULL DEFAULT '',
      signature_data TEXT NOT NULL DEFAULT '',
      driver_paraf TEXT NOT NULL DEFAULT '',
      staff_ga_name TEXT NOT NULL DEFAULT '',
      staff_ga_signature_data TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      pic_name TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(log_date, vehicle_category, plate_number, shift)
    );

    CREATE TABLE IF NOT EXISTS fleet_operational_logs (
      id TEXT PRIMARY KEY,
      log_date TEXT NOT NULL,
      vehicle_category TEXT NOT NULL CHECK(vehicle_category IN ('Motor','Mobil','Ambulance')),
      plate_number TEXT NOT NULL,
      vehicle_brand TEXT NOT NULL DEFAULT '',
      manufacture_year TEXT NOT NULL DEFAULT '',
      month_label TEXT NOT NULL DEFAULT '',
      shift TEXT NOT NULL CHECK(shift IN ('P','S','M')),
      items_json TEXT NOT NULL DEFAULT '[]',
      driver_paraf TEXT NOT NULL DEFAULT '',
      staff_ga_paraf TEXT NOT NULL DEFAULT '',
      staff_ga_signature_data TEXT NOT NULL DEFAULT '',
      igd_paraf TEXT NOT NULL DEFAULT '',
      pic_name TEXT NOT NULL DEFAULT '',
      signature_data TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      photo_attachments_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(log_date, vehicle_category, plate_number, shift)
    );

    CREATE TABLE IF NOT EXISTS hygiene_monthly_cleaning_logs (
      id TEXT PRIMARY KEY,
      form_type TEXT NOT NULL CHECK(form_type IN ('kulkas','wastafel-sputum','dispenser')),
      location TEXT NOT NULL DEFAULT '',
      clean_date TEXT NOT NULL,
      officer_name TEXT NOT NULL,
      signature_data TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hygiene_logistics_logs (
      id TEXT PRIMARY KEY,
      record_code TEXT NOT NULL UNIQUE,
      source_group TEXT NOT NULL CHECK(source_group IN ('Gudang Umum','Gudang Farmasi','Vendor')),
      item_name TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'Pcs',
      area TEXT NOT NULL DEFAULT '',
      report_date TEXT NOT NULL,
      officer_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Permintaan' CHECK(status IN ('Tersedia','Permintaan','Dikirim','Selesai')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hygiene_dispenser_items (
      id TEXT PRIMARY KEY,
      category_key TEXT NOT NULL CHECK(category_key IN ('sabun-sanitizer','tisu','pro-bin','pro-mat','kebersihan-periodik','coating-kristal')),
      code TEXT NOT NULL,
      area TEXT NOT NULL,
      product_type TEXT NOT NULL,
      vendor TEXT NOT NULL DEFAULT 'Hoffman',
      status_isi TEXT NOT NULL DEFAULT 'Terisi Baik' CHECK(status_isi IN ('Terisi Baik','Hampir Habis','Perlu Isi Ulang')),
      stock_qty REAL NOT NULL DEFAULT 0,
      stock_unit TEXT NOT NULL DEFAULT 'Botol / Unit',
      min_stock REAL NOT NULL DEFAULT 2,
      last_checked_at TEXT NOT NULL DEFAULT '',
      officer_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hygiene_refill_logs (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES hygiene_dispenser_items(id) ON DELETE CASCADE,
      category_key TEXT NOT NULL,
      refill_date TEXT NOT NULL,
      refill_time TEXT NOT NULL DEFAULT '',
      area TEXT NOT NULL,
      product_type TEXT NOT NULL,
      vendor TEXT NOT NULL DEFAULT '',
      qty_added REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'Unit',
      officer_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS warning_list (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL DEFAULT 'dashboard',
      source_id TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      rule_label TEXT NOT NULL DEFAULT '',
      severity TEXT NOT NULL DEFAULT 'warning' CHECK(severity IN ('warning','critical')),
      due_date TEXT NOT NULL DEFAULT '',
      plate_number TEXT NOT NULL DEFAULT '',
      target_menu TEXT NOT NULL DEFAULT 'dashboard',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_assets_dept ON assets(department_id);
    CREATE INDEX IF NOT EXISTS idx_assets_loc ON assets(location_id);
    CREATE INDEX IF NOT EXISTS idx_parking_tx_date ON parking_transactions(tx_date);
    CREATE INDEX IF NOT EXISTS idx_vehicle_usage_vehicle ON vehicle_usage(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_maint_vehicle ON vehicle_maintenance(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_tax_due ON vehicle_tax(due_date);
    CREATE INDEX IF NOT EXISTS idx_audits_type ON audits(audit_type);
    CREATE INDEX IF NOT EXISTS idx_inspections_type ON inspections(inspection_type);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_div_ops_div ON ga_division_ops(division, sub_module);
    CREATE INDEX IF NOT EXISTS idx_google_req_status ON google_account_requests(admin_status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_facility_tours_status ON facility_tours(status, tour_date DESC);
    CREATE INDEX IF NOT EXISTS idx_work_programs_period ON monthly_work_programs(month_period, status);
    CREATE INDEX IF NOT EXISTS idx_risk_register_period ON monthly_risk_register(month_period);
    CREATE INDEX IF NOT EXISTS idx_meeting_bookings_date ON meeting_room_bookings(booking_date, room_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_hygiene_lookup ON vehicle_hygiene_logs(log_date, vehicle_category, plate_number);
    CREATE INDEX IF NOT EXISTS idx_fleet_ops_lookup ON fleet_operational_logs(log_date, vehicle_category, plate_number);
    CREATE INDEX IF NOT EXISTS idx_hygiene_dispenser_cat ON hygiene_dispenser_items(category_key, area);
    CREATE INDEX IF NOT EXISTS idx_hygiene_monthly_type ON hygiene_monthly_cleaning_logs(form_type, clean_date DESC);
    CREATE INDEX IF NOT EXISTS idx_hygiene_logistics_src ON hygiene_logistics_logs(source_group, report_date DESC);
    CREATE INDEX IF NOT EXISTS idx_warning_list_source ON warning_list(source_type, source_id);
  `);
}

function isoOffsetDays(daysOffset: number): string {
  const d = new Date('2026-11-30T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function syncParkingRevenueLedger(db: DatabaseSync): void {
  db.exec('DELETE FROM parking_revenue;');
  const rows = db
    .prepare(
      `SELECT tx_date, shift,
              SUM(transaction_count) AS total_tx,
              SUM(gross_revenue) AS gross_sum,
              SUM(net_revenue) AS net_sum,
              SUM(cash_payment) AS cash_sum,
              SUM(non_cash_payment) AS non_cash_sum,
              MIN(CASE WHEN settlement_status = 'Selisih' THEN 0 WHEN settlement_status = 'Pending' THEN 1 ELSE 2 END) AS rank_status
       FROM parking_transactions
       GROUP BY tx_date, shift`,
    )
    .all() as Array<{
    tx_date: string;
    shift: string;
    total_tx: number;
    gross_sum: number;
    net_sum: number;
    cash_sum: number;
    non_cash_sum: number;
    rank_status: number;
  }>;

  const insert = db.prepare(
    `INSERT INTO parking_revenue (id, summary_date, shift, total_transactions, gross_total, net_total, cash_total, non_cash_total, settlement_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const r of rows) {
    const status = r.rank_status === 0 ? 'Selisih' : r.rank_status === 1 ? 'Pending' : 'Settled';
    insert.run(
      `rev-${r.tx_date}-${r.shift}`,
      r.tx_date,
      r.shift,
      r.total_tx,
      r.gross_sum,
      r.net_sum,
      r.cash_sum,
      r.non_cash_sum,
      status,
    );
  }
}

export function logActivity(
  db: DatabaseSync,
  entry: {
    userId: string;
    userName: string;
    userRole: string;
    moduleKey: string;
    action: string;
    entityType: string;
    entityId: string;
    details: string;
  },
): void {
  db.prepare(
    `INSERT INTO activity_logs (id, user_id, user_name, user_role, module_key, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `log-${crypto.randomUUID().slice(0, 8)}`,
    entry.userId,
    entry.userName,
    entry.userRole,
    entry.moduleKey,
    entry.action,
    entry.entityType,
    entry.entityId,
    entry.details,
    new Date().toISOString(),
  );
}

const LEGACY_MORTUARY_SEED_IDS = new Set(['mor-01', 'mor-02', 'mor-03']);

export function syncMortuaryWarningRow(db: DatabaseSync, mortuaryId: string): void {
  const row = db
    .prepare(
      `SELECT id, registration_id, record_date, reference_number, unit, responsible_staff, detail_json
       FROM mortuary_records
       WHERE id = ?`,
    )
    .get(mortuaryId) as
    | {
        id: string;
        registration_id: string;
        record_date: string;
        reference_number: string;
        unit: string;
        responsible_staff: string;
        detail_json: string;
      }
    | undefined;

  if (!row) {
    db.prepare("DELETE FROM warning_list WHERE source_type = 'mortuary' AND source_id = ?").run(
      mortuaryId,
    );
    return;
  }

  let parsedDetails: Record<string, unknown> = {};
  try {
    const raw = typeof row.detail_json === 'string' && row.detail_json.trim() ? row.detail_json : '{}';
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') parsedDetails = obj as Record<string, unknown>;
  } catch {
    parsedDetails = {};
  }

  if (LEGACY_MORTUARY_SEED_IDS.has(row.id) && Object.keys(parsedDetails).length === 0) {
    db.prepare("DELETE FROM warning_list WHERE source_type = 'mortuary' AND source_id = ?").run(row.id);
    return;
  }

  const missing = getMortuaryMissingFields(parsedDetails, {
    referenceNumber: row.reference_number,
    unit: row.unit,
    responsibleStaff: row.responsible_staff,
  });

  if (missing.length === 0) {
    db.prepare("DELETE FROM warning_list WHERE source_type = 'mortuary' AND source_id = ?").run(row.id);
    return;
  }

  const patientName =
    typeof parsedDetails.patientName === 'string' && parsedDetails.patientName.trim()
      ? parsedDetails.patientName.trim()
      : '';
  const roomLabel =
    typeof parsedDetails.fromRoom === 'string' && parsedDetails.fromRoom.trim()
      ? parsedDetails.fromRoom.trim()
      : row.unit || '-';
  const previewMissing = missing.slice(0, 5).join(', ');
  const suffix = missing.length > 5 ? `, +${missing.length - 5} kolom lainnya` : '';

  db.prepare(
    `INSERT OR REPLACE INTO warning_list
      (id, source_type, source_id, category, title, detail, rule_label, severity, due_date, plate_number, target_menu, updated_at)
     VALUES (?, 'mortuary', ?, ?, ?, ?, ?, 'critical', ?, '', 'mortuary-history', datetime('now'))`,
  ).run(
    `warn-mor-${row.id}`,
    row.id,
    'Pengelolaan Kamar Jenazah (Mortuary)',
    `Form Logbook Mortuary ${row.registration_id}${patientName ? ` (${patientName})` : ''} Belum Lengkap`,
    `${missing.length} kolom belum diisi: ${previewMissing}${suffix} · Ruangan: ${roomLabel}`,
    `Belum Lengkap (${missing.length})`,
    row.record_date || '',
  );
}

export function syncDashboardWarningListTable(
  db: DatabaseSync,
  items: Array<{
    id: string;
    title: string;
    detail: string;
    category: string;
    ruleLabel: string;
    severity: 'warning' | 'critical';
    dueDate?: string;
    plateNumber?: string;
    targetMenu: string;
  }>,
): void {
  const upsert = db.prepare(
    `INSERT OR REPLACE INTO warning_list
      (id, source_type, source_id, category, title, detail, rule_label, severity, due_date, plate_number, target_menu, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
  );
  const activeIds = new Set<string>();
  for (const w of items) {
    activeIds.add(w.id);
    const isMortuary = w.id.startsWith('warn-mor-');
    const sourceType = isMortuary ? 'mortuary' : 'dashboard';
    const sourceId = isMortuary ? w.id.slice('warn-mor-'.length) : w.id;
    upsert.run(
      w.id,
      sourceType,
      sourceId,
      w.category,
      w.title,
      w.detail,
      w.ruleLabel,
      w.severity === 'critical' ? 'critical' : 'warning',
      w.dueDate || '',
      w.plateNumber || '',
      w.targetMenu || 'dashboard',
    );
  }
  const existingRows = db.prepare('SELECT id FROM warning_list').all() as Array<{ id: string }>;
  const del = db.prepare('DELETE FROM warning_list WHERE id = ?');
  for (const row of existingRows) {
    if (!activeIds.has(row.id)) {
      del.run(row.id);
    }
  }
}

function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount > 0) return;

  // 1. Roles (4 Canonical Roles: Super Admin, Admin, User, Viewer)
  const roles: Array<{ id: string; code: ErpRoleCode; name: string; desc: string }> = [
    { id: 'role-super-admin', code: 'SUPER_ADMIN', name: 'Super Admin', desc: 'Akses penuh seluruh sistem, RBAC, pemulihan database, dan konfigurasi' },
    { id: 'role-admin', code: 'ADMIN', name: 'Admin', desc: 'Pengelolaan operasional Divisi General Affairs, verifikasi, dan persetujuan' },
    { id: 'role-user', code: 'USER', name: 'User', desc: 'Input dan pemantauan operasional harian unit GA' },
    { id: 'role-viewer', code: 'VIEWER', name: 'Viewer', desc: 'Akses baca saja (Read-Only) untuk pemantauan dashboard dan modul GA' },
  ];
  const insRole = db.prepare('INSERT INTO roles (id, code, name, description) VALUES (?, ?, ?, ?)');
  for (const r of roles) insRole.run(r.id, r.code, r.name, r.desc);

  // 2. Default Permissions Matrix
  const insPerm = db.prepare(
    `INSERT INTO permissions (id, role_id, module_key, can_view, can_create, can_edit, can_delete, can_approve)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const r of roles) {
    for (const mod of ERP_MODULE_KEYS) {
      const def = getDefaultPermissionForRoleModule(r.code, mod);
      insPerm.run(
        `perm-${r.code}-${mod}`,
        r.id,
        mod,
        def.canView ? 1 : 0,
        def.canCreate ? 1 : 0,
        def.canEdit ? 1 : 0,
        def.canDelete ? 1 : 0,
        def.canApprove ? 1 : 0,
      );
    }
  }

  // 3. Departments
  const departments = [
    { id: 'dept-ga', code: 'GA', name: 'General Affairs', head: 'Kepala Divisi GA' },
    { id: 'dept-sec', code: 'SEC', name: 'Security & Parkir', head: 'Danru A. Pratama' },
    { id: 'dept-hk', code: 'HK', name: 'Housekeeping & Cleaning', head: 'Supv. Rina Kartika' },
    { id: 'dept-flt', code: 'FLT', name: 'Fleet & Driver', head: 'Koord. Dedi Kurniawan' },
    { id: 'dept-lin', code: 'LIN', name: 'Linen & Laundry', head: 'Koord. Hendra Wijaya' },
    { id: 'dept-mor', code: 'MOR', name: 'Mortuary & Jenazah', head: 'PJ B. Santoso' },
    { id: 'dept-med', code: 'MED', name: 'Pelayanan Medis & IGD', head: 'dr. Hendrianto' },
    { id: 'dept-fin', code: 'FIN', name: 'Finance & Kasir', head: 'M. Putri' },
  ];
  const insDept = db.prepare('INSERT INTO departments (id, code, name, head_name) VALUES (?, ?, ?, ?)');
  for (const d of departments) insDept.run(d.id, d.code, d.name, d.head);

  // 4. Locations
  const locations = [
    { id: 'loc-lobby', code: 'L1-LOB', name: 'Lobby Utama & Resepsionis', floor: 'Lantai 1', building: 'Gedung Utama' },
    { id: 'loc-igd', code: 'L1-IGD', name: 'Instalasi Gawat Darurat (IGD)', floor: 'Lantai 1', building: 'Gedung Utama' },
    { id: 'loc-ga', code: 'L2-GA', name: 'Kantor Manajemen & Divisi GA', floor: 'Lantai 2', building: 'Gedung Utama' },
    { id: 'loc-poli', code: 'L3-POL', name: 'Poliklinik Spesialis', floor: 'Lantai 3', building: 'Gedung Utama' },
    { id: 'loc-b1', code: 'B1-PRK', name: 'Area Parkir & Pool Armada B1', floor: 'Basement B1', building: 'Gedung Utama' },
    { id: 'loc-b2-ast', code: 'B2-AST', name: 'Gudang Aset & Linen B2', floor: 'Basement B2', building: 'Gedung Utama' },
    { id: 'loc-b2-mor', code: 'B2-MOR', name: 'Kamar Jenazah (Mortuary)', floor: 'Basement B2', building: 'Gedung Utama' },
  ];
  const insLoc = db.prepare('INSERT INTO locations (id, code, name, floor, building) VALUES (?, ?, ?, ?, ?)');
  for (const l of locations) insLoc.run(l.id, l.code, l.name, l.floor, l.building);

  // 5. Asset Categories
  const assetCats = [
    { id: 'cat-med-sup', code: 'PENUNJANG', name: 'Peralatan Penunjang Medis', desc: 'Kursi roda, brankar, troli logistik' },
    { id: 'cat-sec', code: 'KEAMANAN', name: 'Sistem Keamanan & Parkir', desc: 'NVR CCTV, barrier gate, reader RFID' },
    { id: 'cat-hk', code: 'KEBERSIHAN', name: 'Mesin & Peralatan Housekeeping', desc: 'Scrubber, vacuum, mesin polisher' },
    { id: 'cat-it', code: 'IT-KANTOR', name: 'Perangkat Kantor & IT GA', desc: 'Printer kartu, terminal kasir, server' },
    { id: 'cat-mor', code: 'MORTUARY', name: 'Fasilitas Kamar Jenazah', desc: 'Chiller jenazah, meja pemulasaraan' },
  ];
  const insCat = db.prepare('INSERT INTO asset_categories (id, code, name, description) VALUES (?, ?, ?, ?)');
  for (const c of assetCats) insCat.run(c.id, c.code, c.name, c.desc);

  // 6. Master Items (covering all 14 master data sections)
  const masterItems: Array<[string, string, string, string]> = [
    ['staff', 'STF-01', 'A. Pratama', 'Komandan Regu Security'],
    ['staff', 'STF-02', 'Rina Kartika', 'Supervisor Housekeeping'],
    ['staff', 'STF-03', 'Dedi Kurniawan', 'Koordinator Driver & Fleet'],
    ['staff', 'STF-04', 'T. Maharani', 'PIC Asset & Inventaris GA'],
    ['staff', 'STF-05', 'B. Santoso', 'Petugas Penanggung Jawab Mortuary'],
    ['asset_location', 'AL-01', 'Ruang Kontrol Security Lt. 1', 'Area perangkat NVR & akses kontrol'],
    ['asset_location', 'AL-02', 'Gudang Aset GA Lt. B2', 'Penyimpanan stok & tagging aset baru'],
    ['asset_location', 'AL-03', 'Garasi Armada Pool B1', 'Parkir kendaraan operasional & ambulans'],
    ['parking_type', 'PRK-MOBIL', 'Mobil Umum / Pasien', 'Tarif progresif kendaraan roda 4'],
    ['parking_type', 'PRK-MOTOR', 'Motor Umum', 'Tarif kendaraan roda 2'],
    ['parking_type', 'PRK-VALET', 'Valet Lobby Utama', 'Layanan parkir valet khusus Lobby'],
    ['parking_type', 'PRK-MEMBER', 'Member Karyawan & Dokter', 'Akses langganan kartu member'],
    ['card_type', 'CRD-KRY', 'Kartu Member Karyawan', 'Akses parkir & gerbang staf'],
    ['card_type', 'CRD-DOK', 'Kartu Member Dokter', 'Akses prioritas dokter spesialis'],
    ['card_type', 'CRD-VND', 'Kartu Vendor / Kontraktor', 'Akses sementara vendor terdaftar'],
    ['access_level', 'LVL-ALL', 'Level 1 — Semua Area & Ruang Teknis', 'Akses penuh area operasional'],
    ['access_level', 'LVL-MED', 'Level 2 — Area Klinis & Rawat Inap', 'Akses koridor pelayanan medis'],
    ['access_level', 'LVL-GEN', 'Level 3 — Area Umum & Kantor GA', 'Akses area administrasi standar'],
    ['audit_checklist', 'AUD-PRK', 'Rekonsiliasi transaksi, pendapatan, settlement, kartu, SOP & bukti', 'Standar Parking Audit'],
    ['audit_checklist', 'AUD-REG', 'Kelengkapan registrasi, identitas, nomor kartu, approval, aktivasi/deaktivasi & duplikat', 'Standar Registration Audit'],
    ['audit_checklist', 'AUD-KSR', 'Opening cash, verifikasi transaksi, closing cash, settlement tunai/non-tunai, refund & selisih', 'Standar Cashier Audit'],
    ['inspection_checklist', 'INS-DLY', 'Kebersihan lantai Pagi (Lt.1,2,3,9) & Middle (Lt.B,5-8,10,Outdoor), peralatan CS, kendaraan, tisu & sabun', 'Standar Daily Inspection'],
    ['inspection_checklist', 'INS-WKL', 'Service Hoffmen (M2/M4), pembersihan kulkas, kelengkapan Morgan troli, RFID/Flazz & audit kartu parkir', 'Standar Weekly Inspection'],
    ['sla_category', 'SLA-CLN', 'Sanitasi & Kebersihan Area Kritis', 'Target penyelesaian < 30 menit'],
    ['sla_category', 'SLA-FLT', 'Kesiapan Armada & Transportasi Medis', 'Target respon < 15 menit'],
    ['sla_category', 'SLA-CRD', 'Penerbitan & Aktivasi Kartu Akses/Parkir', 'Target SLA 1 hari kerja'],
    ['service_type', 'SRV-REG', 'Servis Berkala (Oli, Filter, Rem)', 'Perawatan rutin 10.000 km / 6 bulan'],
    ['service_type', 'SRV-AC', 'Servis AC & Kelistrikan Kabin', 'Perawatan sistem pendingin kendaraan'],
    ['service_type', 'SRV-BAN', 'Penggantian Ban & Spooring', 'Keselamatan kaki-kaki kendaraan'],
    ['tax_type', 'TAX-STNK1', 'Pajak Kendaraan Bermotor (PKB Tahunan)', 'Pengesahan STNK 1 tahunan'],
    ['tax_type', 'TAX-STNK5', 'Perpanjangan STNK 5 Tahunan & TNKB', 'Ganti plat dan cetak STNK'],
    ['tax_type', 'TAX-KIR', 'Uji Berkala Kendaraan (KIR)', 'Kelaikan jalan kendaraan operasional/ambulans'],
  ];
  const insMaster = db.prepare(
    `INSERT INTO master_items (id, category_type, code, name, description, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
  );
  masterItems.forEach(([type, code, name, desc], idx) => {
    insMaster.run(`mst-${idx + 1}`, type, code, name, desc);
  });

  // 7. Assets — sengaja dibiarkan kosong (tanpa data dummy Aset Non Medis)

  // 8. Parking Cards
  const parkingCards = [
    ['pkc-01', 'PRK-2026-001', 'dr. Hendrianto, Sp.PD', 'EMP-1021', 'dept-med', 'B 1284 KNG', 'Kartu Member Dokter', '2026-01-10', '2026-01-10', '2027-01-10', 'Active', 'A. Pratama', 'Akses prioritas dokter Lobby & B1'],
    ['pkc-02', 'PRK-2026-002', 'Rina Kartika', 'EMP-2045', 'dept-hk', 'B 4419 TKA', 'Kartu Member Karyawan', '2026-02-01', '2026-02-02', '2027-02-01', 'Active', 'A. Pratama', 'Member karyawan shift operasional'],
    ['pkc-03', 'PRK-2026-003', 'Wahyu Setiawan', 'EMP-2088', 'dept-ga', 'B 3102 SXY', 'Kartu Member Karyawan', '2026-03-14', '2026-03-15', '2027-03-14', 'Lost', 'T. Maharani', 'Dilaporkan hilang di area parkir B1'],
    ['pkc-04', 'PRK-2026-004', 'PT Schneider Service', 'VND-091', 'dept-ga', 'B 9021 UBD', 'Kartu Vendor / Kontraktor', '2026-10-01', '2026-10-01', '2026-12-31', 'Blocked', 'A. Pratama', 'Masa kontrak kalibrasi selesai, diblokir sementara'],
    ['pkc-05', 'PRK-2026-005', 'M. Putri', 'EMP-3011', 'dept-fin', 'B 1775 PQR', 'Kartu Member Karyawan', '2026-11-05', null, '2027-11-05', 'Inactive', 'T. Maharani', 'Menunggu verifikasi STNK sebelum aktivasi'],
  ];
  const insParkingCard = db.prepare(
    `INSERT INTO parking_cards (id, card_number, holder_name, employee_id, department_id, vehicle_plate, card_type, registration_date, activation_date, expiration_date, status, responsible_staff, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const p of parkingCards) insParkingCard.run(...p);

  // 9. Access Cards
  const accessCards = [
    ['acc-01', 'ACC-2026-101', 'A. Pratama', 'EMP-2001', 'dept-sec', 'Level 1 — Semua Area & Ruang Teknis', 'Gedung Utama, NVR & Basement', '2026-01-05', '2026-01-05', '2027-01-05', 'Active', 'T. Maharani', 'Kartu induk komandan regu security'],
    ['acc-02', 'ACC-2026-102', 'B. Santoso', 'EMP-2019', 'dept-mor', 'Level 1 — Semua Area & Ruang Teknis', 'Kamar Jenazah B2 & Lift Barang', '2026-01-12', '2026-01-12', '2027-01-12', 'Active', 'T. Maharani', 'Akses ruang chiller jenazah'],
    ['acc-03', 'ACC-2026-103', 'Hendra Wijaya', 'EMP-2033', 'dept-lin', 'Level 2 — Area Klinis & Rawat Inap', 'Ruang Rawat Inap Lt. 5-9 & Gudang Linen', '2026-04-01', '2026-04-01', '2027-04-01', 'Active', 'A. Pratama', 'Sirkulasi distribusi linen bersih'],
    ['acc-04', 'ACC-2026-104', 'Siti Aminah (Eks Staf)', 'EMP-1954', 'dept-fin', 'Level 3 — Area Umum & Kantor GA', 'Kantor Lt. 2', '2025-05-10', '2025-05-10', '2026-05-10', 'Returned', 'T. Maharani', 'Dikembalikan saat exit clearance HR'],
    ['acc-05', 'ACC-2026-105', 'D. Saputra', 'EMP-2104', 'dept-sec', 'Level 2 — Area Klinis & Rawat Inap', 'Pintu IGD & Farmasi', '2026-09-20', '2026-09-20', '2027-09-20', 'Blocked', 'A. Pratama', 'Diblokir sementara menunggu penggantian kartu rusak'],
  ];
  const insAccessCard = db.prepare(
    `INSERT INTO access_cards (id, card_number, holder_name, employee_id, department_id, access_level, access_location, registration_date, activation_date, expiration_date, status, responsible_staff, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const c of accessCards) insAccessCard.run(...c);

  // 10. Fleet Management — Exactly 8 Vehicles (4 Mobil Operasional, 2 Motor Operasional, 2 Mobil Ambulance)
  const vehicles = [
    ['veh-01', 'VEH-01', 'Mobil Ambulance 01', 'B 1794 SIX', 'Toyota', 'HiAce Commuter Ambulance', 'Ambulans', 2024, 'Dedi Kurniawan', 'dept-flt', 'Dexlite', 42850, 'Available', isoOffsetDays(12), isoOffsetDays(5), 'Asuransi Jasindo All-Risk 2027', 'Peralatan ICU mobile lengkap'],
    ['veh-02', 'VEH-02', 'Mobil Ambulance 02', 'B 1792 SIX', 'Toyota', 'HiAce Premio Ambulance', 'Ambulans', 2025, 'Rizky Hidayat', 'dept-flt', 'Dexlite', 31420, 'In Use', isoOffsetDays(25), isoOffsetDays(18), 'Asuransi Jasindo All-Risk 2027', 'Dalam kesiapan rujukan darurat'],
    ['veh-03', 'VEH-03', 'Mobil Operasional 01', 'B 1362 CJC', 'Toyota', 'Fortuner', 'Mobil Operasional', 2025, 'Andi Wijaya', 'dept-ga', 'Pertamax', 24110, 'Available', isoOffsetDays(45), isoOffsetDays(13), 'Allianz Fleet Comprehensive', 'Operasional Direksi & GA'],
    ['veh-04', 'VEH-04', 'Mobil Operasional 02', 'B 2898 SRA', 'Honda', 'Avanza', 'Mobil Operasional', 2023, 'Suryono', 'dept-ga', 'Pertamax', 58900, 'Maintenance', isoOffsetDays(-3), isoOffsetDays(-2), 'Allianz Fleet Comprehensive', 'Servis berkala 60.000 km'],
    ['veh-05', 'VEH-05', 'Mobil Operasional 03', 'B 7119 IE', 'Toyota', 'Shuttle Hiace', 'Mobil Operasional', 2024, 'Fajar Nugroho', 'dept-flt', 'Pertamax', 47600, 'Available', isoOffsetDays(72), isoOffsetDays(27), 'Asuransi Astra Garda Oto', 'Operasional antar jemput & shuttle Hiace'],
    ['veh-06', 'VEH-06', 'Mobil Operasional 04', 'B 2683 SRB', 'Honda', 'Avanza', 'Mobil Operasional', 2024, 'Eko Prasetyo', 'dept-flt', 'Pertamax', 29340, 'In Use', isoOffsetDays(6), isoOffsetDays(40), 'Asuransi Astra Garda Oto', 'Pengantaran dokumen perizinan Sudinkes'],
    ['veh-07', 'VEH-07', 'Motor Operasional 01', 'B 4368 SPT', 'Honda', 'Vario 160', 'Motor Operasional', 2025, 'Bagas Adi', 'dept-flt', 'Pertamax', 11250, 'Available', isoOffsetDays(55), isoOffsetDays(65), 'TLO Asuransi Motor', 'Kurir dokumen & laboratorium cepat'],
    ['veh-08', 'VEH-08', 'Motor Operasional 02', 'B 4374 SKW', 'Yamaha', 'NMAX 155', 'Motor Operasional', 2024, 'Dimas Pratama', 'dept-sec', 'Pertamax', 15890, 'Available', isoOffsetDays(85), isoOffsetDays(9), 'TLO Asuransi Motor', 'Patroli & kurir operasional GA'],
  ];
  const insVehicle = db.prepare(
    `INSERT INTO vehicles (id, vehicle_code, name, plate_number, brand, model, vehicle_type, year, driver, department_id, fuel_type, current_odometer, status, tax_due_date, service_due_date, insurance, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const v of vehicles) insVehicle.run(...v);

  // 10-12. Vehicle Usage, Vehicle Maintenance & Vehicle Tax sengaja dikosongkan (tanpa data dummy)

  // 13. Parking Transactions (multi-month & daily records for real charts)
  const parkingTxs: Array<[string, string, string, 'Pagi' | 'Siang' | 'Malam', string, string, number, number, number, number, number, number, string, string]> = [
    ['ptx-01', 'PRK-TX-001', '2026-09-25', 'Pagi', 'Budi Santoso', 'Mobil Umum / Pasien', 410, 6150000, 150000, 0, 2200000, 3800000, 'Settled', 'Rekap akhir September'],
    ['ptx-02', 'PRK-TX-002', '2026-10-15', 'Pagi', 'Sari Dewi', 'Mobil Umum / Pasien', 465, 6975000, 175000, 50000, 2400000, 4350000, 'Settled', 'Shift pagi Oktober'],
    ['ptx-03', 'PRK-TX-003', '2026-10-28', 'Siang', 'Rizki Akbar', 'Motor Umum', 540, 2700000, 50000, 0, 1300000, 1350000, 'Settled', 'Shift siang Oktober'],
    ['ptx-04', 'PRK-TX-004', '2026-11-24', 'Pagi', 'Budi Santoso', 'Mobil Umum / Pasien', 432, 6480000, 120000, 30000, 2100000, 4230000, 'Settled', 'Traffic poli pagi ramai'],
    ['ptx-05', 'PRK-TX-005', '2026-11-25', 'Siang', 'Sari Dewi', 'Valet Lobby Utama', 86, 4300000, 0, 0, 900000, 3400000, 'Settled', 'Layanan valet Lobby'],
    ['ptx-06', 'PRK-TX-006', '2026-11-26', 'Malam', 'Rizki Akbar', 'Motor Umum', 390, 1950000, 25000, 0, 850000, 1075000, 'Settled', 'Shift malam IGD & rawat'],
    ['ptx-07', 'PRK-TX-007', '2026-11-27', 'Pagi', 'Budi Santoso', 'Mobil Umum / Pasien', 488, 7320000, 180000, 40000, 2350000, 4750000, 'Settled', 'Rekap operasional harian'],
    ['ptx-08', 'PRK-TX-008', '2026-11-28', 'Siang', 'Sari Dewi', 'Mobil Umum / Pasien', 455, 6825000, 125000, 0, 2100000, 4600000, 'Settled', 'Akhir pekan rawat jalan'],
    ['ptx-09', 'PRK-TX-009', '2026-11-29', 'Pagi', 'Budi Santoso', 'Member Karyawan & Dokter', 210, 3150000, 0, 0, 450000, 2700000, 'Pending', 'Menunggu settlement QRIS malam'],
    ['ptx-10', 'PRK-TX-010', '2026-11-30', 'Pagi', 'Sari Dewi', 'Mobil Umum / Pasien', 378, 5670000, 100000, 20000, 1850000, 3700000, 'Settled', 'Shift pagi hari ini'],
  ];
  const insPtx = db.prepare(
    `INSERT INTO parking_transactions (id, tx_code, tx_date, shift, cashier, parking_type, transaction_count, gross_revenue, discount, refund, net_revenue, cash_payment, non_cash_payment, settlement_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const t of parkingTxs) {
    const net = Math.max(0, t[7] - t[8] - t[9]);
    insPtx.run(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], t[9], net, t[10], t[11], t[12], t[13]);
  }
  syncParkingRevenueLedger(db);

  // 14. Mortuary Records
  const mortuaries = [
    ['mor-01', 'MOR-2611-01', '2026-11-27', '08:40', '', 'IGD', 'Selesai', 'B. Santoso', 'Serah terima keluarga lengkap dengan surat kematian', null, 'Selesai'],
    ['mor-02', 'MOR-2611-02', '2026-11-29', '14:20', '', 'ICU', 'Siap Serah Terima', 'B. Santoso', 'Menunggu jadwal keberangkatan mobil jenazah keluarga', null, 'Belum Selesai'],
    ['mor-03', 'MOR-2611-03', '2026-11-30', '06:15', '', 'IPD LANTAI 7', 'Dalam Penanganan', 'B. Santoso', 'Chiller slot 2 aktif suhu 3.0°C', null, 'Belum Selesai'],
  ];
  const insMor = db.prepare(
    `INSERT INTO mortuary_records (id, registration_id, record_date, record_time, reference_number, unit, status, responsible_staff, notes, attachment_id, completion_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const m of mortuaries) insMor.run(...m);

  // 15. Audits (Parking, Registration, Cashier) + Checklists + Findings
  const audits = [
    ['aud-01', 'AUD-PRK-01', 'Parking Audit', '2026-11-28', 'Auditor Mutu GA', 'Pos Parkir B1 & Gate Keluar', 'Pagi', 'Validasi ulang tiket free parkir dokter', 'A. Pratama', '2026-12-03', 'Closed', '2026-11-29', 'BA-PRK-2811.pdf'],
    ['aud-02', 'AUD-REG-01', 'Registration Audit', '2026-11-29', 'Auditor Mutu GA', 'Loket Registrasi Kartu GA Lt. 2', 'Siang', 'Hapus duplikasi ID member lama di sistem', 'T. Maharani', '2026-12-05', 'In Progress', null, 'LOG-REG-2911'],
    ['aud-03', 'AUD-KSR-01', 'Cashier Audit', '2026-11-24', 'Tim Audit Internal', 'Pos Kasir Parkir Lobby & B1', 'Malam', 'Rekonsiliasi selisih QRIS Rp 45.000', 'Budi Santoso', '2026-11-27', 'Overdue', null, 'SLIP-KSR-2411'],
    ['aud-04', 'AUD-PRK-02', 'Parking Audit', '2026-11-30', 'Auditor Mutu GA', 'Gate Masuk Barat & Valet', 'Pagi', 'Penyesuaian checklist mingguan kartu akses', 'A. Pratama', '2026-12-07', 'Open', null, ''],
  ];
  const insAudit = db.prepare(
    `INSERT INTO audits (id, audit_code, audit_type, audit_date, auditor, location, shift, corrective_action, pic, due_date, status, closing_date, evidence_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const a of audits) insAudit.run(...a);

  const checklistTemplates: Record<string, string[]> = {
    'Parking Audit': [
      'Rekonsiliasi transaksi sistem gate',
      'Rekonsiliasi pendapatan kotor & bersih',
      'Rekonsiliasi settlement harian',
      'Verifikasi kartu member & free parkir',
      'Kepatuhan SOP petugas pos parkir',
      'Kelengkapan laporan shift',
      'Verifikasi bukti lampiran / struk',
    ],
    'Registration Audit': [
      'Kelengkapan formulir registrasi',
      'Verifikasi identitas pemohon (KTP/ID Pegawai)',
      'Verifikasi nomor seri kartu fisik',
      'Verifikasi persetujuan atasan / GA',
      'Verifikasi tanggal aktivasi sistem',
      'Verifikasi deaktivasi kartu resign/keluar',
      'Pemeriksaan duplikasi kepemilikan kartu',
      'Verifikasi arsip dokumen pendukung',
    ],
    'Cashier Audit': [
      'Pengecekan modal awal (Opening Cash)',
      'Verifikasi seluruh transaksi shift',
      'Penghitungan kas akhir (Closing Cash)',
      'Rekonsiliasi setoran tunai (Cash Settlement)',
      'Rekonsiliasi non-tunai (QRIS / EDC / Flazz)',
      'Verifikasi dokumen refund & pembatalan',
      'Laporan selisih kas (Variance Report)',
      'Penandatanganan berita acara laporan shift',
    ],
  };

  const insAcl = db.prepare('INSERT INTO audit_checklists (id, audit_id, item_text, checked, remarks) VALUES (?, ?, ?, ?, ?)');
  for (const a of audits) {
    const list = checklistTemplates[String(a[2])] ?? [];
    list.forEach((item: string, idx: number) => {
      const checked = a[10] === 'Closed' ? 1 : idx < 4 ? 1 : 0;
      insAcl.run(`acl-${String(a[0])}-${idx + 1}`, String(a[0]), item, checked, checked ? 'Sesuai standar' : '');
    });
  }

  const insFinding = db.prepare(
    `INSERT INTO audit_findings (id, audit_id, finding_text, severity, status, corrective_action, pic, due_date, closed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insFinding.run('fnd-01', 'aud-01', '2 bukti free parkir tamu belum mencantumkan tanda tangan PIC unit', 'Rendah', 'Closed', 'Melengkapi paraf unit pengundang pada log free parkir', 'A. Pratama', '2026-11-29', '2026-11-29');
  insFinding.run('fnd-02', 'aud-02', 'Ditemukan 1 nomor pegawai terdaftar pada 2 kartu parkir aktif', 'Tinggi', 'In Progress', 'Non-aktifkan kartu lama dan update register member', 'T. Maharani', '2026-12-04', null);
  insFinding.run('fnd-03', 'aud-03', 'Selisih pencatatan non-tunai QRIS shift malam tanggal 24 Nov', 'Sedang', 'Open', 'Cocokkan mutasi rekening QRIS dengan struk EDC', 'Budi Santoso', '2026-11-27', null);

  // 16. SLA Records
  const slas = [
    ['sla-01', 'SLA-2611-01', 'Sanitasi & Kebersihan Area Kritis', 'dept-hk', '2026-11-25', '2026-11-26', '2026-11-26', 'Rina Kartika', 'Tercapai', 'Pembersihan IGD & ICU sesuai target'],
    ['sla-02', 'SLA-2611-02', 'Kesiapan Armada & Transportasi Medis', 'dept-flt', '2026-11-26', '2026-11-26', '2026-11-26', 'Dedi Kurniawan', 'Tercapai', 'Ambulans siap dalam 8 menit'],
    ['sla-03', 'SLA-2611-03', 'Penerbitan & Aktivasi Kartu Akses/Parkir', 'dept-ga', '2026-11-22', '2026-11-24', '2026-11-26', 'T. Maharani', 'Terlewat', 'Tertunda verifikasi STNK dari user'],
    ['sla-04', 'SLA-2611-04', 'Perawatan Peralatan Housekeeping', 'dept-hk', '2026-11-28', isoOffsetDays(3), null, 'Rina Kartika', 'Menunggu', 'Menunggu pengiriman baterai scrubber'],
  ];
  const insSla = db.prepare(
    `INSERT INTO sla_records (id, sla_code, category, department_id, request_date, target_date, actual_date, responsible_person, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const s of slas) insSla.run(...s);

  // 17. Inspections (Daily & Weekly)
  const dailyChecklist = JSON.stringify([
    { item: 'Kebersihan lantai Pagi (Lt. 1, 2, 3, 9) & Middle (Lt. B, 5-8, 10, Outdoor)', passed: true },
    { item: 'Kebersihan peralatan Cleaning Service & stok tisu/hand soap', passed: true },
    { item: 'Ceklis kendaraan operasional (6 mobil + 2 motor + ambulans)', passed: true },
    { item: 'Retur + hutang linen & pencucian gorden sesuai jadwal', passed: false, note: '2 set gorden ruang 604 dijadwalkan ulang sore' },
  ]);
  const weeklyChecklist = JSON.stringify([
    { item: 'Service Hoffmen (Minggu ke-2 & ke-4) & pembersihan kulkas', passed: true },
    { item: 'Kelengkapan isi Morgan troli & peralatan sanitasi', passed: true },
    { item: 'Cek bukti free parkir & audit kartu ke buku registrasi', passed: true },
    { item: 'Realisasi saldo RFID + Flazz (2x seminggu) & cuci armada', passed: true },
  ]);
  const insInsp = db.prepare(
    `INSERT INTO inspections (id, inspection_code, inspection_type, inspection_date, inspector, location, checklist_json, findings, evidence_ref, corrective_action, pic, due_date, status, score)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insInsp.run('ins-01', 'INS-DLY-261130', 'Daily', '2026-11-30', 'Rina Kartika', 'Gedung Utama Lt. 1, 2, 3, 9 & Pool Armada', dailyChecklist, '2 set gorden ruang 604 menunggu giliran cuci sore', 'FOTO-INS-3011.jpg', 'Jadwalkan pencucian gorden batch pukul 15.00 WIB', 'Hendra Wijaya', isoOffsetDays(1), 'In Progress', 75);
  insInsp.run('ins-02', 'INS-WKL-261128', 'Weekly', '2026-11-28', 'Auditor Mutu GA', 'Pos Parkir B1, Morgan Troli & Pool Driver', weeklyChecklist, 'Seluruh parameter inspeksi mingguan terpenuhi', 'BA-WKL-2811.pdf', 'Pertahankan kepatuhan jadwal', 'Dedi Kurniawan', isoOffsetDays(7), 'Closed', 100);

  // 18. Settings & Initial Activity Logs
  const settings: Array<[string, string]> = [
    ['companyName', 'Mayapada Hospital Kuningan — GA Operations'],
    ['divisionName', 'Divisi General Affairs (GA)'],
    ['hospitalAddress', 'Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta'],
    ['city', 'Daerah Khusus Ibukota Jakarta'],
    ['approvalTitle', 'Kepala Divisi General Affairs'],
    ['approverName', 'Manajemen Divisi GA'],
  ];
  const insSet = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of settings) insSet.run(k, v);

  const initLogs: Array<[string, string, string, string, string, string, string, string]> = [
    ['system', 'Sistem GA', 'SUPER_ADMIN', 'parking-revenue', 'INPUT', 'parking_transaction', 'PRK-TX-010', 'Pencatatan pendapatan parkir shift pagi Rp 5.550.000'],
    ['system', 'Dedi Kurniawan', 'ADMIN', 'fleet', 'TRIP', 'vehicle_usage', 'USG-2611-04', 'Keberangkatan Ambulans Rujukan VEH-02 ke RS Harapan Kita'],
    ['system', 'T. Maharani', 'ADMIN', 'assets', 'TRANSFER', 'asset', 'AST-GA-005', 'Mutasi 10 kursi roda ke Instalasi Gawat Darurat (IGD)'],
    ['system', 'A. Pratama', 'USER', 'parking-cards', 'REGISTER', 'parking_card', 'PRK-2026-005', 'Registrasi kartu member karyawan baru menunggu aktivasi'],
    ['system', 'Auditor Mutu GA', 'ADMIN', 'audits', 'AUDIT', 'audit', 'AUD-PRK-01', 'Penutupan Parking Audit B1 dengan status Closed'],
  ];
  for (const l of initLogs) {
    logActivity(db, {
      userId: l[0],
      userName: l[1],
      userRole: l[2],
      moduleKey: l[3],
      action: l[4],
      entityType: l[5],
      entityId: l[6],
      details: l[7],
    });
  }
}

function ensureDivisionOpsAndAddress(db: DatabaseSync): void {
  // Keep address & branding aligned with GA Operations specification
  const currentAddr = db
    .prepare("SELECT value FROM app_settings WHERE key = 'hospitalAddress'")
    .get() as { value: string } | undefined;
  if (!currentAddr || currentAddr.value.includes('Kav. C-17')) {
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('hospitalAddress', 'Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    ).run();
  }

  const currentComp = db
    .prepare("SELECT value FROM app_settings WHERE key = 'companyName'")
    .get() as { value: string } | undefined;
  if (!currentComp || currentComp.value.includes('GA Operations Center')) {
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('companyName', 'Mayapada Hospital Kuningan — GA Operations', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    ).run();
  }

  // Ensure users table has division_scope & sub_division_scope columns on legacy DBs
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'division_scope')) {
    db.exec(`ALTER TABLE users ADD COLUMN division_scope TEXT NOT NULL DEFAULT 'Semua Bagian';`);
  }
  if (!userCols.some((c) => c.name === 'sub_division_scope')) {
    db.exec(`ALTER TABLE users ADD COLUMN sub_division_scope TEXT NOT NULL DEFAULT 'Seluruh Sub-Bagian';`);
  }

  // Enforce 4 canonical roles: SUPER_ADMIN, ADMIN, USER, VIEWER
  const canonicalRoles: Array<{ id: string; code: ErpRoleCode; name: string; desc: string }> = [
    {
      id: 'role-super-admin',
      code: 'SUPER_ADMIN',
      name: 'Super Admin',
      desc: 'Akses penuh lihat, input, edit, hapus, dan approval seluruh modul, bagian, dan sub-bagian',
    },
    {
      id: 'role-admin',
      code: 'ADMIN',
      name: 'Admin',
      desc: 'Akses lihat, input, edit, hapus, dan approval data sesuai matriks akses & bagiannya',
    },
    {
      id: 'role-user',
      code: 'USER',
      name: 'User',
      desc: 'Akses lihat, input, dan edit terbatas sesuai matriks akses & sub-bagiannya',
    },
    {
      id: 'role-viewer',
      code: 'VIEWER',
      name: 'Viewer',
      desc: 'Akses baca saja (Read-Only) untuk pemantauan dashboard dan modul GA tanpa ubah data',
    },
  ];
  const upsertRole = db.prepare(
    `INSERT INTO roles (id, code, name, description) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET code = excluded.code, name = excluded.name, description = excluded.description`,
  );
  for (const r of canonicalRoles) {
    // Avoid UNIQUE(code) conflict if legacy role IDs hold the same code
    db.prepare(`DELETE FROM roles WHERE code = ? AND id != ?`).run(r.code, r.id);
    upsertRole.run(r.id, r.code, r.name, r.desc);
  }

  // Reassign any users on legacy roles to the 4 canonical roles before cleanup
  db.prepare(`UPDATE users SET role_id = 'role-admin' WHERE role_id IN ('role-admin-ga', 'role-supervisor')`).run();
  db.prepare(`UPDATE users SET role_id = 'role-user' WHERE role_id IN ('role-auditor', 'role-staff')`).run();
  db.prepare(`DELETE FROM roles WHERE id NOT IN ('role-super-admin', 'role-admin', 'role-user', 'role-viewer')`).run();

  // Ensure RBAC permissions exist for all 4 roles & all granular matrix modules
  const rbacV2Aligned = db
    .prepare("SELECT value FROM app_settings WHERE key = 'rbac_4role_matrix_v2'")
    .get() as { value: string } | undefined;

  const insPerm = db.prepare(
    `INSERT OR IGNORE INTO permissions (id, role_id, module_key, can_view, can_create, can_edit, can_delete, can_approve)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const upsertPerm = db.prepare(
    `INSERT INTO permissions (id, role_id, module_key, can_view, can_create, can_edit, can_delete, can_approve, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(role_id, module_key) DO UPDATE SET
       can_view = excluded.can_view,
       can_create = excluded.can_create,
       can_edit = excluded.can_edit,
       can_delete = excluded.can_delete,
       can_approve = excluded.can_approve,
       updated_at = datetime('now')`,
  );

  for (const r of canonicalRoles) {
    for (const mod of ERP_MODULE_KEYS) {
      const def = getDefaultPermissionForRoleModule(r.code, mod);
      if (!rbacV2Aligned && (r.code === 'VIEWER' || r.code === 'SUPER_ADMIN')) {
        upsertPerm.run(
          `perm-${r.code}-${mod}`,
          r.id,
          mod,
          def.canView ? 1 : 0,
          def.canCreate ? 1 : 0,
          def.canEdit ? 1 : 0,
          def.canDelete ? 1 : 0,
          def.canApprove ? 1 : 0,
        );
      } else {
        insPerm.run(
          `perm-${r.code}-${mod}`,
          r.id,
          mod,
          def.canView ? 1 : 0,
          def.canCreate ? 1 : 0,
          def.canEdit ? 1 : 0,
          def.canDelete ? 1 : 0,
          def.canApprove ? 1 : 0,
        );
      }
    }
  }
  if (!rbacV2Aligned) {
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('rbac_4role_matrix_v2', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Align Security sub-module labels: Patroli, Visitor, Laporan CCTV Non Terintegrasi
  db.prepare(`UPDATE ga_division_ops SET sub_module = 'Patroli' WHERE division = 'security' AND sub_module = 'Patroli & Tracker'`).run();
  db.prepare(`UPDATE ga_division_ops SET sub_module = 'Visitor' WHERE division = 'security' AND sub_module = 'Visitor & ID Badge'`).run();
  db.prepare(`UPDATE ga_division_ops SET sub_module = 'Laporan CCTV Non Terintegrasi' WHERE division = 'security' AND sub_module = 'Monitoring & Rusak CCTV'`).run();

  // Seed Mortuary APD Checklists if empty
  const apdCount = (db.prepare('SELECT COUNT(*) AS c FROM mortuary_apd_checklists').get() as { c: number }).c;
  if (apdCount === 0) {
    const apdItems1 = JSON.stringify([
      { item: 'Masker N95 / Masker Bedah 3-Ply', checked: true },
      { item: 'Face Shield / Kacamata Goggle Pelindung', checked: true },
      { item: 'Apron / Gaun Pelindung Kedap Air (Hazmat)', checked: true },
      { item: 'Sarung Tangan Ganda (Double Gloves Nitrile)', checked: true },
      { item: 'Sepatu Boot Karet / Shoe Cover Anti-Slip', checked: true },
      { item: 'Penutup Kepala (Hair Cap / Nurse Cap)', checked: true },
      { item: 'Cairan Disinfektan & Hand Sanitizer Medis', checked: true },
      { item: 'Kantong Jenazah & Plastik Limbah Infeksius Kuning', checked: true },
    ]);
    const apdItems2 = JSON.stringify([
      { item: 'Masker N95 / Masker Bedah 3-Ply', checked: true },
      { item: 'Face Shield / Kacamata Goggle Pelindung', checked: true },
      { item: 'Apron / Gaun Pelindung Kedap Air (Hazmat)', checked: true },
      { item: 'Sarung Tangan Ganda (Double Gloves Nitrile)', checked: true },
      { item: 'Sepatu Boot Karet / Shoe Cover Anti-Slip', checked: true },
      { item: 'Penutup Kepala (Hair Cap / Nurse Cap)', checked: true },
      { item: 'Cairan Disinfektan & Hand Sanitizer Medis', checked: false, note: 'Stok botol spray menipis, diajukan isi ulang ke Farmasi/GA' },
      { item: 'Kantong Jenazah & Plastik Limbah Infeksius Kuning', checked: true },
    ]);
    const insApd = db.prepare(
      `INSERT INTO mortuary_apd_checklists (id, checklist_code, check_date, shift, inspector, officer_name, items_json, score, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insApd.run('apd-01', 'APD-MOR-2611-01', '2026-11-29', 'Pagi', 'B. Santoso', 'Petugas Kamar Jenazah Shift Pagi', apdItems1, 100, 'Lengkap', 'Seluruh APD standar pemulasaraan jenazah tersedia & layak pakai');
    insApd.run('apd-02', 'APD-MOR-2611-02', '2026-11-30', 'Siang', 'Rina Kartika', 'B. Santoso', apdItems2, 88, 'Perlu Penggantian', 'Refill cairan disinfektan ruang ganti APD sedang diproses');
  }

  // Seed Division Ops if empty
  const divCount = (db.prepare('SELECT COUNT(*) AS c FROM ga_division_ops').get() as { c: number }).c;
  if (divCount === 0) {
    const insDiv = db.prepare(
      `INSERT INTO ga_division_ops (id, record_code, division, sub_module, record_date, shift, area, title, pic, metric_value, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const seedDiv: Array<[string, string, string, string, string, string, string, string, string, string, string, string]> = [
      ['div-01', 'SEC-PTR-01', 'security', 'Patroli', '2026-12-01', 'Pagi', 'Pos 01 - Main Lobby & IGD', 'Patroli Pos Utama & Pemeriksaan Akses IGD', 'Danru A. Pratama', '12 / 12 Pos Aman', 'Normal', 'Seluruh titik kontrol terpenuhi sesuai jadwal'],
      ['div-02', 'SEC-PTR-02', 'security', 'Patroli', '2026-12-01', 'Pagi', 'Pos 04 - Parkir Basement B2', 'Lampu Penerangan Jalur B2 Redup', 'Anggota Agus S.', '1 Temuan Ringan', 'Perlu Tindak Lanjut', 'Sudah dibuatkan permintaan perbaikan lampu'],
      ['div-03', 'SEC-VIS-01', 'security', 'Visitor', '2026-12-01', 'Pagi', 'Resepsionis Lobby Utama', 'Registrasi Tamu Vendor Kalibrasi & ID Badge', 'Petugas R. Hakim', '18 Tamu Aktif', 'Normal', 'Seluruh tamu menukarkan identitas resmi'],
      ['div-04', 'SEC-CCTV-01', 'security', 'Laporan CCTV Non Terintegrasi', '2026-12-01', 'Pagi', 'Ruang Kontrol CCTV Lt. 1', 'Kamera CAM-B2-09 Basement Barat Belum Terintegrasi NVR', 'Danru A. Pratama', '127 / 128 Online', 'Urgent', 'Kamera area sudut B2 dilaporkan manual karena belum terintegrasi NVR utama'],
      ['div-05', 'CS-SWP-01', 'cleaning', 'Kebersihan & Sweeping', '2026-12-01', 'Pagi', 'Koridor Rawat Jalan & Poliklinik Lt. 2', 'Sweeping Area High-Touch & Disinfeksi Pegangan Tangga', 'Supv. Rina Kartika', '100% Area Selesai', 'Selesai', 'Terverifikasi checklist pagi'],
      ['div-06', 'LIN-STK-01', 'linen', 'Stok Linen & Wash', '2026-12-01', 'Pagi', 'Laundry & Ruang Linen Bersih Lt. B1', 'Distribusi Sprei & Sarung Bantal Ruang Rawat Inap', 'Koord. Hendra Wijaya', '420 Set Bersih', 'Normal', 'Stok cadangan ruang OK mencukupi'],
      ['div-07', 'LIN-DMG-01', 'linen', 'Kerusakan Kain', '2026-11-30', 'Siang', 'Unit Laundry B1', 'Laporan Linen Aphkir (Noda Darah Permanen 6 Lembar)', 'Koord. Hendra Wijaya', '6 Lembar Aphkir', 'Perlu Tindak Lanjut', 'Diajukan penggantian stok batch Desember'],
      ['div-08', 'LIN-STR-01', 'linen', 'Audit Storage Linen', '2026-11-29', 'Pagi', 'Storage Linen Steril Lt. 3', 'Audit Suhu (21°C) & Kelembaban (52%) Storage Linen', 'Auditor Mutu GA', '21°C / 52% RH', 'Selesai', 'Sesuai standar penyimpanan higienis RS'],
      ['div-09', 'DRV-AMB-01', 'driver', 'SLA Ambulance', '2026-12-01', 'Pagi', 'IGD & Rujukan Jakarta Selatan', 'Dispatch Ambulans VEH-01 Respon Darurat', 'Dedi Kurniawan', 'Respon 4 Menit', 'Selesai', 'SLA target < 5 menit tercapai'],
      ['div-10', 'HYG-B3-01', 'hygiene', 'Limbah B3 & Medis', '2026-12-01', 'Pagi', 'TPS Limbah B3 Mayapada Kuningan', 'Penimbangan & Manifest Limbah Infeksius + Benda Tajam', 'PJ Hygiene N. Sari', '148 Kg Terangkut', 'Selesai', 'Manifest transporter resmi PT Jasa Medivest tercatat'],
      ['div-11', 'HYG-PST-01', 'hygiene', 'Pest Control & Uji Lab', '2026-11-28', 'Siang', 'Dapur Gizi, Taman & Saluran Air', 'Treatment Pest Control & Uji Swab Kebersihan Udara', 'PJ Hygiene N. Sari', 'Negatif Hama / Lolos Lab', 'Selesai', 'Hasil uji lab kualitas udara memenuhi baku mutu'],
      ['div-12', 'HYG-AUD-01', 'hygiene', 'Audit Hygiene RS', '2026-12-01', 'Pagi', 'Instalasi Gizi & Reservoir Air Bersih', 'Pemeriksaan Klorin Sisa Air Bersih & Sanitasi Dapur', 'PJ Hygiene N. Sari', 'Skor 96 / 100', 'Normal', 'Tidak ditemukan pelanggaran standar hygiene'],
    ];
    for (const s of seedDiv) insDiv.run(...s);
  }

  // Seed Perizinan (Licenses) if empty
  const licCount = (db.prepare('SELECT COUNT(*) AS c FROM ga_licenses').get() as { c: number }).c;
  if (licCount === 0) {
    const insLic = db.prepare(
      `INSERT INTO ga_licenses (id, license_code, license_name, issuer, category, issue_date, expiry_date, pic, renewal_status, sla_days, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const seedLic: Array<[string, string, string, string, string, string, string, string, string, number, string]> = [
      ['lic-01', 'IZN-K3-001', 'Izin Operasional Genset & K3 Listrik', 'Disnakertrans DKI Jakarta', 'K3 & Utilitas', '2024-12-15', isoOffsetDays(15), 'R. Fauzi (Perizinan)', 'Proses Perpanjangan', 21, 'Pemeriksaan berkala Riksa Uji selesai, menunggu penerbitan SK'],
      ['lic-02', 'IZN-B3-002', 'Izin Penyimpanan Sementara Limbah B3 (TPS)', 'Dinas Lingkungan Hidup DKI', 'Lingkungan & B3', '2024-01-20', isoOffsetDays(52), 'PJ Hygiene N. Sari', 'Menunggu Verifikasi', 30, 'Alarm H-60 aktif, berkas manifest 6 bulan sudah diunggah'],
      ['lic-03', 'IZN-DMK-003', 'Sertifikat Keselamatan Kebakaran (SKK) Damkar', 'Dinas Penanggulangan Kebakaran DKI', 'Proteksi Kebakaran', '2025-03-10', isoOffsetDays(84), 'Danru A. Pratama', 'Aktif', 30, 'Alarm pengingat H-90, jadwal simulasi hydrant bulan depan'],
      ['lic-04', 'IZN-SLF-004', 'Sertifikat Laik Fungsi (SLF) Gedung Utama', 'DPMPTSP Provinsi DKI Jakarta', 'Operasional Gedung', '2024-11-10', isoOffsetDays(710), 'R. Fauzi (Perizinan)', 'Aktif', 45, 'Berlaku penuh dan tersimpan di arsip legal GA'],
    ];
    for (const l of seedLic) insLic.run(...l);
  }

  // Budget & Anggaran GA — sengaja dibiarkan kosong (tanpa data dummy Budget Monitoring)
  // Rapor Kendaraan, Perawatan Kendaraan, & Perizinan Kendaraan — kosongkan data dummy bawaan (one-time migration)
  const raporDummyCleared = db
    .prepare("SELECT value FROM app_settings WHERE key = 'clear_rapor_fleet_dummy_v1'")
    .get() as { value: string } | undefined;
  if (!raporDummyCleared) {
    db.prepare(`DELETE FROM vehicle_maintenance WHERE id IN ('mnt-01','mnt-02','mnt-03','mnt-04','mnt-05')`).run();
    db.prepare(`DELETE FROM vehicle_tax WHERE id IN ('tax-01','tax-02','tax-03','tax-04','tax-05','tax-06','tax-07','tax-kir-05')`).run();
    db.prepare(`DELETE FROM vehicle_usage WHERE id IN ('usg-01','usg-02','usg-03','usg-04','usg-05')`).run();
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('clear_rapor_fleet_dummy_v1', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Ensure facility_tours has due_date, photo & signature columns and operational_checklists has items_json on legacy DBs
  const ftCols = db.prepare('PRAGMA table_info(facility_tours)').all() as Array<{ name: string }>;
  if (!ftCols.some((c) => c.name === 'due_date')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN due_date TEXT NOT NULL DEFAULT '';`);
  }
  if (!ftCols.some((c) => c.name === 'photo_attachment_id')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN photo_attachment_id TEXT;`);
  }
  if (!ftCols.some((c) => c.name === 'photo_name')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN photo_name TEXT NOT NULL DEFAULT '';`);
  }
  if (!ftCols.some((c) => c.name === 'photo_attachments_json')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN photo_attachments_json TEXT NOT NULL DEFAULT '[]';`);
  }
  if (!ftCols.some((c) => c.name === 'signature_data')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN signature_data TEXT NOT NULL DEFAULT '';`);
  }
  if (!ftCols.some((c) => c.name === 'responsible_unit')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN responsible_unit TEXT NOT NULL DEFAULT '';`);
  }
  if (!ftCols.some((c) => c.name === 'completed_at')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN completed_at TEXT;`);
  }
  if (!ftCols.some((c) => c.name === 'completed_by')) {
    db.exec(`ALTER TABLE facility_tours ADD COLUMN completed_by TEXT NOT NULL DEFAULT '';`);
  }
  db.exec(
    `UPDATE facility_tours SET responsible_unit = division_scope WHERE TRIM(COALESCE(responsible_unit, '')) = '';
     UPDATE facility_tours SET completed_at = updated_at WHERE status = 'Selesai' AND completed_at IS NULL;`,
  );

  const ocCols = db.prepare('PRAGMA table_info(operational_checklists)').all() as Array<{ name: string }>;
  if (!ocCols.some((c) => c.name === 'items_json')) {
    db.exec(`ALTER TABLE operational_checklists ADD COLUMN items_json TEXT NOT NULL DEFAULT '[]';`);
  }

  const vhygCols = db.prepare('PRAGMA table_info(vehicle_hygiene_logs)').all() as Array<{ name: string }>;
  if (!vhygCols.some((c) => c.name === 'driver_paraf')) {
    db.exec(`ALTER TABLE vehicle_hygiene_logs ADD COLUMN driver_paraf TEXT NOT NULL DEFAULT '';`);
  }
  if (!vhygCols.some((c) => c.name === 'staff_ga_name')) {
    db.exec(`ALTER TABLE vehicle_hygiene_logs ADD COLUMN staff_ga_name TEXT NOT NULL DEFAULT '';`);
  }
  if (!vhygCols.some((c) => c.name === 'staff_ga_signature_data')) {
    db.exec(`ALTER TABLE vehicle_hygiene_logs ADD COLUMN staff_ga_signature_data TEXT NOT NULL DEFAULT '';`);
  }
  if (!vhygCols.some((c) => c.name === 'notes')) {
    db.exec(`ALTER TABLE vehicle_hygiene_logs ADD COLUMN notes TEXT NOT NULL DEFAULT '';`);
  }

  const mortCols = db.prepare('PRAGMA table_info(mortuary_records)').all() as Array<{ name: string }>;
  if (!mortCols.some((c) => c.name === 'detail_json')) {
    db.exec(`ALTER TABLE mortuary_records ADD COLUMN detail_json TEXT NOT NULL DEFAULT '{}';`);
  }
  db.exec(`UPDATE mortuary_records SET reference_number = '' WHERE id IN ('mor-01', 'mor-02', 'mor-03') AND reference_number LIKE 'REF-%';`);
  db.exec(`UPDATE mortuary_records SET unit = 'IGD' WHERE id = 'mor-01' AND unit = 'IGD / Ruang Transit';`);
  db.exec(`UPDATE mortuary_records SET unit = 'ICU' WHERE id = 'mor-02' AND unit = 'ICU Lantai 4';`);
  db.exec(`UPDATE mortuary_records SET unit = 'IPD LANTAI 7' WHERE id = 'mor-03' AND unit = 'Rawat Inap Lt. 7';`);

  const fopsCols = db.prepare('PRAGMA table_info(fleet_operational_logs)').all() as Array<{ name: string }>;
  if (!fopsCols.some((c) => c.name === 'staff_ga_signature_data')) {
    db.exec(`ALTER TABLE fleet_operational_logs ADD COLUMN staff_ga_signature_data TEXT NOT NULL DEFAULT '';`);
  }
  if (!fopsCols.some((c) => c.name === 'photo_attachments_json')) {
    db.exec(`ALTER TABLE fleet_operational_logs ADD COLUMN photo_attachments_json TEXT NOT NULL DEFAULT '[]';`);
  }

  // Seed Facility Tour Monitoring if empty
  const tourCount = (db.prepare('SELECT COUNT(*) AS c FROM facility_tours').get() as { c: number }).c;
  if (tourCount === 0) {
    const insTour = db.prepare(
      `INSERT INTO facility_tours (id, tour_code, tour_date, due_date, area, division_scope, sub_division_scope, finding_title, pic, priority, follow_up_action, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const tours: Array<[string, string, string, string, string, string, string, string, string, string, string, string]> = [
      ['ft-01', 'FT-2612-01', '2026-12-03', '2026-12-06', 'Basement B2 · Jalur Parkir Barat', 'Security', 'Laporan CCTV Non Terintegrasi', 'Kamera CAM-B2-09 sudut Barat belum terhubung ke server NVR utama', 'Danru A. Pratama', 'Tinggi', 'Tarik kabel LAN PoE & re-pairing ke NVR Channel 48', 'Dalam Proses'],
      ['ft-02', 'FT-2612-02', '2026-12-03', '2026-12-07', 'Toilet Poliklinik Lantai 3', 'Cleaning Service', 'Kebersihan & Sweeping', 'Dispenser sabun otomatis bilik 2 melemah & butuh penggantian baterai', 'Supv. Rina Kartika', 'Sedang', 'Penggantian unit dispenser cadangan gudang GA', 'Temuan Baru'],
      ['ft-03', 'FT-2612-03', '2026-12-02', '2026-12-08', 'TPS Limbah B3 Sisi Selatan', 'Hygiene', 'Limbah B3 & Medis', 'Label rambu keselamatan B3 memudar pada pintu penyimpanan infeksius', 'PJ Hygiene N. Sari', 'Sedang', 'Cetak & pasang stiker K3 B3 reflektif baru', 'Dalam Proses'],
      ['ft-04', 'FT-2612-04', '2026-12-02', '2026-12-05', 'Ruang Transit Kamar Jenazah B2', 'Pengelolaan Kamar Jenazah (Mortuary)', 'Checklist APD', 'Stok botol disinfektan ruang ganti APD menipis', 'B. Santoso', 'Tinggi', 'Pengisian ulang botol spray & stok gudang farmasi', 'Temuan Baru'],
      ['ft-05', 'FT-2612-05', '2026-12-01', '2026-12-03', 'Pool Armada Ambulance B1', 'Driver & Transport', 'Pajak & KIR Kendaraan', 'Verifikasi kelengkapan APAR mini & kotak P3K Ambulans VEH-01', 'Dedi Kurniawan', 'Rendah', 'Unit cadangan terpasang dan tersegel tanggal 01 Des', 'Selesai'],
    ];
    for (const t of tours) insTour.run(...t);
  }
  db.exec(`UPDATE facility_tours SET due_date = date(tour_date, '+3 days') WHERE due_date IS NULL OR TRIM(due_date) = '';`);

  // Ensure default Dashboard access rules exist in app_settings
  db.prepare(
    `INSERT OR IGNORE INTO app_settings (key, value, updated_at)
     VALUES ('dashboardAccessRules', ?, datetime('now'))`,
  ).run(JSON.stringify(getDefaultDashboardAccessRules()));

  // Sync exact 8 fleet units (4 Mobil Operasional, 2 Motor Operasional, 2 Mobil Ambulance) for existing DBs
  const fleetPlatesMigrated = db
    .prepare("SELECT value FROM app_settings WHERE key = 'fleet_plates_v3'")
    .get() as { value: string } | undefined;
  if (!fleetPlatesMigrated) {
    const unitUpdates: Array<[string, string, string, string, string]> = [
      ['veh-01', 'Mobil Ambulance 01', 'B 1794 SIX', 'Ambulans', 'Peralatan ICU mobile lengkap'],
      ['veh-02', 'Mobil Ambulance 02', 'B 1792 SIX', 'Ambulans', 'Dalam kesiapan rujukan darurat'],
      ['veh-03', 'Mobil Operasional 01', 'B 1362 CJC', 'Mobil Operasional', 'Operasional Direksi & GA'],
      ['veh-04', 'Mobil Operasional 02', 'B 2898 SRA', 'Mobil Operasional', 'Servis berkala 60.000 km di Auto2000'],
      ['veh-05', 'Mobil Operasional 03', 'B 7119 IE', 'Mobil Operasional', 'Operasional antar jemput & logistik GA'],
      ['veh-06', 'Mobil Operasional 04', 'B 2683 SRB', 'Mobil Operasional', 'Pengantaran dokumen perizinan Sudinkes'],
      ['veh-07', 'Motor Operasional 01', 'B 4368 SPT', 'Motor Operasional', 'Kurir dokumen & laboratorium cepat'],
      ['veh-08', 'Motor Operasional 02', 'B 4374 SKW', 'Motor Operasional', 'Patroli & kurir operasional GA'],
    ];
    const updVeh = db.prepare(
      `UPDATE vehicles SET name = ?, plate_number = ?, vehicle_type = ?, notes = ? WHERE id = ?`,
    );
    const updTaxPlate = db.prepare(`UPDATE vehicle_tax SET plate_number = ? WHERE vehicle_id = ?`);
    for (const [vid, vname, vplate, vtype, vnotes] of unitUpdates) {
      updVeh.run(vname, vplate, vtype, vnotes, vid);
      updTaxPlate.run(vplate, vid);
    }
    db.prepare(`DELETE FROM vehicles WHERE id = 'veh-09'`).run();
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('fleet_plates_v3', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Align Operational Checklist Monitoring Daily with individual per-plate checklists across all 8 fleet units
  const dailyChecklistsMigrated = db
    .prepare("SELECT value FROM app_settings WHERE key = 'daily_fleet_checklists_v4'")
    .get() as { value: string } | undefined;

  const todayStr = new Date().toISOString().slice(0, 10);
  const mobilOpsPlates = [
    { plate: 'B 1362 CJC', label: 'Mobil Operasional 01', pic: 'Andi Wijaya' },
    { plate: 'B 2898 SRA', label: 'Mobil Operasional 02', pic: 'Suryono' },
    { plate: 'B 7119 IE', label: 'Mobil Operasional 03', pic: 'Fajar Nugroho' },
    { plate: 'B 2683 SRB', label: 'Mobil Operasional 04', pic: 'Eko Prasetyo' },
  ];
  const motorOpsPlates = [
    { plate: 'B 4368 SPT', label: 'Motor Operasional 01', pic: 'Bagas Adi' },
    { plate: 'B 4374 SKW', label: 'Motor Operasional 02', pic: 'Dimas Pratama' },
  ];
  const ambulancePlates = [
    { plate: 'B 1794 SIX', label: 'Mobil Ambulance 01', pic: 'Dedi Kurniawan' },
    { plate: 'B 1792 SIX', label: 'Mobil Ambulance 02', pic: 'Rizky Hidayat' },
  ];

  const dailyChecklistDefs: Array<{
    id: string;
    code: string;
    divisionScope: string;
    subDivisionScope: string;
    title: string;
    pic: string;
    dueDate: string;
    items: Array<{ item: string; checked: boolean }>;
  }> = [
    // 1. Ceklist Kendaraan Operasional (4 Mobil + 2 Motor = 6 plat)
    ...mobilOpsPlates.map((u, i) => ({
      id: `ochk-dly-ops-${i + 1}`,
      code: `CHK-DLY-${String(i + 1).padStart(2, '0')}`,
      divisionScope: 'Driver & Transport',
      subDivisionScope: 'Armada & Jadwal Driver',
      title: `Ceklist Kendaraan Operasional · ${u.plate}`,
      pic: u.pic,
      dueDate: todayStr,
      items: [
        { item: `Level Oli Mesin, Air Radiator & Minyak Rem (${u.plate})`, checked: true },
        { item: `Tekanan Angin & Kondisi Tapak Keempat Ban + Ban Serep`, checked: true },
        { item: `Fungsi Rem Utama, Rem Tangan, Lampu Utama, Sein & Klakson`, checked: true },
        { item: `Ketersediaan BBM >= 50% & Kartu Tol/Parkir Flazz Aktif`, checked: true },
        { item: `Kelengkapan STNK, Buku KIR, Dongkrak & APAR Mini Kabin`, checked: i % 2 === 0 },
        { item: `Fungsi AC Kabin, Wiper Kaca & Indikator Panel Dashboard`, checked: true },
      ],
    })),
    ...motorOpsPlates.map((u, i) => ({
      id: `ochk-dly-mtr-${i + 1}`,
      code: `CHK-DLY-${String(i + 5).padStart(2, '0')}`,
      divisionScope: 'Driver & Transport',
      subDivisionScope: 'Armada & Jadwal Driver',
      title: `Ceklist Kendaraan Operasional · ${u.plate}`,
      pic: u.pic,
      dueDate: todayStr,
      items: [
        { item: `Kondisi Rem Depan/Belakang, Rantai/V-Belt & Tekanan Ban (${u.plate})`, checked: true },
        { item: `Fungsi Lampu Utama, Lampu Sein, Lampu Rem & Klakson`, checked: true },
        { item: `Level Oli Mesin & Ketersediaan BBM >= 50%`, checked: true },
        { item: `Kelengkapan STNK Aktif, Spion Kanan/Kiri & Pelat Nomor`, checked: i === 0 },
        { item: `Kesiapan Helm SNI, Jas Hujan & Box Kurir/Dokumen`, checked: true },
      ],
    })),

    // 2. Ceklist Kendaraan Ambulance (2 Ambulance = 2 plat — struktur lengkap ketersediaan asset, tes fungsi & pengecekan)
    ...ambulancePlates.map((u, i) => ({
      id: `ochk-dly-amb-${i + 1}`,
      code: `CHK-DLY-${String(i + 7).padStart(2, '0')}`,
      divisionScope: 'Driver & Transport',
      subDivisionScope: 'SLA Ambulance',
      title: `Ceklist Kendaraan Ambulance · ${u.plate}`,
      pic: u.pic,
      dueDate: todayStr,
      items: [
        { item: `[Ketersediaan Asset] STNK, Dompet Kunci, Dongkrak, Jumper & Ban Serep (${u.plate})`, checked: true },
        { item: `[Ketersediaan Asset] Tempat Sampah Infeksius, Kartu Parkir, E-Money, Kunci Roda & Buku Service`, checked: true },
        { item: `[Tes Fungsi] Fungsi Rem, Stir, Wiper, Lampu (Besar/Kecil/Sein) & AC Kabin`, checked: true },
        { item: `[Tes Fungsi] Rotator Ambulance, Sirine Ambulance, Jendela, Pintu, Spion & Remote Mobil`, checked: true },
        { item: `[Pengecekan Bodi & Mesin] Seluruh Bodi Ambulance (Depan/Kiri/Kanan/Belakang/Atas), Oli Mesin, Oli Rem & Kopling`, checked: true },
        { item: `[Pengecekan Indikator & Ban] Indikator Radiator, Indikator Aki, Karburator, Tali Kipas/Fan Belt & Tekanan Angin Ban`, checked: i === 0 },
      ],
    })),

    // 3. Ceklist Kebersihan Kendaraan Operasional (4 Mobil + 2 Motor = 6 plat)
    ...mobilOpsPlates.map((u, i) => ({
      id: `ochk-dly-kbo-${i + 1}`,
      code: `CHK-DLY-${String(i + 9).padStart(2, '0')}`,
      divisionScope: 'Driver & Transport',
      subDivisionScope: 'Armada & Jadwal Driver',
      title: `Ceklist Kebersihan Kendaraan Operasional · ${u.plate}`,
      pic: u.pic,
      dueDate: todayStr,
      items: [
        { item: `Vakum Debu & Pembersihan Karpet Lantai Kabin (${u.plate})`, checked: true },
        { item: `Lap & Disinfeksi Setir, Tuas Transmisi, Dashboard & Handle Pintu`, checked: true },
        { item: `Pembersihan Kaca Depan, Kaca Samping & Spion Tanpa Noda`, checked: true },
        { item: `Pengosongan Tempat Sampah Kabin, Bagasi & Pengharum Netral`, checked: i % 2 === 0 },
        { item: `Pencucian Eksterior Bodi, Bumper & Velg Kendaraan`, checked: true },
      ],
    })),
    ...motorOpsPlates.map((u, i) => ({
      id: `ochk-dly-kbm-${i + 1}`,
      code: `CHK-DLY-${String(i + 13).padStart(2, '0')}`,
      divisionScope: 'Driver & Transport',
      subDivisionScope: 'Armada & Jadwal Driver',
      title: `Ceklist Kebersihan Kendaraan Operasional · ${u.plate}`,
      pic: u.pic,
      dueDate: todayStr,
      items: [
        { item: `Pencucian Bodi, Spakbor, Velg & Area Mesin Luar (${u.plate})`, checked: true },
        { item: `Lap & Disinfeksi Stang, Jok, Spion & Panel Speedometer`, checked: true },
        { item: `Pembersihan Box Kurir Dokumen/Medis Bagian Dalam & Luar`, checked: true },
        { item: `Kebersihan & Disinfeksi Helm Operasional serta Kaca Visor`, checked: i === 0 },
      ],
    })),

    // 4. Ceklist Kebersihan Ambulance (2 Ambulance = 2 plat)
    ...ambulancePlates.map((u, i) => ({
      id: `ochk-dly-kba-${i + 1}`,
      code: `CHK-DLY-${String(i + 15).padStart(2, '0')}`,
      divisionScope: 'Driver & Transport',
      subDivisionScope: 'SLA Ambulance',
      title: `Ceklist Kebersihan Ambulance · ${u.plate}`,
      pic: u.pic,
      dueDate: todayStr,
      items: [
        { item: `Disinfeksi Lantai, Dinding & Plafon Kompartemen Medis (${u.plate})`, checked: true },
        { item: `Sterilisasi Matras Brankar, Pegangan Tangan & Permukaan Alat`, checked: true },
        { item: `Penggantian Linen/Sprei & Sarung Bantal Brankar Bersih`, checked: true },
        { item: `Pengosongan & Ganti Kantong Limbah Medis Infeksius Kuning`, checked: true },
        { item: `Isi Ulang Hand Sanitizer Dinding & Tisu Antiseptik Kabin`, checked: i === 0 },
        { item: `Kebersihan Kabin Pengemudi, Kaca Pembatas & Eksterior`, checked: true },
      ],
    })),
  ];

  const existingOpCount = (db.prepare('SELECT COUNT(*) AS c FROM operational_checklists').get() as { c: number }).c;
  if (!dailyChecklistsMigrated || existingOpCount === 0) {
    db.prepare(`DELETE FROM operational_checklists WHERE cadence = 'Harian'`).run();
    const upsertDaily = db.prepare(
      `INSERT INTO operational_checklists (id, checklist_code, cadence, division_scope, sub_division_scope, title, pic, due_date, completed_items, total_items, items_json, status, updated_at)
       VALUES (?, ?, 'Harian', ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         checklist_code = excluded.checklist_code,
         division_scope = excluded.division_scope,
         sub_division_scope = excluded.sub_division_scope,
         title = excluded.title,
         pic = excluded.pic,
         due_date = excluded.due_date,
         completed_items = excluded.completed_items,
         total_items = excluded.total_items,
         items_json = excluded.items_json,
         status = excluded.status,
         updated_at = datetime('now')`,
    );
    for (const d of dailyChecklistDefs) {
      const done = d.items.filter((i) => i.checked).length;
      const total = d.items.length;
      const status = done >= total ? 'Selesai' : done > 0 ? 'Berjalan' : 'Belum Mulai';
      upsertDaily.run(
        d.id,
        d.code,
        d.divisionScope,
        d.subDivisionScope,
        d.title,
        d.pic,
        d.dueDate,
        done,
        total,
        JSON.stringify(d.items),
        status,
      );
    }

    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('daily_fleet_checklists_v4', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Seed default Daily operational checklists for Security & Cleaning Service
  const sideMenuChecklistsMigrated = db
    .prepare("SELECT value FROM app_settings WHERE key = 'side_menu_checklists_v5'")
    .get() as { value: string } | undefined;
  if (!sideMenuChecklistsMigrated) {
    const insSideChk = db.prepare(
      `INSERT OR IGNORE INTO operational_checklists (id, checklist_code, cadence, division_scope, sub_division_scope, title, pic, due_date, completed_items, total_items, items_json, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const sideChecklists: Array<[string, string, 'Harian' | 'Mingguan' | 'Bulanan', string, string, string, string, string, Array<{ item: string; checked: boolean }>]> = [
      [
        'ochk-sec-dly-01',
        'CHK-SEC-D01',
        'Harian',
        'Security',
        'Patroli',
        'Checklist Patroli Pos Pengamanan & Akses Pintu Darurat Harian',
        'Danru A. Pratama',
        todayStr,
        [
          { item: 'Pengecekan kunci & akses pintu darurat seluruh lantai', checked: true },
          { item: 'Pemeriksaan log visitor VIP & vendor proyek harian', checked: true },
          { item: 'Verifikasi status kamera CCTV non-terintegrasi & HT jaga', checked: false },
          { item: 'Patroli area parkir B1-B2 dan perimeter pagar luar RS', checked: true },
        ],
      ],
      [
        'ochk-cs-dly-01',
        'CHK-CS-D01',
        'Harian',
        'Cleaning Service',
        'Kebersihan & Sweeping',
        'Checklist Sweeping Area High-Touch, Lobby & Toilet Poliklinik',
        'Supv. Rina Kartika',
        todayStr,
        [
          { item: 'Kebersihan lantai & disinfeksi pegangan pintu Lobby, IGD & Lift', checked: true },
          { item: 'Pengisian ulang hand soap, tisu & pewangi toilet Poliklinik Lt. 1-3', checked: true },
          { item: 'Pengangkutan sampah medis & non-medis sesuai jam shift', checked: false },
          { item: 'Pengecekan kelengkapan troli cleaning & wet floor sign', checked: true },
        ],
      ],
    ];

    for (const sc of sideChecklists) {
      const [id, code, cadence, div, subDiv, title, pic, due, items] = sc;
      const done = items.filter((x) => x.checked).length;
      const total = items.length;
      const status = done >= total ? 'Selesai' : done > 0 ? 'Berjalan' : 'Belum Mulai';
      insSideChk.run(
        id,
        code,
        cadence,
        div,
        subDiv,
        title,
        pic,
        due,
        done,
        total,
        JSON.stringify(items),
        status,
      );
    }

    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('side_menu_checklists_v5', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Ensure Weekly & Monthly start cleanly empty (preserve user-added templates) & sync Shuttle Hiace + Fortuner/Avanza brands
  const v6Migrated = db
    .prepare("SELECT value FROM app_settings WHERE key = 'weekly_monthly_empty_v6'")
    .get() as { value: string } | undefined;
  if (!v6Migrated) {
    const dummyIds = [
      'ochk-04',
      'ochk-05',
      'ochk-06',
      'ochk-07',
      'ochk-ast-mth-01',
      'ochk-sla-wkl-01',
      'ochk-prz-mth-01',
      'ochk-bdg-wkl-01',
      'ochk-drv-wkl-01',
    ];
    for (const did of dummyIds) {
      db.prepare('DELETE FROM operational_checklists WHERE id = ?').run(did);
    }
    // Update Fortuner, Avanza & Shuttle Hiace brands + detailed Ambulance daily items on existing DBs
    db.prepare(`UPDATE vehicles SET brand = 'Toyota', model = 'Fortuner' WHERE id = 'veh-03'`).run();
    db.prepare(`UPDATE vehicles SET brand = 'Honda', model = 'Avanza' WHERE id = 'veh-04'`).run();
    db.prepare(`UPDATE vehicles SET brand = 'Toyota', model = 'Shuttle Hiace' WHERE id = 'veh-05'`).run();
    db.prepare(`UPDATE vehicles SET brand = 'Honda', model = 'Avanza' WHERE id = 'veh-06'`).run();
    for (let i = 0; i < ambulancePlates.length; i++) {
      const u = ambulancePlates[i];
      const ambItems = [
        { item: `[Ketersediaan Asset] STNK, Dompet Kunci, Dongkrak, Jumper & Ban Serep (${u.plate})`, checked: true },
        { item: `[Ketersediaan Asset] Tempat Sampah Infeksius, Kartu Parkir, E-Money, Kunci Roda & Buku Service`, checked: true },
        { item: `[Tes Fungsi] Fungsi Rem, Stir, Wiper, Lampu (Besar/Kecil/Sein) & AC Kabin`, checked: true },
        { item: `[Tes Fungsi] Rotator Ambulance, Sirine Ambulance, Jendela, Pintu, Spion & Remote Mobil`, checked: true },
        { item: `[Pengecekan Bodi & Mesin] Seluruh Bodi Ambulance (Depan/Kiri/Kanan/Belakang/Atas), Oli Mesin, Oli Rem & Kopling`, checked: true },
        { item: `[Pengecekan Indikator & Ban] Indikator Radiator, Indikator Aki, Karburator, Tali Kipas/Fan Belt & Tekanan Angin Ban`, checked: i === 0 },
      ];
      const done = ambItems.filter((x) => x.checked).length;
      const total = ambItems.length;
      db.prepare(
        `UPDATE operational_checklists SET items_json = ?, completed_items = ?, total_items = ?, status = ? WHERE id = ?`,
      ).run(JSON.stringify(ambItems), done, total, done >= total ? 'Selesai' : 'Berjalan', `ochk-dly-amb-${i + 1}`);
    }
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('weekly_monthly_empty_v6', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Seed Hygiene Dispenser & Consumable Monitoring (Sabun & Sanitizer, Tisu, Pro Bin, Pro Mat) if empty
  // Note: 'kebersihan-periodik' and 'coating-kristal' intentionally start empty per user requirement
  const hygItemCount = (db.prepare('SELECT COUNT(*) AS c FROM hygiene_dispenser_items').get() as { c: number }).c;
  if (hygItemCount === 0) {
    const insHyg = db.prepare(
      `INSERT INTO hygiene_dispenser_items
        (id, category_key, code, area, product_type, vendor, status_isi, stock_qty, stock_unit, min_stock, last_checked_at, officer_name, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const seedHygItems: Array<[string, string, string, string, string, string, string, number, string, number, string, string, string]> = [
      ['hyg-sbn-01', 'sabun-sanitizer', 'SBN-001', 'Lobby Utama · Pintu Masuk', 'Hand Sanitizer', 'Hoffman', 'Terisi Baik', 12, 'Cartridge 1000ml', 4, '2026-12-05 08:15', 'N. Sari', 'Dispenser sensor otomatis lobby berfungsi normal'],
      ['hyg-sbn-02', 'sabun-sanitizer', 'SBN-002', 'Toilet Poliklinik Lt. 2', 'Hand Soap Spray', 'Hoffman', 'Hampir Habis', 3, 'Cartridge 800ml', 4, '2026-12-05 09:05', 'Rina Kartika', 'Segera jadwalkan refill shift siang'],
      ['hyg-sbn-03', 'sabun-sanitizer', 'SBN-003', 'IGD · Zona Triase & Isolasi', 'Sanitizer SOS', 'Hoffman', 'Terisi Baik', 18, 'Botol 500ml', 6, '2026-12-05 07:45', 'N. Sari', 'Standar PPI zona kritis terpenuhi'],
      ['hyg-sbn-04', 'sabun-sanitizer', 'SBN-004', 'Toilet VIP Rawat Inap Lt. 6', 'Hand Soap Spray', 'Hoffman', 'Perlu Isi Ulang', 1, 'Cartridge 800ml', 3, '2026-12-04 16:30', 'Dewi Anggraini', 'Menunggu penggantian cartridge cadangan gudang'],
      ['hyg-sbn-05', 'sabun-sanitizer', 'SBN-005', 'ICU & NICU Lantai 4', 'Hand Sanitizer', 'Hoffman', 'Terisi Baik', 14, 'Botol Pump 500ml', 5, '2026-12-05 08:40', 'N. Sari', 'Audit harian cairan antiseptik terpenuhi'],
      ['hyg-sbn-06', 'sabun-sanitizer', 'SBN-006', 'Kantin & Area Gizi Basement B1', 'Hand Soap Spray', 'Calmic', 'Terisi Baik', 8, 'Cartridge 1000ml', 3, '2026-12-05 07:20', 'Rina Kartika', 'Tekanan spray normal'],
      ['hyg-sbn-07', 'sabun-sanitizer', 'SBN-007', 'Pendaftaran & Kasir Poliklinik', 'Sanitizer SOS', 'Hoffman', 'Hampir Habis', 2, 'Botol 500ml', 3, '2026-12-05 10:10', 'Dewi Anggraini', 'Perlu pengisian ulang sebelum jam besuk sore'],
      ['hyg-sbn-08', 'sabun-sanitizer', 'SBN-008', 'Koridor Lift Utama Lantai 1', 'Hand Sanitizer', 'Hoffman', 'Terisi Baik', 10, 'Cartridge 1000ml', 4, '2026-12-05 08:00', 'N. Sari', 'Unit standing dispenser terkalibrasi'],

      ['hyg-tis-01', 'tisu', 'TIS-001', 'Toilet Poliklinik Lt. 1 & 2', 'Tisu Roll Jumbo', 'Hoffman', 'Terisi Baik', 24, 'Roll', 8, '2026-12-05 08:30', 'Rina Kartika', 'Stok roll cadangan tersedia di janitor lt. 2'],
      ['hyg-tis-02', 'tisu', 'TIS-002', 'Toilet Lobby Utama', 'Hand Towel Tissue', 'Hoffman', 'Hampir Habis', 5, 'Pack', 6, '2026-12-05 09:40', 'Dewi Anggraini', 'Refill sore dijadwalkan'],
      ['hyg-tis-03', 'tisu', 'TIS-003', 'Ruang Tunggu IGD', 'Tisu Multifold', 'Hoffman', 'Terisi Baik', 16, 'Pack', 5, '2026-12-05 07:50', 'Rina Kartika', 'Kondisi box dispenser baik'],
      ['hyg-tis-04', 'tisu', 'TIS-004', 'Toilet VIP Rawat Inap Lt. 7', 'Hand Towel Tissue', 'Hoffman', 'Perlu Isi Ulang', 2, 'Pack', 5, '2026-12-04 17:10', 'Dewi Anggraini', 'Kunci box dispenser sudah diperbaiki'],

      ['hyg-bin-01', 'pro-bin', 'PBN-001', 'Toilet Wanita Lobby Utama', 'Sanitary Pro Bin 20L', 'Hoffman', 'Terisi Baik', 6, 'Unit Aktif', 2, '2026-12-05 08:10', 'N. Sari', 'Liner & deodorizer diganti rutin'],
      ['hyg-bin-02', 'pro-bin', 'PBN-002', 'Toilet Poliklinik Kebidanan Lt. 3', 'Sanitary Pro Bin 20L', 'Hoffman', 'Hampir Habis', 2, 'Liner Pack', 3, '2026-12-05 09:20', 'Rina Kartika', 'Jadwal servis vendor Hoffman besok'],
      ['hyg-bin-03', 'pro-bin', 'PBN-003', 'Toilet Rawat Inap Lt. 5', 'Sanitary Pro Bin 20L', 'Hoffman', 'Terisi Baik', 5, 'Unit Aktif', 2, '2026-12-05 08:50', 'N. Sari', 'Pedal & tutup rapat bebas bau'],

      ['hyg-mat-01', 'pro-mat', 'PMT-001', 'Pintu Masuk Lobby Utama', 'Pro Mat Dust Control 150x240', 'Hoffman', 'Terisi Baik', 4, 'Lembar', 2, '2026-12-05 07:30', 'Supv. Rina', 'Kondisi kering & anti-slip baik'],
      ['hyg-mat-02', 'pro-mat', 'PMT-002', 'Pintu Akses IGD Ambulance', 'Pro Mat Heavy Duty', 'Hoffman', 'Terisi Baik', 3, 'Lembar', 2, '2026-12-05 07:40', 'Supv. Rina', 'Pergantian mat rutin tiap Senin & Kamis'],
      ['hyg-mat-03', 'pro-mat', 'PMT-003', 'Akses Lift Basement B1', 'Pro Mat Dust Control 120x180', 'Hoffman', 'Perlu Isi Ulang', 1, 'Lembar', 2, '2026-12-04 18:00', 'Dewi Anggraini', 'Jadwalkan penukaran mat bersih dari vendor'],
    ];
    for (const item of seedHygItems) insHyg.run(...item);

    const insRefill = db.prepare(
      `INSERT INTO hygiene_refill_logs
        (id, item_id, category_key, refill_date, refill_time, area, product_type, vendor, qty_added, unit, officer_name, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insRefill.run('hrf-01', 'hyg-sbn-01', 'sabun-sanitizer', '2026-12-05', '08:15', 'Lobby Utama · Pintu Masuk', 'Hand Sanitizer', 'Hoffman', 4, 'Cartridge 1000ml', 'N. Sari', 'Pengisian rutin pagi');
    insRefill.run('hrf-02', 'hyg-sbn-03', 'sabun-sanitizer', '2026-12-05', '07:45', 'IGD · Zona Triase & Isolasi', 'Sanitizer SOS', 'Hoffman', 6, 'Botol 500ml', 'N. Sari', 'Stok cadangan zona IGD');
    insRefill.run('hrf-03', 'hyg-tis-01', 'tisu', '2026-12-05', '08:30', 'Toilet Poliklinik Lt. 1 & 2', 'Tisu Roll Jumbo', 'Hoffman', 8, 'Roll', 'Rina Kartika', 'Pengisian rak janitor lantai 2');
    insRefill.run('hrf-04', 'hyg-bin-01', 'pro-bin', '2026-12-04', '14:20', 'Toilet Wanita Lobby Utama', 'Sanitary Pro Bin 20L', 'Hoffman', 2, 'Unit Aktif', 'N. Sari', 'Penggantian unit terjadwal Hoffman');
  }

  // Monthly Work Program — sengaja dikosongkan (tanpa data dummy awal)
  const wpEmptyAllFlag = db
    .prepare("SELECT value FROM app_settings WHERE key = 'work_programs_empty_all_v2'")
    .get() as { value: string } | undefined;
  if (!wpEmptyAllFlag) {
    db.prepare('DELETE FROM monthly_work_programs').run();
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('work_programs_empty_all_v2', '1', datetime('now'))`,
    ).run();
  }

  // Monthly Risk Register — sengaja dibiarkan kosong (tanpa data dummy)

  // Ensure meeting_room_bookings has notes & target_room_name columns
  const mrbCols = db.prepare('PRAGMA table_info(meeting_room_bookings)').all() as Array<{ name: string }>;
  if (!mrbCols.some((c) => c.name === 'notes')) {
    db.exec("ALTER TABLE meeting_room_bookings ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
  }
  if (!mrbCols.some((c) => c.name === 'target_room_name')) {
    db.exec("ALTER TABLE meeting_room_bookings ADD COLUMN target_room_name TEXT NOT NULL DEFAULT ''");
  }

  // Migrate/Seed Exact 4 Dedicated Rooms + 1 Waiting Meeting Room (MHKN Lantai 9 & Grha Binakarsa Lantai 6)
  const roomsMigratedV4 = db
    .prepare("SELECT value FROM app_settings WHERE key = 'meeting_rooms_waiting_v4'")
    .get() as { value: string } | undefined;
  if (!roomsMigratedV4) {
    db.prepare(
      `DELETE FROM meeting_rooms WHERE id NOT IN ('mr-mhkn-9-2', 'mr-bnk-6-big', 'mr-bnk-6-med', 'mr-bnk-6-sml', 'mr-waiting')`,
    ).run();
    const upsertRoom = db.prepare(
      `INSERT INTO meeting_rooms (id, room_code, name, floor, capacity)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         room_code = excluded.room_code,
         name = excluded.name,
         floor = excluded.floor,
         capacity = excluded.capacity`,
    );
    upsertRoom.run('mr-mhkn-9-2', 'MR-01-MHKN9', 'Meeting Room 2 Lantai 9 MHKN', 'Lantai 9 MHKN', 16);
    upsertRoom.run('mr-bnk-6-big', 'MR-02-GBK6B', 'Meeting Room Big Lantai 6 Grha Binakarsa', 'Lantai 6 Grha Binakarsa', 30);
    upsertRoom.run('mr-bnk-6-med', 'MR-03-GBK6M', 'Meeting Room Medium Lantai 6 Grha Binakarsa', 'Lantai 6 Grha Binakarsa', 14);
    upsertRoom.run('mr-bnk-6-sml', 'MR-04-GBK6S', 'Meeting Room Small Lantai 6 Grha Binakarsa', 'Lantai 6 Grha Binakarsa', 8);
    upsertRoom.run('mr-waiting', 'MR-05-WAIT', 'Waiting Meeting Room', 'List Waiting Meeting Room', 0);
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('meeting_rooms_waiting_v4', '1', datetime('now'))`,
    ).run();
  }

  // Migration: Hapus data dummy bawaan Aset Non Medis (ast-01 s.d. ast-06) tanpa menghapus aset input pengguna
  const dummyAssetsCleared = db
    .prepare("SELECT value FROM app_settings WHERE key = 'assets_dummy_cleared_v1'")
    .get() as { value: string } | undefined;
  if (!dummyAssetsCleared) {
    db.prepare(`DELETE FROM asset_transfers WHERE id = 'trf-01'`).run();
    db.prepare(`DELETE FROM asset_maintenance WHERE id = 'amnt-01'`).run();
    db.prepare(
      `DELETE FROM assets WHERE id IN ('ast-01', 'ast-02', 'ast-03', 'ast-04', 'ast-05', 'ast-06')`,
    ).run();
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('assets_dummy_cleared_v1', '1', datetime('now'))`,
    ).run();
  }

  // Migration: Kosongkan data dummy bawaan Monthly Risk Register & Budget Monitoring
  const dummyRiskBudgetCleared = db
    .prepare("SELECT value FROM app_settings WHERE key = 'risk_budget_dummy_cleared_v1'")
    .get() as { value: string } | undefined;
  if (!dummyRiskBudgetCleared) {
    db.prepare(
      `DELETE FROM monthly_risk_register WHERE id IN ('rsk-01', 'rsk-02', 'rsk-03', 'rsk-04', 'rsk-05')`,
    ).run();
    db.prepare(
      `DELETE FROM ga_budgets WHERE id IN ('bdg-01', 'bdg-02', 'bdg-03', 'bdg-04', 'bdg-05', 'bdg-06', 'bdg-dec-hk', 'bdg-dec-drv', 'bdg-dec-hyg')`,
    ).run();
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('risk_budget_dummy_cleared_v1', '1', datetime('now'))`,
    ).run();
  }

  // Migration: Ensure SLA master items & sample records cover the 6 units (Cleaning Service, Security, Driver, Hygiene, Linen, Aset Non Medis)
  const slaSixUnitsMigrated = db
    .prepare("SELECT value FROM app_settings WHERE key = 'sla_6_units_v1'")
    .get() as { value: string } | undefined;
  if (!slaSixUnitsMigrated) {
    db.prepare(`DELETE FROM master_items WHERE category_type = 'sla_category'`).run();
    const slaUnits: Array<[string, string, string, string]> = [
      ['mst-sla-cln', 'SLA-CLN', 'Cleaning Service', 'Target penyelesaian kebersihan, sweeping & toilet < 30 menit'],
      ['mst-sla-sec', 'SLA-SEC', 'Security', 'Target respon pengamanan, patroli & CCTV < 10 menit'],
      ['mst-sla-drv', 'SLA-DRV', 'Driver', 'Target kesiapan armada operasional & rujukan ambulans < 15 menit'],
      ['mst-sla-hyg', 'SLA-HYG', 'Hygiene', 'Target pengisian dispenser, sanitasi & B3 < 1 jam'],
      ['mst-sla-lin', 'SLA-LIN', 'Linen', 'Target distribusi linen bersih & retur kotor tepat shift'],
      ['mst-sla-ast', 'SLA-AST', 'Aset Non Medis', 'Target tindak lanjut perbaikan & handover aset <= 1 hari kerja'],
    ];
    const insSlaCat = db.prepare(
      `INSERT OR REPLACE INTO master_items (id, category_type, code, name, description, is_active) VALUES (?, 'sla_category', ?, ?, ?, 1)`,
    );
    for (const [id, code, name, desc] of slaUnits) {
      insSlaCat.run(id, code, name, desc);
    }
    const slaRemap: Record<string, string> = {
      'Sanitasi & Kebersihan Area Kritis': 'Cleaning Service',
      'Kesiapan Armada & Transportasi Medis': 'Driver',
      'Penerbitan & Aktivasi Kartu Akses/Parkir': 'Security',
      'Perawatan Peralatan Housekeeping': 'Aset Non Medis',
    };
    const updSlaCat = db.prepare(`UPDATE sla_records SET category = ? WHERE category = ?`);
    for (const [oldCat, newCat] of Object.entries(slaRemap)) {
      updSlaCat.run(newCat, oldCat);
    }
    const insExtraSla = db.prepare(
      `INSERT OR IGNORE INTO sla_records (id, sla_code, category, department_id, request_date, target_date, actual_date, responsible_person, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insExtraSla.run('sla-05', 'SLA-2612-05', 'Hygiene', 'dept-hk', '2026-12-04', '2026-12-04', '2026-12-04', 'N. Sari', 'Tercapai', 'Refill dispenser hand sanitizer & evaluasi tisu IGD tepat waktu');
    insExtraSla.run('sla-06', 'SLA-2612-06', 'Linen', 'dept-lin', '2026-12-05', '2026-12-05', '2026-12-05', 'Hendra Wijaya', 'Tercapai', 'Distribusi batch linen bersih rawat inap Lt. 5-9 lengkap');

    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('sla_6_units_v1', 'done', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = 'done', updated_at = datetime('now')`,
    ).run();
  }

  // Seed Monthly Hygiene Cleaning Logs (Kulkas, Wastafel Sputum, Dispenser) if empty
  const monthlyHygCount = (db.prepare('SELECT COUNT(*) AS c FROM hygiene_monthly_cleaning_logs').get() as { c: number }).c;
  if (monthlyHygCount === 0) {
    const insMonthly = db.prepare(
      `INSERT INTO hygiene_monthly_cleaning_logs (id, form_type, location, clean_date, officer_name, signature_data, notes)
       VALUES (?, ?, ?, ?, ?, '', ?)`,
    );
    insMonthly.run('hmc-01', 'kulkas', 'Pantry & Ruang Obat Poliklinik Lt. 2', '2026-12-01', 'N. Sari', 'Pembersihan rak, karet pintu & sterilisasi kabin kulkas');
    insMonthly.run('hmc-02', 'kulkas', 'Pantry Gizi & Ruang Jaga IGD', '2026-12-03', 'Rina Kartika', 'Defrosting & pembersihan berkala');
    insMonthly.run('hmc-03', 'wastafel-sputum', 'Ruang Isolasi IGD & Poli Paru', '2026-12-02', 'N. Sari', 'Pembuangan & disinfeksi wastafel sputum sesuai protokol PPI');
    insMonthly.run('hmc-04', 'dispenser', 'Lobby Utama & Poliklinik Lt. 1', '2026-12-04', 'Dewi Anggraini', 'Pembersihan galon, keran panas/dingin & bodi dispenser');
  }

  // Seed Hygiene Laporan Logistik if empty
  const logistikCount = (db.prepare('SELECT COUNT(*) AS c FROM hygiene_logistics_logs').get() as { c: number }).c;
  if (logistikCount === 0) {
    const insLog = db.prepare(
      `INSERT INTO hygiene_logistics_logs (id, record_code, source_group, item_name, qty, unit, area, report_date, officer_name, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insLog.run('hlg-01', 'LOG-HYG-001', 'Gudang Umum', 'Tisu Roll', 24, 'Roll', 'Toilet Poliklinik Lt. 1-3', '2026-12-05', 'Rina Kartika', 'Selesai', 'Pengambilan rutin stok mingguan gudang umum');
    insLog.run('hlg-02', 'LOG-HYG-002', 'Gudang Umum', 'Tisu Towel', 18, 'Pack', 'Lobby Utama & Area IGD', '2026-12-05', 'Dewi Anggraini', 'Tersedia', 'Stok cadangan ruang janitor tersedia');
    insLog.run('hlg-03', 'LOG-HYG-003', 'Gudang Farmasi', 'Handsoap', 12, 'Botol 500ml', 'Poli Kebidanan & Rawat Inap', '2026-12-05', 'N. Sari', 'Dikirim', 'Permintaan pengisian sabun cuci tangan medis');
    insLog.run('hlg-04', 'LOG-HYG-004', 'Gudang Farmasi', 'Sanitizer', 20, 'Botol 500ml', 'Zona IGD, ICU & Lobby', '2026-12-04', 'N. Sari', 'Selesai', 'Distribusi handrub berbasis alkohol 70%');
    insLog.run('hlg-05', 'LOG-HYG-005', 'Vendor', 'HANDSOAP', 10, 'Cartridge', 'Toilet Publik Lantai 1-2 (Hoffman)', '2026-12-04', 'N. Sari', 'Tersedia', 'Jadwal servis & pengisian vendor Hoffman');
    insLog.run('hlg-06', 'LOG-HYG-006', 'Vendor', 'PRO BIN', 6, 'Unit', 'Toilet Wanita Lobby & Lt. 3', '2026-12-03', 'Rina Kartika', 'Selesai', 'Penukaran unit sanitary bin vendor');
    insLog.run('hlg-07', 'LOG-HYG-007', 'Vendor', 'PRO MAT', 4, 'Lembar', 'Pintu Lobby Utama & Akses IGD', '2026-12-03', 'Supv. Rina', 'Selesai', 'Rotasi keset dust control bersih');
  }
}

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
