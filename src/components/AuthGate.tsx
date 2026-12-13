import React, { useState } from 'react';
import { FileSpreadsheet, ShieldCheck, ScanLine, AlertCircle, ArrowRight } from 'lucide-react';
import { isFirebaseConfigured, signInWithGoogle } from '../firebase';

export const AuthGate: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSignIn() {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-200 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-xl font-bold tracking-tight text-blue-700 whitespace-nowrap shrink-0">
          LedgerLens
        </span>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={loading || !isFirebaseConfigured}
          className="px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {loading ? 'Signing in...' : 'Sign in with Google'}
        </button>
      </header>

      {/* Hero Split */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-semibold tracking-wide text-blue-700">
            Invoice &amp; Receipt Extraction Workspace
          </p>
          <h1 className="font-display text-4xl lg:text-5xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
            Turn invoices and receipts into verified spreadsheets.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            Build custom extraction templates for invoices and receipts separately,
            scan multi-file batches sequentially with semantic field matching, and
            inspect every yellow-highlighted uncertainty side-by-side against the
            original document.
          </p>

          {!isFirebaseConfigured && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-950 max-w-xl">
              <p className="font-bold">First-time setup needed</p>
              <p className="text-xs mt-1 leading-relaxed">
                This copy does not have a Firebase project connected yet. Ask your
                agent to provision Firebase and Google Sheets for your workspace, or
                add your own <code className="font-mono">firebase-applet-config.json</code>.
              </p>
            </div>
          )}

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-sm text-red-800 max-w-xl">
              <AlertCircle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading || !isFirebaseConfigured}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
            >
              <span>{loading ? 'Connecting...' : 'Sign in with Google to Start'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-blue-50/70 border border-blue-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start gap-4 pb-5 border-b border-blue-200/70">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">
                Separate Invoice &amp; Receipt Templates
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Create named templates with quick-add or custom fields. Toggle one active template at a time and match synonymous wording automatically.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4 pb-5 border-b border-blue-200/70">
            <div className="w-10 h-10 rounded-lg bg-white border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">
                Template-Backed Spreadsheets
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Each template gets its own spreadsheet tab. Click the eye icon on any row to view the original document next to editable fields.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-lg bg-yellow-200 border border-yellow-400 text-yellow-900 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">
                Yellow Confidence Flagging
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Uncertain extractions stand out in bright yellow with clear confidence scores and reasons so nothing slips through unchecked.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
