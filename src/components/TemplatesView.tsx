import React, { useState, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  FileText,
  Receipt,
  ScanLine,
} from 'lucide-react';
import {
  DEFAULT_QUICK_ADDS,
  DocType,
  ExtractionTemplate,
  QuickAddField,
  TemplateField,
} from '../types';
import {
  createTemplate,
  removeQuickAdd,
  removeTemplate,
  toggleTemplateActive,
  updateTemplate,
} from '../services/firestoreService';
import { slugifyFieldKey } from '../utils/fileHelpers';

interface TemplatesViewProps {
  userId: string;
  templates: ExtractionTemplate[];
  quickAdds: QuickAddField[];
  onGoToScanner: () => void;
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  userId,
  templates,
  quickAdds,
  onGoToScanner,
}) => {
  const [docTypeTab, setDocTypeTab] = useState<DocType>('invoice');
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  // Template form state
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [fields, setFields] = useState<TemplateField[]>([]);
  const [activateOnSave, setActivateOnSave] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');

  // Custom field input
  const [customFieldLabel, setCustomFieldLabel] = useState('');

  const visibleTemplates = useMemo(
    () => templates.filter((t) => t.docType === docTypeTab),
    [templates, docTypeTab]
  );

  const activeTabTemplate = useMemo(
    () => visibleTemplates.find((t) => t.isActive) || null,
    [visibleTemplates]
  );

  // Use Firestore quickAdds when loaded, or fall back immediately to DEFAULT_QUICK_ADDS so buttons are always visible
  const visibleQuickAdds = useMemo(() => {
    const orderMap = new Map<string, number>(
      DEFAULT_QUICK_ADDS.map((item, idx) => [item.label.toLowerCase(), idx])
    );
    const filteredDb = quickAdds
      .filter((qa) => qa.category === 'both' || qa.category === docTypeTab)
      .sort((a, b) => {
        const ia = orderMap.get(a.label.toLowerCase()) ?? 999;
        const ib = orderMap.get(b.label.toLowerCase()) ?? 999;
        return ia - ib;
      });
    if (filteredDb.length > 0) {
      return filteredDb;
    }
    return DEFAULT_QUICK_ADDS.filter(
      (qa) => qa.category === 'both' || qa.category === docTypeTab
    ).map((qa, idx) => ({
      id: `default_${idx}`,
      userId,
      label: qa.label,
      description: qa.description,
      category: qa.category,
      isDefault: true,
      isFallback: true,
    }));
  }, [quickAdds, docTypeTab, userId]);

  const isInvoiceTab = docTypeTab === 'invoice';
  const typeLabel = isInvoiceTab ? 'Invoice' : 'Receipt';

  function handleTabSwitch(nextTab: DocType) {
    setDocTypeTab(nextTab);
    setIsEditorOpen(false);
    setEditingTemplateId(null);
    setFormError('');
  }

  function openNewTemplate() {
    setEditingTemplateId(null);
    const nextNum = visibleTemplates.length + 1;
    setName(isInvoiceTab ? `Template ${nextNum}` : `Receipt Template ${nextNum}`);
    setInstructions('');
    setFields([]);
    setActivateOnSave(true);
    setFormError('');
    setIsEditorOpen(true);
  }

  function openEditTemplate(tpl: ExtractionTemplate) {
    setEditingTemplateId(tpl.id);
    setName(tpl.name);
    setInstructions(tpl.instructions);
    setFields([...tpl.fields]);
    setActivateOnSave(tpl.isActive);
    setFormError('');
    setIsEditorOpen(true);
  }

  function addFieldToTemplate(label: string, isCustom: boolean) {
    const cleanLabel = label.trim().slice(0, 80);
    if (!cleanLabel) return;
    if (fields.length >= 30) {
      setFormError('Templates support up to 30 fields.');
      return;
    }
    const alreadyExists = fields.some(
      (f) => f.label.toLowerCase() === cleanLabel.toLowerCase()
    );
    if (alreadyExists) {
      setFormError(`"${cleanLabel}" is already in this template.`);
      return;
    }
    setFormError('');
    setFields((prev) => [
      ...prev,
      {
        key: slugifyFieldKey(cleanLabel),
        label: cleanLabel,
        description: '',
        isCustom,
      },
    ]);
  }

  function handleAddCustomField() {
    if (!customFieldLabel.trim()) return;
    addFieldToTemplate(customFieldLabel, true);
    setCustomFieldLabel('');
  }

  function moveField(idx: number, dir: -1 | 1) {
    const next = idx + dir;
    if (next < 0 || next >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[next];
      copy[next] = temp;
      return copy;
    });
  }

  function removeFieldAt(idx: number) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Please enter a template name.');
      return;
    }
    if (fields.length === 0) {
      setFormError('Click any quick field or add a custom field below.');
      return;
    }

    setSaving(true);
    try {
      if (editingTemplateId) {
        await updateTemplate(
          userId,
          editingTemplateId,
          {
            name: name.trim(),
            docType: docTypeTab,
            instructions: instructions.trim(),
            fields,
            isActive: activateOnSave,
          },
          templates
        );
      } else {
        await createTemplate(
          userId,
          {
            name: name.trim(),
            docType: docTypeTab,
            instructions: instructions.trim(),
            fields,
            activateImmediately: activateOnSave,
          },
          templates
        );
      }
      setIsEditorOpen(false);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save template.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(tpl: ExtractionTemplate) {
    setActionError('');
    try {
      await toggleTemplateActive(userId, tpl.id, !tpl.isActive, templates);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to toggle template.'
      );
    }
  }

  async function handleDeleteTemplate(tpl: ExtractionTemplate) {
    setActionError('');
    try {
      await removeTemplate(userId, tpl.id);
      if (editingTemplateId === tpl.id) {
        setIsEditorOpen(false);
      }
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete template.'
      );
    }
  }

  async function handleDeleteQuickAdd(qaId: string) {
    if (qaId.startsWith('default_')) return;
    setActionError('');
    try {
      await removeQuickAdd(userId, qaId);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to remove field button.'
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Templates
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Only one template can be toggled on at a time.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {activeTabTemplate && (
            <button
              type="button"
              onClick={onGoToScanner}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-50 border border-blue-200 text-blue-700 text-sm font-semibold rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              <ScanLine className="w-4 h-4" />
              <span>Scan with {activeTabTemplate.name}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openNewTemplate}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New {typeLabel} Template</span>
          </button>
        </div>
      </div>

      {/* Invoice Tab vs Receipt Tab */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => handleTabSwitch('invoice')}
          className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            isInvoiceTab
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Invoice</span>
        </button>
        <button
          type="button"
          onClick={() => handleTabSwitch('receipt')}
          className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
            !isInvoiceTab
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Receipt</span>
        </button>
      </div>

      {actionError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="text-red-500 hover:text-red-800"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Simple Template Builder / Editor */}
      {isEditorOpen && (
        <form
          onSubmit={handleSaveTemplate}
          className="bg-white border border-blue-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {editingTemplateId
                ? `Edit ${typeLabel} Template`
                : `New ${typeLabel} Template`}
            </h2>
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              aria-label="Close template editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Template Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                placeholder={isInvoiceTab ? 'e.g., Template 1' : 'e.g., Retail Receipts'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                What should this template extract? (Optional notes)
              </label>
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                maxLength={2000}
                placeholder="e.g., Extract all totals, discounts, fees, and tax"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Circle-bordered clickable field list with left + button */}
          <div className="flex flex-wrap items-center gap-2">
            {visibleQuickAdds.map((qa) => {
              const alreadyIn = fields.some(
                (f) => f.label.toLowerCase() === qa.label.toLowerCase()
              );
              const isFallback = 'isFallback' in qa && qa.isFallback;

              return (
                <div
                  key={qa.id}
                  className={`inline-flex items-center rounded-full border text-xs font-semibold transition-colors ${
                    alreadyIn
                      ? 'bg-blue-50 border-blue-500 text-blue-700'
                      : 'bg-white border-slate-300 text-slate-800 hover:border-blue-600 hover:bg-blue-50'
                  }`}
                >
                  <button
                    type="button"
                    disabled={alreadyIn}
                    onClick={() => addFieldToTemplate(qa.label, true)}
                    className={`inline-flex items-center gap-1.5 py-1.5 pl-3 ${
                      isFallback ? 'pr-3.5' : 'pr-2'
                    } disabled:cursor-default`}
                  >
                    {alreadyIn ? (
                      <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    ) : (
                      <Plus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    )}
                    <span>{qa.label}</span>
                  </button>
                  {!isFallback && (
                    <button
                      type="button"
                      onClick={() => handleDeleteQuickAdd(qa.id)}
                      title={`Remove ${qa.label}`}
                      aria-label={`Remove ${qa.label}`}
                      className="pr-2.5 pl-0.5 py-1.5 text-slate-400 hover:text-red-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Custom Field Input + Selected Fields List */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={customFieldLabel}
                onChange={(e) => setCustomFieldLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomField();
                  }
                }}
                maxLength={80}
                placeholder="Write a custom field (e.g. PO Number, Tip Amount)"
                className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleAddCustomField}
                disabled={!customFieldLabel.trim()}
                className="px-4 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Add Field
              </button>
            </div>

            {fields.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                No fields added yet. Click any button above or type a custom
                field.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {fields.map((field, idx) => (
                  <div
                    key={field.key + idx}
                    className="flex items-center justify-between gap-2 px-3 py-2 bg-blue-50/60 border border-blue-200 rounded-lg"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-tabular text-xs font-bold text-blue-700">
                        {idx + 1}.
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {field.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveField(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveField(idx, 1)}
                        disabled={idx === fields.length - 1}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFieldAt(idx)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label={`Remove ${field.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Toggle Switch + Save */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={activateOnSave}
                onClick={() => setActivateOnSave((v) => !v)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                  activateOnSave ? 'bg-blue-600' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    activateOnSave ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
              <span className="text-sm font-medium text-slate-700">
                {activateOnSave ? 'Template ON (active for scanning)' : 'Template OFF'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : editingTemplateId
                  ? 'Save Changes'
                  : 'Save Template'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Template Cards for Current Tab Only */}
      {visibleTemplates.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
            {isInvoiceTab ? (
              <FileText className="w-6 h-6" />
            ) : (
              <Receipt className="w-6 h-6" />
            )}
          </div>
          <h3 className="font-display text-base font-bold text-slate-900">
            No {typeLabel.toLowerCase()} templates yet
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Create your first {typeLabel.toLowerCase()} template and pick the
            fields you want to extract.
          </p>
          <button
            type="button"
            onClick={openNewTemplate}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New {typeLabel} Template</span>
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {visibleTemplates.map((tpl) => (
            <div
              key={tpl.id}
              className={`bg-white rounded-xl p-5 border transition-colors flex flex-col justify-between gap-4 ${
                tpl.isActive
                  ? 'border-blue-600 ring-1 ring-blue-600/20'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                      {tpl.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {tpl.fields.length} field{tpl.fields.length === 1 ? '' : 's'}
                      {tpl.isActive && (
                        <span className="ml-2 font-semibold text-blue-700">
                          · Active
                        </span>
                      )}
                    </p>
                  </div>

                  {/* Toggle ON/OFF */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tpl.isActive}
                    onClick={() => handleToggle(tpl)}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                      tpl.isActive ? 'bg-blue-600' : 'bg-slate-200'
                    }`}
                    title={tpl.isActive ? 'Turn OFF' : 'Turn ON'}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        tpl.isActive ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {tpl.instructions && (
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {tpl.instructions}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {tpl.fields.map((f) => (
                    <span
                      key={f.key}
                      className="text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md"
                    >
                      {f.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-md"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>

                {tpl.isActive && (
                  <button
                    type="button"
                    onClick={onGoToScanner}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-md"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    <span>Scan Files</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
