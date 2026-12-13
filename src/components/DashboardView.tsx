import React, { useMemo } from 'react';
import {
  FileText,
  Receipt,
  AlertTriangle,
  CheckCircle2,
  Eye,
  ArrowRight,
  ScanLine,
  Layers,
  FileSpreadsheet,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { connectGoogleSheets } from '../firebase';
import {
  ExtractionTemplate,
  GoogleSheetsConfig,
  ScannedDocument,
} from '../types';
import { formatTimestamp, safeGoogleSheetsUrl } from '../utils/fileHelpers';

interface DashboardViewProps {
  templates: ExtractionTemplate[];
  documents: ScannedDocument[];
  activeTemplate: ExtractionTemplate | null;
  sheetsConfig: GoogleSheetsConfig | null;
  hasSheetsToken: boolean;
  onOpenSheetsModal: () => void;
  onGoToTemplates: () => void;
  onGoToScanner: () => void;
  onGoToSpreadsheet: (docType: 'invoice' | 'receipt', templateId?: string) => void;
  onGoToIssues: () => void;
  onInspectDocument: (doc: ScannedDocument, focusField?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  templates,
  documents,
  activeTemplate,
  sheetsConfig,
  hasSheetsToken,
  onOpenSheetsModal,
  onGoToTemplates,
  onGoToScanner,
  onGoToSpreadsheet,
  onGoToIssues,
  onInspectDocument,
}) => {
  const invoices = useMemo(
    () => documents.filter((d) => d.docType === 'invoice'),
    [documents]
  );
  const receipts = useMemo(
    () => documents.filter((d) => d.docType === 'receipt'),
    [documents]
  );
  const flaggedDocs = useMemo(
    () => documents.filter((d) => d.hasIssues),
    [documents]
  );

  const invoiceFlagged = invoices.filter((d) => d.hasIssues).length;
  const receiptFlagged = receipts.filter((d) => d.hasIssues).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Extraction Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor extracted invoices and receipts separately and resolve any
            low-confidence fields.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onGoToTemplates}
            className="px-4 py-2.5 bg-white border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Manage Templates
          </button>
          <button
            type="button"
            onClick={onGoToScanner}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <ScanLine className="w-4 h-4" />
            <span>Scan Documents</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Invoices Extracted */}
        <button
          type="button"
          onClick={() => onGoToSpreadsheet('invoice')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Invoices Extracted
            </span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-mono-tabular text-3xl font-bold text-slate-900 mt-2">
            {invoices.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {invoiceFlagged > 0 ? (
              <span className="text-yellow-900 font-semibold bg-yellow-200 px-1.5 py-0.5 rounded">
                {invoiceFlagged} need review
              </span>
            ) : (
              <span>All invoices verified</span>
            )}
          </p>
        </button>

        {/* Receipts Extracted */}
        <button
          type="button"
          onClick={() => onGoToSpreadsheet('receipt')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Receipts Extracted
            </span>
            <Receipt className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-mono-tabular text-3xl font-bold text-slate-900 mt-2">
            {receipts.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {receiptFlagged > 0 ? (
              <span className="text-yellow-900 font-semibold bg-yellow-200 px-1.5 py-0.5 rounded">
                {receiptFlagged} need review
              </span>
            ) : (
              <span>All receipts verified</span>
            )}
          </p>
        </button>

        {/* Active Template */}
        <button
          type="button"
          onClick={onGoToTemplates}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Active Template
            </span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-display text-lg font-bold text-slate-900 mt-2 truncate">
            {activeTemplate ? activeTemplate.name : 'None Turned On'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {activeTemplate
              ? `${activeTemplate.docType === 'invoice' ? 'Invoice' : 'Receipt'} · ${activeTemplate.fields.length} fields`
              : `${templates.length} saved template${templates.length === 1 ? '' : 's'}`}
          </p>
        </button>

        {/* Needs Review */}
        <button
          type="button"
          onClick={onGoToIssues}
          className={`text-left rounded-xl p-5 border transition-colors ${
            flaggedDocs.length > 0
              ? 'bg-yellow-100 border-yellow-500 hover:bg-yellow-200/80'
              : 'bg-white border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-semibold ${
                flaggedDocs.length > 0 ? 'text-yellow-950' : 'text-slate-500'
              }`}
            >
              Extractions With Issues
            </span>
            {flaggedDocs.length > 0 ? (
              <AlertTriangle className="w-4 h-4 text-yellow-800" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
            )}
          </div>
          <p
            className={`font-mono-tabular text-3xl font-bold mt-2 ${
              flaggedDocs.length > 0 ? 'text-yellow-950' : 'text-slate-900'
            }`}
          >
            {flaggedDocs.length}
          </p>
          <p
            className={`text-xs mt-1 ${
              flaggedDocs.length > 0
                ? 'text-yellow-900 font-semibold'
                : 'text-slate-500'
            }`}
          >
            {flaggedDocs.length > 0
              ? 'Click to go straight to what is wrong'
              : 'No uncertain extractions'}
          </p>
        </button>
      </div>

      {/* Google Sheets Sync Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-slate-900">
              {sheetsConfig
                ? `Google Sheets Connected: ${sheetsConfig.spreadsheetTitle}`
                : 'Sync Extractions to Google Sheets'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {sheetsConfig
                ? sheetsConfig.autoSync
                  ? 'Auto-sync is ON. Every scanned invoice and receipt is sent into its own separate template tab.'
                  : 'Auto-sync is OFF. You can manually sync sheets anytime from the Spreadsheet tab.'
                : 'Sign in with Google Sheets and connect a workbook to automatically send new invoice and receipt rows into separate tabs.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {sheetsConfig && !hasSheetsToken && (
            <button
              type="button"
              onClick={() => connectGoogleSheets().catch(() => {})}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reconnect Session</span>
            </button>
          )}
          {sheetsConfig && (
            <a
              href={safeGoogleSheetsUrl(
                sheetsConfig.spreadsheetUrl,
                sheetsConfig.spreadsheetId
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-blue-200 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap"
            >
              <span>Open Google Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onOpenSheetsModal}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              sheetsConfig
                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {sheetsConfig ? 'Settings' : 'Connect Google Sheets'}
          </button>
        </div>
      </div>

      {/* Clear Clickable "What's Wrong" Attention Section */}
      {flaggedDocs.length > 0 && (
        <div className="bg-yellow-50 border-2 border-yellow-400 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-yellow-300 text-yellow-950 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-yellow-950">
                  Something Needs Verification ({flaggedDocs.length} Document
                  {flaggedDocs.length === 1 ? '' : 's'})
                </h2>
                <p className="text-xs text-yellow-900 mt-0.5">
                  Click any flagged extraction below to jump straight to the
                  highlighted yellow field and original document.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToIssues}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-yellow-400 text-yellow-950 text-xs font-bold rounded-lg hover:bg-yellow-500 transition-colors whitespace-nowrap shrink-0"
            >
              <span>View All Issues Tab</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {flaggedDocs.slice(0, 6).map((doc) => {
              const firstUncertain = doc.fieldOrder.find(
                (lbl) => doc.fieldMeta[lbl]?.uncertain
              );
              const firstReason = firstUncertain
                ? doc.fieldMeta[firstUncertain]?.reason
                : doc.issueSummary;

              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onInspectDocument(doc, firstUncertain)}
                  className="text-left bg-white border border-yellow-400 rounded-lg p-3.5 hover:bg-yellow-100/60 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="capitalize font-bold text-blue-700">
                        {doc.docType}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{doc.templateName}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                      {doc.fileName}
                    </p>
                    <p className="text-xs text-yellow-900 mt-1 line-clamp-2">
                      {firstUncertain ? `${firstUncertain}: ` : ''}
                      {firstReason || 'Low extraction confidence'}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-yellow-200 text-yellow-950 text-xs font-bold rounded shrink-0">
                    Fix
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Separate Recent Invoices & Recent Receipts */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Recent Invoices */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                Recent Invoices
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onGoToSpreadsheet('invoice')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Open Invoice Sheet
            </button>
          </div>

          {invoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No invoices extracted yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {invoices.slice(0, 5).map((inv) => (
                <div
                  key={inv.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {inv.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {inv.templateName} · {formatTimestamp(inv.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {inv.hasIssues ? (
                      <span className="px-2 py-0.5 bg-yellow-200 text-yellow-950 text-xs font-bold rounded">
                        {inv.issueCount} flagged
                      </span>
                    ) : (
                      <span className="font-mono-tabular text-xs font-semibold text-blue-700">
                        {inv.overallConfidence}%
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectDocument(inv)}
                      className="p-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                      title="Inspect original invoice"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Receipts */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-blue-600" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                Recent Receipts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onGoToSpreadsheet('receipt')}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Open Receipt Sheet
            </button>
          </div>

          {receipts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No receipts extracted yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {receipts.slice(0, 5).map((rec) => (
                <div
                  key={rec.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {rec.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {rec.templateName} · {formatTimestamp(rec.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {rec.hasIssues ? (
                      <span className="px-2 py-0.5 bg-yellow-200 text-yellow-950 text-xs font-bold rounded">
                        {rec.issueCount} flagged
                      </span>
                    ) : (
                      <span className="font-mono-tabular text-xs font-semibold text-blue-700">
                        {rec.overallConfidence}%
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectDocument(rec)}
                      className="p-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                      title="Inspect original receipt"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
