import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AlertTriangle, ArrowRight, FileSpreadsheet, Loader2, LogOut } from 'lucide-react';
import {
  auth,
  isFirebaseConfigured,
  signOutUser,
  subscribeSheetsToken,
} from './firebase';
import {
  AppTab,
  DocType,
  ExtractionTemplate,
  GoogleSheetsConfig,
  QuickAddField,
  ScannedDocument,
} from './types';
import {
  ensureUserProfile,
  seedDefaultQuickAddsIfEmpty,
  subscribeDocuments,
  subscribeGoogleSheetsConfig,
  subscribeQuickAdds,
  subscribeTemplates,
} from './services/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { TemplatesView } from './components/TemplatesView';
import { ScannerView } from './components/ScannerView';
import { SpreadsheetView } from './components/SpreadsheetView';
import { IssuesTabView } from './components/IssuesTabView';
import { DocumentInspectorModal } from './components/DocumentInspectorModal';
import { GoogleSheetsModal } from './components/GoogleSheetsModal';

function LedgerLensWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);

  const [templates, setTemplates] = useState<ExtractionTemplate[]>([]);
  const [quickAdds, setQuickAdds] = useState<QuickAddField[]>([]);
  const [documents, setDocuments] = useState<ScannedDocument[]>([]);
  const [sheetsConfig, setSheetsConfig] = useState<GoogleSheetsConfig | null>(null);
  const [sheetsToken, setSheetsToken] = useState<string | null>(null);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [sheetJumpTarget, setSheetJumpTarget] = useState<{
    docType: DocType;
    templateId?: string;
  }>({ docType: 'invoice' });

  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);
  const [focusFieldLabel, setFocusFieldLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsubToken = subscribeSheetsToken(setSheetsToken);
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        await ensureUserProfile(u);
        await seedDefaultQuickAddsIfEmpty(u.uid);
      } else {
        setTemplates([]);
        setQuickAdds([]);
        setDocuments([]);
        setSheetsConfig(null);
      }
    });
    return () => {
      unsub();
      unsubToken();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const unsubTemplates = subscribeTemplates(user.uid, setTemplates);
    const unsubQuickAdds = subscribeQuickAdds(user.uid, setQuickAdds);
    const unsubDocs = subscribeDocuments(user.uid, setDocuments);
    const unsubSheets = subscribeGoogleSheetsConfig(user.uid, setSheetsConfig);

    return () => {
      unsubTemplates();
      unsubQuickAdds();
      unsubDocs();
      unsubSheets();
    };
  }, [authReady, user]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.isActive) || null,
    [templates]
  );

  const flaggedDocs = useMemo(
    () => documents.filter((d) => d.hasIssues),
    [documents]
  );

  const totalFlaggedFields = useMemo(
    () => flaggedDocs.reduce((sum, d) => sum + (d.issueCount || 0), 0),
    [flaggedDocs]
  );

  const inspectedDoc = useMemo(
    () => documents.find((d) => d.id === inspectedDocId) || null,
    [documents, inspectedDocId]
  );

  function handleInspect(doc: ScannedDocument, fieldLabel?: string) {
    setInspectedDocId(doc.id);
    setFocusFieldLabel(fieldLabel || null);
  }

  function handleJumpToFirstIssue() {
    if (flaggedDocs.length === 0) {
      setActiveTab('issues');
      return;
    }
    const first = flaggedDocs[0];
    const firstField = first.fieldOrder.find(
      (lbl) => first.fieldMeta[lbl]?.uncertain
    );
    handleInspect(first, firstField);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'templates', label: 'Templates' },
    { id: 'scanner', label: 'Scanner' },
    { id: 'spreadsheet', label: 'Spreadsheet' },
    {
      id: 'issues',
      label:
        flaggedDocs.length > 0
          ? `Confidence (${flaggedDocs.length})`
          : 'Confidence',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar (3-zone contract) */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 py-3.5 flex items-center justify-between gap-8 sticky top-0 z-30">
        {/* Zone 1: Brand Title */}
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="font-display text-lg font-bold tracking-tight text-blue-700 whitespace-nowrap shrink-0"
        >
          LedgerLens
        </button>

        {/* Zone 2: Primary Navigation */}
        <nav
          aria-label="Primary"
          className="flex items-center gap-5 lg:gap-7 overflow-x-auto"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`text-sm font-semibold py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-blue-700 border-blue-600'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Google Sheets & Account Sign Out */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSheetsModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              sheetsConfig && sheetsToken
                ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
            title="Configure Google Sheets sync"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
            <span>
              {sheetsConfig
                ? sheetsToken
                  ? 'Sheets Connected'
                  : 'Reconnect Sheets'
                : 'Connect Google Sheets'}
            </span>
          </button>

          <button
            type="button"
            onClick={signOutUser}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            title={user.email || 'Sign out'}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Top Global Alert Strip when something went wrong or has low confidence */}
      {flaggedDocs.length > 0 && (
        <div className="bg-yellow-200 border-b border-yellow-400 px-6 lg:px-10 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-yellow-950">
              <AlertTriangle className="w-4 h-4 shrink-0 text-yellow-900" />
              <span>
                Attention: {totalFlaggedFields || flaggedDocs.length} uncertain
                extraction{totalFlaggedFields === 1 ? '' : 's'} across{' '}
                {flaggedDocs.length} document{flaggedDocs.length === 1 ? '' : 's'} need
                verification.
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleJumpToFirstIssue}
                className="inline-flex items-center gap-1 px-3 py-1 bg-yellow-950 text-yellow-50 text-xs font-semibold rounded-md hover:bg-yellow-900 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Go Straight to What&apos;s Wrong</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('issues')}
                className="text-xs font-bold text-yellow-950 underline hover:no-underline whitespace-nowrap shrink-0"
              >
                Open Confidence Tab
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-10 py-7">
        {activeTab === 'dashboard' && (
          <DashboardView
            templates={templates}
            documents={documents}
            activeTemplate={activeTemplate}
            sheetsConfig={sheetsConfig}
            hasSheetsToken={Boolean(sheetsToken)}
            onOpenSheetsModal={() => setSheetsModalOpen(true)}
            onGoToTemplates={() => setActiveTab('templates')}
            onGoToScanner={() => setActiveTab('scanner')}
            onGoToSpreadsheet={(docType, templateId) => {
              setSheetJumpTarget({ docType, templateId });
              setActiveTab('spreadsheet');
            }}
            onGoToIssues={() => setActiveTab('issues')}
            onInspectDocument={handleInspect}
          />
        )}

        {activeTab === 'templates' && (
          <TemplatesView
            userId={user.uid}
            templates={templates}
            quickAdds={quickAdds}
            onGoToScanner={() => setActiveTab('scanner')}
          />
        )}

        {activeTab === 'scanner' && (
          <ScannerView
            userId={user.uid}
            templates={templates}
            activeTemplate={activeTemplate}
            sheetsConfig={sheetsConfig}
            hasSheetsToken={Boolean(sheetsToken)}
            onOpenSheetsModal={() => setSheetsModalOpen(true)}
            onGoToTemplates={() => setActiveTab('templates')}
            onGoToSpreadsheet={(docType, templateId) => {
              setSheetJumpTarget({ docType, templateId });
              setActiveTab('spreadsheet');
            }}
          />
        )}

        {activeTab === 'spreadsheet' && (
          <SpreadsheetView
            userId={user.uid}
            templates={templates}
            documents={documents}
            sheetsConfig={sheetsConfig}
            hasSheetsToken={Boolean(sheetsToken)}
            onOpenSheetsModal={() => setSheetsModalOpen(true)}
            initialDocType={sheetJumpTarget.docType}
            initialTemplateId={sheetJumpTarget.templateId}
            onInspectDocument={handleInspect}
            onGoToScanner={() => setActiveTab('scanner')}
          />
        )}

        {activeTab === 'issues' && (
          <IssuesTabView
            documents={documents}
            onInspectDocument={handleInspect}
          />
        )}
      </main>

      {/* Split Document Inspector Modal */}
      {inspectedDoc && (
        <DocumentInspectorModal
          userId={user.uid}
          document={inspectedDoc}
          sheetsConfig={sheetsConfig}
          hasSheetsToken={Boolean(sheetsToken)}
          onOpenSheetsModal={() => setSheetsModalOpen(true)}
          focusFieldLabel={focusFieldLabel}
          onClose={() => {
            setInspectedDocId(null);
            setFocusFieldLabel(null);
          }}
        />
      )}

      {/* Google Sheets Sync Setup Modal */}
      {sheetsModalOpen && (
        <GoogleSheetsModal
          userId={user.uid}
          config={sheetsConfig}
          hasLiveToken={Boolean(sheetsToken)}
          onClose={() => setSheetsModalOpen(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LedgerLensWorkspace />
    </ErrorBoundary>
  );
}
