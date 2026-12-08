import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createId,
  CROP_SEASONS,
  PEST_RECORD_TYPES,
  PRODUCT_CATEGORIES,
  SEVERITY_LEVELS,
  type ChemicalCombination,
  type Crop,
  type CropSeason,
  type Customer,
  type PestDisease,
  type PestRecordType,
  type Product,
  type ProductCategory,
  type SeverityLevel,
} from '../types/models';
import { PageHeader } from '../components/ui/CommonUI';

type TableKey = 'customers' | 'products' | 'crops' | 'pests' | 'combinations' | 'stockLogs';

function normalizeKey(k: string): string {
  return k.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = normalizeKey(alias);
    for (const [k, v] of entries) {
      if (normalizeKey(k) === target && v !== undefined && v !== null && String(v).trim() !== '') {
        return String(v).trim();
      }
    }
  }
  return '';
}

function mapCategory(raw: string): ProductCategory {
  const lower = raw.toLowerCase();
  for (const cat of PRODUCT_CATEGORIES) {
    if (cat.toLowerCase() === lower || lower.includes(cat.toLowerCase().slice(0, 5))) {
      return cat;
    }
  }
  if (lower.includes('weed') || lower.includes('herb')) return 'Herbicides';
  if (lower.includes('fung')) return 'Fungicides';
  if (lower.includes('bact')) return 'Bactericides';
  if (lower.includes('fert') || lower.includes('npk')) return 'Fertilizers';
  if (lower.includes('micro')) return 'Micronutrients';
  if (lower.includes('seed')) return 'Seeds';
  if (lower.includes('org') || lower.includes('bio')) return 'Organic Products';
  return 'Insecticides';
}

function mapSeason(raw: string): CropSeason {
  const lower = raw.toLowerCase();
  for (const s of CROP_SEASONS) {
    if (s.toLowerCase() === lower || lower.includes(s.toLowerCase().slice(0, 3))) return s;
  }
  if (lower.includes('kharif') || lower.includes('rain')) return 'Monsoon';
  if (lower.includes('rabi')) return 'Winter';
  return 'Monsoon';
}

function mapPestType(raw: string): PestRecordType {
  const lower = raw.toLowerCase();
  for (const t of PEST_RECORD_TYPES) {
    if (t.toLowerCase() === lower || lower.includes(t.toLowerCase().slice(0, 4))) return t;
  }
  return 'Pest';
}

function mapSeverity(raw: string): SeverityLevel {
  const lower = raw.toLowerCase();
  for (const s of SEVERITY_LEVELS) {
    if (s.toLowerCase() === lower) return s;
  }
  return 'Medium';
}

export const ExcelScreen: React.FC = () => {
  const {
    customers,
    products,
    crops,
    pests,
    combinations,
    stockLogs,
    bulkImportRecords,
    navigate,
    showToast,
  } = useApp();

  const [importTarget, setImportTarget] = useState<Exclude<TableKey, 'stockLogs'>>('products');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const buildRowsForExport = (table: TableKey): Record<string, unknown>[] => {
    if (table === 'customers') {
      return customers.map((c) => ({
        CustomerID: c.customerId,
        Name: c.name,
        PhoneNumber: c.phoneNumber,
        AlternatePhone: c.alternatePhone,
        Address: c.address,
        Village: c.village,
        Taluk: c.taluk,
        District: c.district,
        PinCode: c.pinCode,
      }));
    }
    if (table === 'products') {
      return products.map((p) => ({
        TradeName: p.tradeName,
        Company: p.company,
        Category: p.category,
        ChemicalComposition: p.chemicalComposition,
        Dosage: p.dosage,
        PurchasePrice: p.purchasePrice,
        SellingPrice: p.sellingPrice,
        StockQuantity: p.stockQuantity,
        ExpiryDate: p.expiryDate,
        Barcode: p.barcode,
      }));
    }
    if (table === 'crops') {
      return crops.map((c) => ({
        Name: c.name,
        ScientificName: c.scientificName,
        Season: c.season,
        DurationDays: c.durationDays,
        SoilType: c.soilType,
        StageNotes: c.stageNotes,
        WinterDiseases: c.winterDiseases,
        SummerDiseases: c.summerDiseases,
        MonsoonDiseases: c.monsoonDiseases,
      }));
    }
    if (table === 'pests') {
      return pests.map((p) => ({
        Name: p.name,
        RecordType: p.recordType,
        AffectedCrops: p.affectedCrops,
        Symptoms: p.symptoms,
        RecommendedControl: p.recommendedControl,
        Severity: p.severity,
      }));
    }
    if (table === 'combinations') {
      return combinations.map((m) => ({
        ProductNames: m.productNames,
        ChemicalComposition: m.chemicalComposition,
        TargetPestOrDisease: m.targetPestOrDisease,
        DosagePerLitre: m.dosagePerLitre,
        DosagePerAcre: m.dosagePerAcre,
        Notes: m.notes,
      }));
    }
    return stockLogs.map((l) => ({
      Date: new Date(l.createdAtMillis).toISOString(),
      ProductName: l.productName,
      MovementType: l.movementType,
      QuantityDelta: l.quantityDelta,
      PreviousQuantity: l.previousQuantity,
      NewQuantity: l.newQuantity,
      Reason: l.reason,
      PerformedBy: l.performedByEmail,
    }));
  };

  const getTemplateHeaders = (table: TableKey): string[] => {
    switch (table) {
      case 'customers':
        return ['CustomerID', 'Name', 'PhoneNumber', 'AlternatePhone', 'Address', 'Village', 'Taluk', 'District', 'PinCode'];
      case 'products':
        return ['TradeName', 'Company', 'Category', 'ChemicalComposition', 'Dosage', 'PurchasePrice', 'SellingPrice', 'StockQuantity', 'ExpiryDate', 'Barcode'];
      case 'crops':
        return ['Name', 'ScientificName', 'Season', 'DurationDays', 'SoilType', 'StageNotes', 'WinterDiseases', 'SummerDiseases', 'MonsoonDiseases'];
      case 'pests':
        return ['Name', 'RecordType', 'AffectedCrops', 'Symptoms', 'RecommendedControl', 'Severity'];
      case 'combinations':
        return ['ProductNames', 'ChemicalComposition', 'TargetPestOrDisease', 'DosagePerLitre', 'DosagePerAcre', 'Notes'];
      case 'stockLogs':
        return ['Date', 'ProductName', 'MovementType', 'QuantityDelta', 'PreviousQuantity', 'NewQuantity', 'Reason', 'PerformedBy'];
    }
  };

  const handleExport = (table: TableKey, format: 'xlsx' | 'csv') => {
    const rows = buildRowsForExport(table);
    const ws =
      rows.length > 0
        ? XLSX.utils.json_to_sheet(rows)
        : XLSX.utils.aoa_to_sheet([getTemplateHeaders(table)]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, table);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `bhoomi_${table}_${stamp}.${format}`;
    if (format === 'csv') {
      XLSX.writeFile(wb, filename, { bookType: 'csv' });
    } else {
      XLSX.writeFile(wb, filename, { bookType: 'xlsx' });
    }
    showToast(`Exported ${filename}`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        showToast('Spreadsheet has no sheets', 'error');
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
        defval: '',
      });
      if (!rawRows.length) {
        showToast('No data rows found in spreadsheet', 'error');
        return;
      }

      const now = Date.now();
      if (importTarget === 'customers') {
        const parsed: Customer[] = rawRows
          .map((r, idx) => {
            const name = pickField(r, ['name', 'customername', 'farmername', 'fullname']);
            const phone = pickField(r, ['phonenumber', 'phone', 'mobile', 'mobilenumber', 'contact']);
            if (!name && !phone) return null;
            return {
              id: createId('cust'),
              customerId:
                pickField(r, ['customerid', 'id', 'code']) ||
                `CUST-${String(customers.length + idx + 1).padStart(3, '0')}`,
              name: name || `Customer ${idx + 1}`,
              phoneNumber: phone,
              alternatePhone: pickField(r, ['alternatephone', 'altphone', 'phone2']),
              address: pickField(r, ['address', 'street', 'landmark']),
              village: pickField(r, ['village', 'town', 'place']),
              taluk: pickField(r, ['taluk', 'tehsil', 'block']),
              district: pickField(r, ['district', 'city']),
              pinCode: pickField(r, ['pincode', 'pin', 'zip', 'postalcode']),
              createdAtMillis: now,
              updatedAtMillis: now,
            };
          })
          .filter((x): x is Customer => x !== null);
        await bulkImportRecords('customers', parsed);
      } else if (importTarget === 'products') {
        const parsed: Product[] = rawRows
          .map((r, idx) => {
            const tradeName = pickField(r, ['tradename', 'productname', 'name', 'item', 'title']);
            const comp = pickField(r, ['chemicalcomposition', 'composition', 'technical', 'activeingredient', 'chemical']);
            if (!tradeName && !comp) return null;
            return {
              id: createId('prod'),
              tradeName: tradeName || comp || `Product ${idx + 1}`,
              company: pickField(r, ['company', 'brand', 'manufacturer']),
              category: mapCategory(pickField(r, ['category', 'type', 'group'])),
              chemicalComposition: comp,
              dosage: pickField(r, ['dosage', 'dose', 'dosageperlitre', 'rate']),
              purchasePrice: Number(pickField(r, ['purchaseprice', 'cost', 'buyprice', 'rate'])) || 0,
              sellingPrice: Number(pickField(r, ['sellingprice', 'mrp', 'price', 'saleprice'])) || 0,
              stockQuantity: Math.max(0, Number(pickField(r, ['stockquantity', 'stock', 'qty', 'quantity'])) || 0),
              expiryDate: pickField(r, ['expirydate', 'expiry', 'exp', 'expdate']),
              barcode: pickField(r, ['barcode', 'gtin', 'ean', 'qr', 'sku']).slice(0, 80),
              createdAtMillis: now,
              updatedAtMillis: now,
            };
          })
          .filter((x): x is Product => x !== null);
        await bulkImportRecords('products', parsed);
      } else if (importTarget === 'crops') {
        const parsed: Crop[] = rawRows
          .map((r) => {
            const name = pickField(r, ['name', 'cropname', 'crop']);
            if (!name) return null;
            return {
              id: createId('crop'),
              name,
              scientificName: pickField(r, ['scientificname', 'botanicalname']),
              season: mapSeason(pickField(r, ['season', 'cropseason'])),
              durationDays: Number(pickField(r, ['durationdays', 'duration', 'days'])) || 0,
              soilType: pickField(r, ['soiltype', 'soil']),
              stageNotes: pickField(r, ['stagenotes', 'notes', 'guidance']),
              winterDiseases: pickField(r, ['winterdiseases', 'winter']),
              summerDiseases: pickField(r, ['summerdiseases', 'summer']),
              monsoonDiseases: pickField(r, ['monsoondiseases', 'monsoon']),
              createdAtMillis: now,
              updatedAtMillis: now,
            };
          })
          .filter((x): x is Crop => x !== null);
        await bulkImportRecords('crops', parsed);
      } else if (importTarget === 'pests') {
        const parsed: PestDisease[] = rawRows
          .map((r) => {
            const name = pickField(r, ['name', 'pestname', 'diseasename', 'title']);
            if (!name) return null;
            return {
              id: createId('pest'),
              name,
              recordType: mapPestType(pickField(r, ['recordtype', 'type', 'category'])),
              affectedCrops: pickField(r, ['affectedcrops', 'crops', 'crop']),
              symptoms: pickField(r, ['symptoms', 'symptom', 'description']),
              recommendedControl: pickField(r, ['recommendedcontrol', 'control', 'cure', 'treatment']),
              severity: mapSeverity(pickField(r, ['severity', 'risk'])),
              imagePaths: [] as string[],
              createdAtMillis: now,
              updatedAtMillis: now,
            };
          })
          .filter((x): x is PestDisease => x !== null);
        await bulkImportRecords('pests', parsed);
      } else if (importTarget === 'combinations') {
        const parsed: ChemicalCombination[] = rawRows
          .map((r) => {
            const productNames = pickField(r, ['productnames', 'products', 'mix', 'name']);
            const comp = pickField(r, ['chemicalcomposition', 'composition', 'chemicals']);
            if (!productNames && !comp) return null;
            return {
              id: createId('mix'),
              productNames: productNames || comp,
              chemicalComposition: comp,
              targetPestOrDisease: pickField(r, ['targetpestordisease', 'target', 'pest', 'disease']),
              dosagePerLitre: pickField(r, ['dosageperlitre', 'doselitre', 'dosage']),
              dosagePerAcre: pickField(r, ['dosageperacre', 'doseacre']),
              notes: pickField(r, ['notes', 'remarks']),
              createdAtMillis: now,
              updatedAtMillis: now,
            };
          })
          .filter((x): x is ChemicalCombination => x !== null);
        await bulkImportRecords('combinations', parsed);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to parse Excel/CSV file', 'error');
    }
  };

  const tables: { key: TableKey; label: string; count: number; canImport: boolean }[] = [
    { key: 'products', label: 'Products', count: products.length, canImport: true },
    { key: 'customers', label: 'Customers', count: customers.length, canImport: true },
    { key: 'crops', label: 'Crops', count: crops.length, canImport: true },
    { key: 'pests', label: 'Pests & Diseases', count: pests.length, canImport: true },
    { key: 'combinations', label: 'Chemical Mixes', count: combinations.length, canImport: true },
    { key: 'stockLogs', label: 'Stock Logs (Export only)', count: stockLogs.length, canImport: false },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Excel Import / Export"
        subtitle="XLSX & CSV spreadsheets with flexible headers"
        onBack={() => navigate('home')}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportFile}
        className="hidden"
      />

      <div className="grid md:grid-cols-2 gap-3">
        {tables.map((t) => (
          <div key={t.key} className="rounded-[18px] app-surface border app-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl app-surface-variant flex items-center justify-center app-primary-text">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">{t.label}</h3>
                  <p className="text-xs app-text-muted font-mono-num">{t.count} records</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleExport(t.key, 'xlsx')}
                className="flex-1 min-h-[42px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 app-primary-text" />
                <span>{t.count > 0 ? 'XLSX' : 'Template XLSX'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport(t.key, 'csv')}
                className="flex-1 min-h-[42px] px-3 rounded-xl app-surface-variant border app-border text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              {t.canImport && (
                <button
                  type="button"
                  onClick={() => {
                    setImportTarget(t.key as Exclude<TableKey, 'stockLogs'>);
                    setTimeout(() => fileInputRef.current?.click(), 20);
                  }}
                  className="flex-1 min-h-[42px] px-3 rounded-xl app-primary-bg text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
