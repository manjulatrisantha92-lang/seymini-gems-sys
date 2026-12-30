import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  FileDown,
  Info,
} from 'lucide-react';
import { Product } from '../../types';
import { Modal } from '../common/Modal';
import { useToast } from '../common/Toast';
import {
  ImportDuplicateMode,
  ProductImportResult,
  applyImportedProducts,
  downloadProductExcelTemplate,
  exportProductsToExcel,
  parseProductsFromFile,
} from '../../utils/productExcel';

interface ProductExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  filteredProducts: Product[];
  categories: string[];
  onImported: () => void;
}

export const ProductExcelModal: React.FC<ProductExcelModalProps> = ({
  isOpen,
  onClose,
  products,
  filteredProducts,
  categories,
  onImported,
}) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState<ImportDuplicateMode>('upsert');
  const [importPreview, setImportPreview] = useState<ProductImportResult | null>(null);

  const resetPreview = () => {
    setImportPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetPreview();
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isSupported =
      lower.endsWith('.xlsx') ||
      lower.endsWith('.xls') ||
      lower.endsWith('.csv') ||
      lower.endsWith('.json');

    if (!isSupported) {
      showToast('Please select an .xlsx, .xls, .csv, or .json file.', 'error');
      return;
    }

    setIsParsing(true);
    try {
      const result = await parseProductsFromFile(file, products, categories);
      setImportPreview(result);
      showToast(
        `Loaded ${result.summary.total} rows from "${result.fileName}". Review before importing.`,
        'info'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to read the Excel file.';
      showToast(message, 'error');
      resetPreview();
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const handleConfirmImport = () => {
    if (!importPreview) return;
    const validRows = importPreview.rows.filter((r) => r.status !== 'error');
    if (validRows.length === 0) {
      showToast('No valid rows found to import. Please fix the file errors.', 'error');
      return;
    }

    const result = applyImportedProducts(importPreview.rows, duplicateMode);
    const parts: string[] = [];
    if (result.added > 0) parts.push(`${result.added} added`);
    if (result.updated > 0) parts.push(`${result.updated} updated`);
    if (result.skipped > 0) parts.push(`${result.skipped} skipped`);

    showToast(`Excel import complete: ${parts.join(', ') || 'No changes'}.`, 'success');
    onImported();
    handleClose();
  };

  const handleExportAll = () => {
    const fileName = exportProductsToExcel(products);
    showToast(`Exported ${products.length} products to ${fileName}.`, 'success');
  };

  const handleExportFiltered = () => {
    const dateStamp = new Date().toISOString().split('T')[0];
    const fileName = exportProductsToExcel(
      filteredProducts,
      `WCS_Jewelry_Filtered_${dateStamp}.xlsx`
    );
    showToast(`Exported ${filteredProducts.length} filtered products to ${fileName}.`, 'success');
  };

  const handleDownloadTemplate = () => {
    const fileName = downloadProductExcelTemplate();
    showToast(`Downloaded template: ${fileName}`, 'success');
  };

  const hasFiltersActive = filteredProducts.length !== products.length;
  const errorRows = importPreview?.rows.filter((r) => r.status === 'error') || [];
  const willImportCount = importPreview
    ? importPreview.rows.filter((r) => {
        if (r.status === 'error') return false;
        if (r.status === 'update' && duplicateMode === 'skip_existing') return false;
        return true;
      }).length
    : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Product Excel Import & Export"
      subtitle="Bulk export, download sample template, or import products from .xlsx, .xls, .csv, or .json"
      maxWidth="4xl"
    >
      <div className="space-y-5">
        {/* Quick Export & Template Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={handleExportAll}
            className="flex items-center justify-between gap-2 px-4 py-3 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-xl text-left transition-colors cursor-pointer"
          >
            <div>
              <div className="text-xs font-bold text-emerald-300">Export All Products</div>
              <div className="text-[11px] text-slate-400">{products.length} items (.xlsx)</div>
            </div>
            <Download className="w-4 h-4 text-emerald-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleExportFiltered}
            disabled={filteredProducts.length === 0}
            className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl text-left transition-colors disabled:opacity-50 cursor-pointer"
          >
            <div>
              <div className="text-xs font-bold text-slate-200">
                {hasFiltersActive ? 'Export Filtered View' : 'Export Current List'}
              </div>
              <div className="text-[11px] text-slate-400">
                {filteredProducts.length} items (.xlsx)
              </div>
            </div>
            <FileSpreadsheet className="w-4 h-4 text-amber-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="flex items-center justify-between gap-2 px-4 py-3 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-xl text-left transition-colors cursor-pointer"
          >
            <div>
              <div className="text-xs font-bold text-sky-300">Download Template</div>
              <div className="text-[11px] text-slate-400">Sample .xlsx + guide</div>
            </div>
            <FileDown className="w-4 h-4 text-sky-400 shrink-0" />
          </button>
        </div>

        {/* Upload Dropzone or Preview */}
        {!importPreview ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-amber-400 bg-amber-500/10'
                : 'border-slate-700 bg-slate-950/60 hover:border-amber-500/60 hover:bg-slate-900/70'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.json"
              className="hidden"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
              }}
            />
            {isParsing ? (
              <div className="flex flex-col items-center gap-2 text-amber-300">
                <RefreshCw className="w-8 h-8 animate-spin" />
                <p className="text-sm font-semibold">Reading spreadsheet...</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center mb-1">
                  <Upload className="w-6 h-6 text-sky-400" />
                </div>
                <p className="text-sm font-semibold text-slate-100">
                  Click to choose an Excel file or drag and drop it here
                </p>
                <p className="text-xs text-slate-400">
                  Supports <span className="text-amber-300 font-mono">.xlsx</span>,{' '}
                  <span className="text-amber-300 font-mono">.xls</span>,{' '}
                  <span className="text-amber-300 font-mono">.csv</span>, and{' '}
                  <span className="text-amber-300 font-mono">.json</span>
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* File info & Summary counts */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl">
              <div className="text-xs">
                <div className="font-semibold text-slate-100 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  <span>{importPreview.fileName}</span>
                  <span className="text-slate-500">({importPreview.sheetName})</span>
                </div>
                {importPreview.summary.newCategories.length > 0 && (
                  <p className="text-[11px] text-amber-300 mt-1">
                    New categories to create:{' '}
                    {importPreview.summary.newCategories.join(', ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={resetPreview}
                className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
              >
                Choose Different File
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                <div className="text-lg font-bold text-slate-100">{importPreview.summary.total}</div>
                <div className="text-[11px] text-slate-400">Total Rows</div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                <div className="text-lg font-bold text-emerald-300">
                  {importPreview.summary.newCount}
                </div>
                <div className="text-[11px] text-emerald-200/80">New Products</div>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
                <div className="text-lg font-bold text-amber-300">
                  {importPreview.summary.updateCount}
                </div>
                <div className="text-[11px] text-amber-200/80">Existing Matches</div>
              </div>
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30">
                <div className="text-lg font-bold text-rose-300">
                  {importPreview.summary.errorCount}
                </div>
                <div className="text-[11px] text-rose-200/80">Rows with Errors</div>
              </div>
            </div>

            {/* Duplicate Handling */}
            {importPreview.summary.updateCount > 0 && (
              <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  When an Item Code or Barcode already exists:
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'upsert', label: 'Update Existing & Add New' },
                    { id: 'skip_existing', label: 'Skip Existing (Add New Only)' },
                    { id: 'add_new', label: 'Always Add as New Copy' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDuplicateMode(opt.id as ImportDuplicateMode)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        duplicateMode === opt.id
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Errors Callout */}
            {errorRows.length > 0 && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl space-y-1.5 max-h-32 overflow-y-auto">
                <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{errorRows.length} row(s) will be skipped due to validation errors:</span>
                </div>
                {errorRows.map((row) => (
                  <div key={row.rowNumber} className="text-[11px] text-rose-200/90 pl-5">
                    Row {row.rowNumber}: {row.errors.join(' ')}
                  </div>
                ))}
              </div>
            )}

            {/* Preview Table */}
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <div className="max-h-64 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Action</th>
                      <th className="px-3 py-2.5">Item Code</th>
                      <th className="px-3 py-2.5">Product Name</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Gem / Gold</th>
                      <th className="px-3 py-2.5 text-right">Cost (LKR)</th>
                      <th className="px-3 py-2.5 text-right">Selling (LKR)</th>
                      <th className="px-3 py-2.5 text-center">Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 bg-slate-900/50">
                    {importPreview.rows.slice(0, 100).map((row) => {
                      const isSkippedExisting =
                        row.status === 'update' && duplicateMode === 'skip_existing';
                      return (
                        <tr
                          key={`${row.rowNumber}-${row.product.itemCode}`}
                          className={
                            row.status === 'error'
                              ? 'bg-rose-500/5'
                              : isSkippedExisting
                              ? 'opacity-50'
                              : ''
                          }
                        >
                          <td className="px-3 py-2 font-mono text-slate-500">{row.rowNumber}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.status === 'error' ? (
                              <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                                <XCircle className="w-3.5 h-3.5" /> Error
                              </span>
                            ) : row.status === 'update' ? (
                              isSkippedExisting ? (
                                <span className="text-slate-400 font-semibold">Skip</span>
                              ) : duplicateMode === 'add_new' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Copy
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                                  <RefreshCw className="w-3 h-3" /> Update
                                </span>
                              )
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" /> New
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-300">
                            {row.product.itemCode}
                          </td>
                          <td className="px-3 py-2 text-slate-100 font-medium max-w-[220px] truncate">
                            {row.product.name || <span className="text-rose-400 italic">Missing</span>}
                          </td>
                          <td className="px-3 py-2 text-slate-300">{row.product.category}</td>
                          <td className="px-3 py-2 text-slate-400 whitespace-nowrap">
                            {row.product.gemstoneType !== 'None'
                              ? `${row.product.gemstoneType}${
                                  row.product.gemWeightCarats
                                    ? ` (${row.product.gemWeightCarats}ct)`
                                    : ''
                                }`
                              : row.product.goldPurity !== 'None'
                              ? row.product.goldPurity
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-300">
                            {row.product.costPriceLKR.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-amber-300">
                            {row.product.sellingPriceLKR.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-slate-200">
                            {row.product.stockQuantity}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {importPreview.rows.length > 100 && (
                <div className="px-3 py-2 bg-slate-950 text-[11px] text-slate-400 border-t border-slate-800">
                  Showing first 100 of {importPreview.rows.length} rows. All valid rows will be imported.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Helpful note */}
        <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2.5">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Uploaded product photos stored inside the app are preserved automatically when updating
            existing rows with a blank <span className="text-slate-200 font-medium">Image URL</span>.
            Imported products save directly to local storage and sync to your offline SQLite/MySQL
            database.
          </span>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          {importPreview && (
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={willImportCount === 0}
              className="flex items-center gap-1.5 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import {willImportCount} Product{willImportCount === 1 ? '' : 's'}</span>
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};
