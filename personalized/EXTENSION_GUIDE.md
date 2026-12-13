# Developer & Agent Extension Guide

Use this quick map when adapting the app to a user's preferred spreadsheet (**Microsoft Excel** vs. **Google Sheets**), **CRM**, or custom features:

- **`server.ts`**
  - Hosts `POST /api/ocr/extract` (protected by Firebase ID token verification + per-user rate limiter).
  - Runs `gemini-4-hydrogen` with `ThinkingLevel.LOW` and structured `responseSchema`.
  - Add any server-side CRM or accounting API proxy routes (e.g., `/api/crm/sync`, HubSpot/Salesforce/QuickBooks/Microsoft Graph token exchange) here so private API secrets stay in `process.env`.
- **Replacing Google Sheets with Microsoft Excel (`src/services/googleSheetsService.ts` & `src/components/GoogleSheetsModal.tsx`)**
  - If the user uses **Microsoft Excel** instead of Google Sheets:
    - For cloud Excel sync: replace `googleSheetsService.ts` calls with Microsoft Graph Excel REST API (`/me/drive/items/{id}/workbook/worksheets/...`) using Microsoft Entra OAuth.
    - For local Excel files: add `.xlsx` multi-tab workbook export (`Invoice - <Template>` and `Receipt - <Template>` sheets) right alongside CSV export in `SpreadsheetView.tsx`.
    - Update `ScannerView.tsx`, `DashboardView.tsx`, `SpreadsheetView.tsx`, `DocumentInspectorModal.tsx`, and `App.tsx` labels/modals accordingly so Excel users don't see Google Sheets prompts.
- **`src/components/ScannerView.tsx`**
  - Sequential multi-file OCR pipeline (`handleStartSequentialScan`). Hook additional post-scan sync steps (like CRM contact/invoice push or Excel row append) right alongside `syncSingleDocumentToGoogleSheet`.
- **`src/components/TemplatesView.tsx` & `src/types.ts`**
  - Controls `DEFAULT_QUICK_ADDS` and template field building. Add industry-specific quick fields or default templates here.
- **`firestore.rules` & `firebase-blueprint.json`**
  - Any new persisted fields or integration subcollections under `/users/{userId}/integrations/{integrationId}` must be validated here and redeployed.
