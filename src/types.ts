export type DocType = 'invoice' | 'receipt';

export type AppTab =
  | 'dashboard'
  | 'templates'
  | 'scanner'
  | 'spreadsheet'
  | 'issues';

export interface TemplateField {
  key: string;
  label: string;
  description: string;
  isCustom: boolean;
}

export interface ExtractionTemplate {
  id: string;
  userId: string;
  name: string;
  docType: DocType;
  instructions: string;
  isActive: boolean;
  fields: TemplateField[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuickAddField {
  id: string;
  userId: string;
  label: string;
  description: string;
  category: 'both' | 'invoice' | 'receipt';
  isDefault: boolean;
  createdAt?: unknown;
}

export interface FieldConfidenceMeta {
  confidence: number;
  uncertain: boolean;
  reason: string;
}

export interface ScannedDocument {
  id: string;
  userId: string;
  docType: DocType;
  templateId: string;
  templateName: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  chunkCount: number;
  fieldOrder: string[];
  extractedValues: Record<string, string>;
  fieldMeta: Record<string, FieldConfidenceMeta>;
  overallConfidence: number;
  hasIssues: boolean;
  issueCount: number;
  issueSummary: string;
  status: 'needs_review' | 'verified';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GoogleSheetsConfig {
  id: string;
  userId: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  autoSync: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScanQueueItem {
  localId: string;
  file: File;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  previewDataUrl: string;
  status: 'queued' | 'scanning' | 'cooldown' | 'done' | 'error';
  errorMessage?: string;
  scannedDocId?: string;
  issueCount?: number;
  sheetsSynced?: boolean;
  sheetsError?: string;
}

export const DEFAULT_QUICK_ADDS: Array<{
  label: string;
  description: string;
  category: 'both' | 'invoice' | 'receipt';
}> = [
  { label: "Customer's Name", description: '', category: 'invoice' },
  { label: 'Business Name', description: '', category: 'both' },
  { label: 'Phone Number', description: '', category: 'both' },
  { label: 'Address', description: '', category: 'both' },
  { label: 'Line Item', description: '', category: 'both' },
  { label: 'Subtotal', description: '', category: 'both' },
  { label: 'Discount', description: '', category: 'both' },
  { label: 'Service Fee', description: '', category: 'both' },
  { label: 'Transportation Fee', description: '', category: 'both' },
  { label: 'Tax', description: '', category: 'both' },
  { label: 'Total Amount', description: '', category: 'both' },
  { label: 'Due Date', description: '', category: 'invoice' },
  { label: 'Date', description: '', category: 'both' },
  { label: 'Invoice Number', description: '', category: 'invoice' },
  { label: 'Receipt Number', description: '', category: 'receipt' },
  { label: 'Payment Method', description: '', category: 'receipt' },
];
