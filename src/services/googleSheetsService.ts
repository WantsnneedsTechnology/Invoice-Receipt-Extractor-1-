import { clearSheetsAccessToken } from '../firebase';
import { DocType, ScannedDocument } from '../types';
import { formatTimestamp } from '../utils/fileHelpers';

const SHEETS_BASE_URL = 'https://sheets.googleapis.com/v4/spreadsheets';

export class SheetsApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.isAuthError = status === 401 || status === 403;
  }
}

export interface SpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheets: Array<{ sheetId: number; title: string }>;
}

const FIXED_LEFT_HEADERS = [
  'File Name',
  'Status',
  'Confidence %',
  'Extracted At',
  'LedgerLens ID',
];

function quoteSheetName(tabName: string): string {
  const escaped = tabName.replace(/'/g, "''");
  return `'${escaped}'`;
}

function encodeRange(tabName: string, range: string): string {
  return encodeURIComponent(`${quoteSheetName(tabName)}!${range}`);
}

export function getTemplateTabName(
  docType: DocType,
  templateName: string
): string {
  const prefix = docType === 'invoice' ? 'Invoice' : 'Receipt';
  const cleaned = templateName
    .replace(/[\[\]*?/\\:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = `${prefix} - ${cleaned || 'Template'}`;
  return base.slice(0, 95);
}

export function extractSpreadsheetIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{10,128}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!res.ok) {
    const errObj = json.error as { message?: string } | undefined;
    const message =
      errObj?.message || `Google Sheets API error (${res.status})`;
    if (res.status === 401) {
      clearSheetsAccessToken();
    }
    throw new SheetsApiError(message, res.status);
  }

  return json as T;
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetInfo> {
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetTitle: data.properties?.title || 'Google Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets || []).map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || ''),
    })),
  };
}

export async function createLedgerLensSpreadsheet(
  accessToken: string,
  title = 'LedgerLens - Invoices & Receipts'
): Promise<SpreadsheetInfo> {
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(SHEETS_BASE_URL, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: title.trim() || 'LedgerLens - Invoices & Receipts',
      },
      sheets: [
        {
          properties: {
            title: 'Overview',
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const info: SpreadsheetInfo = {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: (created.sheets || []).map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || ''),
    })),
  };

  // Populate clean Overview guide row
  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(info.spreadsheetId)}/values/${encodeRange('Overview', 'A1')}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [
          ['LedgerLens Workbook', 'Organization Rule'],
          [
            'Invoices & Receipts Separated',
            'Each template syncs to its own dedicated tab: "Invoice - <Template>" or "Receipt - <Template>".',
          ],
        ],
      }),
    }
  );

  return info;
}

async function ensureSheetTab(
  accessToken: string,
  spreadsheetId: string,
  tabName: string
): Promise<number> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existing = meta.sheets.find(
    (s) => s.title.toLowerCase() === tabName.toLowerCase()
  );
  if (existing) {
    return existing.sheetId;
  }

  const batchRes = await sheetsFetch<{
    replies?: Array<{ addSheet?: { properties?: { sheetId?: number } } }>;
  }>(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: tabName,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    }
  );

  const newSheetId = Number(
    batchRes.replies?.[0]?.addSheet?.properties?.sheetId ?? 0
  );

  await formatHeaderRow(accessToken, spreadsheetId, newSheetId);
  return newSheetId;
}

async function formatHeaderRow(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number
): Promise<void> {
  try {
    await sheetsFetch(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId,
                  startRowIndex: 0,
                  endRowIndex: 1,
                },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.93, green: 0.96, blue: 1.0 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 0.08, green: 0.16, blue: 0.34 },
                    },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            },
            {
              updateSheetProperties: {
                properties: {
                  sheetId,
                  gridProperties: { frozenRowCount: 1 },
                },
                fields: 'gridProperties.frozenRowCount',
              },
            },
          ],
        }),
      }
    );
  } catch {
    // Non-fatal formatting failure
  }
}

function buildRowValues(doc: ScannedDocument, dataColumns: string[]): string[] {
  const statusText = doc.hasIssues ? 'Needs Review' : 'Verified';
  return [
    doc.fileName,
    statusText,
    `${doc.overallConfidence}%`,
    formatTimestamp(doc.createdAt),
    doc.id,
    ...dataColumns.map((col) => doc.extractedValues[col] ?? ''),
  ];
}

export async function syncSingleDocumentToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  doc: ScannedDocument,
  templateColumns?: string[]
): Promise<{ tabName: string; action: 'appended' | 'updated' }> {
  const tabName = getTemplateTabName(doc.docType, doc.templateName);
  const sheetId = await ensureSheetTab(accessToken, spreadsheetId, tabName);

  // Read existing header row (Row 1) and ID column (Col E)
  const [headerRes, idsRes] = await Promise.all([
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, '1:1')}`,
      accessToken
    ),
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, 'E2:E')}`,
      accessToken
    ),
  ]);

  const existingRow1 = headerRes.values?.[0] || [];
  let dataColumns: string[] = [];

  if (existingRow1.length === 0) {
    const seedCols = templateColumns?.length ? [...templateColumns] : [];
    for (const col of doc.fieldOrder) {
      if (!seedCols.some((c) => c.toLowerCase() === col.toLowerCase())) {
        seedCols.push(col);
      }
    }
    dataColumns = seedCols;

    const fullHeaders = [...FIXED_LEFT_HEADERS, ...dataColumns];
    await sheetsFetch(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, 'A1')}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [fullHeaders] }),
      }
    );
    await formatHeaderRow(accessToken, spreadsheetId, sheetId);
  } else {
    // Check if existing headers use our fixed left layout
    const usesFixedLayout =
      existingRow1[4] === 'LedgerLens ID' && existingRow1[0] === 'File Name';
    dataColumns = usesFixedLayout
      ? existingRow1.slice(FIXED_LEFT_HEADERS.length)
      : [...doc.fieldOrder];

    let headersChanged = !usesFixedLayout;
    for (const col of doc.fieldOrder) {
      if (!dataColumns.some((c) => c.toLowerCase() === col.toLowerCase())) {
        dataColumns.push(col);
        headersChanged = true;
      }
    }

    if (headersChanged) {
      const fullHeaders = [...FIXED_LEFT_HEADERS, ...dataColumns];
      await sheetsFetch(
        `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, 'A1')}?valueInputOption=RAW`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({ values: [fullHeaders] }),
        }
      );
      await formatHeaderRow(accessToken, spreadsheetId, sheetId);
    }
  }

  const rowValues = buildRowValues(doc, dataColumns);
  const existingIds = (idsRes.values || []).map((r) => String(r[0] || ''));
  const existingIdx = existingIds.findIndex((id) => id === doc.id);

  if (existingIdx !== -1) {
    const targetRowNum = existingIdx + 2;
    await sheetsFetch(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, `A${targetRowNum}`)}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [rowValues] }),
      }
    );
    return { tabName, action: 'updated' };
  }

  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, 'A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  return { tabName, action: 'appended' };
}

export async function syncTemplateSheetToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  docType: DocType,
  templateName: string,
  columns: string[],
  docs: ScannedDocument[]
): Promise<{ tabName: string; rowCount: number }> {
  const tabName = getTemplateTabName(docType, templateName);
  const sheetId = await ensureSheetTab(accessToken, spreadsheetId, tabName);

  const mergedColumns = [...columns];
  for (const d of docs) {
    for (const col of d.fieldOrder) {
      if (!mergedColumns.some((c) => c.toLowerCase() === col.toLowerCase())) {
        mergedColumns.push(col);
      }
    }
  }

  const fullHeaders = [...FIXED_LEFT_HEADERS, ...mergedColumns];
  const allRows = [
    fullHeaders,
    ...docs.map((d) => buildRowValues(d, mergedColumns)),
  ];

  // Clear old tab values so deleted/reordered rows stay completely clean
  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, 'A:ZZ')}:clear`,
    accessToken,
    { method: 'POST', body: JSON.stringify({}) }
  );

  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values/${encodeRange(tabName, 'A1')}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: allRows }),
    }
  );

  await formatHeaderRow(accessToken, spreadsheetId, sheetId);

  return { tabName, rowCount: docs.length };
}
