import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_QUICK_ADDS,
  DocType,
  ExtractionTemplate,
  FieldConfidenceMeta,
  GoogleSheetsConfig,
  QuickAddField,
  ScannedDocument,
  TemplateField,
} from '../types';
import { generateSafeId, splitIntoChunks } from '../utils/fileHelpers';

export async function ensureUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email || 'User').slice(0, 120);
    const email = (user.email || 'user@example.com').slice(0, 200);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

function toMillis(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export async function seedDefaultQuickAddsIfEmpty(userId: string): Promise<void> {
  const path = `users/${userId}/quickAds`;
  const v3FlagKey = `ll_qa_v3_${userId}`;
  try {
    const existingSnap = await getDocs(
      query(collection(db, path), where('userId', '==', userId))
    );
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const item of DEFAULT_QUICK_ADDS) {
        const id = generateSafeId('qa');
        const ref = doc(db, path, id);
        batch.set(ref, {
          id,
          userId,
          label: item.label.slice(0, 80),
          description: item.description.slice(0, 300),
          category: item.category,
          isDefault: true,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      try {
        localStorage.setItem(v3FlagKey, '1');
      } catch {
        // ignore storage restrictions
      }
      return;
    }

    let alreadyMigrated = false;
    try {
      alreadyMigrated = localStorage.getItem(v3FlagKey) === '1';
    } catch {
      alreadyMigrated = false;
    }

    if (!alreadyMigrated) {
      const existingLabels = new Set(
        existingSnap.docs.map((d) => String(d.data().label || '').toLowerCase())
      );
      const missingCore = DEFAULT_QUICK_ADDS.filter(
        (item) => !existingLabels.has(item.label.toLowerCase())
      );
      if (missingCore.length > 0) {
        const batch = writeBatch(db);
        for (const item of missingCore) {
          const id = generateSafeId('qa');
          batch.set(doc(db, path, id), {
            id,
            userId,
            label: item.label.slice(0, 80),
            description: '',
            category: item.category,
            isDefault: true,
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      try {
        localStorage.setItem(v3FlagKey, '1');
      } catch {
        // ignore
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeTemplates(
  userId: string,
  onData: (templates: ExtractionTemplate[]) => void
): Unsubscribe {
  const path = `users/${userId}/templates`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ExtractionTemplate)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeQuickAdds(
  userId: string,
  onData: (quickAdds: QuickAddField[]) => void
): Unsubscribe {
  const path = `users/${userId}/quickAds`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as QuickAddField)
        .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeDocuments(
  userId: string,
  onData: (docs: ScannedDocument[]) => void
): Unsubscribe {
  const path = `users/${userId}/documents`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ScannedDocument)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function createTemplate(
  userId: string,
  input: {
    name: string;
    docType: DocType;
    instructions: string;
    fields: TemplateField[];
    activateImmediately?: boolean;
  },
  existingTemplates: ExtractionTemplate[]
): Promise<string> {
  const path = `users/${userId}/templates`;
  const id = generateSafeId('tpl');
  const sanitizedFields = input.fields.slice(0, 30).map((f) => ({
    key: f.key.slice(0, 80),
    label: f.label.trim().slice(0, 80),
    description: f.description.trim().slice(0, 300),
    isCustom: Boolean(f.isCustom),
  }));

  try {
    const batch = writeBatch(db);
    if (input.activateImmediately) {
      for (const tpl of existingTemplates) {
        if (tpl.isActive) {
          batch.update(doc(db, path, tpl.id), {
            isActive: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.set(doc(db, path, id), {
      id,
      userId,
      name: input.name.trim().slice(0, 100),
      docType: input.docType,
      instructions: input.instructions.trim().slice(0, 2000),
      isActive: Boolean(input.activateImmediately),
      fields: sanitizedFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${id}`);
  }
}

export async function updateTemplate(
  userId: string,
  templateId: string,
  input: {
    name: string;
    docType: DocType;
    instructions: string;
    fields: TemplateField[];
    isActive: boolean;
  },
  existingTemplates: ExtractionTemplate[]
): Promise<void> {
  const path = `users/${userId}/templates`;
  const sanitizedFields = input.fields.slice(0, 30).map((f) => ({
    key: f.key.slice(0, 80),
    label: f.label.trim().slice(0, 80),
    description: f.description.trim().slice(0, 300),
    isCustom: Boolean(f.isCustom),
  }));

  try {
    const batch = writeBatch(db);
    if (input.isActive) {
      for (const tpl of existingTemplates) {
        if (tpl.id !== templateId && tpl.isActive) {
          batch.update(doc(db, path, tpl.id), {
            isActive: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.update(doc(db, path, templateId), {
      name: input.name.trim().slice(0, 100),
      docType: input.docType,
      instructions: input.instructions.trim().slice(0, 2000),
      fields: sanitizedFields,
      isActive: input.isActive,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${path}/${templateId}`);
  }
}

export async function toggleTemplateActive(
  userId: string,
  targetTemplateId: string,
  nextActive: boolean,
  allTemplates: ExtractionTemplate[]
): Promise<void> {
  const path = `users/${userId}/templates`;
  try {
    const batch = writeBatch(db);
    for (const tpl of allTemplates) {
      if (tpl.id === targetTemplateId) {
        batch.update(doc(db, path, tpl.id), {
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        });
      } else if (nextActive && tpl.isActive) {
        // Strictly enforce: two templates cannot be active at the same time
        batch.update(doc(db, path, tpl.id), {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `${path}/${targetTemplateId}`
    );
  }
}

export async function removeTemplate(
  userId: string,
  templateId: string
): Promise<void> {
  const path = `users/${userId}/templates/${templateId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createQuickAdd(
  userId: string,
  input: {
    label: string;
    description: string;
    category: 'both' | 'invoice' | 'receipt';
  }
): Promise<void> {
  const path = `users/${userId}/quickAds`;
  const id = generateSafeId('qa');
  try {
    await setDoc(doc(db, path, id), {
      id,
      userId,
      label: input.label.trim().slice(0, 80),
      description: input.description.trim().slice(0, 300),
      category: input.category,
      isDefault: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${id}`);
  }
}

export async function removeQuickAdd(
  userId: string,
  quickAddId: string
): Promise<void> {
  const path = `users/${userId}/quickAds/${quickAddId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveScannedDocumentWithFile(
  userId: string,
  input: {
    template: ExtractionTemplate;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    dataUrl: string;
    extractedFields: Array<{
      fieldLabel: string;
      value: string;
      confidence: number;
      uncertain: boolean;
      reason: string;
    }>;
    separateFees?: Array<{
      feeName: string;
      value: string;
      confidence: number;
      uncertain: boolean;
      reason: string;
    }>;
    overallConfidence: number;
    documentLevelWarning: string;
  }
): Promise<ScannedDocument> {
  const docId = generateSafeId('doc');
  const docsPath = `users/${userId}/documents`;
  const docRef = doc(db, docsPath, docId);

  const chunks = splitIntoChunks(input.dataUrl, 700_000).slice(0, 20);
  const baseOrder = input.template.fields.slice(0, 30).map((f) => f.label);
  const separateFees = (input.separateFees || []).filter(
    (f) => f.feeName && f.feeName.trim().length > 0
  );

  // Build fieldOrder, expanding generic "Fee" / "Fees" into individual separate fee columns
  const expandedOrder: string[] = [];
  const usedLabelsLower = new Set<string>();
  let insertedFeesInPlace = false;

  for (const label of baseOrder) {
    const lower = label.trim().toLowerCase();
    if (
      (lower === 'fee' || lower === 'fees') &&
      separateFees.length > 0
    ) {
      insertedFeesInPlace = true;
      for (const fee of separateFees) {
        const cleanName = fee.feeName.trim().slice(0, 80);
        if (!usedLabelsLower.has(cleanName.toLowerCase())) {
          expandedOrder.push(cleanName);
          usedLabelsLower.add(cleanName.toLowerCase());
        }
      }
    } else if (!usedLabelsLower.has(lower)) {
      expandedOrder.push(label);
      usedLabelsLower.add(lower);
    }
  }

  // If template didn't have a generic "Fee" field, still include any detected separate fees
  if (!insertedFeesInPlace && separateFees.length > 0) {
    for (const fee of separateFees) {
      const cleanName = fee.feeName.trim().slice(0, 80);
      if (!usedLabelsLower.has(cleanName.toLowerCase())) {
        expandedOrder.push(cleanName);
        usedLabelsLower.add(cleanName.toLowerCase());
      }
    }
  }

  const fieldOrder = expandedOrder.slice(0, 30);
  const fieldOrderLower = new Set(fieldOrder.map((l) => l.toLowerCase()));

  const extractedValues: Record<string, string> = {};
  const fieldMeta: Record<string, FieldConfidenceMeta> = {};
  let issueCount = 0;
  const issueReasons: string[] = [];

  for (const field of input.extractedFields.slice(0, 30)) {
    if (!fieldOrderLower.has(field.fieldLabel.toLowerCase())) continue;
    extractedValues[field.fieldLabel] = String(field.value ?? '').slice(0, 1000);
    const uncertain = Boolean(field.uncertain) || field.confidence < 80;
    const reason = String(field.reason || '').slice(0, 400);
    fieldMeta[field.fieldLabel] = {
      confidence: Math.max(0, Math.min(100, Math.round(field.confidence))),
      uncertain,
      reason,
    };
    if (uncertain) {
      issueCount += 1;
      if (reason) {
        issueReasons.push(`${field.fieldLabel}: ${reason}`);
      }
    }
  }

  for (const fee of separateFees) {
    const cleanName = fee.feeName.trim().slice(0, 80);
    if (!fieldOrderLower.has(cleanName.toLowerCase())) continue;
    extractedValues[cleanName] = String(fee.value ?? '').slice(0, 1000);
    const uncertain = Boolean(fee.uncertain) || fee.confidence < 80;
    const reason = String(fee.reason || '').slice(0, 400);
    fieldMeta[cleanName] = {
      confidence: Math.max(0, Math.min(100, Math.round(fee.confidence))),
      uncertain,
      reason,
    };
    if (uncertain) {
      issueCount += 1;
      if (reason) {
        issueReasons.push(`${cleanName}: ${reason}`);
      }
    }
  }

  const warning = input.documentLevelWarning.trim();
  const hasIssues = issueCount > 0 || warning.length > 0;
  const issueSummary = (
    warning
      ? `${warning}${issueReasons.length ? ' · ' + issueReasons.join(' · ') : ''}`
      : issueReasons.join(' · ')
  ).slice(0, 1000);

  const record: ScannedDocument = {
    id: docId,
    userId,
    docType: input.template.docType,
    templateId: input.template.id,
    templateName: input.template.name.slice(0, 100),
    fileName: input.fileName.slice(0, 255),
    mimeType: input.mimeType.slice(0, 100),
    fileSizeBytes: input.fileSizeBytes,
    chunkCount: chunks.length,
    fieldOrder,
    extractedValues,
    fieldMeta,
    overallConfidence: Math.max(0, Math.min(100, Math.round(input.overallConfidence))),
    hasIssues,
    issueCount,
    issueSummary,
    status: hasIssues ? 'needs_review' : 'verified',
  };

  try {
    const batch = writeBatch(db);
    batch.set(docRef, {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    chunks.forEach((chunkData, idx) => {
      const chunkId = `chunk_${idx}`;
      const chunkRef = doc(db, `${docsPath}/${docId}/fileChunks`, chunkId);
      batch.set(chunkRef, {
        id: chunkId,
        userId,
        docId,
        chunkIndex: idx,
        data: chunkData,
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${docsPath}/${docId}`);
  }
}

export async function loadOriginalDocumentDataUrl(
  userId: string,
  docId: string
): Promise<string | null> {
  const path = `users/${userId}/documents/${docId}/fileChunks`;
  try {
    const q = query(collection(db, path), where('userId', '==', userId));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const sorted = snap.docs
      .map((d) => d.data())
      .sort((a, b) => Number(a.chunkIndex || 0) - Number(b.chunkIndex || 0));
    const parts = sorted.map((d) => String(d.data || ''));
    return parts.join('');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateScannedDocumentValues(
  userId: string,
  existingDoc: ScannedDocument,
  nextValues: Record<string, string>,
  nextMeta: Record<string, FieldConfidenceMeta>
): Promise<void> {
  const path = `users/${userId}/documents/${existingDoc.id}`;
  let issueCount = 0;
  const issueReasons: string[] = [];

  for (const label of existingDoc.fieldOrder) {
    const meta = nextMeta[label];
    if (meta?.uncertain) {
      issueCount += 1;
      if (meta.reason) {
        issueReasons.push(`${label}: ${meta.reason}`);
      }
    }
  }

  const hasIssues = issueCount > 0;
  const status = hasIssues ? 'needs_review' : 'verified';
  const overallConfidence =
    existingDoc.fieldOrder.length > 0
      ? Math.round(
          existingDoc.fieldOrder.reduce(
            (sum, lbl) => sum + (nextMeta[lbl]?.confidence ?? 100),
            0
          ) / existingDoc.fieldOrder.length
        )
      : 100;

  try {
    await updateDoc(doc(db, path), {
      extractedValues: nextValues,
      fieldMeta: nextMeta,
      overallConfidence,
      hasIssues,
      issueCount,
      issueSummary: issueReasons.join(' · ').slice(0, 1000),
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteScannedDocument(
  userId: string,
  docId: string
): Promise<void> {
  const docPath = `users/${userId}/documents/${docId}`;
  const chunksPath = `${docPath}/fileChunks`;
  try {
    const chunkSnap = await getDocs(
      query(collection(db, chunksPath), where('userId', '==', userId))
    );
    const batch = writeBatch(db);
    chunkSnap.docs.forEach((c) => batch.delete(c.ref));
    batch.delete(doc(db, docPath));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

const GOOGLE_SHEETS_DOC_ID = 'google_sheets';

export function subscribeGoogleSheetsConfig(
  userId: string,
  onData: (config: GoogleSheetsConfig | null) => void
): Unsubscribe {
  const path = `users/${userId}/integrations/${GOOGLE_SHEETS_DOC_ID}`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData(snap.data() as GoogleSheetsConfig);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export async function saveGoogleSheetsConfig(
  userId: string,
  input: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    spreadsheetUrl: string;
    autoSync: boolean;
  }
): Promise<void> {
  const path = `users/${userId}/integrations/${GOOGLE_SHEETS_DOC_ID}`;
  const ref = doc(db, path);
  try {
    const existing = await getDoc(ref);
    const payload = {
      spreadsheetId: input.spreadsheetId.trim().slice(0, 128),
      spreadsheetTitle: (input.spreadsheetTitle || 'LedgerLens Spreadsheet').trim().slice(0, 200),
      spreadsheetUrl: input.spreadsheetUrl.trim().slice(0, 500),
      autoSync: Boolean(input.autoSync),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        id: GOOGLE_SHEETS_DOC_ID,
        userId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateGoogleSheetsAutoSync(
  userId: string,
  autoSync: boolean
): Promise<void> {
  const path = `users/${userId}/integrations/${GOOGLE_SHEETS_DOC_ID}`;
  try {
    await updateDoc(doc(db, path), {
      autoSync: Boolean(autoSync),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGoogleSheetsConfig(userId: string): Promise<void> {
  const path = `users/${userId}/integrations/${GOOGLE_SHEETS_DOC_ID}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
