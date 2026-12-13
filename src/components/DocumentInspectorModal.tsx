import React, { useEffect, useState, useRef } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Save,
  CheckCircle2,
  AlertTriangle,
  Download,
  Loader2,
  FileText,
  FileSpreadsheet,
} from 'lucide-react';
import { connectGoogleSheets, getSheetsAccessToken } from '../firebase';
import {
  FieldConfidenceMeta,
  GoogleSheetsConfig,
  ScannedDocument,
} from '../types';
import {
  loadOriginalDocumentDataUrl,
  updateScannedDocumentValues,
} from '../services/firestoreService';
import {
  getTemplateTabName,
  syncSingleDocumentToGoogleSheet,
} from '../services/googleSheetsService';
import { isSafeDocumentDataUrl } from '../utils/fileHelpers';
import { PdfViewer } from './PdfViewer';

interface DocumentInspectorModalProps {
  userId: string;
  document: ScannedDocument;
  sheetsConfig: GoogleSheetsConfig | null;
  hasSheetsToken: boolean;
  onOpenSheetsModal: () => void;
  focusFieldLabel?: string | null;
  onClose: () => void;
}

export const DocumentInspectorModal: React.FC<DocumentInspectorModalProps> = ({
  userId,
  document: docRecord,
  sheetsConfig,
  hasSheetsToken: _hasSheetsToken,
  onOpenSheetsModal: _onOpenSheetsModal,
  focusFieldLabel,
  onClose,
}) => {
  const [originalDataUrl, setOriginalDataUrl] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(true);
  const [zoom, setZoom] = useState(1);

  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...docRecord.extractedValues,
  }));
  const [meta, setMeta] = useState<Record<string, FieldConfidenceMeta>>(() => ({
    ...docRecord.fieldMeta,
  }));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmRowSync, setConfirmRowSync] = useState(false);
  const [syncingRow, setSyncingRow] = useState(false);
  const [rowSyncNotice, setRowSyncNotice] = useState('');
  const [rowSyncError, setRowSyncError] = useState('');

  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    setValues({ ...docRecord.extractedValues });
    setMeta({ ...docRecord.fieldMeta });
  }, [docRecord]);

  useEffect(() => {
    let active = true;
    setLoadingFile(true);
    loadOriginalDocumentDataUrl(userId, docRecord.id)
      .then((url) => {
        if (active) {
          setOriginalDataUrl(url);
          setLoadingFile(false);
        }
      })
      .catch(() => {
        if (active) setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [userId, docRecord.id]);

  useEffect(() => {
    if (focusFieldLabel && fieldRefs.current[focusFieldLabel]) {
      const el = fieldRefs.current[focusFieldLabel];
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
    }
  }, [focusFieldLabel]);

  function handleFieldChange(label: string, newVal: string) {
    setSavedNotice(false);
    setValues((prev) => ({ ...prev, [label]: newVal }));
    // Editing a field resolves its uncertainty once saved
    setMeta((prev) => ({
      ...prev,
      [label]: {
        confidence: 100,
        uncertain: false,
        reason: '',
      },
    }));
  }

  function resolveSingleField(label: string) {
    setSavedNotice(false);
    setMeta((prev) => ({
      ...prev,
      [label]: {
        confidence: 100,
        uncertain: false,
        reason: '',
      },
    }));
  }

  async function handleSave(markAllVerified = false) {
    setSaving(true);
    setSavedNotice(false);
    try {
      const nextMeta: Record<string, FieldConfidenceMeta> = { ...meta };
      if (markAllVerified) {
        for (const label of docRecord.fieldOrder) {
          nextMeta[label] = {
            confidence: 100,
            uncertain: false,
            reason: '',
          };
        }
        setMeta(nextMeta);
      }

      const sanitizedValues: Record<string, string> = {};
      for (const label of docRecord.fieldOrder) {
        sanitizedValues[label] = String(values[label] ?? '').slice(0, 1000);
      }

      await updateScannedDocumentValues(
        userId,
        docRecord,
        sanitizedValues,
        nextMeta
      );
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmSyncRowToSheets() {
    if (!sheetsConfig) return;
    setSyncingRow(true);
    setRowSyncError('');
    setRowSyncNotice('');
    try {
      const sanitizedValues: Record<string, string> = {};
      for (const label of docRecord.fieldOrder) {
        sanitizedValues[label] = String(values[label] ?? '').slice(0, 1000);
      }
      const nextMeta: Record<string, FieldConfidenceMeta> = { ...meta };
      const issueCount = docRecord.fieldOrder.filter(
        (lbl) => nextMeta[lbl]?.uncertain
      ).length;
      const overallConfidence =
        docRecord.fieldOrder.length > 0
          ? Math.round(
              docRecord.fieldOrder.reduce(
                (sum, lbl) => sum + (nextMeta[lbl]?.confidence ?? 100),
                0
              ) / docRecord.fieldOrder.length
            )
          : 100;

      const updatedDoc: ScannedDocument = {
        ...docRecord,
        extractedValues: sanitizedValues,
        fieldMeta: nextMeta,
        overallConfidence,
        hasIssues: issueCount > 0,
        issueCount,
      };

      const token = getSheetsAccessToken() || (await connectGoogleSheets());
      const res = await syncSingleDocumentToGoogleSheet(
        token,
        sheetsConfig.spreadsheetId,
        updatedDoc
      );
      setConfirmRowSync(false);
      setRowSyncNotice(
        `Row ${res.action} in Google Sheets tab "${res.tabName}".`
      );
    } catch (err: unknown) {
      setConfirmRowSync(false);
      setRowSyncError(
        err instanceof Error ? err.message : 'Unable to sync row to Google Sheets.'
      );
    } finally {
      setSyncingRow(false);
    }
  }

  const uncertainCount = docRecord.fieldOrder.filter(
    (lbl) => meta[lbl]?.uncertain
  ).length;
  const hasSafePreview = isSafeDocumentDataUrl(originalDataUrl);
  const safePreviewUrl = hasSafePreview ? originalDataUrl : null;
  const isPdf =
    docRecord.mimeType === 'application/pdf' ||
    docRecord.fileName.toLowerCase().endsWith('.pdf') ||
    Boolean(safePreviewUrl?.startsWith('data:application/pdf'));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${docRecord.fileName}`}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="capitalize font-semibold text-blue-700">
                {docRecord.docType}
              </span>
              <span aria-hidden="true">·</span>
              <span>{docRecord.templateName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {docRecord.overallConfidence}% overall confidence
              </span>
            </div>
            <h2 className="font-display text-base font-bold text-slate-900 truncate">
              {docRecord.fileName}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {uncertainCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-yellow-200 border border-yellow-400 text-yellow-950 text-xs font-bold rounded-md">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {uncertainCount} uncertain field
                  {uncertainCount === 1 ? '' : 's'}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Verified</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="Close inspector"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Split Body: Left = Original Document | Right = Editable Fields */}
        <div className="flex-1 grid lg:grid-cols-12 min-h-0">
          {/* LEFT PANE: Original Scanned Document */}
          <div className="lg:col-span-6 bg-slate-100 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-[280px] lg:min-h-0">
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-semibold text-slate-700">
                Original Scanned Document
              </span>
              <div className="flex items-center gap-1.5">
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                    title="Zoom out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="font-mono-tabular text-xs text-slate-600 w-12 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                    title="Zoom in"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                    title="Reset zoom"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
                {safePreviewUrl && (
                  <a
                    href={safePreviewUrl}
                    download={docRecord.fileName}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 flex items-start justify-center">
              {loadingFile ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-500 gap-2 py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <span className="text-xs font-medium">
                    Loading original document...
                  </span>
                </div>
              ) : !safePreviewUrl ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-500 gap-2 py-12">
                  <FileText className="w-8 h-8 text-slate-400" />
                  <span className="text-sm font-medium">
                    Original preview unavailable
                  </span>
                </div>
              ) : isPdf ? (
                <PdfViewer
                  dataUrl={safePreviewUrl}
                  zoom={zoom}
                  fileName={docRecord.fileName}
                />
              ) : (
                <img
                  src={safePreviewUrl}
                  alt={docRecord.fileName}
                  referrerPolicy="no-referrer"
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'top center',
                  }}
                  className="max-w-full rounded-lg border border-slate-300 bg-white shadow-sm transition-transform"
                />
              )}
            </div>
          </div>

          {/* RIGHT PANE: Editable Extracted Fields */}
          <div className="lg:col-span-6 flex flex-col min-h-0 bg-white">
            <div className="px-5 py-3 border-b border-slate-200 bg-blue-50/40 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Extracted Fields (Edit &amp; Save)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Fields highlighted in yellow have low confidence—verify
                  against the document on the left.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {docRecord.issueSummary && docRecord.hasIssues && (
                <div className="p-3.5 bg-yellow-100 border border-yellow-400 rounded-lg text-xs text-yellow-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-yellow-800 mt-0.5" />
                  <div>
                    <p className="font-bold">Attention Needed</p>
                    <p className="mt-0.5 leading-relaxed">
                      {docRecord.issueSummary}
                    </p>
                  </div>
                </div>
              )}

              {docRecord.fieldOrder.map((label) => {
                const fieldMeta = meta[label] || {
                  confidence: 100,
                  uncertain: false,
                  reason: '',
                };
                const isUncertain = fieldMeta.uncertain;
                const val = values[label] ?? '';
                const useTextarea =
                  label.toLowerCase().includes('item') ||
                  label.toLowerCase().includes('description') ||
                  label.toLowerCase().includes('address') ||
                  val.length > 75;

                return (
                  <div
                    key={label}
                    className={`rounded-xl p-3.5 transition-colors ${
                      isUncertain
                        ? 'bg-yellow-100 border-2 border-yellow-500'
                        : 'bg-slate-50/70 border border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        {isUncertain && (
                          <AlertTriangle className="w-3.5 h-3.5 text-yellow-800 shrink-0" />
                        )}
                        <span>{label}</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono-tabular text-[11px] font-semibold ${
                            isUncertain ? 'text-yellow-900' : 'text-slate-500'
                          }`}
                        >
                          {fieldMeta.confidence}% confidence
                        </span>
                        {isUncertain && (
                          <button
                            type="button"
                            onClick={() => resolveSingleField(label)}
                            className="px-2 py-0.5 bg-white border border-yellow-600 text-yellow-950 text-[11px] font-semibold rounded hover:bg-yellow-50"
                          >
                            Confirm Value
                          </button>
                        )}
                      </div>
                    </div>

                    {useTextarea ? (
                      <textarea
                        ref={(el) => {
                          fieldRefs.current[label] = el;
                        }}
                        rows={2}
                        value={val}
                        maxLength={1000}
                        onChange={(e) =>
                          handleFieldChange(label, e.target.value)
                        }
                        className={`w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2 ${
                          isUncertain
                            ? 'bg-white border-yellow-500 text-slate-900 focus:ring-yellow-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:ring-blue-500'
                        }`}
                      />
                    ) : (
                      <input
                        ref={(el) => {
                          fieldRefs.current[label] = el;
                        }}
                        type="text"
                        value={val}
                        maxLength={1000}
                        onChange={(e) =>
                          handleFieldChange(label, e.target.value)
                        }
                        className={`w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2 ${
                          isUncertain
                            ? 'bg-white border-yellow-500 text-slate-900 focus:ring-yellow-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:ring-blue-500'
                        }`}
                      />
                    )}

                    {isUncertain && fieldMeta.reason && (
                      <p className="text-xs text-yellow-950 mt-1.5 font-medium">
                        Reason: {fieldMeta.reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Confirm Google Sheets Row Update Banner */}
            {confirmRowSync && sheetsConfig && (
              <div className="px-5 py-3 bg-blue-50 border-t border-blue-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <p className="text-xs text-blue-950 font-medium">
                  Update row in Google Sheets tab &ldquo;
                  {getTemplateTabName(docRecord.docType, docRecord.templateName)}
                  &rdquo;?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncingRow}
                    onClick={() => setConfirmRowSync(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={syncingRow}
                    onClick={handleConfirmSyncRowToSheets}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
                  >
                    {syncingRow && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Confirm Update</span>
                  </button>
                </div>
              </div>
            )}

            {/* Footer Save Actions */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs space-y-0.5">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Changes saved to database</span>
                  </span>
                )}
                {rowSyncNotice && (
                  <p className="text-xs font-semibold text-blue-700">
                    {rowSyncNotice}
                  </p>
                )}
                {rowSyncError && (
                  <p className="text-xs font-medium text-red-600">
                    {rowSyncError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {sheetsConfig && (
                  <button
                    type="button"
                    disabled={saving || syncingRow}
                    onClick={() => {
                      setRowSyncNotice('');
                      setRowSyncError('');
                      setConfirmRowSync(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-blue-300 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Sync Row to Sheets</span>
                  </button>
                )}
                {uncertainCount > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(true)}
                    className="px-4 py-2 bg-white border border-blue-300 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
                  >
                    Mark All Verified &amp; Save
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
