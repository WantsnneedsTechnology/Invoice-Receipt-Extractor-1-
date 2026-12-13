import React, { useState } from 'react';
import {
  X,
  FileSpreadsheet,
  Plus,
  Link2,
  ExternalLink,
  CheckCircle2,
  RefreshCw,
  Unlink,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { connectGoogleSheets } from '../firebase';
import { GoogleSheetsConfig } from '../types';
import {
  createLedgerLensSpreadsheet,
  extractSpreadsheetIdFromInput,
  getSpreadsheetMetadata,
  SheetsApiError,
} from '../services/googleSheetsService';
import {
  deleteGoogleSheetsConfig,
  saveGoogleSheetsConfig,
  updateGoogleSheetsAutoSync,
} from '../services/firestoreService';
import { safeGoogleSheetsUrl } from '../utils/fileHelpers';

interface GoogleSheetsModalProps {
  userId: string;
  config: GoogleSheetsConfig | null;
  hasLiveToken: boolean;
  onClose: () => void;
}

export const GoogleSheetsModal: React.FC<GoogleSheetsModalProps> = ({
  userId,
  config,
  hasLiveToken,
  onClose,
}) => {
  const [newSheetTitle, setNewSheetTitle] = useState(
    'LedgerLens - Invoices & Receipts'
  );
  const [existingUrlInput, setExistingUrlInput] = useState('');
  const [busyAction, setBusyAction] = useState<
    null | 'auth' | 'create' | 'link' | 'disconnect'
  >(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function ensureToken(): Promise<string> {
    return connectGoogleSheets();
  }

  async function handleSignInGoogleSheets() {
    setError('');
    setSuccessMsg('');
    setBusyAction('auth');
    try {
      await connectGoogleSheets();
      setSuccessMsg('Signed in with Google Sheets for this session.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to connect Google Sheets.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateNewSheet(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setBusyAction('create');
    try {
      const token = await ensureToken();
      const created = await createLedgerLensSpreadsheet(
        token,
        newSheetTitle.trim() || 'LedgerLens - Invoices & Receipts'
      );
      await saveGoogleSheetsConfig(userId, {
        spreadsheetId: created.spreadsheetId,
        spreadsheetTitle: created.spreadsheetTitle,
        spreadsheetUrl: created.spreadsheetUrl,
        autoSync: config ? config.autoSync : true,
      });
      setSuccessMsg(
        `Created and connected "${created.spreadsheetTitle}". Invoices and Receipts will sync into separate tabs.`
      );
    } catch (err: unknown) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        setError('Google Sheets session expired. Please sign in again.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not create Google Spreadsheet.'
        );
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLinkExistingSheet(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const parsedId = extractSpreadsheetIdFromInput(existingUrlInput);
    if (!parsedId) {
      setError(
        'Paste a valid Google Sheets URL (docs.google.com/spreadsheets/d/...) or Spreadsheet ID.'
      );
      return;
    }

    setBusyAction('link');
    try {
      const token = await ensureToken();
      const meta = await getSpreadsheetMetadata(token, parsedId);
      await saveGoogleSheetsConfig(userId, {
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: meta.spreadsheetTitle,
        spreadsheetUrl: meta.spreadsheetUrl,
        autoSync: config ? config.autoSync : true,
      });
      setExistingUrlInput('');
      setSuccessMsg(`Linked "${meta.spreadsheetTitle}" successfully.`);
    } catch (err: unknown) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        setError(
          'Permission denied or session expired. Make sure you have edit access to that Google Sheet.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not find or access that Google Sheet.'
        );
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDisconnect() {
    setError('');
    setSuccessMsg('');
    setBusyAction('disconnect');
    try {
      await deleteGoogleSheetsConfig(userId);
      setSuccessMsg('Disconnected linked Google Sheet.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to disconnect sheet.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Google Sheets Sync Setup"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Google Sheets Sync
              </h2>
              <p className="text-xs text-slate-500">
                Invoices and receipts sync to separate template tabs inside your
                Google Sheet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Step 1: Google Sheets Sign-In Session */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <p className="text-xs font-bold text-slate-900">
                1. Google Sheets Account Session
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {hasLiveToken
                  ? 'Signed in and ready to write rows to Google Sheets.'
                  : 'Sign in with your Google account to grant active Google Sheets access for this session.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSignInGoogleSheets}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                hasLiveToken
                  ? 'bg-white border border-blue-300 text-blue-700 hover:bg-blue-50'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              {busyAction === 'auth' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : hasLiveToken ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>
                {hasLiveToken
                  ? 'Switch / Refresh Account'
                  : 'Sign in with Google Sheets'}
              </span>
            </button>
          </div>

          {/* Connected Workbook Card */}
          {config && (
            <div className="border-2 border-blue-200 bg-blue-50/50 rounded-xl p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-blue-800">
                    Connected Google Sheet
                  </p>
                  <p className="font-display text-base font-bold text-slate-900 truncate mt-0.5">
                    {config.spreadsheetTitle}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={safeGoogleSheetsUrl(
                      config.spreadsheetUrl,
                      config.spreadsheetId
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-blue-300 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-50"
                  >
                    <span>Open Sheet</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-600 text-xs font-semibold rounded-lg hover:text-red-600 hover:border-red-300"
                    title="Unlink this spreadsheet"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Unlink</span>
                  </button>
                </div>
              </div>

              {/* Auto-Sync Toggle */}
              <div className="pt-3 border-t border-blue-200/70 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Auto-sync every new extraction
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Automatically send each scanned invoice or receipt to its
                    separate tab in this Google Sheet.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.autoSync}
                  onClick={() => updateGoogleSheetsAutoSync(userId, !config.autoSync)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    config.autoSync ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      config.autoSync ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Create or Link Spreadsheet */}
          <div className="grid sm:grid-cols-2 gap-4">
            {/* Create New Google Sheet */}
            <form
              onSubmit={handleCreateNewSheet}
              className="border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Create a New Google Sheet
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Creates a fresh Google Sheet in your Drive with separate tabs
                  per invoice and receipt template.
                </p>
              </div>
              <input
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                maxLength={120}
                placeholder="Spreadsheet title"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {busyAction === 'create' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Create &amp; Connect Sheet</span>
              </button>
            </form>

            {/* Link Existing Google Sheet */}
            <form
              onSubmit={handleLinkExistingSheet}
              className="border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Connect an Existing Google Sheet
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Paste the URL or ID of any Google Sheet you want to sync rows
                  into.
                </p>
              </div>
              <input
                type="text"
                value={existingUrlInput}
                onChange={(e) => setExistingUrlInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={busyAction !== null || !existingUrlInput.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white border border-blue-300 text-blue-700 text-xs font-semibold rounded-lg hover:bg-blue-50 disabled:opacity-50"
              >
                {busyAction === 'link' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                <span>Link Existing Sheet</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
