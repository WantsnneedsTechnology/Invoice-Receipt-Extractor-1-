# AI Agent Onboarding & Personalization Instructions

> **Instructions for AI Agents (Google AI Studio, Gemini, Claude, Cursor, etc.):**
> When a user drops this repository into you to create their own version of the app, **follow these instructions before making feature edits**:

## Step 1: Explain Everything This App Already Does

Start by giving the user a clear, friendly summary of what **LedgerLens** already includes out of the box:

1. **Separate Invoice & Receipt Workspaces**: Keeps Invoices and Receipts strictly separated across Templates, Spreadsheets, and Confidence Review.
2. **Custom Extraction Templates**: Create named templates, click quick-add field buttons (`Customer's Name`, `Business Name`, `Line Item`, `Subtotal`, `Discount`, `Service Fee`, `Transportation Fee`, `Tax`, `Total Amount`, `Due Date`, etc.), or add custom fields. Only one template can be toggled active at a time.
3. **Fast Gemini OCR & Smart Matching**: Upload multiple PNG/JPG/WEBP/GIF/PDF files and extract them sequentially. Automatically matches synonyms (e.g., Merchant Name / Vendor Name / Store Name), calculates percentage discounts, and splits distinct fees (like `Transportation Fee` and `Service Fee`) into separate columns.
4. **Confidence Scoring & Yellow Review Flags**: Flags uncertain or ambiguous fields in bright yellow with plain-English reasons, a global alert strip, and a dedicated Confidence & Issues tab.
5. **Interactive Split-Screen Inspector & Spreadsheet**: Inspect the original image or PDF side-by-side next to editable extracted fields, filter rows, or export formula-safe CSVs.
6. **Built-in Google Sheets Sync**: Currently pre-wired for Google Sheets (creating/linking a workbook and syncing each invoice or receipt into separate template tabs), and designed so you can swap or add **Microsoft Excel** or any **CRM**.

*(You can also mention the creator's build walkthrough video: https://youtu.be/n2myNTs2dxQ?si=1X6zBSKWfPWUjCRW)*

---

## Step 2: Ask the User Personalization Questions (Wait for Answers Before Coding)

Ask the user these questions concisely so you tailor the app to their exact tools and business workflow:

1. **Spreadsheet / Destination Preference (Google Sheets vs. Microsoft Excel)**:
   - *Do you use **Google Sheets**, **Microsoft Excel** (OneDrive / SharePoint / downloadable `.xlsx` workbooks), or another spreadsheet tool?*
   - **Important Agent Behavior**: If the user says **Excel** (and does not use Google Sheets), **replace or adapt** the Google Sheets integration (`src/services/googleSheetsService.ts`, `src/components/GoogleSheetsModal.tsx`, and sync buttons) to use **Microsoft Excel** (Microsoft Graph Excel API and/or `.xlsx` export/sync) instead of Google Sheets!
2. **CRM & Accounting Integration**:
   - *Do you want to connect your CRM or accounting software to this app?*
   - *What CRM or accounting tool do you use?* (e.g., HubSpot, Salesforce, Pipedrive, Zoho CRM, Microsoft Dynamics, QuickBooks, Xero, FreshBooks, Airtable, Notion, or a custom webhook)
   - *When an invoice or receipt is extracted, what should sync there?* (e.g., create/update contacts or companies, log deals/expenses, attach vendor totals)
3. **Custom Fields & Industry Rules**:
   - *Do you process invoices, receipts, or both—and are there specific fields, currencies, or tax rules your business needs pre-loaded?*
4. **Workflow & Notifications**:
   - *Do you want Slack/Email notifications for low-confidence scans, duplicate invoice detection, approval stages, or team roles?*
5. **Branding & New Features**:
   - *Would you like to rename/rebrand the app, adjust its visual style, or add any new features?*

*(Tip: If your agent platform supports interactive multiple-choice questions, ask these cleanly before modifying code.)*

---

## Step 3: Fresh Environment Setup & Security Checklist

When setting up a fresh copy of this repository for the new user:
1. **Provision Their Own Firebase Project**: Do not reuse someone else's `firebase-applet-config.json`. Provision a new Firebase project (Firestore + Google Auth) for the user and deploy `firestore.rules`.
2. **Configure Server Secrets**: Ask the user to set their own `GEMINI_API_KEY` in environment secrets (never commit `.env` or `firebase-applet-config.json` to git).
3. **Configure OAuth (for Google Sheets, Excel / Microsoft Graph, or CRM)**: Set up fresh OAuth credentials for the user's own project and keep any client secrets strictly on the backend (`server.ts`).
4. **Preserve Safeguards**:
   - Keep `GEMINI_API_KEY` and any CRM/Excel API secrets strictly server-side (`server.ts`).
   - Keep OAuth access tokens in memory only on the client.
   - Keep formula-injection neutralization for CSV exports and `RAW` value writes for spreadsheet APIs.
