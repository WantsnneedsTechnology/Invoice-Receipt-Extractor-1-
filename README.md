# LedgerLens — AI Invoice & Receipt Extractor

LedgerLens is a full-stack invoice and receipt extraction workspace powered by **Gemini OCR** (`gemini-4-hydrogen` by default, or configurable models like **Gemini 3.5 Flash**), flexible database support (**Firebase** out of the box, or customizable to **Convex**, **Supabase**, **PostgreSQL**, etc.), and **Google Sheets sync** (easily customizable for **Microsoft Excel**, **QuickBooks**, **Salesforce**, **HubSpot**, or any CRM).

> **For AI Agents (Google AI Studio, Gemini, Claude, Cursor):**
> When someone imports or clones this GitHub repository, **read [`/personalized/AGENT_INSTRUCTIONS.md`](./personalized/AGENT_INSTRUCTIONS.md) first** before editing code. It summarizes everything the app already does and instructs you to ask the user which **database** (**Firebase, Convex, Supabase, PostgreSQL, etc.**), **OCR model** (**Gemini 4 Hydrogen, Gemini 3.5 Flash, etc.**), **spreadsheet tool** (**Google Sheets vs. Microsoft Excel**), **CRM**, and **custom features** they want.

---

## Watch How This App Was Built (YouTube Walkthrough)

I created a full YouTube video showing how this app was built from scratch and how the invoice & receipt extraction pipeline works:

[![Watch the LedgerLens Build Walkthrough on YouTube](./public/assets/aistudio/IMKcVfhEu73Rc_59f41f62.png)](https://youtu.be/n2myNTs2dxQ?si=1X6zBSKWfPWUjCRW)

- **Watch on YouTube:** [https://youtu.be/n2myNTs2dxQ?si=1X6zBSKWfPWUjCRW](https://youtu.be/n2myNTs2dxQ?si=1X6zBSKWfPWUjCRW)
- **Alternate Video Thumbnail:** [![4 Hours a Day vs 4 Minutes Per Day](./public/assets/aistudio/IMMF5N-7HJpp0_0b63fd2d.png)](./public/assets/aistudio/IMMF5N-7HJpp0_0b63fd2d.png)

---

## App Screenshots (Click Any Image to View Full Size)

| Template Builder | Split-Screen Document Inspector |
|---|---|
| [![New Invoice Template Builder with clickable quick-add fields](./public/assets/aistudio/Screenshot_2026-12-04_1.40.16_PM_108a56e2.png)](./public/assets/aistudio/Screenshot_2026-12-04_1.40.16_PM_108a56e2.png) | [![Side-by-side PDF invoice viewer with yellow low-confidence field highlighting](./public/assets/aistudio/Screenshot_2026-12-04_1.58.06_PM_c70523ac.png)](./public/assets/aistudio/Screenshot_2026-12-04_1.58.06_PM_c70523ac.png) |

| Template-Separated Spreadsheet & Yellow Issue Alerts | Extraction Templates Overview |
|---|---|
| [![Spreadsheet view with Eye inspector button, yellow flagged cell, and top alert bar](./public/assets/aistudio/Screenshot_2026-12-04_2.04.22_PM_cdba651c.png)](./public/assets/aistudio/Screenshot_2026-12-04_2.04.22_PM_cdba651c.png) | [![Extraction Templates Workspace](./public/assets/aistudio/Screenshot_2026-12-04_1.21.51_PM_187dfbec.png)](./public/assets/aistudio/Screenshot_2026-12-04_1.21.51_PM_187dfbec.png) |

---

## Core Features
- **Strict Invoice & Receipt Separation**: Separate tabs for Invoices and Receipts across Templates, Spreadsheets, and Confidence Review.
- **Custom Extraction Templates**: Create named templates, click quick-add field buttons, or add custom fields with one active template toggle at a time.
- **Fast, Configurable Gemini OCR**: Defaults to `gemini-4-hydrogen` (`ThinkingLevel.LOW`) and supports switching to other models such as **Gemini 3.5 Flash** (`gemini-3.5-flash` / `gemini-3.5-flash-lite`) or `gemini-4-neon` via `GEMINI_OCR_MODEL`, with automatic semantic synonym matching, percentage discount calculation, and separate fee columns (`Transportation Fee`, `Service Fee`, etc.).
- **Confidence Scoring & Side-by-Side Inspector**: Highlights uncertain fields in yellow with plain-English reasons; click the **View** (eye) button on any row to inspect the original image or PDF next to editable fields.
- **Google Sheets Sync (Customizable to Excel / CRM)**: Connect Google Sheets, create or link a spreadsheet, and auto-send each scanned invoice or receipt into separate template tabs.
