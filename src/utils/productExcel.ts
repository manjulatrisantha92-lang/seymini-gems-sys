import * as XLSX from 'xlsx';
import { GemstoneType, Product, WorkshopStatus } from '../types';
import { StorageService } from '../services/storage';

export type ImportDuplicateMode = 'upsert' | 'skip_existing' | 'add_new';

export interface ParsedProductRow {
  rowNumber: number;
  product: Product;
  matchedExistingId?: string;
  matchedBy?: 'itemCode' | 'barcode';
  status: 'new' | 'update' | 'error';
  errors: string[];
  warnings: string[];
}

export interface ProductImportResult {
  fileName: string;
  sheetName: string;
  rows: ParsedProductRow[];
  summary: {
    total: number;
    newCount: number;
    updateCount: number;
    errorCount: number;
    newCategories: string[];
  };
}

export const EXCEL_COLUMNS = [
  'Item Code',
  'Barcode',
  'Product Name',
  'Category',
  'Gemstone Type',
  'Gem Weight (ct)',
  'Measurement Unit',
  'Gem Weight (In Unit)',
  'Price Per Unit (LKR)',
  'Gem Cut',
  'Gem Color',
  'Gem Clarity',
  'Gem Origin',
  'Gem Treatment',
  'Is Loose Gem',
  'Gold Purity',
  'Gross Weight (g)',
  'Net Gold Weight (g)',
  'Cost Price (LKR)',
  'Selling Price (LKR)',
  'Stock Quantity',
  'Workshop Status',
  'Image URL',
  'Notes',
] as const;

const COLUMN_WIDTHS = [
  { wch: 15 }, // Item Code
  { wch: 16 }, // Barcode
  { wch: 32 }, // Product Name
  { wch: 20 }, // Category
  { wch: 24 }, // Gemstone Type
  { wch: 14 }, // Gem Weight (ct)
  { wch: 16 }, // Measurement Unit
  { wch: 18 }, // Gem Weight (In Unit)
  { wch: 18 }, // Price Per Unit (LKR)
  { wch: 16 }, // Gem Cut
  { wch: 20 }, // Gem Color
  { wch: 14 }, // Gem Clarity
  { wch: 18 }, // Gem Origin
  { wch: 18 }, // Gem Treatment
  { wch: 13 }, // Is Loose Gem
  { wch: 13 }, // Gold Purity
  { wch: 15 }, // Gross Weight (g)
  { wch: 17 }, // Net Gold Weight (g)
  { wch: 16 }, // Cost Price (LKR)
  { wch: 16 }, // Selling Price (LKR)
  { wch: 14 }, // Stock Quantity
  { wch: 18 }, // Workshop Status
  { wch: 28 }, // Image URL
  { wch: 30 }, // Notes
];

const VALID_GEMSTONES: GemstoneType[] = [
  'Blue Sapphire (Ceylon)',
  'Padparadscha Sapphire',
  'Yellow Sapphire',
  'Star Sapphire',
  'Ruby',
  'Emerald',
  'Diamond',
  'Alexandrite',
  "Cat's Eye",
  'Tourmaline',
  'Spinel',
  'Aquamarine',
  'Garnet',
  'Topaz',
  'Amethyst',
  'Moonstone (Meetiyagoda)',
  'Zircon',
  'None',
];

const VALID_PURITIES: NonNullable<Product['goldPurity']>[] = [
  '24K',
  '22K',
  '18K',
  '14K',
  '925 Silver',
  'Platinum',
  'None',
];

const VALID_WORKSHOP_STATUSES: WorkshopStatus[] = [
  'in_store',
  'in_workshop',
  'finished_workshop',
  'on_order',
];

function sanitizeImageUrlForExport(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.toLowerCase().startsWith('data:')) return '';
  if (trimmed.length > 30000) return '';
  return trimmed;
}

function sanitizeImageUrlForImport(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) return '';
  return trimmed;
}

function productToExcelRow(p: Product): Record<string, string | number> {
  return {
    'Item Code': p.itemCode || '',
    Barcode: p.barcode || '',
    'Product Name': p.name || '',
    Category: p.category || '',
    'Gemstone Type': p.gemstoneType || 'None',
    'Gem Weight (ct)': p.gemWeightCarats ?? p.gemstoneDetails?.carats ?? 0,
    'Measurement Unit': p.measurementUnit || 'ct',
    'Gem Weight (In Unit)': p.gemWeightInUnit ?? p.gemWeightCarats ?? p.gemstoneDetails?.carats ?? 0,
    'Price Per Unit (LKR)': p.pricePerUnitLKR ?? 0,
    'Gem Cut': p.gemstoneDetails?.cut || '',
    'Gem Color': p.gemstoneDetails?.color || '',
    'Gem Clarity': p.gemstoneDetails?.clarity || '',
    'Gem Origin': p.gemstoneDetails?.origin || '',
    'Gem Treatment': p.gemstoneDetails?.treatment || '',
    'Is Loose Gem': p.isLooseGem ? 'Yes' : 'No',
    'Gold Purity': p.goldPurity || 'None',
    'Gross Weight (g)': p.grossWeightGrams ?? 0,
    'Net Gold Weight (g)': p.netGoldWeightGrams ?? 0,
    'Cost Price (LKR)': p.costPriceLKR ?? 0,
    'Selling Price (LKR)': p.sellingPriceLKR ?? 0,
    'Stock Quantity': p.stockQuantity ?? 0,
    'Workshop Status': p.workshopStatus || 'in_store',
    'Image URL': sanitizeImageUrlForExport(p.imageUrl),
    Notes: p.notes || '',
  };
}

function buildInstructionsSheet(): XLSX.WorkSheet {
  const rows = [
    ['WCS Jewelry & Gemstone Inventory - Excel Import Guide'],
    [''],
    ['Column', 'Required?', 'Notes & Accepted Values'],
    ['Item Code', 'Recommended', 'Unique code like JWL-RNG-101. Used to match existing items on update.'],
    ['Barcode', 'Optional', 'If blank, a new barcode is auto-generated on import.'],
    ['Product Name', 'REQUIRED', 'Full display name of the jewelry item or loose gemstone.'],
    ['Category', 'Optional', 'Defaults to Rings if blank. New categories are added automatically.'],
    ['Gemstone Type', 'Optional', VALID_GEMSTONES.join(', ')],
    ['Gem Weight (ct)', 'Optional', 'Numeric carat weight (e.g. 2.15).'],
    ['Measurement Unit', 'Optional', 'e.g. ct, rt, pt, g (defaults to ct).'],
    ['Gem Weight (In Unit)', 'Optional', 'Numeric weight in the selected measurement unit.'],
    ['Price Per Unit (LKR)', 'Optional', 'Numeric rate per measurement unit in LKR.'],
    ['Gem Cut', 'Optional', 'e.g. Oval Brilliant, Cushion, Emerald Cut, Cabochon.'],
    ['Gem Color', 'Optional', 'e.g. Vivid Cornflower Blue, Pigeon Blood Red.'],
    ['Gem Clarity', 'Optional', 'e.g. Eye Clean, VVS1, VS2.'],
    ['Gem Origin', 'Optional', 'e.g. Sri Lanka, Ratnapura, Myanmar.'],
    ['Gem Treatment', 'Optional', 'e.g. Unheated, Heated.'],
    ['Is Loose Gem', 'Optional', 'Yes / No (or True / False).'],
    ['Gold Purity', 'Optional', VALID_PURITIES.join(', ')],
    ['Gross Weight (g)', 'Optional', 'Numeric total weight in grams.'],
    ['Net Gold Weight (g)', 'Optional', 'Numeric net gold/metal weight in grams.'],
    ['Cost Price (LKR)', 'Optional', 'Numeric cost price. Commas and "Rs." are automatically cleaned.'],
    ['Selling Price (LKR)', 'Optional', 'Numeric retail price. Commas and "Rs." are automatically cleaned.'],
    ['Stock Quantity', 'Optional', 'Whole number quantity in stock (defaults to 1).'],
    ['Workshop Status', 'Optional', VALID_WORKSHOP_STATUSES.join(', ')],
    ['Image URL', 'Optional', 'Direct http(s) URL only. Leave blank to keep existing photo when updating.'],
    ['Notes', 'Optional', 'Additional remarks or certificate references.'],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 15 }, { wch: 80 }];
  return ws;
}

export function buildProductsWorkbook(products: Product[]): XLSX.WorkBook {
  const data = products.map(productToExcelRow);
  const ws = XLSX.utils.json_to_sheet(data, { header: [...EXCEL_COLUMNS] });
  ws['!cols'] = COLUMN_WIDTHS;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  XLSX.utils.book_append_sheet(wb, buildInstructionsSheet(), 'Instructions');
  return wb;
}

export function exportProductsToExcel(products: Product[], filename?: string): string {
  const wb = buildProductsWorkbook(products);
  const dateStamp = new Date().toISOString().split('T')[0];
  const outName = filename || `WCS_Jewelry_Products_${dateStamp}.xlsx`;
  XLSX.writeFile(wb, outName);
  return outName;
}

export function buildTemplateWorkbook(): XLSX.WorkBook {
  const sampleRows: Record<string, string | number>[] = [
    {
      'Item Code': 'JWL-RNG-901',
      Barcode: '890100009011',
      'Product Name': '22K Ceylon Blue Sapphire Solitaire Ring',
      Category: 'Rings',
      'Gemstone Type': 'Blue Sapphire (Ceylon)',
      'Gem Weight (ct)': 2.15,
      'Measurement Unit': 'ct',
      'Gem Weight (In Unit)': 2.15,
      'Price Per Unit (LKR)': 140000,
      'Gem Cut': 'Oval Brilliant',
      'Gem Color': 'Cornflower Blue',
      'Gem Clarity': 'Eye Clean',
      'Gem Origin': 'Sri Lanka',
      'Gem Treatment': 'Unheated',
      'Is Loose Gem': 'No',
      'Gold Purity': '22K',
      'Gross Weight (g)': 6.4,
      'Net Gold Weight (g)': 5.97,
      'Cost Price (LKR)': 310000,
      'Selling Price (LKR)': 445000,
      'Stock Quantity': 1,
      'Workshop Status': 'in_store',
      'Image URL': '',
      Notes: 'Sample row — edit or delete before importing',
    },
    {
      'Item Code': 'GEM-PAD-902',
      Barcode: '890100009028',
      'Product Name': 'Natural Padparadscha Sapphire Loose Stone',
      Category: 'Loose Gemstones',
      'Gemstone Type': 'Padparadscha Sapphire',
      'Gem Weight (ct)': 1.85,
      'Measurement Unit': 'ct',
      'Gem Weight (In Unit)': 1.85,
      'Price Per Unit (LKR)': 280000,
      'Gem Cut': 'Cushion',
      'Gem Color': 'Lotus Pink-Orange',
      'Gem Clarity': 'VVS1',
      'Gem Origin': 'Ratnapura, Sri Lanka',
      'Gem Treatment': 'Unheated',
      'Is Loose Gem': 'Yes',
      'Gold Purity': 'None',
      'Gross Weight (g)': 0.37,
      'Net Gold Weight (g)': 0,
      'Cost Price (LKR)': 420000,
      'Selling Price (LKR)': 560000,
      'Stock Quantity': 1,
      'Workshop Status': 'in_store',
      'Image URL': '',
      Notes: 'Sample row — edit or delete before importing',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, { header: [...EXCEL_COLUMNS] });
  ws['!cols'] = COLUMN_WIDTHS;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  XLSX.utils.book_append_sheet(wb, buildInstructionsSheet(), 'Instructions');
  return wb;
}

export function downloadProductExcelTemplate(): string {
  const wb = buildTemplateWorkbook();
  const outName = 'WCS_Product_Import_Template.xlsx';
  XLSX.writeFile(wb, outName);
  return outName;
}

function normalizeHeader(key: string): string {
  return key
    .toLowerCase()
    .replace(/\(.*?\)/g, (m) => m.replace(/[^a-z0-9]/g, ''))
    .replace(/[^a-z0-9]/g, '');
}

const FIELD_ALIASES: Record<string, string[]> = {
  itemCode: ['itemcode', 'code', 'sku', 'productcode', 'itemno', 'refcode'],
  barcode: ['barcode', 'bar', 'ean', 'upc', 'tagcode', 'tag'],
  name: ['productname', 'name', 'title', 'itemname', 'description', 'product'],
  category: ['category', 'productcategory', 'type', 'group'],
  gemstoneType: ['gemstonetype', 'gemstone', 'gemtype', 'gem', 'stone'],
  gemWeightCarats: ['gemweightct', 'gemcarats', 'carats', 'carat', 'ct', 'gemweightcarats', 'weightct'],
  measurementUnit: ['measurementunit', 'unit', 'gemunit'],
  gemWeightInUnit: ['gemweightinunit', 'weightinunit', 'unitweight'],
  pricePerUnitLKR: ['priceperunitlkr', 'priceperunit', 'rateperunit', 'unitprice', 'priceperct'],
  gemCut: ['gemcut', 'cut', 'shape'],
  gemColor: ['gemcolor', 'color', 'colour', 'gemcolour'],
  gemClarity: ['gemclarity', 'clarity'],
  gemOrigin: ['gemorigin', 'origin', 'mineorigin'],
  gemTreatment: ['gemtreatment', 'treatment', 'heat'],
  isLooseGem: ['isloosegem', 'loosegem', 'loose'],
  goldPurity: ['goldpurity', 'purity', 'karat', 'metal', 'metalpurity'],
  grossWeightGrams: ['grossweightg', 'grosswtg', 'grossweight', 'grosswt', 'grossweightgrams', 'weightg'],
  netGoldWeightGrams: ['netgoldweightg', 'netweightg', 'netgoldwt', 'netgoldweightgrams', 'netwt'],
  costPriceLKR: ['costpricelkr', 'costlkr', 'costprice', 'cost', 'buyprice', 'purchaseprice'],
  sellingPriceLKR: ['sellingpricelkr', 'sellinglkr', 'sellingprice', 'selling', 'saleprice', 'retailprice', 'price'],
  stockQuantity: ['stockquantity', 'stockqty', 'qty', 'quantity', 'stock', 'count'],
  workshopStatus: ['workshopstatus', 'workshop', 'locationstatus'],
  imageUrl: ['imageurl', 'image', 'photo', 'photourl', 'picture'],
  notes: ['notes', 'note', 'remarks', 'remark', 'comment', 'comments'],
};

function getFieldValue(normalizedRow: Map<string, unknown>, field: keyof typeof FIELD_ALIASES): unknown {
  const aliases = FIELD_ALIASES[field];
  for (const alias of aliases) {
    if (normalizedRow.has(alias)) {
      const val = normalizedRow.get(alias);
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return val;
      }
    }
  }
  return undefined;
}

function parseNumber(val: unknown, fallback = 0): number {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val)
    .replace(/rs\.?|lkr|usd|,/gi, '')
    .replace(/\s*(ct|g|gm|grams?|rt|pt)\s*$/i, '')
    .trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function parseBoolean(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  const s = String(val ?? '').trim().toLowerCase();
  return ['yes', 'y', 'true', '1', 'loose'].includes(s);
}

function normalizeGemstone(raw: unknown): GemstoneType {
  if (!raw) return 'None';
  const s = String(raw).trim();
  const lower = s.toLowerCase();
  const exact = VALID_GEMSTONES.find((g) => g.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('padparadscha')) return 'Padparadscha Sapphire';
  if (lower.includes('blue sapphire')) return 'Blue Sapphire (Ceylon)';
  if (lower.includes('yellow sapphire')) return 'Yellow Sapphire';
  if (lower.includes('star sapphire')) return 'Star Sapphire';
  if (lower.includes('sapphire')) return 'Blue Sapphire (Ceylon)';
  if (lower.includes('cat')) return "Cat's Eye";
  if (lower.includes('moonstone')) return 'Moonstone (Meetiyagoda)';
  const partial = VALID_GEMSTONES.find((g) => g.toLowerCase().includes(lower) && g !== 'None');
  return partial || 'None';
}

function normalizeGoldPurity(raw: unknown): NonNullable<Product['goldPurity']> {
  if (!raw) return 'None';
  const s = String(raw).trim().toLowerCase();
  const exact = VALID_PURITIES.find((p) => p.toLowerCase() === s);
  if (exact) return exact;
  if (s.includes('24')) return '24K';
  if (s.includes('22')) return '22K';
  if (s.includes('18')) return '18K';
  if (s.includes('14')) return '14K';
  if (s.includes('925') || s.includes('silver')) return '925 Silver';
  if (s.includes('plat')) return 'Platinum';
  return 'None';
}

function normalizeWorkshopStatus(raw: unknown): WorkshopStatus {
  if (!raw) return 'in_store';
  const s = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  const exact = VALID_WORKSHOP_STATUSES.find((w) => w === s);
  if (exact) return exact;
  if (s.includes('finish')) return 'finished_workshop';
  if (s.includes('workshop') || s.includes('making') || s.includes('setting')) return 'in_workshop';
  if (s.includes('order')) return 'on_order';
  return 'in_store';
}

function deriveProductStatus(stockQty: number, workshopStatus: WorkshopStatus): Product['status'] {
  if (workshopStatus === 'in_workshop') return 'pending_workshop';
  if (stockQty <= 0) return 'out_of_stock';
  if (stockQty <= 2) return 'low_stock';
  return 'active';
}

function buildNextBarcodeGenerator(existingBarcodes: Set<string>): () => string {
  let numericCounter = 890100001000;
  for (const bc of existingBarcodes) {
    if (/^\d{8,14}$/.test(bc)) {
      const n = Number(bc);
      if (Number.isFinite(n) && n >= numericCounter) {
        numericCounter = n + 1;
      }
    }
  }
  return () => {
    let candidate = String(numericCounter++);
    while (existingBarcodes.has(candidate)) {
      candidate = String(numericCounter++);
    }
    existingBarcodes.add(candidate);
    return candidate;
  };
}

export function parseRawProductRows(
  rawObjects: Record<string, unknown>[],
  existingProducts: Product[],
  existingCategories: string[],
  meta: { fileName: string; sheetName: string }
): ProductImportResult {
  const byItemCode = new Map<string, Product>();
  const byBarcode = new Map<string, Product>();
  const usedBarcodes = new Set<string>();
  const knownCategoriesLower = new Set(existingCategories.map((c) => c.toLowerCase()));
  const newCategoriesSet = new Set<string>();

  for (const p of existingProducts) {
    if (p.itemCode) byItemCode.set(p.itemCode.trim().toLowerCase(), p);
    if (p.barcode) {
      byBarcode.set(p.barcode.trim().toLowerCase(), p);
      usedBarcodes.add(p.barcode.trim());
    }
  }

  const nextBarcode = buildNextBarcodeGenerator(usedBarcodes);
  const nowIso = new Date().toISOString();
  const rows: ParsedProductRow[] = [];

  rawObjects.forEach((rawObj, index) => {
    const normalizedRow = new Map<string, unknown>();
    Object.entries(rawObj).forEach(([k, v]) => {
      if (!k.startsWith('__EMPTY')) {
        normalizedRow.set(normalizeHeader(k), v);
      }
    });

    // Skip completely empty rows
    const hasAnyValue = Array.from(normalizedRow.values()).some(
      (v) => v !== undefined && v !== null && String(v).trim() !== ''
    );
    if (!hasAnyValue) return;

    const rowNumber = index + 2; // Excel row number (header = row 1)
    const errors: string[] = [];
    const warnings: string[] = [];

    const rawName = getFieldValue(normalizedRow, 'name');
    const name = rawName ? String(rawName).trim() : '';
    if (!name) {
      errors.push('Product Name is required.');
    }

    const rawItemCode = getFieldValue(normalizedRow, 'itemCode');
    const rawBarcode = getFieldValue(normalizedRow, 'barcode');
    const itemCode = rawItemCode
      ? String(rawItemCode).trim()
      : `IMP-${String(Date.now()).slice(-4)}-${index + 1}`;
    const barcodeStr = rawBarcode ? String(rawBarcode).trim() : '';

    const matchedByCode = rawItemCode
      ? byItemCode.get(String(rawItemCode).trim().toLowerCase())
      : undefined;
    const matchedByBarcode = !matchedByCode && barcodeStr
      ? byBarcode.get(barcodeStr.toLowerCase())
      : undefined;
    const matchedExisting = matchedByCode || matchedByBarcode;
    const matchedBy = matchedByCode ? 'itemCode' : matchedByBarcode ? 'barcode' : undefined;

    const rawCategory = getFieldValue(normalizedRow, 'category');
    const category = rawCategory
      ? String(rawCategory).trim()
      : matchedExisting?.category || existingCategories[0] || 'Rings';

    if (category && !knownCategoriesLower.has(category.toLowerCase())) {
      newCategoriesSet.add(category);
      knownCategoriesLower.add(category.toLowerCase());
    }

    const rawCost = getFieldValue(normalizedRow, 'costPriceLKR');
    const costPriceLKR = parseNumber(rawCost, matchedExisting?.costPriceLKR ?? 0);
    if (Number.isNaN(costPriceLKR) || costPriceLKR < 0) {
      errors.push('Cost Price (LKR) must be a valid positive number.');
    }

    const rawSelling = getFieldValue(normalizedRow, 'sellingPriceLKR');
    const sellingPriceLKR = parseNumber(rawSelling, matchedExisting?.sellingPriceLKR ?? 0);
    if (Number.isNaN(sellingPriceLKR) || sellingPriceLKR < 0) {
      errors.push('Selling Price (LKR) must be a valid positive number.');
    }

    const rawQty = getFieldValue(normalizedRow, 'stockQuantity');
    const parsedQty = parseNumber(rawQty, matchedExisting?.stockQuantity ?? 1);
    const stockQuantity = Number.isNaN(parsedQty) ? 0 : Math.max(0, Math.round(parsedQty));
    if (Number.isNaN(parsedQty) || parsedQty < 0) {
      errors.push('Stock Quantity must be a valid whole number.');
    }

    const rawGross = getFieldValue(normalizedRow, 'grossWeightGrams');
    const grossWeightGrams = parseNumber(rawGross, matchedExisting?.grossWeightGrams ?? 0);
    if (Number.isNaN(grossWeightGrams) || grossWeightGrams < 0) {
      errors.push('Gross Weight (g) must be a valid number.');
    }

    const rawNetGold = getFieldValue(normalizedRow, 'netGoldWeightGrams');
    const netGoldWeightGrams =
      rawNetGold !== undefined
        ? parseNumber(rawNetGold, 0)
        : matchedExisting?.netGoldWeightGrams;
    if (netGoldWeightGrams !== undefined && (Number.isNaN(netGoldWeightGrams) || netGoldWeightGrams < 0)) {
      errors.push('Net Gold Weight (g) must be a valid number.');
    }

    const rawCarats = getFieldValue(normalizedRow, 'gemWeightCarats');
    const gemWeightCarats =
      rawCarats !== undefined
        ? parseNumber(rawCarats, 0)
        : matchedExisting?.gemWeightCarats ?? matchedExisting?.gemstoneDetails?.carats;
    if (gemWeightCarats !== undefined && (Number.isNaN(gemWeightCarats) || gemWeightCarats < 0)) {
      errors.push('Gem Weight (ct) must be a valid number.');
    }

    const rawWeightUnit = getFieldValue(normalizedRow, 'gemWeightInUnit');
    const gemWeightInUnit =
      rawWeightUnit !== undefined ? parseNumber(rawWeightUnit, 0) : matchedExisting?.gemWeightInUnit;

    const rawPricePerUnit = getFieldValue(normalizedRow, 'pricePerUnitLKR');
    const pricePerUnitLKR =
      rawPricePerUnit !== undefined ? parseNumber(rawPricePerUnit, 0) : matchedExisting?.pricePerUnitLKR;

    const rawGemstone = getFieldValue(normalizedRow, 'gemstoneType');
    const gemstoneType = rawGemstone
      ? normalizeGemstone(rawGemstone)
      : matchedExisting?.gemstoneType || 'None';

    const rawPurity = getFieldValue(normalizedRow, 'goldPurity');
    const goldPurity = rawPurity
      ? normalizeGoldPurity(rawPurity)
      : matchedExisting?.goldPurity || 'None';

    const rawWorkshop = getFieldValue(normalizedRow, 'workshopStatus');
    const workshopStatus = rawWorkshop
      ? normalizeWorkshopStatus(rawWorkshop)
      : matchedExisting?.workshopStatus || 'in_store';

    const rawMeasurementUnit = getFieldValue(normalizedRow, 'measurementUnit');
    const measurementUnit = rawMeasurementUnit
      ? String(rawMeasurementUnit).trim()
      : matchedExisting?.measurementUnit || 'ct';

    const rawLoose = getFieldValue(normalizedRow, 'isLooseGem');
    const isLooseGem =
      rawLoose !== undefined
        ? parseBoolean(rawLoose)
        : matchedExisting?.isLooseGem ?? category.toLowerCase().includes('loose gem');

    const rawImg = getFieldValue(normalizedRow, 'imageUrl');
    const cleanImg = rawImg ? sanitizeImageUrlForImport(String(rawImg)) : '';
    const imageUrl = cleanImg || matchedExisting?.imageUrl || '';

    const rawCut = getFieldValue(normalizedRow, 'gemCut');
    const rawColor = getFieldValue(normalizedRow, 'gemColor');
    const rawClarity = getFieldValue(normalizedRow, 'gemClarity');
    const rawOrigin = getFieldValue(normalizedRow, 'gemOrigin');
    const rawTreatment = getFieldValue(normalizedRow, 'gemTreatment');
    const rawNotes = getFieldValue(normalizedRow, 'notes');

    const finalBarcode = barcodeStr || matchedExisting?.barcode || nextBarcode();
    if (!barcodeStr && !matchedExisting) {
      warnings.push('Barcode was blank — auto-generated.');
    }

    const safeCost = Number.isNaN(costPriceLKR) ? 0 : Math.round(costPriceLKR);
    const safeSelling = Number.isNaN(sellingPriceLKR) ? 0 : Math.round(sellingPriceLKR);
    const safeGross = Number.isNaN(grossWeightGrams) ? 0 : grossWeightGrams;
    const safeNet =
      netGoldWeightGrams !== undefined && !Number.isNaN(netGoldWeightGrams)
        ? netGoldWeightGrams
        : undefined;
    const safeCarats =
      gemWeightCarats !== undefined && !Number.isNaN(gemWeightCarats) ? gemWeightCarats : undefined;

    const product: Product = {
      id: matchedExisting?.id || `prod-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      itemCode: itemCode || matchedExisting?.itemCode || `IMP-${index + 1}`,
      barcode: finalBarcode,
      name,
      category,
      imageUrl,
      gemstoneType,
      gemstoneDetails: {
        carats: safeCarats ?? matchedExisting?.gemstoneDetails?.carats,
        cut: rawCut ? String(rawCut).trim() : matchedExisting?.gemstoneDetails?.cut,
        color: rawColor ? String(rawColor).trim() : matchedExisting?.gemstoneDetails?.color,
        clarity: rawClarity ? String(rawClarity).trim() : matchedExisting?.gemstoneDetails?.clarity,
        origin: rawOrigin ? String(rawOrigin).trim() : matchedExisting?.gemstoneDetails?.origin,
        treatment: rawTreatment
          ? String(rawTreatment).trim()
          : matchedExisting?.gemstoneDetails?.treatment,
      },
      measurementUnit,
      gemWeightInUnit:
        gemWeightInUnit !== undefined && !Number.isNaN(gemWeightInUnit)
          ? gemWeightInUnit
          : safeCarats,
      pricePerUnitLKR:
        pricePerUnitLKR !== undefined && !Number.isNaN(pricePerUnitLKR)
          ? Math.round(pricePerUnitLKR)
          : undefined,
      isLooseGem,
      goldPurity,
      grossWeightGrams: safeGross,
      netGoldWeightGrams: safeNet,
      gemWeightCarats: safeCarats,
      costPriceLKR: safeCost,
      sellingPriceLKR: safeSelling,
      stockQuantity,
      workshopStatus,
      status: deriveProductStatus(stockQuantity, workshopStatus),
      notes: rawNotes ? String(rawNotes).trim() : matchedExisting?.notes,
      createdAt: matchedExisting?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const status: ParsedProductRow['status'] =
      errors.length > 0 ? 'error' : matchedExisting ? 'update' : 'new';

    rows.push({
      rowNumber,
      product,
      matchedExistingId: matchedExisting?.id,
      matchedBy,
      status,
      errors,
      warnings,
    });
  });

  const newCount = rows.filter((r) => r.status === 'new').length;
  const updateCount = rows.filter((r) => r.status === 'update').length;
  const errorCount = rows.filter((r) => r.status === 'error').length;

  return {
    fileName: meta.fileName,
    sheetName: meta.sheetName,
    rows,
    summary: {
      total: rows.length,
      newCount,
      updateCount,
      errorCount,
      newCategories: Array.from(newCategoriesSet),
    },
  };
}

export async function parseProductsFromFile(
  file: File,
  existingProducts: Product[],
  existingCategories: string[]
): Promise<ProductImportResult> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) {
      throw new Error('JSON file must contain an array of product objects.');
    }
    const flattened = parsed.map((item) => {
      if (item && typeof item === 'object' && 'gemstoneDetails' in item && item.gemstoneDetails) {
        const d = item.gemstoneDetails as Product['gemstoneDetails'];
        return {
          ...item,
          'Gem Cut': d.cut ?? '',
          'Gem Color': d.color ?? '',
          'Gem Clarity': d.clarity ?? '',
          'Gem Origin': d.origin ?? '',
          'Gem Treatment': d.treatment ?? '',
        };
      }
      return item;
    });
    return parseRawProductRows(flattened as Record<string, unknown>[], existingProducts, existingCategories, {
      fileName: file.name,
      sheetName: 'JSON',
    });
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  // Prefer a sheet named "Products" if present, otherwise first sheet
  const preferredSheet =
    workbook.SheetNames.find((s) => s.toLowerCase().includes('product')) ||
    workbook.SheetNames[0];

  if (!preferredSheet) {
    throw new Error('No worksheets found inside the uploaded file.');
  }

  const sheet = workbook.Sheets[preferredSheet];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });

  if (rawObjects.length === 0) {
    throw new Error('The selected worksheet has no product rows.');
  }

  return parseRawProductRows(rawObjects, existingProducts, existingCategories, {
    fileName: file.name,
    sheetName: preferredSheet,
  });
}

export function applyImportedProducts(
  rows: ParsedProductRow[],
  mode: ImportDuplicateMode
): { added: number; updated: number; skipped: number; addedCategories: string[] } {
  const existing = StorageService.getProducts();
  const nextList = [...existing];
  const indexById = new Map<string, number>();
  nextList.forEach((p, idx) => indexById.set(p.id, idx));

  const addedList: Product[] = [];
  const addedCategories: string[] = [];
  const knownCats = new Set(StorageService.getProductCategories().map((c) => c.toLowerCase()));

  let added = 0;
  let updated = 0;
  let skipped = 0;
  const nowIso = new Date().toISOString();

  for (const row of rows) {
    if (row.status === 'error') {
      skipped += 1;
      continue;
    }

    const cat = row.product.category?.trim();
    if (cat && !knownCats.has(cat.toLowerCase())) {
      StorageService.addProductCategory(cat);
      knownCats.add(cat.toLowerCase());
      addedCategories.push(cat);
    }

    if (row.matchedExistingId && indexById.has(row.matchedExistingId)) {
      if (mode === 'skip_existing') {
        skipped += 1;
        continue;
      }
      if (mode === 'upsert') {
        const idx = indexById.get(row.matchedExistingId)!;
        const prev = nextList[idx];
        nextList[idx] = {
          ...prev,
          ...row.product,
          id: prev.id,
          createdAt: prev.createdAt,
          updatedAt: nowIso,
          imageUrl: row.product.imageUrl || prev.imageUrl || '',
        };
        updated += 1;
        continue;
      }
      // mode === 'add_new' -> create a distinct copy with fresh id & barcode
      const freshBarcode = StorageService.generateNextBarcode();
      addedList.push({
        ...row.product,
        id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        barcode: `${freshBarcode}${added}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      added += 1;
      continue;
    }

    addedList.push({
      ...row.product,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    added += 1;
  }

  // Put newly added products at the top so users see them right away
  const merged = [...addedList, ...nextList];
  StorageService.saveProducts(merged);

  return { added, updated, skipped, addedCategories };
}
