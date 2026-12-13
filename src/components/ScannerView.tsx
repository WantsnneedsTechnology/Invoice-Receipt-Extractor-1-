import React, { useRef, useState } from 'react';
import {
  Upload,
  ScanLine,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowRight,
  FileText,
  Trash2,
  Clock,
  FileSpreadsheet,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  auth,
  connectGoogleSheets,
  getSheetsAccessToken,
} from '../firebase';
import {
  ExtractionTemplate,
  GoogleSheetsConfig,
  ScanQueueItem,
  ScannedDocument,
} from '../types';
import {
  fileToOptimizedPayload,
  formatBytes,
  generateSafeId,
  safeGoogleSheetsUrl,
} from '../utils/fileHelpers';
import {
  saveScannedDocumentWithFile,
  toggleTemplateActive,
  updateGoogleSheetsAutoSync,
} from '../services/firestoreService';
import {
  getTemplateTabName,
  SheetsApiError,
  syncSingleDocumentToGoogleSheet,
} from '../services/googleSheetsService';

interface ScannerViewProps {
  userId: string;
  templates: ExtractionTemplate[];
  activeTemplate: ExtractionTemplate | null;
  sheetsConfig: GoogleSheetsConfig | null;
  hasSheetsToken: boolean;
  onOpenSheetsModal: () => void;
  onGoToTemplates: () => void;
  onGoToSpreadsheet: (docType: 'invoice' | 'receipt', templateId: string) => void;
}

const RATE_LIMIT_DELAY_MS = 400;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  userId,
  templates,
  activeTemplate,
  sheetsConfig,
  hasSheetsToken,
  onOpenSheetsModal,
  onGoToTemplates,
  onGoToSpreadsheet,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<ScanQueueItem[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [batchSummary, setBatchSummary] = useState<{
    completed: number;
    total: number;
    issuesCount: number;
    sheetsSyncedCount: number;
    savedDocs: ScannedDocument[];
    docType: 'invoice' | 'receipt';
    templateId: string;
    templateName: string;
  } | null>(null);
  const [syncingBatchToSheets, setSyncingBatchToSheets] = useState(false);
  const [batchSheetsError, setBatchSheetsError] = useState('');
  const [dragActive, setDragActive] = useState(false);

  async function enqueueFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBatchSummary(null);

    const newItems: ScanQueueItem[] = [];
    for (const file of Array.from(fileList)) {
      const mime = file.type || 'image/png';
      const allowed =
        mime.startsWith('image/') || mime === 'application/pdf';
      if (!allowed) continue;

      const previewDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });

      newItems.push({
        localId: generateSafeId('q'),
        file,
        fileName: file.name,
        mimeType: mime,
        sizeBytes: file.size,
        previewDataUrl,
        status: 'queued',
      });
    }

    setQueue((prev) => [...prev, ...newItems]);
  }

  function removeQueueItem(localId: string) {
    if (isScanning) return;
    setQueue((prev) => prev.filter((item) => item.localId !== localId));
  }

  function clearCompleted() {
    if (isScanning) return;
    setQueue((prev) => prev.filter((item) => item.status !== 'done'));
    setBatchSummary(null);
  }

  async function handleStartSequentialScan() {
    if (!activeTemplate || isScanning) return;
    const pendingIndices = queue
      .map((item, idx) => (item.status === 'queued' || item.status === 'error' ? idx : -1))
      .filter((idx) => idx !== -1);

    if (pendingIndices.length === 0) return;

    setIsScanning(true);
    setBatchSummary(null);
    setBatchSheetsError('');

    let completedCount = 0;
    let totalFlaggedFields = 0;
    let sheetsSyncedCount = 0;
    const savedDocs: ScannedDocument[] = [];

    for (let p = 0; p < pendingIndices.length; p++) {
      const idx = pendingIndices[p];
      const currentItem = queue[idx];
      if (!currentItem) continue;

      setStatusMessage(
        `Scanning ${p + 1} of ${pendingIndices.length}: ${currentItem.fileName}...`
      );
      setQueue((prev) =>
        prev.map((q, i) =>
          i === idx
            ? {
                ...q,
                status: 'scanning',
                errorMessage: undefined,
                sheetsSynced: false,
                sheetsError: undefined,
              }
            : q
        )
      );

      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          throw new Error('You must be signed in to run Gemini OCR.');
        }

        const optimized = await fileToOptimizedPayload(currentItem.file);

        const resp = await fetch('/api/ocr/extract', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fileName: currentItem.fileName,
            mimeType: optimized.mimeType,
            base64Data: optimized.base64Data,
            docType: activeTemplate.docType,
            templateName: activeTemplate.name,
            templateInstructions: activeTemplate.instructions,
            fields: activeTemplate.fields,
          }),
        });

        const payload = await resp.json();
        if (!resp.ok) {
          throw new Error(payload?.error || `Scan failed (${resp.status})`);
        }

        const savedDoc = await saveScannedDocumentWithFile(userId, {
          template: activeTemplate,
          fileName: currentItem.fileName,
          mimeType: optimized.mimeType,
          fileSizeBytes: currentItem.sizeBytes,
          dataUrl: optimized.dataUrl,
          extractedFields: payload.extractedFields || [],
          separateFees: payload.separateFees || [],
          overallConfidence: payload.overallConfidence ?? 100,
          documentLevelWarning: payload.documentLevelWarning || '',
        });

        completedCount += 1;
        totalFlaggedFields += savedDoc.issueCount;
        savedDocs.push(savedDoc);

        let itemSheetsSynced = false;
        let itemSheetsError: string | undefined;
        const sheetsAccessToken = getSheetsAccessToken();
        if (sheetsConfig && sheetsConfig.autoSync && sheetsAccessToken) {
          try {
            setStatusMessage(
              `Sending ${currentItem.fileName} to Google Sheets...`
            );
            await syncSingleDocumentToGoogleSheet(
              sheetsAccessToken,
              sheetsConfig.spreadsheetId,
              savedDoc,
              activeTemplate.fields.map((f) => f.label)
            );
            itemSheetsSynced = true;
            sheetsSyncedCount += 1;
          } catch (sheetsErr: unknown) {
            if (sheetsErr instanceof SheetsApiError && sheetsErr.isAuthError) {
              itemSheetsError = 'Google Sheets session expired — reconnect to sync';
            } else {
              itemSheetsError =
                sheetsErr instanceof Error
                  ? sheetsErr.message
                  : 'Google Sheets sync failed';
            }
          }
        }

        setQueue((prev) =>
          prev.map((q, i) =>
            i === idx
              ? {
                  ...q,
                  status: 'done',
                  scannedDocId: savedDoc.id,
                  issueCount: savedDoc.issueCount,
                  sheetsSynced: itemSheetsSynced,
                  sheetsError: itemSheetsError,
                }
              : q
          )
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Scan failed';
        setQueue((prev) =>
          prev.map((q, i) =>
            i === idx ? { ...q, status: 'error', errorMessage: msg } : q
          )
        );
      }

      // Rate-limit protection pause between consecutive OCR requests
      if (p < pendingIndices.length - 1) {
        setStatusMessage(
          `Extracted ${p + 1} of ${pendingIndices.length}. Pausing briefly before next scan to avoid rate limits...`
        );
        await sleep(RATE_LIMIT_DELAY_MS);
      }
    }

    setStatusMessage('');
    setIsScanning(false);

    if (completedCount > 0) {
      setBatchSummary({
        completed: completedCount,
        total: pendingIndices.length,
        issuesCount: totalFlaggedFields,
        sheetsSyncedCount,
        savedDocs,
        docType: activeTemplate.docType,
        templateId: activeTemplate.id,
        templateName: activeTemplate.name,
      });
    }
  }

  async function handleSendBatchToSheets() {
    if (!batchSummary || !sheetsConfig || syncingBatchToSheets) return;
    setSyncingBatchToSheets(true);
    setBatchSheetsError('');
    try {
      const token = getSheetsAccessToken() || (await connectGoogleSheets());
      let synced = 0;
      const tplFields = activeTemplate?.fields.map((f) => f.label);
      for (const doc of batchSummary.savedDocs) {
        await syncSingleDocumentToGoogleSheet(
          token,
          sheetsConfig.spreadsheetId,
          doc,
          tplFields
        );
        synced += 1;
      }
      setBatchSummary((prev) =>
        prev ? { ...prev, sheetsSyncedCount: synced } : prev
      );
      setQueue((prev) =>
        prev.map((q) =>
          q.status === 'done'
            ? { ...q, sheetsSynced: true, sheetsError: undefined }
            : q
        )
      );
    } catch (err: unknown) {
      setBatchSheetsError(
        err instanceof Error ? err.message : 'Failed to send rows to Google Sheets.'
      );
    } finally {
      setSyncingBatchToSheets(false);
    }
  }

  const pendingCount = queue.filter(
    (q) => q.status === 'queued' || q.status === 'error'
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Scanner
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload files and extract them one at a time with Gemini OCR.
          </p>
        </div>

        {/* Quick Switcher for Active Template */}
        {templates.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Active Template:
            </label>
            <select
              value={activeTemplate?.id || ''}
              disabled={isScanning}
              onChange={(e) => {
                const targetId = e.target.value;
                if (targetId) {
                  toggleTemplateActive(userId, targetId, true, templates);
                }
              }}
              className="px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="" disabled>
                Select template...
              </option>
              {templates.some((t) => t.docType === 'invoice') && (
                <optgroup label="Invoice">
                  {templates
                    .filter((t) => t.docType === 'invoice')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </optgroup>
              )}
              {templates.some((t) => t.docType === 'receipt') && (
                <optgroup label="Receipt">
                  {templates
                    .filter((t) => t.docType === 'receipt')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </div>
        )}
      </div>

      {/* Active Template Banner or Prompt */}
      {!activeTemplate ? (
        <div className="bg-white border border-blue-200 rounded-xl p-8 text-center">
          <h2 className="font-display text-lg font-bold text-slate-900">
            No Template Turned On
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Go to Templates and toggle a template ON to start scanning.
          </p>
          <button
            type="button"
            onClick={onGoToTemplates}
            className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
          >
            <span>Go to Templates</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-blue-800 capitalize">
                Scanning {activeTemplate.docType}s · {activeTemplate.fields.length} fields
              </p>
              <h2 className="font-display text-base font-bold text-slate-900">
                {activeTemplate.name}
              </h2>
              <p className="text-xs text-slate-600">
                {activeTemplate.fields.map((f) => f.label).join(' · ')}
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToTemplates}
              disabled={isScanning}
              className="px-3.5 py-2 bg-white border border-blue-200 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Change Template
            </button>
          </div>

          {/* Google Sheets Auto-Sync Bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet className="w-5 h-5 text-blue-600 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {sheetsConfig
                    ? `Google Sheets: ${sheetsConfig.spreadsheetTitle}`
                    : 'Google Sheets Sync Not Connected'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {sheetsConfig
                    ? `Target tab: "${getTemplateTabName(activeTemplate.docType, activeTemplate.name)}"`
                    : 'Connect Google Sheets to send every extracted document automatically.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!sheetsConfig ? (
                <button
                  type="button"
                  onClick={onOpenSheetsModal}
                  className="px-3.5 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Connect Google Sheets
                </button>
              ) : (
                <>
                  {!hasSheetsToken && (
                    <button
                      type="button"
                      onClick={() => connectGoogleSheets().catch(() => {})}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reconnect Google Sheets</span>
                    </button>
                  )}

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sheetsConfig.autoSync}
                      disabled={isScanning}
                      onChange={() =>
                        updateGoogleSheetsAutoSync(userId, !sheetsConfig.autoSync)
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Auto-send each extraction</span>
                  </label>

                  <a
                    href={safeGoogleSheetsUrl(
                      sheetsConfig.spreadsheetUrl,
                      sheetsConfig.spreadsheetId
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <span>Open Sheet</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Batch Completion Callout */}
          {batchSummary && (
            <div className="bg-white border-2 border-blue-600 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Extracted {batchSummary.completed} of {batchSummary.total}{' '}
                      {batchSummary.docType === 'invoice'
                        ? 'invoices'
                        : 'receipts'}
                    </h3>
                    <p className="text-sm text-slate-600 mt-0.5">
                      Saved to &ldquo;{batchSummary.templateName}&rdquo;.
                      {batchSummary.sheetsSyncedCount > 0 && (
                        <span className="ml-1 font-semibold text-blue-700">
                          {batchSummary.sheetsSyncedCount} sent to Google Sheets.
                        </span>
                      )}
                      {batchSummary.issuesCount > 0 && (
                        <span className="ml-1.5 font-semibold text-yellow-800 bg-yellow-200 px-1.5 py-0.5 rounded">
                          {batchSummary.issuesCount} uncertain field
                          {batchSummary.issuesCount === 1 ? '' : 's'} highlighted
                          in yellow
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {sheetsConfig &&
                    batchSummary.sheetsSyncedCount < batchSummary.completed && (
                      <button
                        type="button"
                        disabled={syncingBatchToSheets}
                        onClick={handleSendBatchToSheets}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-blue-300 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
                      >
                        {syncingBatchToSheets ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {syncingBatchToSheets
                            ? 'Sending...'
                            : 'Send to Google Sheets'}
                        </span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() =>
                      onGoToSpreadsheet(
                        batchSummary.docType,
                        batchSummary.templateId
                      )
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Open Spreadsheet Tab</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {batchSheetsError && (
                <p className="text-xs text-red-600 font-medium">
                  Google Sheets notice: {batchSheetsError}
                </p>
              )}
            </div>
          )}

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              enqueueFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50'
                : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
              onChange={(e) => {
                enqueueFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
              <Upload className="w-6 h-6" />
            </div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Drop {activeTemplate.docType}s here or click to upload
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Supports PNG, JPG, WEBP, GIF, and PDF. Upload multiple files—we
              process them sequentially to respect API rate limits.
            </p>
          </div>

          {/* Queue & Live Progress */}
          {queue.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Scan Queue ({queue.length} file
                    {queue.length === 1 ? '' : 's'})
                  </h3>
                  {statusMessage && (
                    <p className="text-xs font-medium text-blue-700 mt-0.5 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{statusMessage}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {queue.some((q) => q.status === 'done') && !isScanning && (
                    <button
                      type="button"
                      onClick={clearCompleted}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Clear Finished
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isScanning || pendingCount === 0}
                    onClick={handleStartSequentialScan}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                  >
                    {isScanning ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Scanning Sequentially...</span>
                      </>
                    ) : (
                      <>
                        <ScanLine className="w-4 h-4" />
                        <span>
                          Scan {pendingCount} File{pendingCount === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {queue.map((item) => (
                  <div
                    key={item.localId}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                        {item.mimeType.startsWith('image/') &&
                        item.previewDataUrl ? (
                          <img
                            src={item.previewDataUrl}
                            alt={item.fileName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileText className="w-5 h-5 text-blue-600" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.fileName}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatBytes(item.sizeBytes)} · {item.mimeType}
                        </p>
                        {item.errorMessage && (
                          <p className="text-xs text-red-600 mt-0.5">
                            {item.errorMessage}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {item.status === 'queued' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Queued</span>
                        </span>
                      )}
                      {item.status === 'scanning' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Extracting...</span>
                        </span>
                      )}
                      {item.status === 'done' && (
                        <div className="flex items-center gap-2">
                          {item.sheetsSynced && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
                              <FileSpreadsheet className="w-3 h-3" />
                              <span>Synced</span>
                            </span>
                          )}
                          {item.sheetsError && (
                            <span
                              className="text-[11px] font-medium text-amber-700"
                              title={item.sheetsError}
                            >
                              Not synced
                            </span>
                          )}
                          {item.issueCount && item.issueCount > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-yellow-200 text-yellow-900 text-xs font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>{item.issueCount} uncertain</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Extracted</span>
                            </span>
                          )}
                        </div>
                      )}
                      {item.status === 'error' && (
                        <span className="text-xs font-semibold text-red-600">
                          Failed
                        </span>
                      )}

                      {!isScanning && (
                        <button
                          type="button"
                          onClick={() => removeQueueItem(item.localId)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                          aria-label={`Remove ${item.fileName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
