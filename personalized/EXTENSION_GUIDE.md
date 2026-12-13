# Developer & Agent Extension Guide

Use this quick map when adapting the app to a user's preferred **database** (**Firebase, Convex, Supabase, PostgreSQL, etc.**), **OCR model** (**Gemini 4 Hydrogen, Gemini 3.5 Flash, etc.**), **spreadsheet** (**Microsoft Excel** vs. **Google Sheets**), **CRM**, or custom features:

- **`server.ts` (OCR Model & API Routes)**
  - Hosts `POST /api/ocr/extract` (protected by user token verification + per-user rate limiter).
  - Reads `process.env.GEMINI_OCR_MODEL` (defaults to `gemini-4-hydrogen` with `ThinkingLevel.LOW`). You can switch this to `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-4-neon`, or add a model selector in the UI and pass/validate an allowlisted model on the server.
  - Add any server-side CRM or accounting API proxy routes (e.g., `/api/crm/sync`, HubSpot/Salesforce/QuickBooks/Microsoft Graph token exchange) here so private API secrets stay in `process.env`.
- **Swapping the Database (`src/firebase.ts`, `src/services/firestoreService.ts`, `src/components/AuthGate.tsx`, `server.ts`)**
  - **Firebase is optional.** All persistence goes through `src/services/firestoreService.ts` (`templates`, `quickAdds`, `scannedDocuments`, `documentContents`, and `integrations`), and auth verification on the backend lives in `verifyFirebaseIdToken` inside `server.ts`.
  - To switch to **Convex**: replace `firestoreService.ts` with Convex `useQuery` / `useMutation` hooks (`convex/schema.ts`, `convex/documents.ts`, etc.), swap `AuthGate.tsx` to Convex Auth / Clerk, and verify the JWT in `server.ts`.
  - To switch to **Supabase / PostgreSQL**: create tables matching `src/types.ts` (`ExtractionTemplate`, `QuickAddOption`, `ScannedDocument`, `DocumentContent`, `GoogleSheetsConfig`), enforce Postgres RLS (`auth.uid() = user_id`), swap `firestoreService.ts` to Supabase queries, and verify the Supabase JWT in `server.ts`.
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
  - Only needed if keeping Firebase. Any new persisted fields or integration subcollections under `/users/{userId}/integrations/{integrationId}` should be validated here and redeployed.
