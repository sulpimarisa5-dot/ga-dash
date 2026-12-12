import crypto from 'node:crypto';
import { Router } from 'express';
import type { GeneratedReportPayload, ReportCategory } from '../../src/types/erp';
import {
  calculateDistance,
  calculateNetRevenue,
  deriveSlaStatus,
  getMortuaryMissingFields,
} from '../../src/utils/erpLogic';
import {
  hasServerModulePermission,
  requireErpAuth,
  requirePermission,
  type ErpAuthRequest,
} from '../auth';
import { getDb, logActivity, syncMortuaryWarningRow, syncParkingRevenueLedger } from '../db';

export const erpOpsRouter = Router();

// ==================== D. MORTUARY ====================
erpOpsRouter.get('/mortuary', requireErpAuth, requirePermission('mortuary', 'view'), (_req, res) => {
  const db = getDb();
  const rows = (
    db
      .prepare(
        `SELECT m.*, a.file_name AS attachment_name
         FROM mortuary_records m
         LEFT JOIN attachments a ON m.attachment_id = a.id
         ORDER BY m.record_date DESC, m.record_time DESC, m.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((r) => {
    let parsedDetails: Record<string, unknown> = {};
    try {
      const raw = typeof r.detail_json === 'string' && r.detail_json.trim() ? r.detail_json : '{}';
      parsedDetails = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      parsedDetails = {};
    }
    return {
      id: r.id,
      registrationId: r.registration_id,
      recordDate: r.record_date,
      recordTime: r.record_time,
      referenceNumber: r.reference_number,
      unit: r.unit,
      status: r.status,
      responsibleStaff: r.responsible_staff,
      notes: r.notes,
      attachmentId: r.attachment_id,
      attachmentName: r.attachment_name ?? null,
      completionStatus: r.completion_status,
      details: parsedDetails,
      createdAt: r.created_at,
    };
  });
  res.json({ records: rows });
});

erpOpsRouter.post('/mortuary', requireErpAuth, requirePermission('mortuary', 'create'), (req: ErpAuthRequest, res) => {
  const {
    recordDate,
    recordTime,
    referenceNumber,
    unit,
    status,
    responsibleStaff,
    notes,
    attachmentId,
    completionStatus,
    details,
  } = req.body ?? {};
  const detailObj = details && typeof details === 'object' ? (details as Record<string, unknown>) : {};
  const resolvedRef =
    typeof referenceNumber === 'string' && referenceNumber.trim()
      ? referenceNumber.trim()
      : typeof detailObj.noRm === 'string' && detailObj.noRm.trim()
      ? detailObj.noRm.trim()
      : '';
  const resolvedUnit =
    typeof unit === 'string' && unit.trim()
      ? unit.trim()
      : typeof detailObj.fromRoom === 'string' && detailObj.fromRoom.trim()
      ? detailObj.fromRoom.trim()
      : 'IGD';
  const resolvedStaff =
    typeof responsibleStaff === 'string' && responsibleStaff.trim()
      ? responsibleStaff.trim()
      : typeof detailObj.mortuaryOfficerName === 'string' && detailObj.mortuaryOfficerName.trim()
      ? detailObj.mortuaryOfficerName.trim()
      : req.erpUser!.name;
  const resolvedPatient =
    typeof detailObj.patientName === 'string' && detailObj.patientName.trim()
      ? detailObj.patientName.trim()
      : '';
  const missingFields = getMortuaryMissingFields(detailObj, {
    referenceNumber: resolvedRef,
    unit: resolvedUnit,
    responsibleStaff: resolvedStaff,
  });
  const isComplete = missingFields.length === 0;
  const resolvedCompletionStatus = isComplete
    ? completionStatus === 'Belum Selesai'
      ? 'Belum Selesai'
      : 'Selesai'
    : 'Belum Selesai';
  const resolvedStatus = isComplete
    ? typeof status === 'string' && status.trim()
      ? status.trim()
      : 'Selesai'
    : 'Dalam Penanganan';
  const db = getDb();
  const id = `mor-${crypto.randomUUID().slice(0, 6)}`;
  const registrationId = `MOR-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  db.prepare(
    `INSERT INTO mortuary_records (id, registration_id, record_date, record_time, reference_number, unit, status, responsible_staff, notes, attachment_id, completion_status, detail_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    registrationId,
    typeof recordDate === 'string' && recordDate ? recordDate : new Date().toISOString().slice(0, 10),
    typeof recordTime === 'string' && recordTime ? recordTime : new Date().toTimeString().slice(0, 5),
    resolvedRef,
    resolvedUnit,
    resolvedStatus,
    resolvedStaff,
    typeof notes === 'string' ? notes.trim() : '',
    typeof attachmentId === 'string' && attachmentId ? attachmentId : null,
    resolvedCompletionStatus,
    JSON.stringify(detailObj),
  );
  syncMortuaryWarningRow(db, id);
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'mortuary',
    action: 'CREATE',
    entityType: 'mortuary',
    entityId: registrationId,
    details: `Logbook mortuary ${registrationId}${resolvedPatient ? ` (${resolvedPatient})` : ''} · ${resolvedUnit}${isComplete ? ' · Lengkap' : ` · Belum Lengkap (${missingFields.length} kolom)`}`,
  });
  res.status(201).json({ id, registrationId, isComplete, missingFields });
});

erpOpsRouter.patch('/mortuary/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const canUpdateMortuary =
    hasServerModulePermission(req.erpUser!, 'mortuary', 'edit') ||
    hasServerModulePermission(req.erpUser!, 'mortuary', 'create');
  if (!canUpdateMortuary) {
    res.status(403).json({ error: 'Anda tidak memiliki izin untuk memperbarui atau melengkapi data mortuary.' });
    return;
  }

  const {
    status,
    completionStatus,
    notes,
    responsibleStaff,
    attachmentId,
    referenceNumber,
    unit,
    recordTime,
    details,
  } = req.body ?? {};
  const db = getDb();
  const existing = db
    .prepare('SELECT id, registration_id, reference_number, unit, responsible_staff, detail_json FROM mortuary_records WHERE id = ?')
    .get(req.params.id) as
    | {
        id: string;
        registration_id: string;
        reference_number: string;
        unit: string;
        responsible_staff: string;
        detail_json: string;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Catatan mortuary tidak ditemukan.' });
    return;
  }

  let nextDetailJson: string | null = null;
  let computedStatus: string | null = typeof status === 'string' ? status : null;
  let computedCompletion: string | null = typeof completionStatus === 'string' ? completionStatus : null;
  let nextRef: string | null = typeof referenceNumber === 'string' ? referenceNumber.trim() : null;
  let nextUnit: string | null = typeof unit === 'string' && unit.trim() ? unit.trim() : null;
  let nextStaff: string | null =
    typeof responsibleStaff === 'string' && responsibleStaff.trim() ? responsibleStaff.trim() : null;
  let missingFields: string[] = [];

  if (details && typeof details === 'object') {
    const detailObj = details as Record<string, unknown>;
    nextDetailJson = JSON.stringify(detailObj);
    if (nextRef === null && typeof detailObj.noRm === 'string') {
      nextRef = detailObj.noRm.trim();
    }
    if (nextUnit === null && typeof detailObj.fromRoom === 'string' && detailObj.fromRoom.trim()) {
      nextUnit = detailObj.fromRoom.trim();
    }
    if (nextStaff === null && typeof detailObj.mortuaryOfficerName === 'string' && detailObj.mortuaryOfficerName.trim()) {
      nextStaff = detailObj.mortuaryOfficerName.trim();
    }
    missingFields = getMortuaryMissingFields(detailObj, {
      referenceNumber: nextRef ?? existing.reference_number,
      unit: nextUnit ?? existing.unit,
      responsibleStaff: nextStaff ?? existing.responsible_staff,
    });
    if (missingFields.length === 0) {
      computedCompletion = 'Selesai';
      computedStatus = 'Selesai';
    } else {
      computedCompletion = 'Belum Selesai';
      computedStatus = 'Dalam Penanganan';
    }
  }

  db.prepare(
    `UPDATE mortuary_records
     SET status = COALESCE(?, status),
         completion_status = COALESCE(?, completion_status),
         notes = COALESCE(?, notes),
         responsible_staff = COALESCE(?, responsible_staff),
         reference_number = COALESCE(?, reference_number),
         unit = COALESCE(?, unit),
         record_time = COALESCE(?, record_time),
         attachment_id = COALESCE(?, attachment_id),
         detail_json = COALESCE(?, detail_json),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    computedStatus,
    computedCompletion,
    typeof notes === 'string' ? notes : null,
    nextStaff,
    nextRef,
    nextUnit,
    typeof recordTime === 'string' && recordTime.trim() ? recordTime.trim() : null,
    typeof attachmentId === 'string' ? attachmentId : null,
    nextDetailJson,
    req.params.id,
  );
  syncMortuaryWarningRow(db, String(req.params.id));
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'mortuary',
    action: 'UPDATE',
    entityType: 'mortuary',
    entityId: existing.registration_id,
    details:
      nextDetailJson !== null
        ? missingFields.length === 0
          ? `Kelengkapan logbook mortuary ${existing.registration_id} selesai (hilang dari Warning List)`
          : `Pembaruan logbook mortuary ${existing.registration_id} (masih ${missingFields.length} kolom belum lengkap)`
        : `Pembaruan status catatan mortuary ${existing.registration_id}`,
  });
  res.json({ updated: true, isComplete: missingFields.length === 0, missingFields });
});

erpOpsRouter.delete('/mortuary/:id', requireErpAuth, requirePermission('mortuary', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM mortuary_records WHERE id = ?').run(req.params.id);
  db.prepare("DELETE FROM warning_list WHERE source_type = 'mortuary' AND source_id = ?").run(
    req.params.id,
  );
  res.json({ deleted: true });
});

// ==================== D2. MORTUARY CHECKLIST APD ====================
erpOpsRouter.get('/mortuary/apd-checklists', requireErpAuth, requirePermission('mortuary', 'view'), (_req, res) => {
  const db = getDb();
  const rows = (
    db
      .prepare('SELECT * FROM mortuary_apd_checklists ORDER BY check_date DESC, created_at DESC')
      .all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    checklistCode: String(r.checklist_code),
    checkDate: String(r.check_date),
    shift: String(r.shift),
    inspector: String(r.inspector),
    officerName: String(r.officer_name),
    items: JSON.parse(String(r.items_json || '[]')),
    score: Number(r.score),
    status: String(r.status),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
  }));
  res.json({ records: rows });
});

erpOpsRouter.post('/mortuary/apd-checklists', requireErpAuth, requirePermission('mortuary', 'create'), (req: ErpAuthRequest, res) => {
  const { checkDate, shift, inspector, officerName, items, notes } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Daftar item Checklist APD wajib diisi.' });
    return;
  }
  const normalizedItems = items.map((it: { item?: unknown; checked?: unknown; note?: unknown }) => ({
    item: typeof it?.item === 'string' ? it.item : 'Item APD',
    checked: Boolean(it?.checked),
    note: typeof it?.note === 'string' ? it.note : '',
  }));
  const checkedCount = normalizedItems.filter((i) => i.checked).length;
  const score = Math.round((checkedCount / normalizedItems.length) * 100);
  const status = score === 100 ? 'Lengkap' : score >= 75 ? 'Perlu Penggantian' : 'Tidak Lengkap';

  const db = getDb();
  const id = `apd-${crypto.randomUUID().slice(0, 6)}`;
  const checklistCode = `APD-MOR-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  const validShift = shift === 'Siang' || shift === 'Malam' ? shift : 'Pagi';

  db.prepare(
    `INSERT INTO mortuary_apd_checklists (id, checklist_code, check_date, shift, inspector, officer_name, items_json, score, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    checklistCode,
    typeof checkDate === 'string' && checkDate ? checkDate : new Date().toISOString().slice(0, 10),
    validShift,
    typeof inspector === 'string' && inspector.trim() ? inspector.trim() : req.erpUser!.name,
    typeof officerName === 'string' && officerName.trim() ? officerName.trim() : 'Petugas Kamar Jenazah',
    JSON.stringify(normalizedItems),
    score,
    status,
    typeof notes === 'string' ? notes.trim() : '',
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'mortuary',
    action: 'CREATE_APD_CHECKLIST',
    entityType: 'mortuary_apd_checklist',
    entityId: checklistCode,
    details: `Checklist APD Mortuary ${checklistCode} (Skor ${score}% · ${status})`,
  });

  res.status(201).json({ id, checklistCode, score, status });
});

erpOpsRouter.patch('/mortuary/apd-checklists/:id', requireErpAuth, requirePermission('mortuary', 'edit'), (req: ErpAuthRequest, res) => {
  const { items, notes, officerName } = req.body ?? {};
  const db = getDb();
  let itemsJson: string | null = null;
  let score: number | null = null;
  let status: string | null = null;

  if (Array.isArray(items) && items.length > 0) {
    const normalizedItems = items.map((it: { item?: unknown; checked?: unknown; note?: unknown }) => ({
      item: typeof it?.item === 'string' ? it.item : 'Item APD',
      checked: Boolean(it?.checked),
      note: typeof it?.note === 'string' ? it.note : '',
    }));
    const checkedCount = normalizedItems.filter((i) => i.checked).length;
    score = Math.round((checkedCount / normalizedItems.length) * 100);
    status = score === 100 ? 'Lengkap' : score >= 75 ? 'Perlu Penggantian' : 'Tidak Lengkap';
    itemsJson = JSON.stringify(normalizedItems);
  }

  db.prepare(
    `UPDATE mortuary_apd_checklists
     SET items_json = COALESCE(?, items_json),
         score = COALESCE(?, score),
         status = COALESCE(?, status),
         officer_name = COALESCE(?, officer_name),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    itemsJson,
    score,
    status,
    typeof officerName === 'string' && officerName.trim() ? officerName.trim() : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'mortuary',
    action: 'UPDATE_APD_CHECKLIST',
    entityType: 'mortuary_apd_checklist',
    entityId: String(req.params.id),
    details: `Pembaruan Checklist APD Mortuary`,
  });

  res.json({ updated: true });
});

erpOpsRouter.delete('/mortuary/apd-checklists/:id', requireErpAuth, requirePermission('mortuary', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM mortuary_apd_checklists WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// ==================== E. ASSET MANAGEMENT ====================
erpOpsRouter.get('/assets', requireErpAuth, requirePermission('assets', 'view'), (_req, res) => {
  const db = getDb();
  const assets = (
    db
      .prepare(
        `SELECT a.*, c.name AS category_name, l.name AS location_name, d.name AS department_name
         FROM assets a
         JOIN asset_categories c ON a.category_id = c.id
         JOIN locations l ON a.location_id = l.id
         JOIN departments d ON a.department_id = d.id
         ORDER BY a.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((a) => ({
    id: a.id,
    assetCode: a.asset_code,
    name: a.name,
    categoryId: a.category_id,
    categoryName: a.category_name,
    description: a.description,
    locationId: a.location_id,
    locationName: a.location_name,
    departmentId: a.department_id,
    departmentName: a.department_name,
    purchaseDate: a.purchase_date,
    purchaseValue: a.purchase_value,
    condition: a.condition,
    responsiblePerson: a.responsible_person,
    status: a.status,
    photoUrl: a.photo_url,
    qrCode: a.qr_code,
    notes: a.notes,
    createdAt: a.created_at,
  }));

  const transfers = (
    db
      .prepare(
        `SELECT t.*, a.asset_code, a.name AS asset_name
         FROM asset_transfers t JOIN assets a ON t.asset_id = a.id
         ORDER BY t.transfer_date DESC, t.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((t) => ({
    id: t.id,
    assetId: t.asset_id,
    assetCode: t.asset_code,
    assetName: t.asset_name,
    fromLocation: t.from_location,
    toLocation: t.to_location,
    fromDepartment: t.from_department,
    toDepartment: t.to_department,
    transferDate: t.transfer_date,
    transferredBy: t.transferred_by,
    notes: t.notes,
  }));

  const maintenance = (
    db
      .prepare(
        `SELECT m.*, a.asset_code, a.name AS asset_name
         FROM asset_maintenance m JOIN assets a ON m.asset_id = a.id
         ORDER BY m.maintenance_date DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((m) => ({
    id: m.id,
    assetId: m.asset_id,
    assetCode: m.asset_code,
    assetName: m.asset_name,
    maintenanceDate: m.maintenance_date,
    maintenanceType: m.maintenance_type,
    vendor: m.vendor,
    cost: m.cost,
    status: m.status,
    notes: m.notes,
  }));

  res.json({ assets, transfers, maintenance });
});

erpOpsRouter.post('/assets', requireErpAuth, requirePermission('assets', 'create'), (req: ErpAuthRequest, res) => {
  const { assetCode, name, categoryId, description, locationId, departmentId, purchaseDate, purchaseValue, condition, responsiblePerson, photoUrl, notes } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof categoryId !== 'string' || typeof locationId !== 'string' || typeof departmentId !== 'string') {
    res.status(400).json({ error: 'Nama aset, kategori, lokasi, dan departemen wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `ast-${crypto.randomUUID().slice(0, 6)}`;
  const code = typeof assetCode === 'string' && assetCode.trim()
    ? assetCode.trim().toUpperCase()
    : `AST-GA-${String(Math.floor(100 + Math.random() * 899))}`;
  const qr = `GAQR:${code}`;

  db.prepare(
    `INSERT INTO assets (id, asset_code, name, category_id, description, location_id, department_id, purchase_date, purchase_value, condition, responsible_person, status, photo_url, qr_code, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Aktif', ?, ?, ?)`,
  ).run(
    id,
    code,
    name.trim(),
    categoryId,
    typeof description === 'string' ? description.trim() : '',
    locationId,
    departmentId,
    typeof purchaseDate === 'string' && purchaseDate ? purchaseDate : new Date().toISOString().slice(0, 10),
    Number(purchaseValue) || 0,
    typeof condition === 'string' ? condition : 'Baik',
    typeof responsiblePerson === 'string' ? responsiblePerson.trim() : req.erpUser!.name,
    typeof photoUrl === 'string' ? photoUrl : '',
    qr,
    typeof notes === 'string' ? notes.trim() : '',
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'assets',
    action: 'CREATE',
    entityType: 'asset',
    entityId: code,
    details: `Registrasi aset baru ${name.trim()} (${code})`,
  });
  res.status(201).json({ id, assetCode: code, qrCode: qr });
});

erpOpsRouter.patch('/assets/:id', requireErpAuth, requirePermission('assets', 'edit'), (req: ErpAuthRequest, res) => {
  const { name, condition, status, responsiblePerson, notes, purchaseValue, photoUrl } = req.body ?? {};
  const db = getDb();
  db.prepare(
    `UPDATE assets
     SET name = COALESCE(?, name),
         condition = COALESCE(?, condition),
         status = COALESCE(?, status),
         responsible_person = COALESCE(?, responsible_person),
         notes = COALESCE(?, notes),
         purchase_value = COALESCE(?, purchase_value),
         photo_url = COALESCE(?, photo_url),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    typeof name === 'string' ? name.trim() : null,
    typeof condition === 'string' ? condition : null,
    typeof status === 'string' ? status : null,
    typeof responsiblePerson === 'string' ? responsiblePerson : null,
    typeof notes === 'string' ? notes : null,
    typeof purchaseValue === 'number' ? purchaseValue : null,
    typeof photoUrl === 'string' ? photoUrl : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'assets',
    action: 'UPDATE',
    entityType: 'asset',
    entityId: String(req.params.id),
    details: `Memperbarui data aset`,
  });
  res.json({ updated: true });
});

erpOpsRouter.post('/assets/:id/transfer', requireErpAuth, requirePermission('assets', 'edit'), (req: ErpAuthRequest, res) => {
  const { toLocationId, toDepartmentId, transferDate, notes } = req.body ?? {};
  const db = getDb();
  const asset = db
    .prepare(
      `SELECT a.*, l.name AS loc_name, d.name AS dept_name
       FROM assets a JOIN locations l ON a.location_id = l.id JOIN departments d ON a.department_id = d.id
       WHERE a.id = ?`,
    )
    .get(req.params.id) as { asset_code: string; loc_name: string; dept_name: string } | undefined;
  const toLoc = db.prepare('SELECT id, name FROM locations WHERE id = ?').get(toLocationId) as { id: string; name: string } | undefined;
  const toDept = db.prepare('SELECT id, name FROM departments WHERE id = ?').get(toDepartmentId) as { id: string; name: string } | undefined;

  if (!asset || !toLoc || !toDept) {
    res.status(400).json({ error: 'Aset, lokasi tujuan, atau departemen tujuan tidak valid.' });
    return;
  }

  const trfId = `trf-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare(
    `INSERT INTO asset_transfers (id, asset_id, from_location, to_location, from_department, to_department, transfer_date, transferred_by, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    trfId,
    req.params.id,
    asset.loc_name,
    toLoc.name,
    asset.dept_name,
    toDept.name,
    typeof transferDate === 'string' && transferDate ? transferDate : new Date().toISOString().slice(0, 10),
    req.erpUser!.name,
    typeof notes === 'string' ? notes.trim() : '',
  );

  db.prepare(
    `UPDATE assets SET location_id = ?, department_id = ?, status = 'Dipindahkan', updated_at = datetime('now') WHERE id = ?`,
  ).run(toLoc.id, toDept.id, req.params.id);

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'assets',
    action: 'TRANSFER',
    entityType: 'asset',
    entityId: asset.asset_code,
    details: `Mutasi aset ${asset.asset_code} dari ${asset.loc_name} ke ${toLoc.name}`,
  });
  res.status(201).json({ id: trfId });
});

erpOpsRouter.post('/assets/:id/maintenance', requireErpAuth, requirePermission('assets', 'edit'), (req: ErpAuthRequest, res) => {
  const { maintenanceDate, maintenanceType, vendor, cost, status, notes } = req.body ?? {};
  const db = getDb();
  const asset = db.prepare('SELECT asset_code FROM assets WHERE id = ?').get(req.params.id) as { asset_code: string } | undefined;
  if (!asset) {
    res.status(404).json({ error: 'Aset tidak ditemukan.' });
    return;
  }
  const mntId = `amnt-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare(
    `INSERT INTO asset_maintenance (id, asset_id, maintenance_date, maintenance_type, vendor, cost, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    mntId,
    req.params.id,
    typeof maintenanceDate === 'string' && maintenanceDate ? maintenanceDate : new Date().toISOString().slice(0, 10),
    typeof maintenanceType === 'string' && maintenanceType ? maintenanceType : 'Perawatan Berkala',
    typeof vendor === 'string' ? vendor.trim() : '',
    Number(cost) || 0,
    typeof status === 'string' ? status : 'Proses',
    typeof notes === 'string' ? notes.trim() : '',
  );
  if (status !== 'Selesai') {
    db.prepare(`UPDATE assets SET status = 'Pemeliharaan', updated_at = datetime('now') WHERE id = ?`).run(req.params.id);
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'assets',
    action: 'MAINTENANCE',
    entityType: 'asset',
    entityId: asset.asset_code,
    details: `Pencatatan pemeliharaan aset ${asset.asset_code}`,
  });
  res.status(201).json({ id: mntId });
});

// ==================== F & G. PARKING & ACCESS CARDS ====================
erpOpsRouter.get('/parking-cards', requireErpAuth, requirePermission('parking-cards', 'view'), (_req, res) => {
  const db = getDb();
  const cards = (
    db
      .prepare(
        `SELECT c.*, d.name AS department_name
         FROM parking_cards c LEFT JOIN departments d ON c.department_id = d.id
         ORDER BY c.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((c) => ({
    id: c.id,
    cardNumber: c.card_number,
    holderName: c.holder_name,
    employeeId: c.employee_id,
    departmentId: c.department_id,
    departmentName: c.department_name ?? 'General Affairs',
    vehiclePlate: c.vehicle_plate,
    cardType: c.card_type,
    registrationDate: c.registration_date,
    activationDate: c.activation_date,
    expirationDate: c.expiration_date,
    status: c.status,
    responsibleStaff: c.responsible_staff,
    notes: c.notes,
  }));
  const history = (
    db.prepare("SELECT * FROM card_history WHERE card_kind = 'parking' ORDER BY created_at DESC LIMIT 60").all() as Array<Record<string, unknown>>
  ).map((h) => ({
    id: h.id,
    cardKind: h.card_kind,
    cardId: h.card_id,
    action: h.action,
    actor: h.actor,
    notes: h.notes,
    createdAt: h.created_at,
  }));
  res.json({ cards, history });
});

erpOpsRouter.post('/parking-cards', requireErpAuth, requirePermission('parking-cards', 'create'), (req: ErpAuthRequest, res) => {
  const { cardNumber, holderName, employeeId, departmentId, vehiclePlate, cardType, expirationDate, notes } = req.body ?? {};
  if (typeof holderName !== 'string' || !holderName.trim() || typeof vehiclePlate !== 'string') {
    res.status(400).json({ error: 'Nama pemegang kartu dan plat nomor wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `pkc-${crypto.randomUUID().slice(0, 6)}`;
  const num = typeof cardNumber === 'string' && cardNumber.trim()
    ? cardNumber.trim().toUpperCase()
    : `PRK-2026-${String(Math.floor(100 + Math.random() * 899))}`;
  const today = new Date().toISOString().slice(0, 10);

  db.prepare(
    `INSERT INTO parking_cards (id, card_number, holder_name, employee_id, department_id, vehicle_plate, card_type, registration_date, activation_date, expiration_date, status, responsible_staff, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)`,
  ).run(
    id,
    num,
    holderName.trim(),
    typeof employeeId === 'string' ? employeeId.trim() : 'EMP-NEW',
    typeof departmentId === 'string' && departmentId ? departmentId : 'dept-ga',
    vehiclePlate.trim().toUpperCase(),
    typeof cardType === 'string' && cardType ? cardType : 'Kartu Member Karyawan',
    today,
    today,
    typeof expirationDate === 'string' && expirationDate ? expirationDate : '2027-11-30',
    req.erpUser!.name,
    typeof notes === 'string' ? notes.trim() : '',
  );

  db.prepare("INSERT INTO card_history (id, card_kind, card_id, action, actor, notes) VALUES (?, 'parking', ?, 'Registrasi & Aktivasi', ?, ?)").run(
    `ch-${crypto.randomUUID().slice(0, 6)}`,
    id,
    req.erpUser!.name,
    `Kartu ${num} diterbitkan untuk ${holderName.trim()}`,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'parking-cards',
    action: 'REGISTER',
    entityType: 'parking_card',
    entityId: num,
    details: `Registrasi kartu parkir ${num} (${holderName.trim()})`,
  });
  res.status(201).json({ id, cardNumber: num });
});

erpOpsRouter.post('/parking-cards/:id/action', requireErpAuth, requirePermission('parking-cards', 'edit'), (req: ErpAuthRequest, res) => {
  const { action, notes, replacementCardNumber } = req.body ?? {};
  const statusMap: Record<string, string> = {
    activate: 'Active',
    deactivate: 'Inactive',
    block: 'Blocked',
    lost: 'Lost',
    return: 'Returned',
    replace: 'Active',
  };
  const nextStatus = statusMap[String(action)];
  if (!nextStatus) {
    res.status(400).json({ error: 'Aksi kartu tidak dikenali.' });
    return;
  }
  const db = getDb();
  const card = db.prepare('SELECT * FROM parking_cards WHERE id = ?').get(req.params.id) as { card_number: string } | undefined;
  if (!card) {
    res.status(404).json({ error: 'Kartu parkir tidak ditemukan.' });
    return;
  }

  if (action === 'replace' && typeof replacementCardNumber === 'string' && replacementCardNumber.trim()) {
    db.prepare(
      `UPDATE parking_cards SET card_number = ?, status = 'Active', activation_date = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(replacementCardNumber.trim().toUpperCase(), new Date().toISOString().slice(0, 10), notes ?? '', req.params.id);
  } else {
    db.prepare(
      `UPDATE parking_cards SET status = ?, activation_date = CASE WHEN ? = 'Active' THEN COALESCE(activation_date, ?) ELSE activation_date END, notes = COALESCE(NULLIF(?, ''), notes), updated_at = datetime('now') WHERE id = ?`,
    ).run(nextStatus, nextStatus, new Date().toISOString().slice(0, 10), notes ?? '', req.params.id);
  }

  db.prepare("INSERT INTO card_history (id, card_kind, card_id, action, actor, notes) VALUES (?, 'parking', ?, ?, ?, ?)").run(
    `ch-${crypto.randomUUID().slice(0, 6)}`,
    req.params.id,
    `Status -> ${nextStatus}`,
    req.erpUser!.name,
    typeof notes === 'string' ? notes : '',
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'parking-cards',
    action: String(action).toUpperCase(),
    entityType: 'parking_card',
    entityId: card.card_number,
    details: `Kartu parkir ${card.card_number} diubah menjadi ${nextStatus}`,
  });
  res.json({ updated: true, status: nextStatus });
});

erpOpsRouter.get('/access-cards', requireErpAuth, requirePermission('access-cards', 'view'), (_req, res) => {
  const db = getDb();
  const cards = (
    db
      .prepare(
        `SELECT c.*, d.name AS department_name
         FROM access_cards c LEFT JOIN departments d ON c.department_id = d.id
         ORDER BY c.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((c) => ({
    id: c.id,
    cardNumber: c.card_number,
    holderName: c.holder_name,
    employeeId: c.employee_id,
    departmentId: c.department_id,
    departmentName: c.department_name ?? 'General Affairs',
    accessLevel: c.access_level,
    accessLocation: c.access_location,
    registrationDate: c.registration_date,
    activationDate: c.activation_date,
    expirationDate: c.expiration_date,
    status: c.status,
    responsibleStaff: c.responsible_staff,
    notes: c.notes,
  }));
  const history = (
    db.prepare("SELECT * FROM card_history WHERE card_kind = 'access' ORDER BY created_at DESC LIMIT 60").all() as Array<Record<string, unknown>>
  ).map((h) => ({
    id: h.id,
    cardKind: h.card_kind,
    cardId: h.card_id,
    action: h.action,
    actor: h.actor,
    notes: h.notes,
    createdAt: h.created_at,
  }));
  res.json({ cards, history });
});

erpOpsRouter.post('/access-cards', requireErpAuth, requirePermission('access-cards', 'create'), (req: ErpAuthRequest, res) => {
  const { cardNumber, holderName, employeeId, departmentId, accessLevel, accessLocation, expirationDate, notes } = req.body ?? {};
  if (typeof holderName !== 'string' || !holderName.trim()) {
    res.status(400).json({ error: 'Nama pemegang kartu akses wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `acc-${crypto.randomUUID().slice(0, 6)}`;
  const num = typeof cardNumber === 'string' && cardNumber.trim()
    ? cardNumber.trim().toUpperCase()
    : `ACC-2026-${String(Math.floor(100 + Math.random() * 899))}`;
  const today = new Date().toISOString().slice(0, 10);

  db.prepare(
    `INSERT INTO access_cards (id, card_number, holder_name, employee_id, department_id, access_level, access_location, registration_date, activation_date, expiration_date, status, responsible_staff, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)`,
  ).run(
    id,
    num,
    holderName.trim(),
    typeof employeeId === 'string' ? employeeId.trim() : 'EMP-NEW',
    typeof departmentId === 'string' && departmentId ? departmentId : 'dept-ga',
    typeof accessLevel === 'string' && accessLevel ? accessLevel : 'Level 3 — Area Umum & Kantor GA',
    typeof accessLocation === 'string' && accessLocation ? accessLocation : 'Gedung Utama',
    today,
    today,
    typeof expirationDate === 'string' && expirationDate ? expirationDate : '2027-11-30',
    req.erpUser!.name,
    typeof notes === 'string' ? notes.trim() : '',
  );

  db.prepare("INSERT INTO card_history (id, card_kind, card_id, action, actor, notes) VALUES (?, 'access', ?, 'Registrasi & Aktivasi', ?, ?)").run(
    `ch-${crypto.randomUUID().slice(0, 6)}`,
    id,
    req.erpUser!.name,
    `Kartu akses ${num} aktif (${accessLevel ?? 'Level 3'})`,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'access-cards',
    action: 'REGISTER',
    entityType: 'access_card',
    entityId: num,
    details: `Registrasi kartu akses ${num} (${holderName.trim()})`,
  });
  res.status(201).json({ id, cardNumber: num });
});

erpOpsRouter.post('/access-cards/:id/action', requireErpAuth, requirePermission('access-cards', 'edit'), (req: ErpAuthRequest, res) => {
  const { action, notes, accessLevel, accessLocation, replacementCardNumber } = req.body ?? {};
  const statusMap: Record<string, string> = {
    activate: 'Active',
    deactivate: 'Inactive',
    block: 'Blocked',
    return: 'Returned',
    lost: 'Lost',
    replace: 'Active',
    update_level: 'Active',
  };
  const nextStatus = statusMap[String(action)];
  if (!nextStatus) {
    res.status(400).json({ error: 'Aksi kartu akses tidak dikenali.' });
    return;
  }
  const db = getDb();
  const card = db.prepare('SELECT * FROM access_cards WHERE id = ?').get(req.params.id) as { card_number: string; status: string } | undefined;
  if (!card) {
    res.status(404).json({ error: 'Kartu akses tidak ditemukan.' });
    return;
  }

  if (action === 'update_level') {
    db.prepare(
      `UPDATE access_cards SET access_level = COALESCE(?, access_level), access_location = COALESCE(?, access_location), updated_at = datetime('now') WHERE id = ?`,
    ).run(accessLevel ?? null, accessLocation ?? null, req.params.id);
  } else if (action === 'replace' && typeof replacementCardNumber === 'string' && replacementCardNumber.trim()) {
    db.prepare(
      `UPDATE access_cards SET card_number = ?, status = 'Active', notes = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(replacementCardNumber.trim().toUpperCase(), notes ?? '', req.params.id);
  } else {
    db.prepare(`UPDATE access_cards SET status = ?, notes = COALESCE(NULLIF(?, ''), notes), updated_at = datetime('now') WHERE id = ?`).run(
      nextStatus,
      notes ?? '',
      req.params.id,
    );
  }

  db.prepare("INSERT INTO card_history (id, card_kind, card_id, action, actor, notes) VALUES (?, 'access', ?, ?, ?, ?)").run(
    `ch-${crypto.randomUUID().slice(0, 6)}`,
    req.params.id,
    action === 'update_level' ? `Ubah Level Akses -> ${accessLevel}` : `Status -> ${nextStatus}`,
    req.erpUser!.name,
    typeof notes === 'string' ? notes : '',
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'access-cards',
    action: String(action).toUpperCase(),
    entityType: 'access_card',
    entityId: card.card_number,
    details: `Pembaruan kartu akses ${card.card_number}`,
  });
  res.json({ updated: true });
});

// ==================== H. FLEET MANAGEMENT (9 VEHICLES) ====================
erpOpsRouter.get('/fleet', requireErpAuth, requirePermission('fleet', 'view'), (_req, res) => {
  const db = getDb();
  const vehicles = (
    db
      .prepare(
        `SELECT v.*, d.name AS department_name
         FROM vehicles v LEFT JOIN departments d ON v.department_id = d.id
         ORDER BY v.vehicle_code ASC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((v) => ({
    id: v.id,
    vehicleCode: v.vehicle_code,
    name: v.name,
    plateNumber: v.plate_number,
    brand: v.brand,
    model: v.model,
    vehicleType: v.vehicle_type,
    year: v.year,
    driver: v.driver,
    departmentId: v.department_id,
    departmentName: v.department_name ?? 'General Affairs',
    fuelType: v.fuel_type,
    currentOdometer: v.current_odometer,
    status: v.status,
    taxDueDate: v.tax_due_date,
    serviceDueDate: v.service_due_date,
    insurance: v.insurance,
    notes: v.notes,
  }));

  const usage = (
    db
      .prepare(
        `SELECT u.*, v.vehicle_code, v.name AS vehicle_name, v.plate_number, d.name AS department_name
         FROM vehicle_usage u
         JOIN vehicles v ON u.vehicle_id = v.id
         LEFT JOIN departments d ON u.department_id = d.id
         ORDER BY u.usage_date DESC, u.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((u) => ({
    id: u.id,
    usageCode: u.usage_code,
    vehicleId: u.vehicle_id,
    vehicleCode: u.vehicle_code,
    vehicleName: u.vehicle_name,
    plateNumber: u.plate_number,
    driver: u.driver,
    requester: u.requester,
    departmentId: u.department_id,
    departmentName: u.department_name ?? 'General Affairs',
    destination: u.destination,
    purpose: u.purpose,
    usageDate: u.usage_date,
    departureTime: u.departure_time,
    returnTime: u.return_time,
    initialOdometer: u.initial_odometer,
    finalOdometer: u.final_odometer,
    distance: u.distance,
    fuelLiters: u.fuel_liters,
    cost: u.cost,
    approvalStatus: u.approval_status,
    remarks: u.remarks,
  }));

  res.json({ vehicles, usage });
});

erpOpsRouter.patch('/fleet/vehicles/:id', requireErpAuth, requirePermission('fleet', 'edit'), (req: ErpAuthRequest, res) => {
  const { driver, status, currentOdometer, insurance, notes, taxDueDate, serviceDueDate } = req.body ?? {};
  const db = getDb();
  db.prepare(
    `UPDATE vehicles
     SET driver = COALESCE(?, driver),
         status = COALESCE(?, status),
         current_odometer = COALESCE(?, current_odometer),
         insurance = COALESCE(?, insurance),
         notes = COALESCE(?, notes),
         tax_due_date = COALESCE(?, tax_due_date),
         service_due_date = COALESCE(?, service_due_date),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    typeof driver === 'string' ? driver.trim() : null,
    typeof status === 'string' ? status : null,
    typeof currentOdometer === 'number' ? currentOdometer : null,
    typeof insurance === 'string' ? insurance : null,
    typeof notes === 'string' ? notes : null,
    typeof taxDueDate === 'string' ? taxDueDate : null,
    typeof serviceDueDate === 'string' ? serviceDueDate : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'fleet',
    action: 'UPDATE',
    entityType: 'vehicle',
    entityId: String(req.params.id),
    details: `Pembaruan data unit armada`,
  });
  res.json({ updated: true });
});

erpOpsRouter.post('/fleet/usage', requireErpAuth, requirePermission('fleet', 'create'), (req: ErpAuthRequest, res) => {
  const { vehicleId, driver, requester, departmentId, destination, purpose, usageDate, departureTime, returnTime, initialOdometer, finalOdometer, fuelLiters, cost, remarks } = req.body ?? {};
  if (typeof vehicleId !== 'string' || typeof destination !== 'string' || !destination.trim()) {
    res.status(400).json({ error: 'Kendaraan dan tujuan perjalanan wajib diisi.' });
    return;
  }
  const db = getDb();
  const vehicle = db.prepare('SELECT vehicle_code, current_odometer FROM vehicles WHERE id = ?').get(vehicleId) as
    | { vehicle_code: string; current_odometer: number }
    | undefined;
  if (!vehicle) {
    res.status(404).json({ error: 'Kendaraan tidak ditemukan.' });
    return;
  }
  const initOdo = Number(initialOdometer) || vehicle.current_odometer;
  const finalOdo = Number(finalOdometer) || initOdo;
  const distance = calculateDistance(initOdo, finalOdo);

  const id = `usg-${crypto.randomUUID().slice(0, 6)}`;
  const usageCode = `USG-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;

  db.prepare(
    `INSERT INTO vehicle_usage (id, usage_code, vehicle_id, driver, requester, department_id, destination, purpose, usage_date, departure_time, return_time, initial_odometer, final_odometer, distance, fuel_liters, cost, approval_status, remarks)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu', ?)`,
  ).run(
    id,
    usageCode,
    vehicleId,
    typeof driver === 'string' && driver.trim() ? driver.trim() : 'Dedi Kurniawan',
    typeof requester === 'string' && requester.trim() ? requester.trim() : req.erpUser!.name,
    typeof departmentId === 'string' && departmentId ? departmentId : 'dept-ga',
    destination.trim(),
    typeof purpose === 'string' ? purpose.trim() : 'Tugas Operasional',
    typeof usageDate === 'string' && usageDate ? usageDate : new Date().toISOString().slice(0, 10),
    typeof departureTime === 'string' && departureTime ? departureTime : '08:00',
    typeof returnTime === 'string' ? returnTime : '',
    initOdo,
    finalOdo,
    distance,
    Number(fuelLiters) || 0,
    Number(cost) || 0,
    typeof remarks === 'string' ? remarks.trim() : '',
  );

  if (finalOdo > vehicle.current_odometer) {
    db.prepare(`UPDATE vehicles SET current_odometer = ?, updated_at = datetime('now') WHERE id = ?`).run(finalOdo, vehicleId);
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'fleet',
    action: 'TRIP',
    entityType: 'vehicle_usage',
    entityId: usageCode,
    details: `${vehicle.vehicle_code} ke ${destination.trim()} (${distance} km)`,
  });
  res.status(201).json({ id, usageCode, distance });
});

erpOpsRouter.patch('/fleet/usage/:id', requireErpAuth, requirePermission('fleet', 'approve'), (req: ErpAuthRequest, res) => {
  const { approvalStatus } = req.body ?? {};
  if (!['Menunggu', 'Disetujui', 'Ditolak', 'Selesai'].includes(approvalStatus)) {
    res.status(400).json({ error: 'Status persetujuan tidak valid.' });
    return;
  }
  const db = getDb();
  const usage = db.prepare('SELECT vehicle_id, usage_code FROM vehicle_usage WHERE id = ?').get(req.params.id) as
    | { vehicle_id: string; usage_code: string }
    | undefined;
  if (!usage) {
    res.status(404).json({ error: 'Data penggunaan tidak ditemukan.' });
    return;
  }
  db.prepare('UPDATE vehicle_usage SET approval_status = ? WHERE id = ?').run(approvalStatus, req.params.id);
  if (approvalStatus === 'Disetujui') {
    db.prepare(`UPDATE vehicles SET status = 'In Use' WHERE id = ?`).run(usage.vehicle_id);
  } else if (approvalStatus === 'Selesai') {
    db.prepare(`UPDATE vehicles SET status = 'Available' WHERE id = ?`).run(usage.vehicle_id);
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'fleet',
    action: 'APPROVE',
    entityType: 'vehicle_usage',
    entityId: usage.usage_code,
    details: `Status perjalanan ${usage.usage_code} -> ${approvalStatus}`,
  });
  res.json({ updated: true });
});

// ==================== I. VEHICLE MAINTENANCE ====================
erpOpsRouter.get('/vehicle-maintenance', requireErpAuth, requirePermission('vehicle-maintenance', 'view'), (_req, res) => {
  const db = getDb();
  const records = (
    db
      .prepare(
        `SELECT m.*, v.vehicle_code, v.name AS vehicle_name, v.plate_number
         FROM vehicle_maintenance m JOIN vehicles v ON m.vehicle_id = v.id
         ORDER BY m.next_service_date ASC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((m) => ({
    id: m.id,
    maintenanceCode: m.maintenance_code,
    vehicleId: m.vehicle_id,
    vehicleCode: m.vehicle_code,
    vehicleName: m.vehicle_name,
    plateNumber: m.plate_number,
    serviceType: m.service_type,
    serviceDate: m.service_date,
    odometer: m.odometer,
    workshop: m.workshop,
    serviceCost: m.service_cost,
    nextServiceDate: m.next_service_date,
    nextServiceOdometer: m.next_service_odometer,
    status: m.status,
    invoiceRef: m.invoice_ref,
    notes: m.notes,
  }));
  res.json({ records });
});

erpOpsRouter.post('/vehicle-maintenance', requireErpAuth, requirePermission('vehicle-maintenance', 'create'), (req: ErpAuthRequest, res) => {
  const { vehicleId, serviceType, serviceDate, odometer, workshop, serviceCost, nextServiceDate, nextServiceOdometer, status, invoiceRef, notes } = req.body ?? {};
  if (typeof vehicleId !== 'string' || typeof serviceType !== 'string' || typeof nextServiceDate !== 'string') {
    res.status(400).json({ error: 'Kendaraan, jenis servis, dan tanggal servis berikutnya wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `mnt-${crypto.randomUUID().slice(0, 6)}`;
  const code = `MNT-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  db.prepare(
    `INSERT INTO vehicle_maintenance (id, maintenance_code, vehicle_id, service_type, service_date, odometer, workshop, service_cost, next_service_date, next_service_odometer, status, invoice_ref, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    vehicleId,
    serviceType.trim(),
    typeof serviceDate === 'string' && serviceDate ? serviceDate : new Date().toISOString().slice(0, 10),
    Number(odometer) || 0,
    typeof workshop === 'string' ? workshop.trim() : '',
    Number(serviceCost) || 0,
    nextServiceDate,
    Number(nextServiceOdometer) || 0,
    typeof status === 'string' ? status : 'Planned',
    typeof invoiceRef === 'string' ? invoiceRef.trim() : '',
    typeof notes === 'string' ? notes.trim() : '',
  );
  if (status === 'In Progress') {
    db.prepare(`UPDATE vehicles SET status = 'Maintenance' WHERE id = ?`).run(vehicleId);
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'vehicle-maintenance',
    action: 'CREATE',
    entityType: 'vehicle_maintenance',
    entityId: code,
    details: `Jadwal servis ${code} (${serviceType.trim()})`,
  });
  res.status(201).json({ id, maintenanceCode: code });
});

erpOpsRouter.patch('/vehicle-maintenance/:id', requireErpAuth, requirePermission('vehicle-maintenance', 'edit'), (req, res) => {
  const { status, serviceCost, invoiceRef, notes } = req.body ?? {};
  const db = getDb();
  db.prepare(
    `UPDATE vehicle_maintenance
     SET status = COALESCE(?, status),
         service_cost = COALESCE(?, service_cost),
         invoice_ref = COALESCE(?, invoice_ref),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    typeof status === 'string' ? status : null,
    typeof serviceCost === 'number' ? serviceCost : null,
    typeof invoiceRef === 'string' ? invoiceRef : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  res.json({ updated: true });
});

erpOpsRouter.delete('/vehicle-maintenance/:id', requireErpAuth, requirePermission('vehicle-maintenance', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare(`DELETE FROM vehicle_maintenance WHERE id = ?`).run(req.params.id);
  res.json({ deleted: true });
});

// ==================== I2. VEHICLE WASH SCHEDULES ====================
erpOpsRouter.get('/vehicle-wash', requireErpAuth, requirePermission('vehicle-maintenance', 'view'), (_req, res) => {
  const db = getDb();
  const records = (
    db
      .prepare(
        `SELECT w.*, v.vehicle_code, v.name AS vehicle_name, v.plate_number
         FROM vehicle_wash_schedules w JOIN vehicles v ON w.vehicle_id = v.id
         ORDER BY w.wash_date DESC, w.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((w) => ({
    id: w.id,
    washCode: w.wash_code,
    vehicleId: w.vehicle_id,
    vehicleCode: w.vehicle_code,
    vehicleName: w.vehicle_name,
    plateNumber: w.plate_number,
    washDate: w.wash_date,
    washType: w.wash_type,
    location: w.location,
    pic: w.pic,
    status: w.status,
    notes: w.notes,
  }));
  res.json({ records });
});

erpOpsRouter.post('/vehicle-wash', requireErpAuth, requirePermission('vehicle-maintenance', 'create'), (req: ErpAuthRequest, res) => {
  const { vehicleId, washDate, washType, location, pic, status, notes } = req.body ?? {};
  if (typeof vehicleId !== 'string' || !vehicleId || typeof washDate !== 'string' || !washDate) {
    res.status(400).json({ error: 'Kendaraan dan tanggal pencucian wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `wsh-${crypto.randomUUID().slice(0, 8)}`;
  const code = `WSH-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  const validStatuses = ['Terjadwal', 'Selesai', 'Belum Terlaksana', 'Tidak Sesuai'];
  const safeStatus = typeof status === 'string' && validStatuses.includes(status) ? status : 'Terjadwal';
  db.prepare(
    `INSERT INTO vehicle_wash_schedules (id, wash_code, vehicle_id, wash_date, wash_type, location, pic, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    vehicleId,
    washDate,
    typeof washType === 'string' && washType.trim() ? washType.trim() : 'Cuci Eksterior & Interior',
    typeof location === 'string' ? location.trim() : '',
    typeof pic === 'string' ? pic.trim() : req.erpUser!.name,
    safeStatus,
    typeof notes === 'string' ? notes.trim() : '',
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'vehicle-maintenance',
    action: 'CREATE',
    entityType: 'vehicle_wash_schedules',
    entityId: code,
    details: `Jadwal pencucian kendaraan ${code}`,
  });
  res.status(201).json({ id, washCode: code });
});

erpOpsRouter.patch('/vehicle-wash/:id', requireErpAuth, requirePermission('vehicle-maintenance', 'edit'), (req, res) => {
  const { status, notes } = req.body ?? {};
  const validStatuses = ['Terjadwal', 'Selesai', 'Belum Terlaksana', 'Tidak Sesuai'];
  const safeStatus = typeof status === 'string' && validStatuses.includes(status) ? status : null;
  const db = getDb();
  db.prepare(
    `UPDATE vehicle_wash_schedules
     SET status = COALESCE(?, status),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(safeStatus, typeof notes === 'string' ? notes : null, req.params.id);
  res.json({ updated: true });
});

erpOpsRouter.delete('/vehicle-wash/:id', requireErpAuth, requirePermission('vehicle-maintenance', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare(`DELETE FROM vehicle_wash_schedules WHERE id = ?`).run(req.params.id);
  res.json({ deleted: true });
});

// ==================== I3. VEHICLE CARD USAGE (RFID & ELEKTRONIK) ====================
erpOpsRouter.get('/vehicle-card-usage', requireErpAuth, requirePermission('fleet', 'view'), (req, res) => {
  const db = getDb();
  const cardType = typeof req.query.cardType === 'string' ? req.query.cardType : '';
  const sql =
    cardType === 'RFID' || cardType === 'Elektronik'
      ? `SELECT c.*, v.vehicle_code, v.name AS vehicle_name, v.plate_number
         FROM vehicle_card_usage c JOIN vehicles v ON c.vehicle_id = v.id
         WHERE c.card_type = ?
         ORDER BY c.usage_date DESC, c.created_at DESC`
      : `SELECT c.*, v.vehicle_code, v.name AS vehicle_name, v.plate_number
         FROM vehicle_card_usage c JOIN vehicles v ON c.vehicle_id = v.id
         ORDER BY c.usage_date DESC, c.created_at DESC`;
  const rows = (
    cardType === 'RFID' || cardType === 'Elektronik'
      ? db.prepare(sql).all(cardType)
      : db.prepare(sql).all()
  ) as Array<Record<string, unknown>>;
  const records = rows.map((c) => ({
    id: c.id,
    recordCode: c.record_code,
    cardType: c.card_type,
    cardNumber: c.card_number,
    vehicleId: c.vehicle_id,
    vehicleCode: c.vehicle_code,
    vehicleName: c.vehicle_name,
    plateNumber: c.plate_number,
    driver: c.driver,
    usageDate: c.usage_date,
    location: c.location,
    purpose: c.purpose,
    fuelLiters: c.fuel_liters,
    amount: c.amount,
    balanceAfter: c.balance_after,
    status: c.status,
    notes: c.notes,
  }));
  res.json({ records });
});

erpOpsRouter.post('/vehicle-card-usage', requireErpAuth, requirePermission('fleet', 'create'), (req: ErpAuthRequest, res) => {
  const { cardType, cardNumber, vehicleId, driver, usageDate, location, purpose, fuelLiters, amount, balanceAfter, status, notes } = req.body ?? {};
  if ((cardType !== 'RFID' && cardType !== 'Elektronik') || typeof vehicleId !== 'string' || !vehicleId || typeof usageDate !== 'string' || !usageDate) {
    res.status(400).json({ error: 'Tipe kartu (RFID/Elektronik), kendaraan, dan tanggal pemakaian wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `vcu-${crypto.randomUUID().slice(0, 8)}`;
  const prefix = cardType === 'RFID' ? 'RFID' : 'ELK';
  const code = `${prefix}-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  const validStatuses = ['Selesai', 'Belum Terlaksana', 'Tidak Sesuai'];
  const safeStatus = typeof status === 'string' && validStatuses.includes(status) ? status : 'Selesai';
  db.prepare(
    `INSERT INTO vehicle_card_usage (id, record_code, card_type, card_number, vehicle_id, driver, usage_date, location, purpose, fuel_liters, amount, balance_after, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    cardType,
    typeof cardNumber === 'string' ? cardNumber.trim() : '',
    vehicleId,
    typeof driver === 'string' ? driver.trim() : '',
    usageDate,
    typeof location === 'string' ? location.trim() : '',
    typeof purpose === 'string' ? purpose.trim() : '',
    Number(fuelLiters) || 0,
    Number(amount) || 0,
    Number(balanceAfter) || 0,
    safeStatus,
    typeof notes === 'string' ? notes.trim() : '',
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'fleet',
    action: 'CREATE',
    entityType: 'vehicle_card_usage',
    entityId: code,
    details: `Pemakaian Kartu ${cardType} ${code}`,
  });
  res.status(201).json({ id, recordCode: code });
});

erpOpsRouter.patch('/vehicle-card-usage/:id', requireErpAuth, requirePermission('fleet', 'edit'), (req, res) => {
  const { status, notes } = req.body ?? {};
  const validStatuses = ['Selesai', 'Belum Terlaksana', 'Tidak Sesuai'];
  const safeStatus = typeof status === 'string' && validStatuses.includes(status) ? status : null;
  const db = getDb();
  db.prepare(
    `UPDATE vehicle_card_usage
     SET status = COALESCE(?, status),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(safeStatus, typeof notes === 'string' ? notes : null, req.params.id);
  res.json({ updated: true });
});

erpOpsRouter.delete('/vehicle-card-usage/:id', requireErpAuth, requirePermission('fleet', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare(`DELETE FROM vehicle_card_usage WHERE id = ?`).run(req.params.id);
  res.json({ deleted: true });
});

// ==================== J. VEHICLE TAX ====================
erpOpsRouter.get('/vehicle-tax', requireErpAuth, requirePermission('vehicle-tax', 'view'), (_req, res) => {
  const db = getDb();
  const records = (
    db
      .prepare(
        `SELECT t.*, v.vehicle_code, v.name AS vehicle_name
         FROM vehicle_tax t JOIN vehicles v ON t.vehicle_id = v.id
         ORDER BY t.due_date ASC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((t) => ({
    id: t.id,
    taxCode: t.tax_code,
    vehicleId: t.vehicle_id,
    vehicleCode: t.vehicle_code,
    vehicleName: t.vehicle_name,
    plateNumber: t.plate_number,
    taxType: t.tax_type,
    dueDate: t.due_date,
    amount: t.amount,
    paymentStatus: t.payment_status,
    paymentDate: t.payment_date,
    paymentEvidence: t.payment_evidence,
    pic: t.pic,
    notes: t.notes,
  }));
  res.json({ records });
});

erpOpsRouter.post('/vehicle-tax', requireErpAuth, requirePermission('vehicle-tax', 'create'), (req: ErpAuthRequest, res) => {
  const { vehicleId, taxType, dueDate, amount, pic, notes } = req.body ?? {};
  const db = getDb();
  const veh = db.prepare('SELECT plate_number FROM vehicles WHERE id = ?').get(vehicleId) as { plate_number: string } | undefined;
  if (!veh || typeof taxType !== 'string' || typeof dueDate !== 'string') {
    res.status(400).json({ error: 'Kendaraan, jenis pajak, dan jatuh tempo wajib diisi.' });
    return;
  }
  const id = `tax-${crypto.randomUUID().slice(0, 6)}`;
  const code = `TAX-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  db.prepare(
    `INSERT INTO vehicle_tax (id, tax_code, vehicle_id, plate_number, tax_type, due_date, amount, payment_status, pic, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Belum Bayar', ?, ?)`,
  ).run(id, code, vehicleId, veh.plate_number, taxType.trim(), dueDate, Number(amount) || 0, typeof pic === 'string' ? pic.trim() : req.erpUser!.name, typeof notes === 'string' ? notes.trim() : '');
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'vehicle-tax',
    action: 'CREATE',
    entityType: 'vehicle_tax',
    entityId: code,
    details: `Jadwal pajak ${veh.plate_number} jatuh tempo ${dueDate}`,
  });
  res.status(201).json({ id, taxCode: code });
});

erpOpsRouter.patch('/vehicle-tax/:id', requireErpAuth, requirePermission('vehicle-tax', 'edit'), (req: ErpAuthRequest, res) => {
  const { paymentStatus, paymentDate, paymentEvidence, notes } = req.body ?? {};
  const db = getDb();
  db.prepare(
    `UPDATE vehicle_tax
     SET payment_status = COALESCE(?, payment_status),
         payment_date = COALESCE(?, payment_date),
         payment_evidence = COALESCE(?, payment_evidence),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    typeof paymentStatus === 'string' ? paymentStatus : null,
    typeof paymentDate === 'string' ? paymentDate : paymentStatus === 'Lunas' ? new Date().toISOString().slice(0, 10) : null,
    typeof paymentEvidence === 'string' ? paymentEvidence : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'vehicle-tax',
    action: 'UPDATE',
    entityType: 'vehicle_tax',
    entityId: String(req.params.id),
    details: `Pembaruan status pembayaran pajak kendaraan`,
  });
  res.json({ updated: true });
});

// ==================== K. PARKING REVENUE ====================
erpOpsRouter.get('/parking-revenue', requireErpAuth, requirePermission('parking-revenue', 'view'), (_req, res) => {
  const db = getDb();
  const transactions = (
    db.prepare('SELECT * FROM parking_transactions ORDER BY tx_date DESC, created_at DESC').all() as Array<Record<string, unknown>>
  ).map((t) => ({
    id: t.id,
    txCode: t.tx_code,
    txDate: t.tx_date,
    shift: t.shift,
    cashier: t.cashier,
    parkingType: t.parking_type,
    transactionCount: t.transaction_count,
    grossRevenue: t.gross_revenue,
    discount: t.discount,
    refund: t.refund,
    netRevenue: t.net_revenue,
    cashPayment: t.cash_payment,
    nonCashPayment: t.non_cash_payment,
    settlementStatus: t.settlement_status,
    notes: t.notes,
  }));
  res.json({ transactions });
});

erpOpsRouter.post('/parking-revenue', requireErpAuth, requirePermission('parking-revenue', 'create'), (req: ErpAuthRequest, res) => {
  const { txDate, shift, cashier, parkingType, transactionCount, grossRevenue, discount, refund, cashPayment, nonCashPayment, settlementStatus, notes } = req.body ?? {};
  if (typeof cashier !== 'string' || !cashier.trim() || typeof parkingType !== 'string') {
    res.status(400).json({ error: 'Kasir dan tipe parkir wajib diisi.' });
    return;
  }
  const gross = Number(grossRevenue) || 0;
  const disc = Number(discount) || 0;
  const ref = Number(refund) || 0;
  const net = calculateNetRevenue(gross, disc, ref);

  const db = getDb();
  const id = `ptx-${crypto.randomUUID().slice(0, 6)}`;
  const code = `PRK-TX-${String(Math.floor(100 + Math.random() * 899))}`;
  db.prepare(
    `INSERT INTO parking_transactions (id, tx_code, tx_date, shift, cashier, parking_type, transaction_count, gross_revenue, discount, refund, net_revenue, cash_payment, non_cash_payment, settlement_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    typeof txDate === 'string' && txDate ? txDate : new Date().toISOString().slice(0, 10),
    shift === 'Siang' || shift === 'Malam' ? shift : 'Pagi',
    cashier.trim(),
    parkingType.trim(),
    Number(transactionCount) || 0,
    gross,
    disc,
    ref,
    net,
    Number(cashPayment) || 0,
    Number(nonCashPayment) || 0,
    typeof settlementStatus === 'string' ? settlementStatus : 'Settled',
    typeof notes === 'string' ? notes.trim() : '',
  );
  syncParkingRevenueLedger(db);
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'parking-revenue',
    action: 'INPUT',
    entityType: 'parking_transaction',
    entityId: code,
    details: `Transaksi parkir ${code} net Rp ${net.toLocaleString('id-ID')}`,
  });
  res.status(201).json({ id, txCode: code, netRevenue: net });
});

erpOpsRouter.patch('/parking-revenue/:id', requireErpAuth, requirePermission('parking-revenue', 'edit'), (req, res) => {
  const { settlementStatus, notes } = req.body ?? {};
  const db = getDb();
  db.prepare('UPDATE parking_transactions SET settlement_status = COALESCE(?, settlement_status), notes = COALESCE(?, notes) WHERE id = ?').run(
    typeof settlementStatus === 'string' ? settlementStatus : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  syncParkingRevenueLedger(db);
  res.json({ updated: true });
});

// ==================== L. AUDIT CENTER ====================
erpOpsRouter.get('/audits', requireErpAuth, requirePermission('audits', 'view'), (_req, res) => {
  const db = getDb();
  const audits = db.prepare('SELECT * FROM audits ORDER BY audit_date DESC, created_at DESC').all() as Array<Record<string, unknown>>;
  const checklists = db.prepare('SELECT * FROM audit_checklists').all() as Array<Record<string, unknown>>;
  const findings = db.prepare('SELECT * FROM audit_findings').all() as Array<Record<string, unknown>>;

  const mapped = audits.map((a) => ({
    id: a.id,
    auditCode: a.audit_code,
    auditType: a.audit_type,
    auditDate: a.audit_date,
    auditor: a.auditor,
    location: a.location,
    shift: a.shift,
    correctiveAction: a.corrective_action,
    pic: a.pic,
    dueDate: a.due_date,
    status: a.status,
    closingDate: a.closing_date,
    evidenceRef: a.evidence_ref,
    checklists: checklists
      .filter((c) => c.audit_id === a.id)
      .map((c) => ({
        id: c.id,
        auditId: c.audit_id,
        itemText: c.item_text,
        checked: Boolean(c.checked),
        remarks: c.remarks,
      })),
    findings: findings
      .filter((f) => f.audit_id === a.id)
      .map((f) => ({
        id: f.id,
        auditId: f.audit_id,
        findingText: f.finding_text,
        severity: f.severity,
        status: f.status,
        correctiveAction: f.corrective_action,
        pic: f.pic,
        dueDate: f.due_date,
        closedAt: f.closed_at,
      })),
  }));
  res.json({ audits: mapped });
});

erpOpsRouter.post('/audits', requireErpAuth, requirePermission('audits', 'create'), (req: ErpAuthRequest, res) => {
  const { auditType, auditDate, auditor, location, shift, correctiveAction, pic, dueDate, evidenceRef, checklists, findingText, findingSeverity } = req.body ?? {};
  if (!['Parking Audit', 'Registration Audit', 'Cashier Audit'].includes(auditType) || typeof location !== 'string' || !location.trim()) {
    res.status(400).json({ error: 'Jenis audit dan lokasi wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `aud-${crypto.randomUUID().slice(0, 6)}`;
  const prefix = auditType === 'Parking Audit' ? 'PRK' : auditType === 'Registration Audit' ? 'REG' : 'KSR';
  const code = `AUD-${prefix}-${String(Math.floor(10 + Math.random() * 89))}`;

  db.prepare(
    `INSERT INTO audits (id, audit_code, audit_type, audit_date, auditor, location, shift, corrective_action, pic, due_date, status, evidence_ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?)`,
  ).run(
    id,
    code,
    auditType,
    typeof auditDate === 'string' && auditDate ? auditDate : new Date().toISOString().slice(0, 10),
    typeof auditor === 'string' && auditor.trim() ? auditor.trim() : req.erpUser!.name,
    location.trim(),
    typeof shift === 'string' ? shift : 'Pagi',
    typeof correctiveAction === 'string' ? correctiveAction.trim() : '',
    typeof pic === 'string' ? pic.trim() : req.erpUser!.name,
    typeof dueDate === 'string' && dueDate ? dueDate : new Date().toISOString().slice(0, 10),
    typeof evidenceRef === 'string' ? evidenceRef.trim() : '',
  );

  if (Array.isArray(checklists)) {
    const insAcl = db.prepare('INSERT INTO audit_checklists (id, audit_id, item_text, checked, remarks) VALUES (?, ?, ?, ?, ?)');
    for (const c of checklists) {
      if (typeof c?.itemText === 'string' && c.itemText.trim()) {
        insAcl.run(`acl-${crypto.randomUUID().slice(0, 6)}`, id, c.itemText.trim(), c.checked ? 1 : 0, typeof c.remarks === 'string' ? c.remarks : '');
      }
    }
  }

  if (typeof findingText === 'string' && findingText.trim()) {
    db.prepare(
      `INSERT INTO audit_findings (id, audit_id, finding_text, severity, status, corrective_action, pic, due_date)
       VALUES (?, ?, ?, ?, 'Open', ?, ?, ?)`,
    ).run(
      `fnd-${crypto.randomUUID().slice(0, 6)}`,
      id,
      findingText.trim(),
      typeof findingSeverity === 'string' ? findingSeverity : 'Sedang',
      typeof correctiveAction === 'string' ? correctiveAction.trim() : '',
      typeof pic === 'string' ? pic.trim() : req.erpUser!.name,
      typeof dueDate === 'string' && dueDate ? dueDate : new Date().toISOString().slice(0, 10),
    );
  }

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'audits',
    action: 'CREATE',
    entityType: 'audit',
    entityId: code,
    details: `Pembuatan ${auditType} (${code}) di ${location.trim()}`,
  });
  res.status(201).json({ id, auditCode: code });
});

erpOpsRouter.patch('/audits/:id', requireErpAuth, requirePermission('audits', 'edit'), (req: ErpAuthRequest, res) => {
  const { status, correctiveAction, checklistUpdates, findingId, findingStatus } = req.body ?? {};
  const db = getDb();

  if (typeof status === 'string') {
    const closingDate = status === 'Closed' ? new Date().toISOString().slice(0, 10) : null;
    db.prepare(
      `UPDATE audits SET status = ?, closing_date = COALESCE(?, closing_date), corrective_action = COALESCE(?, corrective_action), updated_at = datetime('now') WHERE id = ?`,
    ).run(status, closingDate, typeof correctiveAction === 'string' ? correctiveAction : null, req.params.id);
  }
  if (Array.isArray(checklistUpdates)) {
    const stmt = db.prepare('UPDATE audit_checklists SET checked = ?, remarks = ? WHERE id = ? AND audit_id = ?');
    for (const u of checklistUpdates) {
      stmt.run(u.checked ? 1 : 0, typeof u.remarks === 'string' ? u.remarks : '', u.id, req.params.id);
    }
  }
  if (typeof findingId === 'string' && typeof findingStatus === 'string') {
    db.prepare(
      `UPDATE audit_findings SET status = ?, closed_at = CASE WHEN ? = 'Closed' THEN date('now') ELSE closed_at END WHERE id = ? AND audit_id = ?`,
    ).run(findingStatus, findingStatus, findingId, req.params.id);
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'audits',
    action: 'UPDATE',
    entityType: 'audit',
    entityId: String(req.params.id),
    details: `Pembaruan checklist/temuan/status audit`,
  });
  res.json({ updated: true });
});

// ==================== M. SLA & INSPECTIONS ====================
erpOpsRouter.get('/sla', requireErpAuth, requirePermission('sla', 'view'), (_req, res) => {
  const db = getDb();
  const rows = (
    db
      .prepare(
        `SELECT s.*, d.name AS department_name
         FROM sla_records s LEFT JOIN departments d ON s.department_id = d.id
         ORDER BY s.request_date DESC`,
      )
      .all() as Array<Record<string, unknown>>
  ).map((s) => ({
    id: s.id,
    slaCode: s.sla_code,
    category: s.category,
    departmentId: s.department_id,
    departmentName: s.department_name ?? 'General Affairs',
    requestDate: s.request_date,
    targetDate: s.target_date,
    actualDate: s.actual_date,
    responsiblePerson: s.responsible_person,
    status: s.status,
    notes: s.notes,
  }));
  res.json({ records: rows });
});

erpOpsRouter.post('/sla', requireErpAuth, requirePermission('sla', 'create'), (req: ErpAuthRequest, res) => {
  const { category, departmentId, requestDate, targetDate, actualDate, responsiblePerson, notes } = req.body ?? {};
  if (typeof category !== 'string' || typeof targetDate !== 'string') {
    res.status(400).json({ error: 'Kategori SLA dan tanggal target wajib diisi.' });
    return;
  }
  const reqD = typeof requestDate === 'string' && requestDate ? requestDate : new Date().toISOString().slice(0, 10);
  const actD = typeof actualDate === 'string' && actualDate ? actualDate : null;
  const status = deriveSlaStatus(reqD, targetDate, actD);

  const db = getDb();
  const id = `sla-${crypto.randomUUID().slice(0, 6)}`;
  const code = `SLA-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(Math.floor(10 + Math.random() * 89))}`;
  db.prepare(
    `INSERT INTO sla_records (id, sla_code, category, department_id, request_date, target_date, actual_date, responsible_person, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    category.trim(),
    typeof departmentId === 'string' && departmentId ? departmentId : 'dept-ga',
    reqD,
    targetDate,
    actD,
    typeof responsiblePerson === 'string' && responsiblePerson.trim() ? responsiblePerson.trim() : req.erpUser!.name,
    status,
    typeof notes === 'string' ? notes.trim() : '',
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'sla',
    action: 'CREATE',
    entityType: 'sla',
    entityId: code,
    details: `SLA baru ${code} (${category.trim()}) — ${status}`,
  });
  res.status(201).json({ id, slaCode: code, status });
});

erpOpsRouter.patch('/sla/:id', requireErpAuth, requirePermission('sla', 'edit'), (req, res) => {
  const { actualDate, notes } = req.body ?? {};
  const db = getDb();
  const row = db.prepare('SELECT request_date, target_date FROM sla_records WHERE id = ?').get(req.params.id) as
    | { request_date: string; target_date: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Data SLA tidak ditemukan.' });
    return;
  }
  const actD = typeof actualDate === 'string' && actualDate ? actualDate : new Date().toISOString().slice(0, 10);
  const status = deriveSlaStatus(row.request_date, row.target_date, actD);
  db.prepare(`UPDATE sla_records SET actual_date = ?, status = ?, notes = COALESCE(?, notes), updated_at = datetime('now') WHERE id = ?`).run(
    actD,
    status,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  res.json({ updated: true, status });
});

erpOpsRouter.get('/inspections', requireErpAuth, requirePermission('inspections', 'view'), (_req, res) => {
  const db = getDb();
  const rows = (
    db.prepare('SELECT * FROM inspections ORDER BY inspection_date DESC, created_at DESC').all() as Array<Record<string, unknown>>
  ).map((i) => ({
    id: i.id,
    inspectionCode: i.inspection_code,
    inspectionType: i.inspection_type,
    inspectionDate: i.inspection_date,
    inspector: i.inspector,
    location: i.location,
    checklist: JSON.parse(String(i.checklist_json || '[]')),
    findings: i.findings,
    evidenceRef: i.evidence_ref,
    correctiveAction: i.corrective_action,
    pic: i.pic,
    dueDate: i.due_date,
    status: i.status,
    score: i.score,
  }));
  res.json({ records: rows });
});

erpOpsRouter.post('/inspections', requireErpAuth, requirePermission('inspections', 'create'), (req: ErpAuthRequest, res) => {
  const { inspectionType, inspectionDate, inspector, location, checklist, findings, evidenceRef, correctiveAction, pic, dueDate } = req.body ?? {};
  if ((inspectionType !== 'Daily' && inspectionType !== 'Weekly') || typeof location !== 'string' || !Array.isArray(checklist) || checklist.length === 0) {
    res.status(400).json({ error: 'Tipe inspeksi, lokasi, dan checklist wajib diisi.' });
    return;
  }
  const passed = checklist.filter((c) => Boolean(c?.passed)).length;
  const score = Math.round((passed / checklist.length) * 100);
  const status = score === 100 ? 'Closed' : 'Open';

  const db = getDb();
  const id = `ins-${crypto.randomUUID().slice(0, 6)}`;
  const code = `INS-${inspectionType === 'Daily' ? 'DLY' : 'WKL'}-${String(Math.floor(1000 + Math.random() * 8999))}`;
  db.prepare(
    `INSERT INTO inspections (id, inspection_code, inspection_type, inspection_date, inspector, location, checklist_json, findings, evidence_ref, corrective_action, pic, due_date, status, score)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    inspectionType,
    typeof inspectionDate === 'string' && inspectionDate ? inspectionDate : new Date().toISOString().slice(0, 10),
    typeof inspector === 'string' && inspector.trim() ? inspector.trim() : req.erpUser!.name,
    location.trim(),
    JSON.stringify(checklist),
    typeof findings === 'string' ? findings.trim() : '',
    typeof evidenceRef === 'string' ? evidenceRef.trim() : '',
    typeof correctiveAction === 'string' ? correctiveAction.trim() : '',
    typeof pic === 'string' && pic.trim() ? pic.trim() : req.erpUser!.name,
    typeof dueDate === 'string' && dueDate ? dueDate : new Date().toISOString().slice(0, 10),
    status,
    score,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'inspections',
    action: 'CREATE',
    entityType: 'inspection',
    entityId: code,
    details: `Inspeksi ${inspectionType} (${code}) skor ${score}%`,
  });
  res.status(201).json({ id, inspectionCode: code, score, status });
});

erpOpsRouter.patch('/inspections/:id', requireErpAuth, requirePermission('inspections', 'edit'), (req, res) => {
  const { status, correctiveAction } = req.body ?? {};
  const db = getDb();
  db.prepare(`UPDATE inspections SET status = COALESCE(?, status), corrective_action = COALESCE(?, corrective_action), updated_at = datetime('now') WHERE id = ?`).run(
    typeof status === 'string' ? status : null,
    typeof correctiveAction === 'string' ? correctiveAction : null,
    req.params.id,
  );
  res.json({ updated: true });
});

// ==================== N. REPORT CENTER ====================
erpOpsRouter.get('/reports/history', requireErpAuth, requirePermission('reports', 'view'), (_req, res) => {
  const db = getDb();
  const rows = (
    db.prepare('SELECT * FROM report_history ORDER BY created_at DESC LIMIT 50').all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: r.id,
    reportCode: r.report_code,
    category: r.category,
    periodType: r.period_type,
    dateFrom: r.date_from,
    dateTo: r.date_to,
    generatedBy: r.generated_by,
    createdAt: r.created_at,
    summaryJson: r.summary_json,
  }));
  res.json({ history: rows });
});

erpOpsRouter.post('/reports/generate', requireErpAuth, requirePermission('reports', 'create'), (req: ErpAuthRequest, res) => {
  const { category, periodType, dateFrom, dateTo, statusFilter, saveHistory } = req.body ?? {};
  const cat = category as ReportCategory;
  const db = getDb();
  const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of settingsRows) settings[r.key] = r.value;

  const from = typeof dateFrom === 'string' && dateFrom ? dateFrom : '2026-01-01';
  const to = typeof dateTo === 'string' && dateTo ? dateTo : '2026-12-31';

  let columns: string[] = [];
  let rows: Array<Record<string, string | number>> = [];
  let kpis: Array<{ label: string; value: string }> = [];
  let chartSeries: Array<{ label: string; value: number }> = [];

  if (cat === 'Mortuary') {
    const data = db.prepare('SELECT * FROM mortuary_records WHERE record_date >= ? AND record_date <= ? ORDER BY record_date DESC').all(from, to) as Array<Record<string, unknown>>;
    const filtered = statusFilter ? data.filter((d) => d.status === statusFilter || d.completion_status === statusFilter) : data;
    columns = ['No Registrasi', 'Tanggal', 'Jam', 'No Referensi', 'Unit', 'Status', 'Petugas', 'Penyelesaian'];
    rows = filtered.map((d) => ({
      'No Registrasi': String(d.registration_id),
      Tanggal: String(d.record_date),
      Jam: String(d.record_time),
      'No Referensi': String(d.reference_number),
      Unit: String(d.unit),
      Status: String(d.status),
      Petugas: String(d.responsible_staff),
      Penyelesaian: String(d.completion_status),
    }));
    kpis = [
      { label: 'Total Catatan', value: String(rows.length) },
      { label: 'Selesai', value: String(filtered.filter((d) => d.completion_status === 'Selesai').length) },
      { label: 'Belum Selesai', value: String(filtered.filter((d) => d.completion_status !== 'Selesai').length) },
      { label: 'Periode', value: String(periodType || 'Monthly') },
    ];
  } else if (cat === 'Asset') {
    const data = db
      .prepare(
        `SELECT a.*, c.name AS cat_name, l.name AS loc_name, d.name AS dept_name
         FROM assets a JOIN asset_categories c ON a.category_id = c.id JOIN locations l ON a.location_id = l.id JOIN departments d ON a.department_id = d.id`,
      )
      .all() as Array<Record<string, unknown>>;
    const filtered = statusFilter ? data.filter((d) => d.status === statusFilter || d.condition === statusFilter) : data;
    columns = ['Kode Aset', 'Nama Aset', 'Kategori', 'Lokasi', 'Departemen', 'Kondisi', 'Status'];
    rows = filtered.map((d) => ({
      'Kode Aset': String(d.asset_code),
      'Nama Aset': String(d.name),
      Kategori: String(d.cat_name),
      Lokasi: String(d.loc_name),
      Departemen: String(d.dept_name),
      Kondisi: String(d.condition),
      Status: String(d.status),
    }));
    kpis = [
      { label: 'Total Aset', value: String(rows.length) },
      { label: 'Kondisi Baik', value: String(filtered.filter((d) => d.condition === 'Baik').length) },
      { label: 'Pemeliharaan', value: String(filtered.filter((d) => d.status === 'Pemeliharaan').length) },
    ];
  } else if (cat === 'Parking Card' || cat === 'Access Card') {
    const table = cat === 'Parking Card' ? 'parking_cards' : 'access_cards';
    const data = db
      .prepare(`SELECT c.*, d.name AS dept_name FROM ${table} c LEFT JOIN departments d ON c.department_id = d.id`)
      .all() as Array<Record<string, unknown>>;
    const filtered = statusFilter ? data.filter((d) => d.status === statusFilter) : data;
    columns = cat === 'Parking Card'
      ? ['No Kartu', 'Pemegang', 'ID Pegawai', 'Departemen', 'Plat Nomor', 'Tipe Kartu', 'Masa Berlaku', 'Status']
      : ['No Kartu', 'Pemegang', 'ID Pegawai', 'Departemen', 'Level Akses', 'Lokasi Akses', 'Masa Berlaku', 'Status'];
    rows = filtered.map((d): Record<string, string | number> =>
      cat === 'Parking Card'
        ? {
            'No Kartu': String(d.card_number),
            Pemegang: String(d.holder_name),
            'ID Pegawai': String(d.employee_id),
            Departemen: String(d.dept_name ?? ''),
            'Plat Nomor': String(d.vehicle_plate),
            'Tipe Kartu': String(d.card_type),
            'Masa Berlaku': String(d.expiration_date),
            Status: String(d.status),
          }
        : {
            'No Kartu': String(d.card_number),
            Pemegang: String(d.holder_name),
            'ID Pegawai': String(d.employee_id),
            Departemen: String(d.dept_name ?? ''),
            'Level Akses': String(d.access_level),
            'Lokasi Akses': String(d.access_location),
            'Masa Berlaku': String(d.expiration_date),
            Status: String(d.status),
          },
    );
    kpis = [
      { label: 'Total Kartu', value: String(rows.length) },
      { label: 'Active', value: String(filtered.filter((d) => d.status === 'Active').length) },
      { label: 'Blocked', value: String(filtered.filter((d) => d.status === 'Blocked').length) },
      { label: 'Lost / Returned', value: String(filtered.filter((d) => d.status === 'Lost' || d.status === 'Returned').length) },
    ];
  } else if (cat === 'Vehicle Usage') {
    const data = db
      .prepare(
        `SELECT u.*, v.vehicle_code, v.plate_number, d.name AS dept_name
         FROM vehicle_usage u JOIN vehicles v ON u.vehicle_id = v.id LEFT JOIN departments d ON u.department_id = d.id
         WHERE u.usage_date >= ? AND u.usage_date <= ? ORDER BY u.usage_date DESC`,
      )
      .all(from, to) as Array<Record<string, unknown>>;
    columns = ['Kode Trip', 'Kendaraan', 'Plat', 'Driver', 'Departemen', 'Tujuan', 'Tanggal', 'Jarak (km)', 'Biaya', 'Status'];
    rows = data.map((d) => ({
      'Kode Trip': String(d.usage_code),
      Kendaraan: String(d.vehicle_code),
      Plat: String(d.plate_number),
      Driver: String(d.driver),
      Departemen: String(d.dept_name ?? ''),
      Tujuan: String(d.destination),
      Tanggal: String(d.usage_date),
      'Jarak (km)': Number(d.distance),
      Biaya: Number(d.cost),
      Status: String(d.approval_status),
    }));
    kpis = [
      { label: 'Total Trip', value: String(rows.length) },
      { label: 'Total Jarak', value: `${data.reduce((a, b) => a + Number(b.distance || 0), 0)} km` },
      { label: 'Total Biaya', value: `Rp ${data.reduce((a, b) => a + Number(b.cost || 0), 0).toLocaleString('id-ID')}` },
      { label: 'Disetujui/Selesai', value: String(data.filter((d) => d.approval_status === 'Disetujui' || d.approval_status === 'Selesai').length) },
    ];
  } else if (cat === 'Parking Revenue') {
    const data = db
      .prepare('SELECT * FROM parking_transactions WHERE tx_date >= ? AND tx_date <= ? ORDER BY tx_date DESC')
      .all(from, to) as Array<Record<string, unknown>>;
    columns = ['Kode Transaksi', 'Tanggal', 'Shift', 'Kasir', 'Tipe Parkir', 'Jml Tx', 'Bruto', 'Diskon', 'Refund', 'Neto', 'Settlement'];
    rows = data.map((d) => ({
      'Kode Transaksi': String(d.tx_code),
      Tanggal: String(d.tx_date),
      Shift: String(d.shift),
      Kasir: String(d.cashier),
      'Tipe Parkir': String(d.parking_type),
      'Jml Tx': Number(d.transaction_count),
      Bruto: Number(d.gross_revenue),
      Diskon: Number(d.discount),
      Refund: Number(d.refund),
      Neto: Number(d.net_revenue),
      Settlement: String(d.settlement_status),
    }));
    const netSum = data.reduce((a, b) => a + Number(b.net_revenue || 0), 0);
    const txSum = data.reduce((a, b) => a + Number(b.transaction_count || 0), 0);
    kpis = [
      { label: 'Total Pendapatan Neto', value: `Rp ${netSum.toLocaleString('id-ID')}` },
      { label: 'Total Transaksi', value: String(txSum) },
      { label: 'Total Tunai', value: `Rp ${data.reduce((a, b) => a + Number(b.cash_payment || 0), 0).toLocaleString('id-ID')}` },
      { label: 'Total Non-Tunai', value: `Rp ${data.reduce((a, b) => a + Number(b.non_cash_payment || 0), 0).toLocaleString('id-ID')}` },
    ];
  } else if (cat === 'Vehicle Maintenance') {
    const data = db
      .prepare('SELECT m.*, v.vehicle_code, v.plate_number FROM vehicle_maintenance m JOIN vehicles v ON m.vehicle_id = v.id ORDER BY m.next_service_date ASC')
      .all() as Array<Record<string, unknown>>;
    columns = ['Kode Servis', 'Kendaraan', 'Plat', 'Jenis Servis', 'Bengkel', 'Odometer', 'Biaya', 'Jadwal Berikutnya', 'Status'];
    rows = data.map((d) => ({
      'Kode Servis': String(d.maintenance_code),
      Kendaraan: String(d.vehicle_code),
      Plat: String(d.plate_number),
      'Jenis Servis': String(d.service_type),
      Bengkel: String(d.workshop),
      Odometer: Number(d.odometer),
      Biaya: Number(d.service_cost),
      'Jadwal Berikutnya': String(d.next_service_date),
      Status: String(d.status),
    }));
    kpis = [
      { label: 'Total Jadwal', value: String(rows.length) },
      { label: 'Total Biaya Servis', value: `Rp ${data.reduce((a, b) => a + Number(b.service_cost || 0), 0).toLocaleString('id-ID')}` },
      { label: 'Overdue', value: String(data.filter((d) => d.status === 'Overdue').length) },
      { label: 'Completed', value: String(data.filter((d) => d.status === 'Completed').length) },
    ];
  } else if (cat === 'Vehicle Tax') {
    const data = db
      .prepare('SELECT t.*, v.vehicle_code FROM vehicle_tax t JOIN vehicles v ON t.vehicle_id = v.id ORDER BY t.due_date ASC')
      .all() as Array<Record<string, unknown>>;
    columns = ['Kode Pajak', 'Kendaraan', 'Plat', 'Jenis Pajak', 'Jatuh Tempo', 'Nominal', 'Status Bayar', 'PIC'];
    rows = data.map((d) => ({
      'Kode Pajak': String(d.tax_code),
      Kendaraan: String(d.vehicle_code),
      Plat: String(d.plate_number),
      'Jenis Pajak': String(d.tax_type),
      'Jatuh Tempo': String(d.due_date),
      Nominal: Number(d.amount),
      'Status Bayar': String(d.payment_status),
      PIC: String(d.pic),
    }));
    kpis = [
      { label: 'Total Tagihan Pajak', value: String(rows.length) },
      { label: 'Total Nominal', value: `Rp ${data.reduce((a, b) => a + Number(b.amount || 0), 0).toLocaleString('id-ID')}` },
      { label: 'Belum Bayar', value: String(data.filter((d) => d.payment_status === 'Belum Bayar').length) },
      { label: 'Lunas', value: String(data.filter((d) => d.payment_status === 'Lunas').length) },
    ];
  } else if (cat === 'Parking Audit' || cat === 'Registration Audit' || cat === 'Cashier Audit') {
    const data = db
      .prepare('SELECT * FROM audits WHERE audit_type = ? AND audit_date >= ? AND audit_date <= ? ORDER BY audit_date DESC')
      .all(cat, from, to) as Array<Record<string, unknown>>;
    columns = ['Kode Audit', 'Tanggal', 'Auditor', 'Lokasi', 'Shift', 'Tindakan Perbaikan', 'PIC', 'Batas Waktu', 'Status'];
    rows = data.map((d) => ({
      'Kode Audit': String(d.audit_code),
      Tanggal: String(d.audit_date),
      Auditor: String(d.auditor),
      Lokasi: String(d.location),
      Shift: String(d.shift),
      'Tindakan Perbaikan': String(d.corrective_action),
      PIC: String(d.pic),
      'Batas Waktu': String(d.due_date),
      Status: String(d.status),
    }));
    kpis = [
      { label: 'Total Audit', value: String(rows.length) },
      { label: 'Closed', value: String(data.filter((d) => d.status === 'Closed').length) },
      { label: 'Open / In Progress', value: String(data.filter((d) => d.status === 'Open' || d.status === 'In Progress').length) },
      { label: 'Overdue', value: String(data.filter((d) => d.status === 'Overdue').length) },
    ];
  } else if (cat === 'SLA') {
    const data = db
      .prepare('SELECT s.*, d.name AS dept_name FROM sla_records s LEFT JOIN departments d ON s.department_id = d.id ORDER BY s.request_date DESC')
      .all() as Array<Record<string, unknown>>;
    columns = ['Kode SLA', 'Kategori', 'Departemen', 'Tgl Permintaan', 'Target', 'Aktual', 'PIC', 'Status'];
    rows = data.map((d) => ({
      'Kode SLA': String(d.sla_code),
      Kategori: String(d.category),
      Departemen: String(d.dept_name ?? ''),
      'Tgl Permintaan': String(d.request_date),
      Target: String(d.target_date),
      Aktual: String(d.actual_date ?? '-'),
      PIC: String(d.responsible_person),
      Status: String(d.status),
    }));
    kpis = [
      { label: 'Total SLA', value: String(rows.length) },
      { label: 'Tercapai', value: String(data.filter((d) => d.status === 'Tercapai').length) },
      { label: 'Terlewat', value: String(data.filter((d) => d.status === 'Terlewat').length) },
      { label: 'Menunggu', value: String(data.filter((d) => d.status === 'Menunggu').length) },
    ];
  } else {
    const iType = cat === 'Daily Inspection' ? 'Daily' : 'Weekly';
    const data = db
      .prepare('SELECT * FROM inspections WHERE inspection_type = ? AND inspection_date >= ? AND inspection_date <= ? ORDER BY inspection_date DESC')
      .all(iType, from, to) as Array<Record<string, unknown>>;
    columns = ['Kode Inspeksi', 'Tanggal', 'Inspektor', 'Lokasi', 'Temuan', 'Skor (%)', 'PIC', 'Status'];
    rows = data.map((d) => ({
      'Kode Inspeksi': String(d.inspection_code),
      Tanggal: String(d.inspection_date),
      Inspektor: String(d.inspector),
      Lokasi: String(d.location),
      Temuan: String(d.findings),
      'Skor (%)': Number(d.score),
      PIC: String(d.pic),
      Status: String(d.status),
    }));
    const avgScore = data.length ? Math.round(data.reduce((a, b) => a + Number(b.score || 0), 0) / data.length) : 0;
    kpis = [
      { label: 'Total Inspeksi', value: String(rows.length) },
      { label: 'Rata-rata Skor', value: `${avgScore}%` },
      { label: 'Closed', value: String(data.filter((d) => d.status === 'Closed').length) },
      { label: 'Open / Proses', value: String(data.filter((d) => d.status !== 'Closed').length) },
    ];
  }

  chartSeries = rows.slice(0, 6).map((r, idx) => ({
    label: String(Object.values(r)[0] ?? `Item ${idx + 1}`),
    value: Number(r['Neto'] ?? r['Nilai Perolehan'] ?? r['Biaya'] ?? r['Nominal'] ?? r['Skor (%)'] ?? r['Jarak (km)'] ?? idx + 1),
  }));

  const reportCode = `RPT-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 899))}`;
  const payload: GeneratedReportPayload = {
    reportCode,
    category: cat,
    periodType: periodType || 'Monthly',
    dateFrom: from,
    dateTo: to,
    generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    generatedBy: req.erpUser!.name,
    companyName: settings.companyName ?? 'Mayapada Hospital Kuningan — GA Operations',
    hospitalAddress:
      settings.hospitalAddress ??
      'Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta',
    kpis,
    chartSeries,
    columns,
    rows,
    remarks: `Laporan ${cat} disusun otomatis dari catatan basis data relasional GA Operations (${rows.length} baris).`,
    approval: {
      preparedBy: req.erpUser!.name,
      approverTitle: settings.approvalTitle ?? 'Kepala Divisi General Affairs',
      approverName: settings.approverName ?? 'Manajemen Divisi GA',
    },
  };

  if (saveHistory !== false) {
    db.prepare(
      `INSERT INTO report_history (id, report_code, category, period_type, date_from, date_to, filters_json, summary_json, generated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `rpt-${crypto.randomUUID().slice(0, 6)}`,
      reportCode,
      cat,
      payload.periodType,
      from,
      to,
      JSON.stringify({ statusFilter: statusFilter ?? null }),
      JSON.stringify(kpis),
      req.erpUser!.name,
    );
    logActivity(db, {
      userId: req.erpUser!.sub,
      userName: req.erpUser!.name,
      userRole: req.erpUser!.roleCode,
      moduleKey: 'reports',
      action: 'GENERATE_REPORT',
      entityType: 'report',
      entityId: reportCode,
      details: `Membuat laporan ${cat} (${reportCode})`,
    });
  }

  res.json(payload);
});

// ==================== DIVISI OPERASIONAL GA (Security, Cleaning, Linen, Driver Ambulance, Hygiene) ====================
const DIVISION_SCOPE_TO_OPS_KEY: Record<string, string> = {
  Security: 'security',
  'Cleaning Service': 'cleaning',
  'Linen & Laundry': 'linen',
  'Driver & Transport': 'driver',
  Hygiene: 'hygiene',
};

const SUB_SCOPE_TO_SUB_MODULE: Record<string, string> = {
  Patroli: 'patrol',
  Visitor: 'visitor',
  'Laporan CCTV Non Terintegrasi': 'cctv',
  'Kebersihan & Sweeping': 'sweeping',
  'Stok Linen & Wash': 'stock',
  'Kerusakan Kain': 'damage',
  'Audit Storage Linen': 'storage',
  'SLA Ambulance': 'ambulance',
  'Limbah B3 & Medis': 'b3',
  'Pest Control & Uji Lab': 'pest',
  'Audit Hygiene RS': 'hygiene-audit',
};

function divisionToModuleKey(division: string): string {
  switch (division) {
    case 'security':
      return 'security';
    case 'cleaning':
      return 'cleaning';
    case 'linen':
      return 'linen';
    case 'hygiene':
      return 'hygiene';
    case 'driver':
      return 'fleet';
    default:
      return 'division-ops';
  }
}

erpOpsRouter.get('/division-ops', requireErpAuth, (req: ErpAuthRequest, res) => {
  const db = getDb();
  const division = typeof req.query.division === 'string' ? req.query.division : '';
  const subModule = typeof req.query.subModule === 'string' ? req.query.subModule : '';
  const requiredMod = divisionToModuleKey(division);
  if (!hasServerModulePermission(req.erpUser!, requiredMod, 'view', 'division-ops')) {
    res.status(403).json({
      error: `Peran ${req.erpUser!.roleName} tidak memiliki izin (view) pada modul ${requiredMod}.`,
    });
    return;
  }

  const uRole = req.erpUser!.roleCode;
  const uDivScope = req.erpUser!.divisionScope;
  const uSubScope = req.erpUser!.subDivisionScope;

  const forcedDiv =
    uRole !== 'SUPER_ADMIN' && uDivScope && uDivScope !== 'Semua Bagian'
      ? DIVISION_SCOPE_TO_OPS_KEY[uDivScope]
      : undefined;
  const forcedSub =
    uRole === 'USER' && uSubScope && uSubScope !== 'Seluruh Sub-Bagian'
      ? SUB_SCOPE_TO_SUB_MODULE[uSubScope]
      : undefined;

  if (forcedDiv && division && division !== forcedDiv) {
    res.status(403).json({ error: `Akses Anda dibatasi hanya untuk Bagian ${uDivScope}.` });
    return;
  }
  if (forcedSub && subModule && subModule !== forcedSub) {
    res.status(403).json({ error: `Akses User Anda dibatasi hanya untuk Sub-Bagian ${uSubScope}.` });
    return;
  }

  const effectiveDivision = forcedDiv || division;
  const effectiveSubModule = forcedSub || subModule;

  const where: string[] = [];
  const params: string[] = [];
  if (effectiveDivision) {
    where.push('division = ?');
    params.push(effectiveDivision);
  }
  if (effectiveSubModule) {
    where.push('sub_module = ?');
    params.push(effectiveSubModule);
  }
  const sql = `SELECT * FROM ga_division_ops ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY record_date DESC, created_at DESC`;
  const rows = db.prepare(sql).all(...params) as Array<{
    id: string;
    record_code: string;
    division: string;
    sub_module: string;
    record_date: string;
    shift: string;
    area: string;
    title: string;
    pic: string;
    metric_value: string;
    status: string;
    notes: string;
    created_at: string;
  }>;

  res.json({
    records: rows.map((r) => ({
      id: r.id,
      recordCode: r.record_code,
      division: r.division,
      subModule: r.sub_module,
      recordDate: r.record_date,
      shift: r.shift,
      area: r.area,
      title: r.title,
      pic: r.pic,
      metricValue: r.metric_value,
      status: r.status,
      notes: r.notes,
      createdAt: r.created_at,
    })),
  });
});

erpOpsRouter.post('/division-ops', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { division, subModule, recordDate, shift, area, title, pic, metricValue, status, notes } = req.body ?? {};
  if (!division || !subModule || !area || !title) {
    res.status(400).json({ error: 'Divisi, sub-modul, area, dan judul aktivitas wajib diisi.' });
    return;
  }
  const requiredMod = divisionToModuleKey(String(division));
  if (!hasServerModulePermission(req.erpUser!, requiredMod, 'create', 'division-ops')) {
    res.status(403).json({
      error: `Peran ${req.erpUser!.roleName} tidak memiliki izin (create) pada modul ${requiredMod}.`,
    });
    return;
  }
  const uRole = req.erpUser!.roleCode;
  const uDivScope = req.erpUser!.divisionScope;
  const uSubScope = req.erpUser!.subDivisionScope;
  const allowedDiv =
    uRole !== 'SUPER_ADMIN' && uDivScope && uDivScope !== 'Semua Bagian'
      ? DIVISION_SCOPE_TO_OPS_KEY[uDivScope]
      : undefined;
  const allowedSub =
    uRole === 'USER' && uSubScope && uSubScope !== 'Seluruh Sub-Bagian'
      ? SUB_SCOPE_TO_SUB_MODULE[uSubScope]
      : undefined;

  if (allowedDiv && String(division) !== allowedDiv) {
    res.status(403).json({ error: `Input Anda dibatasi hanya untuk Bagian ${uDivScope}.` });
    return;
  }
  if (allowedSub && String(subModule) !== allowedSub) {
    res.status(403).json({ error: `Input User Anda dibatasi hanya untuk Sub-Bagian ${uSubScope}.` });
    return;
  }

  const db = getDb();
  const id = `div-${crypto.randomUUID().slice(0, 8)}`;
  const prefix = String(division).slice(0, 3).toUpperCase();
  const recordCode = `${prefix}-${Date.now().toString().slice(-5)}`;
  const allowedStatus = ['Normal', 'Perlu Tindak Lanjut', 'Urgent', 'Selesai'].includes(status) ? status : 'Normal';

  db.prepare(
    `INSERT INTO ga_division_ops (id, record_code, division, sub_module, record_date, shift, area, title, pic, metric_value, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    recordCode,
    String(division),
    String(subModule),
    typeof recordDate === 'string' && recordDate ? recordDate : new Date().toISOString().slice(0, 10),
    typeof shift === 'string' && shift ? shift : 'Pagi',
    String(area).trim(),
    String(title).trim(),
    typeof pic === 'string' ? pic.trim() : req.erpUser!.name,
    typeof metricValue === 'string' ? metricValue.trim() : '-',
    allowedStatus,
    typeof notes === 'string' ? notes.trim() : '',
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'division-ops',
    action: 'CREATE',
    entityType: 'division_ops',
    entityId: recordCode,
    details: `Mencatat aktivitas ${subModule}: ${String(title).trim()}`,
  });

  res.status(201).json({ id, recordCode });
});

erpOpsRouter.patch('/division-ops/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { status, metricValue, notes } = req.body ?? {};
  const db = getDb();
  const existing = db.prepare('SELECT division FROM ga_division_ops WHERE id = ?').get(req.params.id) as
    | { division: string }
    | undefined;
  const requiredMod = divisionToModuleKey(existing?.division ?? '');
  if (!hasServerModulePermission(req.erpUser!, requiredMod, 'edit', 'division-ops')) {
    res.status(403).json({
      error: `Peran ${req.erpUser!.roleName} tidak memiliki izin (edit) pada modul ${requiredMod}.`,
    });
    return;
  }
  db.prepare(
    `UPDATE ga_division_ops
     SET status = COALESCE(?, status),
         metric_value = COALESCE(?, metric_value),
         notes = COALESCE(?, notes)
     WHERE id = ?`,
  ).run(
    ['Normal', 'Perlu Tindak Lanjut', 'Urgent', 'Selesai'].includes(status) ? status : null,
    typeof metricValue === 'string' ? metricValue : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: requiredMod,
    action: 'UPDATE',
    entityType: 'division_ops',
    entityId: String(req.params.id),
    details: 'Memperbarui status aktivitas operasional divisi GA',
  });
  res.json({ updated: true });
});

erpOpsRouter.delete('/division-ops/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT division FROM ga_division_ops WHERE id = ?').get(req.params.id) as
    | { division: string }
    | undefined;
  const requiredMod = divisionToModuleKey(existing?.division ?? '');
  if (!hasServerModulePermission(req.erpUser!, requiredMod, 'delete', 'division-ops')) {
    res.status(403).json({
      error: `Peran ${req.erpUser!.roleName} tidak memiliki izin (delete) pada modul ${requiredMod}.`,
    });
    return;
  }
  db.prepare('DELETE FROM ga_division_ops WHERE id = ?').run(req.params.id);
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: requiredMod,
    action: 'DELETE',
    entityType: 'division_ops',
    entityId: String(req.params.id),
    details: 'Menghapus log aktivitas operasional divisi GA',
  });
  res.json({ deleted: true });
});

// ==================== PERIZINAN ====================
erpOpsRouter.get('/licenses', requireErpAuth, requirePermission('perizinan', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM ga_licenses ORDER BY expiry_date ASC').all() as Array<{
    id: string;
    license_code: string;
    license_name: string;
    issuer: string;
    category: string;
    issue_date: string;
    expiry_date: string;
    pic: string;
    renewal_status: string;
    sla_days: number;
    notes: string;
    created_at: string;
  }>;
  res.json({
    records: rows.map((r) => ({
      id: r.id,
      licenseCode: r.license_code,
      licenseName: r.license_name,
      issuer: r.issuer,
      category: r.category,
      issueDate: r.issue_date,
      expiryDate: r.expiry_date,
      pic: r.pic,
      renewalStatus: r.renewal_status,
      slaDays: r.sla_days,
      notes: r.notes,
      createdAt: r.created_at,
    })),
  });
});

erpOpsRouter.post('/licenses', requireErpAuth, requirePermission('perizinan', 'create'), (req: ErpAuthRequest, res) => {
  const { licenseName, issuer, category, issueDate, expiryDate, pic, renewalStatus, slaDays, notes } = req.body ?? {};
  if (!licenseName || !issuer || !expiryDate) {
    res.status(400).json({ error: 'Nama perizinan, instansi penerbit, dan tanggal habis berlaku wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `lic-${crypto.randomUUID().slice(0, 8)}`;
  const licenseCode = `IZN-${Date.now().toString().slice(-5)}`;
  const status = ['Aktif', 'Proses Perpanjangan', 'Menunggu Verifikasi', 'Kadaluarsa'].includes(renewalStatus)
    ? renewalStatus
    : 'Aktif';

  db.prepare(
    `INSERT INTO ga_licenses (id, license_code, license_name, issuer, category, issue_date, expiry_date, pic, renewal_status, sla_days, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    licenseCode,
    String(licenseName).trim(),
    String(issuer).trim(),
    typeof category === 'string' && category ? category.trim() : 'Operasional RS',
    typeof issueDate === 'string' && issueDate ? issueDate : new Date().toISOString().slice(0, 10),
    String(expiryDate).slice(0, 10),
    typeof pic === 'string' ? pic.trim() : req.erpUser!.name,
    status,
    Number(slaDays) || 30,
    typeof notes === 'string' ? notes.trim() : '',
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'perizinan',
    action: 'CREATE',
    entityType: 'license',
    entityId: licenseCode,
    details: `Menambahkan dokumen perizinan ${String(licenseName).trim()}`,
  });

  res.status(201).json({ id, licenseCode });
});

erpOpsRouter.patch('/licenses/:id', requireErpAuth, requirePermission('perizinan', 'edit'), (req: ErpAuthRequest, res) => {
  const { renewalStatus, expiryDate, notes } = req.body ?? {};
  const db = getDb();
  db.prepare(
    `UPDATE ga_licenses
     SET renewal_status = COALESCE(?, renewal_status),
         expiry_date = COALESCE(?, expiry_date),
         notes = COALESCE(?, notes)
     WHERE id = ?`,
  ).run(
    ['Aktif', 'Proses Perpanjangan', 'Menunggu Verifikasi', 'Kadaluarsa'].includes(renewalStatus) ? renewalStatus : null,
    typeof expiryDate === 'string' && expiryDate.length >= 10 ? expiryDate.slice(0, 10) : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'perizinan',
    action: 'UPDATE',
    entityType: 'license',
    entityId: String(req.params.id),
    details: 'Memperbarui status perpanjangan dokumen perizinan',
  });
  res.json({ updated: true });
});

erpOpsRouter.delete('/licenses/:id', requireErpAuth, requirePermission('perizinan', 'delete'), (req: ErpAuthRequest, res) => {
  const db = getDb();
  db.prepare('DELETE FROM ga_licenses WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// ==================== BUDGET & ANGGARAN GA ====================
erpOpsRouter.get('/budgets', requireErpAuth, requirePermission('budget', 'view'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM ga_budgets ORDER BY created_at DESC').all() as Array<{
    id: string;
    budget_code: string;
    division_name: string;
    period: string;
    category: string;
    title: string;
    allocated_amount: number;
    realized_amount: number;
    requester: string;
    verification_status: string;
    notes: string;
    created_at: string;
  }>;
  res.json({
    records: rows.map((r) => ({
      id: r.id,
      budgetCode: r.budget_code,
      divisionName: r.division_name,
      period: r.period,
      category: r.category,
      title: r.title,
      allocatedAmount: r.allocated_amount,
      realizedAmount: r.realized_amount,
      requester: r.requester,
      verificationStatus: r.verification_status,
      notes: r.notes,
      createdAt: r.created_at,
    })),
  });
});

erpOpsRouter.post('/budgets', requireErpAuth, requirePermission('budget', 'create'), (req: ErpAuthRequest, res) => {
  const { divisionName, period, category, title, allocatedAmount, realizedAmount, requester, notes } = req.body ?? {};
  if (!divisionName || !title) {
    res.status(400).json({ error: 'Bagian GA dan uraian anggaran/RAB wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `bdg-${crypto.randomUUID().slice(0, 8)}`;
  const budgetCode = `${category === 'Pengajuan RAB Perbaikan' ? 'RAB' : 'BDG'}-${Date.now().toString().slice(-5)}`;
  const validCat = ['Alokasi Rutin', 'Pengajuan RAB Perbaikan', 'Pengadaan Sarana'].includes(category)
    ? category
    : 'Pengajuan RAB Perbaikan';

  db.prepare(
    `INSERT INTO ga_budgets (id, budget_code, division_name, period, category, title, allocated_amount, realized_amount, requester, verification_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu Verifikasi', ?)`,
  ).run(
    id,
    budgetCode,
    String(divisionName).trim(),
    typeof period === 'string' && period ? period.trim() : '2026-12',
    validCat,
    String(title).trim(),
    Math.max(0, Number(allocatedAmount) || 0),
    Math.max(0, Number(realizedAmount) || 0),
    typeof requester === 'string' && requester ? requester.trim() : req.erpUser!.name,
    typeof notes === 'string' ? notes.trim() : '',
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'budget',
    action: 'CREATE',
    entityType: 'budget',
    entityId: budgetCode,
    details: `Mengajukan ${validCat}: ${String(title).trim()}`,
  });

  res.status(201).json({ id, budgetCode });
});

erpOpsRouter.patch('/budgets/:id', requireErpAuth, requirePermission('budget', 'edit'), (req: ErpAuthRequest, res) => {
  const { verificationStatus, realizedAmount, notes } = req.body ?? {};
  const db = getDb();
  db.prepare(
    `UPDATE ga_budgets
     SET verification_status = COALESCE(?, verification_status),
         realized_amount = COALESCE(?, realized_amount),
         notes = COALESCE(?, notes)
     WHERE id = ?`,
  ).run(
    ['Draft', 'Menunggu Verifikasi', 'Disetujui', 'Ditolak'].includes(verificationStatus) ? verificationStatus : null,
    typeof realizedAmount === 'number' && Number.isFinite(realizedAmount) ? Math.max(0, realizedAmount) : null,
    typeof notes === 'string' ? notes : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'budget',
    action: 'UPDATE',
    entityType: 'budget',
    entityId: String(req.params.id),
    details: `Memperbarui verifikasi/realisasi anggaran GA`,
  });
  res.json({ updated: true });
});

erpOpsRouter.delete('/budgets/:id', requireErpAuth, requirePermission('budget', 'delete'), (req: ErpAuthRequest, res) => {
  const db = getDb();
  db.prepare('DELETE FROM ga_budgets WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});
