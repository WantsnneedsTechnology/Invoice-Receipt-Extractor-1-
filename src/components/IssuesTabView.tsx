import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Receipt,
} from 'lucide-react';
import { DocType, ScannedDocument } from '../types';
import { formatTimestamp } from '../utils/fileHelpers';

interface IssuesTabViewProps {
  documents: ScannedDocument[];
  onInspectDocument: (doc: ScannedDocument, focusField?: string) => void;
}

export const IssuesTabView: React.FC<IssuesTabViewProps> = ({
  documents,
  onInspectDocument,
}) => {
  const [docTypeTab, setDocTypeTab] = useState<DocType>('invoice');
  const [showVerifiedToo, setShowVerifiedToo] = useState(false);

  const invoiceIssueCount = useMemo(
    () => documents.filter((d) => d.docType === 'invoice' && d.hasIssues).length,
    [documents]
  );
  const receiptIssueCount = useMemo(
    () => documents.filter((d) => d.docType === 'receipt' && d.hasIssues).length,
    [documents]
  );

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      if (d.docType !== docTypeTab) return false;
      if (!showVerifiedToo && !d.hasIssues) return false;
      return true;
    });
  }, [documents, docTypeTab, showVerifiedToo]);

  const isInvoiceTab = docTypeTab === 'invoice';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Confidence &amp; Issues
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review uncertain fields, confidence scores, and what went wrong.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={showVerifiedToo}
            onChange={(e) => setShowVerifiedToo(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Show verified {isInvoiceTab ? 'invoices' : 'receipts'} too</span>
        </label>
      </div>

      {/* Strict Invoice vs Receipt Separation */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setDocTypeTab('invoice')}
          className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            isInvoiceTab
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Invoice ({invoiceIssueCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setDocTypeTab('receipt')}
          className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            !isInvoiceTab
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Receipt ({receiptIssueCount})</span>
        </button>
      </div>

      {filteredDocs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h3 className="font-display text-base font-bold text-slate-900">
            No {isInvoiceTab ? 'invoice' : 'receipt'} issues
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            All scanned {isInvoiceTab ? 'invoices' : 'receipts'} look good. Any
            uncertain fields will appear here with confidence scores and reasons.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDocs.map((doc) => {
            const uncertainFields = doc.fieldOrder.filter(
              (lbl) => doc.fieldMeta[lbl]?.uncertain
            );

            return (
              <div
                key={doc.id}
                className={`bg-white rounded-xl border p-5 space-y-4 ${
                  doc.hasIssues
                    ? 'border-yellow-400 ring-1 ring-yellow-400/40'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      {doc.fileName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {doc.templateName} · {formatTimestamp(doc.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-md ${
                        doc.hasIssues
                          ? 'bg-yellow-200 text-yellow-950'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {doc.overallConfidence}% Confidence
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        onInspectDocument(doc, uncertainFields[0])
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Inspect &amp; Fix</span>
                    </button>
                  </div>
                </div>

                {doc.issueSummary && doc.hasIssues && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                    <strong className="text-slate-900">What went wrong:</strong>{' '}
                    {doc.issueSummary}
                  </p>
                )}

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {doc.fieldOrder.map((label) => {
                    const meta = doc.fieldMeta[label];
                    const val = doc.extractedValues[label] ?? '';
                    const isUncertain = Boolean(meta?.uncertain);

                    if (!isUncertain && !showVerifiedToo) return null;

                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => onInspectDocument(doc, label)}
                        className={`text-left rounded-lg p-3 border transition-colors ${
                          isUncertain
                            ? 'bg-yellow-100 border-yellow-500 hover:bg-yellow-200/80'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1 truncate">
                            {isUncertain && (
                              <AlertTriangle className="w-3.5 h-3.5 text-yellow-800 shrink-0" />
                            )}
                            <span className="truncate">{label}</span>
                          </span>
                          <span
                            className={`font-mono-tabular text-[11px] font-bold shrink-0 ${
                              isUncertain ? 'text-yellow-900' : 'text-blue-700'
                            }`}
                          >
                            {meta?.confidence ?? 100}%
                          </span>
                        </div>

                        <p className="text-sm font-medium text-slate-900 truncate font-mono-tabular">
                          {val || (
                            <span className="italic text-slate-500 font-sans font-normal">
                              Missing
                            </span>
                          )}
                        </p>

                        {meta?.reason && (
                          <p className="text-xs text-yellow-950 mt-1.5 leading-snug">
                            {meta.reason}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
