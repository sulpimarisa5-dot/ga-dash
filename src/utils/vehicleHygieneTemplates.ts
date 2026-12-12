import type { VehicleHygieneCategory, VehicleHygieneCheckState } from '../types/erp';

export interface FleetUnitMeta {
  plateNumber: string;
  brandModel: string;
  year: string;
  category: VehicleHygieneCategory;
  barcodeId: string;
}

export const FLEET_HYGIENE_UNITS: Record<VehicleHygieneCategory, FleetUnitMeta[]> = {
  Mobil: [
    { plateNumber: 'B 1362 CJC', brandModel: 'Toyota Fortuner', year: '2015', category: 'Mobil', barcodeId: 'MHKN-OPS-B-1362-CJC' },
    { plateNumber: 'B 2898 SRA', brandModel: 'Honda Avanza', year: '2023', category: 'Mobil', barcodeId: 'MHKN-OPS-B-2898-SRA' },
    { plateNumber: 'B 7119 IE', brandModel: 'Shuttle Hiace', year: '2024', category: 'Mobil', barcodeId: 'MHKN-OPS-B-7119-IE' },
    { plateNumber: 'B 2683 SRB', brandModel: 'Honda Avanza', year: '2024', category: 'Mobil', barcodeId: 'MHKN-OPS-B-2683-SRB' },
  ],
  Ambulance: [
    { plateNumber: 'B 1794 SIX', brandModel: 'Ambulance Hiace', year: '2024', category: 'Ambulance', barcodeId: 'MHKN-OPS-B-1794-SIX' },
    { plateNumber: 'B 1792 SIX', brandModel: 'Ambulance Luxio', year: '2025', category: 'Ambulance', barcodeId: 'MHKN-OPS-B-1792-SIX' },
  ],
  Motor: [
    { plateNumber: 'B 4368 SPT', brandModel: 'Motor Beat', year: '2025', category: 'Motor', barcodeId: 'MHKN-OPS-B-4368-SPT' },
    { plateNumber: 'B 4374 SKW', brandModel: 'Motor Mio', year: '2024', category: 'Motor', barcodeId: 'MHKN-OPS-B-4374-SKW' },
  ],
};

export function getVehiclePatentBarcode(plateNumber: string): string {
  const normalized = (plateNumber || '').trim().toUpperCase();
  for (const cat of Object.keys(FLEET_HYGIENE_UNITS) as VehicleHygieneCategory[]) {
    const match = FLEET_HYGIENE_UNITS[cat].find((u) => u.plateNumber.toUpperCase() === normalized);
    if (match) return match.barcodeId;
  }
  const slug = normalized.replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug ? `MHKN-OPS-${slug}` : 'MHKN-OPS-UNIT';
}

export interface HygieneChecklistTemplateSection {
  section: string;
  items: Array<{ key: string; label: string }>;
}

export const MOTOR_HYGIENE_TEMPLATE: HygieneChecklistTemplateSection[] = [
  {
    section: 'EKSTERIOR',
    items: [
      { key: 'mtr-spion-kanan', label: '1. Spion - Spion kanan' },
      { key: 'mtr-spion-kiri', label: '1. Spion - Spion kiri' },
      { key: 'mtr-body-kanan', label: '2. Body motor - sisi kanan' },
      { key: 'mtr-body-kiri', label: '2. Body motor - sisi kiri' },
      { key: 'mtr-body-depan', label: '2. Body motor - sisi depan' },
      { key: 'mtr-body-belakang', label: '2. Body motor - sisi belakang' },
      { key: 'mtr-lampu-depan', label: '3. Lampu - Lampu depan' },
      { key: 'mtr-lampu-belakang', label: '3. Lampu - Lampu belakang' },
      { key: 'mtr-sein-depan', label: '3. Lampu - Sein depan' },
      { key: 'mtr-sein-belakang', label: '3. Lampu - Sein belakang' },
      { key: 'mtr-plat-nomor', label: '4. Plat nomor' },
    ],
  },
  {
    section: 'DETAIL',
    items: [
      { key: 'mtr-jok', label: '1. Jok' },
      { key: 'mtr-speedometer', label: '2. Speedometer' },
      { key: 'mtr-bagasi-jok', label: '3. Bagasi - Bagasi jok' },
      { key: 'mtr-bagasi-stang', label: '3. Bagasi - Bagasi stang' },
    ],
  },
  {
    section: 'TAMBAHAN',
    items: [
      { key: 'mtr-kotoran', label: '1. Tidak ada kotoran menempel' },
      { key: 'mtr-bau-bensin', label: '2. Tidak ada bau bensin' },
      { key: 'mtr-helm', label: '3. Helm bersih layak pakai' },
      { key: 'mtr-jas-hujan', label: '4. Jas hujan bersih layak pakai' },
    ],
  },
];

export const MOBIL_HYGIENE_TEMPLATE: HygieneChecklistTemplateSection[] = [
  {
    section: 'EKSTERIOR',
    items: [
      { key: 'mbl-kaca-kanan', label: '1. Kaca - sisi kanan' },
      { key: 'mbl-kaca-kiri', label: '1. Kaca - sisi kiri' },
      { key: 'mbl-kaca-depan', label: '1. Kaca - sisi depan' },
      { key: 'mbl-kaca-belakang', label: '1. Kaca - sisi belakang' },
      { key: 'mbl-spion-kanan', label: '2. Kaca Spion - spion kanan' },
      { key: 'mbl-spion-kiri', label: '2. Kaca Spion - spion kiri' },
      { key: 'mbl-body-kanan', label: '3. Body mobil - sisi kanan' },
      { key: 'mbl-body-kiri', label: '3. Body mobil - sisi kiri' },
      { key: 'mbl-body-depan', label: '3. Body mobil - sisi depan' },
      { key: 'mbl-body-belakang', label: '3. Body mobil - sisi belakang' },
      { key: 'mbl-body-atas', label: '3. Body mobil - sisi atas' },
      { key: 'mbl-gagang-dpn-kn', label: '4. Gagang pintu - sisi depan kanan' },
      { key: 'mbl-gagang-dpn-kr', label: '4. Gagang pintu - sisi depan kiri' },
      { key: 'mbl-gagang-blk-kn', label: '4. Gagang pintu - sisi belakang kanan' },
      { key: 'mbl-gagang-blk-kr', label: '4. Gagang pintu - sisi belakang kiri' },
      { key: 'mbl-lampu-depan', label: '5. Lampu - Lampu depan' },
      { key: 'mbl-lampu-belakang', label: '5. Lampu - Lampu belakang' },
      { key: 'mbl-sein-depan', label: '5. Lampu - Sein depan' },
      { key: 'mbl-sein-belakang', label: '5. Lampu - Sein belakang' },
      { key: 'mbl-plat', label: '6. Plat nomor' },
    ],
  },
  {
    section: 'INTERIOR',
    items: [
      { key: 'mbl-pintu-dpn-kn', label: '1. Pintu - sisi depan kanan' },
      { key: 'mbl-pintu-dpn-kr', label: '1. Pintu - sisi depan kiri' },
      { key: 'mbl-pintu-blk-kn', label: '1. Pintu - sisi belakang kanan' },
      { key: 'mbl-pintu-blk-kr', label: '1. Pintu - sisi belakang kiri' },
      { key: 'mbl-dashboard', label: '2. Dashboard' },
      { key: 'mbl-speedometer', label: '3. Speedometer' },
      { key: 'mbl-bagasi-dash', label: '4. Bagasi - Bagasi dashboard' },
      { key: 'mbl-bagasi-jok', label: '4. Bagasi - Bagasi jok' },
      { key: 'mbl-bagasi-belakang', label: '4. Bagasi - Bagasi belakang' },
      { key: 'mbl-stir', label: '5. Stir' },
      { key: 'mbl-jok-depan', label: '6. Jok - Jok depan' },
      { key: 'mbl-jok-belakang', label: '6. Jok - Jok belakang' },
      { key: 'mbl-karpet-depan', label: '7. Karpet dasar - Karpet depan' },
      { key: 'mbl-karpet-tengah', label: '7. Karpet dasar - Karpet tengah' },
      { key: 'mbl-karpet-belakang', label: '7. Karpet dasar - Karpet belakang' },
      { key: 'mbl-plafon', label: '8. Plafon dalam' },
      { key: 'mbl-ac-bau', label: '9. AC (bau)' },
      { key: 'mbl-persneling', label: '10. Tuas persneling' },
    ],
  },
  {
    section: 'TAMBAHAN',
    items: [
      { key: 'mbl-sampah', label: '1. Tidak ada sampah' },
      { key: 'mbl-bau', label: '2. Tidak ada bau' },
      { key: 'mbl-pengharum', label: '3. Tersedia pengharum' },
      { key: 'mbl-tisu-lap', label: '4. Tersedia tisu/lap' },
    ],
  },
];

export const AMBULANCE_HYGIENE_TEMPLATE: HygieneChecklistTemplateSection[] = [
  {
    section: 'AREA DALAM',
    items: [
      { key: 'amb-dlm-1', label: '1. Atas mobil' },
      { key: 'amb-dlm-2', label: '2. Dinding kanan' },
      { key: 'amb-dlm-3', label: '3. Dinding kiri' },
      { key: 'amb-dlm-4', label: '4. Pintu belakang' },
      { key: 'amb-dlm-5', label: '5. Kursi depan' },
      { key: 'amb-dlm-6', label: '6. Kursi belakang' },
      { key: 'amb-dlm-7', label: '7. Brankar' },
      { key: 'amb-dlm-8', label: '8. Laci penyimpanan' },
      { key: 'amb-dlm-9', label: '9. Lantai' },
      { key: 'amb-dlm-10', label: '10. Karpet depan' },
      { key: 'amb-dlm-11', label: '11. Oksigen' },
    ],
  },
  {
    section: 'AREA LUAR',
    items: [
      { key: 'amb-luar-1', label: '1. Atas mobil' },
      { key: 'amb-luar-2', label: '2. Kap mobil' },
      { key: 'amb-luar-3', label: '3. Pintu samping' },
      { key: 'amb-luar-4', label: '4. Pintu depan' },
      { key: 'amb-luar-5', label: '5. Pintu belakang' },
      { key: 'amb-luar-6', label: '6. Ban depan' },
      { key: 'amb-luar-7', label: '7. Ban belakang' },
    ],
  },
];

// Operational Checklist Templates (Ceklis Kendaraan Operasional Mobil/Motor & Ceklis Kendaraan Ambulance)
export const AMBULANCE_OPERATIONAL_TEMPLATE: HygieneChecklistTemplateSection[] = [
  {
    section: 'KETERSEDIAAN ASSET',
    items: [
      { key: 'amb-ops-1', label: '1. STNK' },
      { key: 'amb-ops-2', label: '2. Dompet Kunci' },
      { key: 'amb-ops-3', label: '3. Dongkrak' },
      { key: 'amb-ops-4', label: '4. Jumper' },
      { key: 'amb-ops-5', label: '5. Ban Serep' },
      { key: 'amb-ops-6', label: '6. Tempat Sampah Infeksius' },
      { key: 'amb-ops-7', label: '7. Kartu Parkir' },
      { key: 'amb-ops-8', label: '8. E-money' },
      { key: 'amb-ops-9', label: '9. Kunci Roda' },
      { key: 'amb-ops-10', label: '10. Buku Service' },
    ],
  },
  {
    section: 'TES FUNGSI',
    items: [
      { key: 'amb-ops-11', label: '11. Tes Fungsi Rem' },
      { key: 'amb-ops-12', label: '12. Tes Fungsi Stir' },
      { key: 'amb-ops-13', label: '13. Tes Fungsi Wiper' },
      { key: 'amb-ops-14-bsr', label: '14. Tes Fungsi Lampu - Besar' },
      { key: 'amb-ops-14-kcl', label: '14. Tes Fungsi Lampu - Kecil' },
      { key: 'amb-ops-14-sein', label: '14. Tes Fungsi Lampu - Sein' },
      { key: 'amb-ops-15', label: '15. Tes Fungsi AC' },
      { key: 'amb-ops-16', label: '16. Tes Rotator Ambulance' },
      { key: 'amb-ops-17', label: '17. Tes Sirine Ambulance' },
      { key: 'amb-ops-18', label: '18. Tes Fungsi Jendela' },
      { key: 'amb-ops-19', label: '19. Tes Fungsi Pintu' },
      { key: 'amb-ops-20', label: '20. Tes Fungsi Spion' },
      { key: 'amb-ops-21', label: '21. Tes Fungsi Remote Mobil' },
    ],
  },
  {
    section: 'PENGECEKAN',
    items: [
      { key: 'amb-ops-22-dpn', label: '22. Seluruh Bodi Ambulance - Bagian Depan' },
      { key: 'amb-ops-22-kr', label: '22. Seluruh Bodi Ambulance - Bagian Sisi Kiri' },
      { key: 'amb-ops-22-kn', label: '22. Seluruh Bodi Ambulance - Bagian Sisi Kanan' },
      { key: 'amb-ops-22-blk', label: '22. Seluruh Bodi Ambulance - Bagian Belakang' },
      { key: 'amb-ops-22-ats', label: '22. Seluruh Bodi Ambulance - Bagian Atas' },
      { key: 'amb-ops-23', label: '23. Oli Mesin' },
      { key: 'amb-ops-24', label: '24. Oli Rem' },
      { key: 'amb-ops-25', label: '25. Kopling' },
      { key: 'amb-ops-26', label: '26. Indikator Radiator' },
      { key: 'amb-ops-27', label: '27. Indikator Aki' },
      { key: 'amb-ops-28', label: '28. Karburator' },
      { key: 'amb-ops-29', label: '29. Tali Kipas / Fan Belt' },
      { key: 'amb-ops-30-dkr', label: '30. Tekanan Angin Ban - Depan Kiri' },
      { key: 'amb-ops-30-dkn', label: '30. Tekanan Angin Ban - Depan Kanan' },
      { key: 'amb-ops-30-bkr', label: '30. Tekanan Angin Ban - Belakang Kiri' },
      { key: 'amb-ops-30-bkn', label: '30. Tekanan Angin Ban - Belakang Kanan' },
      { key: 'amb-ops-30-srp', label: '30. Tekanan Angin Ban - Ban Serep' },
    ],
  },
];

export const MOBIL_OPERATIONAL_TEMPLATE: HygieneChecklistTemplateSection[] = [
  {
    section: 'PEMERIKSAAN KETERSEDIAAN ASSET',
    items: [
      { key: 'mbl-ops-1', label: '1. STNK' },
      { key: 'mbl-ops-2', label: '2. Dompet Kunci' },
      { key: 'mbl-ops-3', label: '3. Dongkrak' },
      { key: 'mbl-ops-4', label: '4. Jumper' },
      { key: 'mbl-ops-5', label: '5. Ban Serep' },
      { key: 'mbl-ops-6', label: '6. Kartu Parkir' },
      { key: 'mbl-ops-7', label: '7. E-money' },
      { key: 'mbl-ops-8', label: '8. Kunci Roda' },
      { key: 'mbl-ops-9', label: '9. Buku Service' },
      { key: 'mbl-ops-10', label: '10. Payung' },
      { key: 'mbl-ops-11-dpn', label: '11. Karpet Lengkap – Depan' },
      { key: 'mbl-ops-11-tgh', label: '11. Karpet Lengkap – Tengah' },
      { key: 'mbl-ops-11-blk', label: '11. Karpet Lengkap – Belakang' },
      { key: 'mbl-ops-12', label: '12. Kartu RFID' },
    ],
  },
  {
    section: 'TES FUNGSI',
    items: [
      { key: 'mbl-ops-13', label: '1. Tes Fungsi Rem' },
      { key: 'mbl-ops-14', label: '2. Tes Fungsi Stir' },
      { key: 'mbl-ops-15', label: '3. Tes Fungsi Wiper' },
      { key: 'mbl-ops-16-bsr', label: '4. Tes Fungsi Lampu – Besar' },
      { key: 'mbl-ops-16-kcl', label: '5. Tes Fungsi Lampu – Kecil' },
      { key: 'mbl-ops-16-sein', label: '6. Tes Fungsi Lampu – Sein' },
      { key: 'mbl-ops-17', label: '7. Tes Fungsi AC' },
      { key: 'mbl-ops-18', label: '8. Tes Fungsi Jendela' },
      { key: 'mbl-ops-19', label: '9. Tes Fungsi Pintu' },
      { key: 'mbl-ops-20', label: '10. Tes Fungsi Seatbelt' },
      { key: 'mbl-ops-21', label: '11. Tes Fungsi Spion' },
      { key: 'mbl-ops-22', label: '12. Tes Fungsi Remote Mobil' },
      { key: 'mbl-ops-23', label: '13. Tes Fungsi Alarm Mundur' },
    ],
  },
  {
    section: 'PENGECEKAN',
    items: [
      { key: 'mbl-ops-24-dpn', label: '1. Seluruh Bodi Mobil – Bagian Depan' },
      { key: 'mbl-ops-24-kr', label: '2. Seluruh Bodi Mobil – Bagian Sisi Kiri' },
      { key: 'mbl-ops-24-kn', label: '3. Seluruh Bodi Mobil – Bagian Sisi Kanan' },
      { key: 'mbl-ops-24-blk', label: '4. Seluruh Bodi Mobil – Bagian Belakang' },
      { key: 'mbl-ops-24-ats', label: '5. Seluruh Bodi Mobil – Bagian Atas' },
    ],
  },
  {
    section: 'PENGECEKAN LAINNYA',
    items: [
      { key: 'mbl-ops-25', label: '1. Oli Mesin' },
      { key: 'mbl-ops-26', label: '2. Oli Rem' },
      { key: 'mbl-ops-27', label: '3. Kopling' },
      { key: 'mbl-ops-28', label: '4. Indikator Radiator' },
      { key: 'mbl-ops-29', label: '5. Indikator Aki' },
      { key: 'mbl-ops-30', label: '6. Karburator' },
      { key: 'mbl-ops-31', label: '7. Tali Kipas / Fan Belt' },
      { key: 'mbl-ops-32', label: '8. Air Wiper' },
      { key: 'mbl-ops-33', label: '9. Kampas Rem' },
      { key: 'mbl-ops-34-dkr', label: '10. Tekanan Angin Ban – Depan Kiri' },
      { key: 'mbl-ops-34-dkn', label: '11. Tekanan Angin Ban – Depan Kanan' },
      { key: 'mbl-ops-34-bkr', label: '12. Tekanan Angin Ban – Belakang Kiri' },
      { key: 'mbl-ops-34-bkn', label: '13. Tekanan Angin Ban – Belakang Kanan' },
      { key: 'mbl-ops-34-srp', label: '14. Tekanan Angin Ban – Ban Serep' },
    ],
  },
];

export const MOTOR_OPERATIONAL_TEMPLATE: HygieneChecklistTemplateSection[] = [
  {
    section: 'KETERSEDIAAN ASSET',
    items: [
      { key: 'mtr-ops-1', label: '1. STNK' },
      { key: 'mtr-ops-2', label: '2. Dompet Kunci' },
      { key: 'mtr-ops-3', label: '3. Kartu Parkir' },
      { key: 'mtr-ops-4', label: '4. E-money' },
      { key: 'mtr-ops-5', label: '5. Kartu RFID' },
    ],
  },
  {
    section: 'TES FUNGSI',
    items: [
      { key: 'mtr-ops-6', label: '6. Tes Fungsi Rem' },
      { key: 'mtr-ops-7', label: '7. Tes Fungsi Stir' },
      { key: 'mtr-ops-8', label: '8. Tes Fungsi Klakson' },
      { key: 'mtr-ops-9-dkt', label: '9. Tes Fungsi Lampu - Lampu Dekat' },
      { key: 'mtr-ops-9-juh', label: '9. Tes Fungsi Lampu - Lampu Jauh' },
      { key: 'mtr-ops-9-rem', label: '9. Tes Fungsi Lampu - Lampu Rem' },
      { key: 'mtr-ops-9-sd', label: '9. Tes Fungsi Lampu - Lampu Sein Kanan/Kiri Depan' },
      { key: 'mtr-ops-9-sb', label: '9. Tes Fungsi Lampu - Lampu Sein Kanan/Kiri Belakang' },
      { key: 'mtr-ops-9-blk', label: '9. Tes Fungsi Lampu - Lampu Belakang' },
      { key: 'mtr-ops-10', label: '10. Tes Fungsi Spion (Kiri/Kanan)' },
    ],
  },
  {
    section: 'PENGECEKAN',
    items: [
      { key: 'mtr-ops-11-dpn', label: '11. Seluruh Bodi Kendaraan - Bagian Depan' },
      { key: 'mtr-ops-11-kr', label: '11. Seluruh Bodi Kendaraan - Bagian Sisi Kiri' },
      { key: 'mtr-ops-11-kn', label: '11. Seluruh Bodi Kendaraan - Bagian Sisi Kanan' },
      { key: 'mtr-ops-11-blk', label: '11. Seluruh Bodi Kendaraan - Bagian Belakang' },
      { key: 'mtr-ops-11-ats', label: '11. Seluruh Bodi Kendaraan - Bagian Atas' },
      { key: 'mtr-ops-12', label: '12. Oli Mesin' },
      { key: 'mtr-ops-13', label: '13. Oli Rem' },
      { key: 'mtr-ops-14', label: '14. Indikator Radiator' },
      { key: 'mtr-ops-15', label: '15. Indikator Aki' },
      { key: 'mtr-ops-16', label: '16. Indikator Penunjuk Bensin' },
      { key: 'mtr-ops-17', label: '17. Rantai' },
      { key: 'mtr-ops-18-dpn', label: '18. Tekanan Angin Ban - Depan' },
      { key: 'mtr-ops-18-blk', label: '18. Tekanan Angin Ban - Belakang' },
    ],
  },
  {
    section: 'APD',
    items: [
      { key: 'mtr-ops-19', label: '19. Jas Hujan' },
      { key: 'mtr-ops-20', label: '20. Helm' },
    ],
  },
];

export function getTemplateSectionsForCategory(category: VehicleHygieneCategory): HygieneChecklistTemplateSection[] {
  if (category === 'Motor') return MOTOR_HYGIENE_TEMPLATE;
  if (category === 'Ambulance') return AMBULANCE_HYGIENE_TEMPLATE;
  return MOBIL_HYGIENE_TEMPLATE;
}

export function buildDefaultHygieneCheckItems(category: VehicleHygieneCategory): VehicleHygieneCheckState[] {
  const sections = getTemplateSectionsForCategory(category);
  const items: VehicleHygieneCheckState[] = [];
  for (const sec of sections) {
    for (const item of sec.items) {
      items.push({
        key: item.key,
        section: sec.section,
        label: item.label,
        checked: false,
      });
    }
  }
  return items;
}

export function getOperationalTemplateSections(category: VehicleHygieneCategory): HygieneChecklistTemplateSection[] {
  if (category === 'Motor') return MOTOR_OPERATIONAL_TEMPLATE;
  if (category === 'Ambulance') return AMBULANCE_OPERATIONAL_TEMPLATE;
  return MOBIL_OPERATIONAL_TEMPLATE;
}

export function isAssetAvailabilitySection(section: string): boolean {
  const upper = (section || '').toUpperCase();
  return upper.includes('KETERSEDIAAN ASSET');
}

export function getOperationalStatusLabels(section: string): {
  positiveCode: 'B';
  positiveLabel: string;
  negativeCode: 'T/A' | 'R';
  negativeLabel: string;
} {
  if (isAssetAvailabilitySection(section)) {
    return {
      positiveCode: 'B',
      positiveLabel: 'Ada',
      negativeCode: 'T/A',
      negativeLabel: 'Tidak Ada',
    };
  }
  return {
    positiveCode: 'B',
    positiveLabel: 'Baik',
    negativeCode: 'R',
    negativeLabel: 'Tidak Baik',
  };
}

export function formatChecklistStatusLabel(
  section: string,
  status?: 'B' | 'R' | 'T/A',
): string {
  if (!status) return '—';
  const labels = getOperationalStatusLabels(section);
  if (status === 'B') return labels.positiveLabel;
  if (status === 'T/A') return 'Tidak Ada';
  return 'Tidak Baik';
}

export function buildDefaultOperationalCheckItems(category: VehicleHygieneCategory): VehicleHygieneCheckState[] {
  const sections = getOperationalTemplateSections(category);
  const items: VehicleHygieneCheckState[] = [];
  for (const sec of sections) {
    for (const item of sec.items) {
      items.push({
        key: item.key,
        section: sec.section,
        label: item.label,
        checked: false,
      });
    }
  }
  return items;
}
