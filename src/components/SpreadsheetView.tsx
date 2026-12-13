import React, { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  FileText,
  Receipt,
  Search,
  Download,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Plus,
  FileSpreadsheet,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { connectGoogleSheets, getSheetsAccessToken } from '../firebase';
import {
  DocType,
  ExtractionTemplate,
  GoogleSheetsConfig,
  ScannedDocument,
} from '../types';
import { deleteScannedDocument } from '../services/firestoreService';
import { safeGoogleSheetsUrl } from '../utils/fileHelpers';
import {
  getTemplateTabName,
  syncTemplateSheetToGoogleSheet,
} from '../services/googleSheetsService';

interface SpreadsheetViewProps {
  userId: string;
  templates: ExtractionTemplate[];
  documents: ScannedDocument[];
  sheetsConfig: GoogleSheetsConfig | null;
  hasSheetsToken: boolean;
  onOpenSheetsModal: () => void;
  initialDocType?: DocType;
  initialTemplateId?: string | null;
  onInspectDocument: (doc: ScannedDocument, focusField?: string) => void;
  onGoToScanner: () => void;
}

interface SheetDefinition {
  templateId: string;
  templateName: string;
  columns: string[];
  rows: ScannedDocument[];
}

export const SpreadsheetView: React.FC<SpreadsheetViewProps> = ({
  userId,
  templates,
  documents,
  sheetsConfig,
  hasSheetsToken: _hasSheetsToken,
  onOpenSheetsModal,
  initialDocType,
  initialTemplateId,
  onInspectDocument,
  onGoToScanner,
}) => {
  const [docTypeTab, setDocTypeTab] = useState<DocType>(
    initialDocType || 'invoice'
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialTemplateId || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [sheetsStatus, setSheetsStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (initialDocType) setDocTypeTab(initialDocType);
  }, [initialDocType]);

  useEffect(() => {
    if (initialTemplateId) setSelectedTemplateId(initialTemplateId);
  }, [initialTemplateId]);

  const invoiceDocs = useMemo(
    () => documents.filter((d) => d.docType === 'invoice'),
    [documents]
  );
  const receiptDocs = useMemo(
    () => documents.filter((d) => d.docType === 'receipt'),
    [documents]
  );

  // Build Google-Sheets style sheet tabs for every template of the active docType (plus archived templates that still have docs)
  const sheets = useMemo<SheetDefinition[]>(() => {
    const typeTemplates = templates.filter((t) => t.docType === docTypeTab);
    const typeDocs = docTypeTab === 'invoice' ? invoiceDocs : receiptDocs;

    const map = new Map<string, SheetDefinition>();
    for (const tpl of typeTemplates) {
      map.set(tpl.id, {
        templateId: tpl.id,
        templateName: tpl.name,
        columns: tpl.fields.map((f) => f.label),
        rows: [],
      });
    }

    for (const d of typeDocs) {
      const existing = map.get(d.templateId);
      if (existing) {
        existing.rows.push(d);
        for (const col of d.fieldOrder) {
          if (!existing.columns.includes(col)) {
            const feeIdx = existing.columns.findIndex(
              (c) => c.toLowerCase() === 'fee' || c.toLowerCase() === 'fees'
            );
            if (feeIdx !== -1 && col.toLowerCase().includes('fee')) {
              existing.columns.splice(feeIdx + 1, 0, col);
            } else {
              existing.columns.push(col);
            }
          }
        }
      } else {
        map.set(d.templateId, {
          templateId: d.templateId,
          templateName: d.templateName,
          columns: [...d.fieldOrder],
          rows: [d],
        });
      }
    }

    // If a sheet has specific separate fee columns (e.g. Transportation Fee, Service Fee),
    // hide the empty generic "Fee" / "Fees" placeholder column unless a row actually uses it.
    for (const sheet of map.values()) {
      const hasSpecificFeeCol = sheet.columns.some((c) => {
        const l = c.toLowerCase();
        return l !== 'fee' && l !== 'fees' && l.includes('fee');
      });
      if (hasSpecificFeeCol && sheet.rows.length > 0) {
        sheet.columns = sheet.columns.filter((col) => {
          const l = col.toLowerCase();
          if (l !== 'fee' && l !== 'fees') return true;
          return sheet.rows.some(
            (r) =>
              Boolean(r.extractedValues[col]?.trim()) ||
              Boolean(r.fieldMeta[col]?.uncertain)
          );
        });
      }
    }

    return Array.from(map.values());
  }, [templates, docTypeTab, invoiceDocs, receiptDocs]);

  const activeSheet = useMemo(() => {
    if (sheets.length === 0) return null;
    return (
      sheets.find((s) => s.templateId === selectedTemplateId) || sheets[0]
    );
  }, [sheets, selectedTemplateId]);

  const filteredRows = useMemo(() => {
    if (!activeSheet) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeSheet.rows.filter((row) => {
      if (flaggedOnly && !row.hasIssues) return false;
      if (!q) return true;
      if (row.fileName.toLowerCase().includes(q)) return true;
      return Object.values(row.extractedValues).some((v) =>
        String(v).toLowerCase().includes(q)
      );
    });
  }, [activeSheet, searchQuery, flaggedOnly]);

  function exportActiveSheetCsv() {
    if (!activeSheet) return;
    const headers = [
      'Row',
      'File Name',
      ...activeSheet.columns,
      'Overall Confidence %',
      'Status',
    ];
    const escapeCsv = (val: string) => {
      const str = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };

    const lines = [headers.map(escapeCsv).join(',')];
    filteredRows.forEach((row, idx) => {
      const cells = [
        String(idx + 1),
        row.fileName,
        ...activeSheet.columns.map((col) => row.extractedValues[col] ?? ''),
        `${row.overallConfidence}%`,
        row.hasIssues ? 'Needs Review' : 'Verified',
      ];
      lines.push(cells.map(escapeCsv).join(','));
    });

    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSheet.templateName.replace(/[^a-z0-9_-]/gi, '_')}_${docTypeTab}s.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleConfirmSyncToGoogleSheets() {
    if (!activeSheet || !sheetsConfig) return;
    setSyncingSheets(true);
    setSheetsStatus(null);
    try {
      const token = getSheetsAccessToken() || (await connectGoogleSheets());
      const res = await syncTemplateSheetToGoogleSheet(
        token,
        sheetsConfig.spreadsheetId,
        docTypeTab,
        activeSheet.templateName,
        activeSheet.columns,
        activeSheet.rows
      );
      setConfirmSyncOpen(false);
      setSheetsStatus({
        type: 'success',
        message: `Synced ${res.rowCount} ${docTypeTab} row${res.rowCount === 1 ? '' : 's'} to Google Sheets tab "${res.tabName}".`,
      });
    } catch (err: unknown) {
      setConfirmSyncOpen(false);
      setSheetsStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to sync sheet to Google Sheets.',
      });
    } finally {
      setSyncingSheets(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Spreadsheet
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Click the eye icon on any row to view the original document and edit
            fields.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToScanner}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Scan Documents</span>
        </button>
      </div>

      {/* Invoice vs Receipt Top Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setDocTypeTab('invoice');
              setSelectedTemplateId('');
            }}
            className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              docTypeTab === 'invoice'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Invoice ({invoiceDocs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDocTypeTab('receipt');
              setSelectedTemplateId('');
            }}
            className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              docTypeTab === 'receipt'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Receipt ({receiptDocs.length})</span>
          </button>
        </div>

        {activeSheet && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rows..."
                className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg w-52 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setFlaggedOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                flaggedOnly
                  ? 'bg-yellow-200 border-yellow-500 text-yellow-950'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Uncertain Only</span>
            </button>

            <button
              type="button"
              onClick={exportActiveSheetCsv}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSheetsStatus(null);
                if (!sheetsConfig) {
                  onOpenSheetsModal();
                } else {
                  setConfirmSyncOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>
                {sheetsConfig ? 'Sync to Google Sheets' : 'Connect Google Sheets'}
              </span>
            </button>

            {sheetsConfig && (
              <a
                href={safeGoogleSheetsUrl(
                  sheetsConfig.spreadsheetUrl,
                  sheetsConfig.spreadsheetId
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-blue-50 border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Sheet</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>

      {sheetsStatus && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            sheetsStatus.type === 'success'
              ? 'bg-blue-50 border-blue-200 text-blue-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{sheetsStatus.message}</span>
          <button
            type="button"
            onClick={() => setSheetsStatus(null)}
            className="text-slate-500 hover:text-slate-900"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Spreadsheet Container */}
      {!activeSheet ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-base font-bold text-slate-900">
            No {docTypeTab} sheets yet
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Create a {docTypeTab} template and scan your first documents to
            populate its spreadsheet tab here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          {/* Spreadsheet Grid */}
          <div className="spreadsheet-scroll overflow-x-auto max-h-[60vh]">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-blue-50 border-b border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-xs font-bold text-slate-600 border-r border-slate-300 w-10 text-center bg-blue-50">
                    #
                  </th>
                  <th className="px-3 py-2.5 text-xs font-bold text-blue-900 border-r border-slate-300 w-24 text-center bg-blue-50">
                    Inspect
                  </th>
                  {activeSheet.columns.map((col) => (
                    <th
                      key={col}
                      className="px-3.5 py-2.5 text-xs font-bold text-slate-800 border-r border-slate-300 whitespace-nowrap min-w-[150px]"
                    >
                      {col}
                    </th>
                  ))}
                  <th className="px-3.5 py-2.5 text-xs font-bold text-slate-800 border-r border-slate-300 whitespace-nowrap">
                    Source File
                  </th>
                  <th className="px-3.5 py-2.5 text-xs font-bold text-slate-800 border-r border-slate-300 whitespace-nowrap text-right">
                    Confidence
                  </th>
                  <th className="px-3 py-2.5 text-xs font-bold text-slate-800 whitespace-nowrap text-center">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeSheet.columns.length + 5}
                      className="px-6 py-12 text-center text-sm text-slate-500"
                    >
                      {activeSheet.rows.length === 0
                        ? `No ${docTypeTab}s scanned into "${activeSheet.templateName}" yet.`
                        : 'No rows match your current filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="hover:bg-blue-50/40 transition-colors"
                    >
                      {/* Row Number */}
                      <td className="px-3 py-2.5 font-mono-tabular text-xs text-slate-500 border-r border-slate-200 text-center bg-slate-50/60">
                        {idx + 1}
                      </td>

                      {/* Eye Icon Column */}
                      <td className="px-2 py-2 border-r border-slate-200 text-center">
                        <button
                          type="button"
                          onClick={() => onInspectDocument(row)}
                          className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            row.hasIssues
                              ? 'bg-yellow-200 text-yellow-950 border border-yellow-500 hover:bg-yellow-300'
                              : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                          }`}
                          title="View original document and edit fields"
                          aria-label={`Inspect ${row.fileName}`}
                        >
                          <Eye className="w-4 h-4" />
                          <span>View</span>
                        </button>
                      </td>

                      {/* Dynamic Template Columns */}
                      {activeSheet.columns.map((col) => {
                        const val = row.extractedValues[col] ?? '';
                        const meta = row.fieldMeta[col];
                        const isUncertain = Boolean(meta?.uncertain);

                        return (
                          <td
                            key={col}
                            onClick={() => onInspectDocument(row, col)}
                            title={
                              isUncertain
                                ? `Uncertain (${meta?.confidence ?? 0}%): ${meta?.reason || 'Click to verify'}`
                                : 'Click to view or edit'
                            }
                            className={`px-3.5 py-2.5 border-r border-slate-200 max-w-[260px] truncate cursor-pointer ${
                              isUncertain
                                ? 'bg-yellow-200 text-yellow-950 font-semibold ring-1 ring-inset ring-yellow-500'
                                : 'text-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {isUncertain && (
                                <AlertTriangle className="w-3.5 h-3.5 text-yellow-800 shrink-0" />
                              )}
                              <span className="truncate font-mono-tabular">
                                {val || (
                                  <span className="text-slate-400 italic font-sans font-normal">
                                    —
                                  </span>
                                )}
                              </span>
                            </div>
                          </td>
                        );
                      })}

                      {/* Source File */}
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-xs text-slate-600 max-w-[180px] truncate">
                        {row.fileName}
                      </td>

                      {/* Overall Confidence */}
                      <td className="px-3.5 py-2.5 border-r border-slate-200 text-right whitespace-nowrap">
                        {row.hasIssues ? (
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-yellow-900 bg-yellow-200 px-2 py-0.5 rounded">
                            <AlertTriangle className="w-3 h-3" />
                            {row.overallConfidence}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold text-blue-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {row.overallConfidence}%
                          </span>
                        )}
                      </td>

                      {/* Delete Row */}
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteScannedDocument(userId, row.id);
                            } catch (err: unknown) {
                              setSheetsStatus({
                                type: 'error',
                                message:
                                  err instanceof Error
                                    ? err.message
                                    : 'Could not delete document.',
                              });
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                          title="Delete row"
                          aria-label={`Delete ${row.fileName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Google Sheets-Style Bottom Sheet Tabs */}
          <div className="bg-slate-100 border-t border-slate-300 px-3 pt-2 pb-0 flex items-center gap-1 overflow-x-auto">
            {sheets.map((sheet) => {
              const isSelected = sheet.templateId === activeSheet.templateId;
              const sheetIssues = sheet.rows.filter((r) => r.hasIssues).length;
              return (
                <button
                  key={sheet.templateId}
                  type="button"
                  onClick={() => setSelectedTemplateId(sheet.templateId)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-t-lg border-t border-l border-r transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white text-blue-700 border-slate-300 -mb-px pb-2.5'
                      : 'bg-slate-200/70 text-slate-600 border-transparent hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <span>{sheet.templateName}</span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    ({sheet.rows.length})
                  </span>
                  {sheetIssues > 0 && (
                    <span
                      className="w-2 h-2 rounded-full bg-yellow-500"
                      title={`${sheetIssues} row(s) need review`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before updating/overwriting a Google Sheets tab */}
      {confirmSyncOpen && activeSheet && sheetsConfig && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Google Sheets Sync"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Sync Sheet to Google Sheets?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  This will update tab{' '}
                  <span className="font-semibold text-slate-900">
                    &ldquo;
                    {getTemplateTabName(docTypeTab, activeSheet.templateName)}
                    &rdquo;
                  </span>{' '}
                  inside{' '}
                  <span className="font-semibold text-slate-900">
                    {sheetsConfig.spreadsheetTitle}
                  </span>{' '}
                  with {activeSheet.rows.length} {docTypeTab} row
                  {activeSheet.rows.length === 1 ? '' : 's'}. Existing contents in
                  that tab will be replaced with the current rows.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={syncingSheets}
                onClick={() => setConfirmSyncOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={syncingSheets}
                onClick={handleConfirmSyncToGoogleSheets}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {syncingSheets ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                <span>{syncingSheets ? 'Syncing...' : 'Confirm & Sync'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
