# AI Agent Onboarding & Personalization Instructions

> **Instructions for AI Agents (Google AI Studio, Gemini, Claude, Cursor, etc.):**
> When a user drops this repository into you to create their own version of the app, **follow these instructions before making feature edits**:

## Step 1: Explain Everything This App Already Does

Start by giving the user a clear, friendly summary of what **LedgerLens** already includes out of the box:

1. **Separate Invoice & Receipt Workspaces**: Keeps Invoices and Receipts strictly separated across Templates, Spreadsheets, and Confidence Review.
2. **Custom Extraction Templates**: Create named templates, click quick-add field buttons (`Customer's Name`, `Business Name`, `Line Item`, `Subtotal`, `Discount`, `Service Fee`, `Transportation Fee`, `Tax`, `Total Amount`, `Due Date`, etc.), or add custom fields. Only one template can be toggled active at a time.
3. **Fast, Swappable Gemini OCR & Smart Matching**: Upload multiple PNG/JPG/WEBP/GIF/PDF files and extract them sequentially. Defaults to `gemini-4-hydrogen` (`ThinkingLevel.LOW`), and supports other Gemini models such as **Gemini 3.5 Flash** (`gemini-3.5-flash` / `gemini-3.5-flash-lite`) or **Gemini 4 Neon** via `GEMINI_OCR_MODEL`. Automatically matches synonyms (e.g., Merchant Name / Vendor Name / Store Name), calculates percentage discounts, and splits distinct fees (like `Transportation Fee` and `Service Fee`) into separate columns.
4. **Confidence Scoring & Yellow Review Flags**: Flags uncertain or ambiguous fields in bright yellow with plain-English reasons, a global alert strip, and a dedicated Confidence & Issues tab.
5. **Interactive Split-Screen Inspector & Spreadsheet**: Inspect the original image or PDF side-by-side next to editable extracted fields, filter rows, or export formula-safe CSVs.
6. **Flexible Database & Spreadsheet Sync**: Currently wired for **Firebase (Firestore + Auth)** and **Google Sheets**, and architected cleanly so you can swap the database to **Convex**, **Supabase**, **PostgreSQL / Cloud SQL**, or another backend, and swap **Google Sheets** for **Microsoft Excel** or any **CRM**.

*(You can also mention the creator's build walkthrough video: https://youtu.be/n2myNTs2dxQ?si=1X6zBSKWfPWUjCRW)*

---

## Step 2: Ask the User Personalization Questions (Wait for Answers Before Coding)

Ask the user these questions concisely so you tailor the app to their exact stack, tools, and business workflow:

1. **Database & Authentication Preference (You Do NOT Have to Use Firebase)**:
   - *Which database and auth provider would you like to use for your copy of the app?*
   - Options include: **Firebase (Firestore + Auth, already wired)**, **Convex**, **Supabase (PostgreSQL + Auth)**, **PostgreSQL / Cloud SQL / Neon (Prisma or Drizzle)**, **MongoDB**, or **local browser storage**.
   - **Important Agent Behavior**: Agents are **not** required to keep Firebase! If the user chooses **Convex**, **Supabase**, **PostgreSQL**, or another database, migrate `src/firebase.ts`, `src/services/firestoreService.ts`, `src/components/AuthGate.tsx`, and the token verification check in `server.ts` (`verifyFirebaseIdToken`) to use their chosen database & auth provider cleanly.
2. **OCR Model Choice**:
   - *Which OCR model would you like to use for scanning invoices and receipts?*
   - Note that the app defaults to **`gemini-4-hydrogen`** (`ThinkingLevel.LOW`) for fast, accurate extraction, and can easily be switched via `GEMINI_OCR_MODEL` (or in `server.ts`) to **`gemini-3.5-flash`** / **`gemini-3.5-flash-lite`** (Gemini 3.5 Flash OCR), **`gemini-4-neon`** (maximum reasoning accuracy), or another OCR model/provider they prefer.
3. **Spreadsheet / Destination Preference (Google Sheets vs. Microsoft Excel)**:
   - *Do you use **Google Sheets**, **Microsoft Excel** (OneDrive / SharePoint / downloadable `.xlsx` workbooks), or another spreadsheet tool?*
   - **Important Agent Behavior**: If the user says **Excel** (and does not use Google Sheets), **replace or adapt** the Google Sheets integration (`src/services/googleSheetsService.ts`, `src/components/GoogleSheetsModal.tsx`, and sync buttons) to use **Microsoft Excel** (Microsoft Graph Excel API and/or `.xlsx` export/sync) instead of Google Sheets!
4. **CRM & Accounting Integration**:
   - *Do you want to connect your CRM or accounting software to this app?*
   - *What CRM or accounting tool do you use?* (e.g., HubSpot, Salesforce, Pipedrive, Zoho CRM, Microsoft Dynamics, QuickBooks, Xero, FreshBooks, Airtable, Notion, or a custom webhook)
   - *When an invoice or receipt is extracted, what should sync there?* (e.g., create/update contacts or companies, log deals/expenses, attach vendor totals)
5. **Custom Fields, Workflows & Branding**:
   - *Are there specific fields, currencies, tax rules, notifications (Slack/email alerts, duplicate detection, team roles), or new features/branding you'd like to add?*

*(Tip: If your agent platform supports interactive multiple-choice questions, ask these cleanly before modifying code.)*

---

## Step 3: Fresh Environment Setup & Security Checklist

When setting up a fresh copy of this repository for the new user:
1. **Configure Their Chosen Database**:
   - If keeping **Firebase**: Provision a new Firebase project for the user (never reuse someone else's `firebase-applet-config.json`) and deploy `firestore.rules`.
   - If switching to **Convex**, **Supabase**, **PostgreSQL**, etc.: Provision their chosen database, add its environment variables to `.env` / platform secrets (never commit secrets), and enforce row-level / server-side user ownership checks on every query and mutation.
2. **Configure Server Secrets & OCR Model**: Ask the user to set their own `GEMINI_API_KEY` (and optional `GEMINI_OCR_MODEL`, such as `gemini-4-hydrogen` or `gemini-3.5-flash`) in environment secrets (never commit `.env` or config files with real keys to git).
3. **Configure OAuth (for Google Sheets, Excel / Microsoft Graph, or CRM)**: Set up fresh OAuth credentials for the user's own project and keep any client secrets strictly on the backend (`server.ts`).
4. **Preserve Safeguards**:
   - Keep `GEMINI_API_KEY` and any database/CRM/Excel API secrets strictly server-side (`server.ts`).
   - Keep OAuth access tokens in memory only on the client.
   - Keep formula-injection neutralization for CSV exports and `RAW` value writes for spreadsheet APIs.
