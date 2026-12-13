# Security Summary

**Reviewed Files**: 17
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Project Config & Secrets Portability | `.gitignore`, `src/firebase.ts` | 1–12 | Personal Firebase project config (`firebase-applet-config.json`) was not excluded from GitHub commits, and `src/firebase.ts` contained a fallback database ID string. | Medium | Fixed | Added `firebase-applet-config.json` and key files to `.gitignore`, created `firebase-applet-config.example.json`, and updated `src/firebase.ts` to load config safely with environment variable fallbacks and no hardcoded IDs. |
| Verified Session Check & Rate Limiting | `server.ts` | 53–96 | `/api/ocr/extract` checked `localId` without enforcing `emailVerified === true` and had no per-user request rate limit. | Medium | Fixed | Enforced `emailVerified === true` to match Firestore rules, added a per-user sliding-window rate limiter, and stripped raw error internals from 500 responses. |
| Spreadsheet Formula Evaluation | `src/services/googleSheetsService.ts` | 176, 334, 360, 377, 387, 435 | Untrusted OCR strings synced to Google Sheets used `USER_ENTERED`, which could evaluate values starting with `=` or `+` as formulas. | Medium | Fixed | Switched Google Sheets API writes to `valueInputOption=RAW` so extracted values are stored strictly as literal text. |
| CSV Formula Neutralization | `src/components/SpreadsheetView.tsx` | 186 | Exported CSV cells wrote raw OCR strings without neutralizing leading formula characters (`=`, `+`, `-`, `@`). | Medium | Fixed | Added leading formula-prefix neutralization in `escapeCsv` before quoting cells. |
| External Link URL Validation | `src/utils/fileHelpers.ts`, `DashboardView.tsx`, `ScannerView.tsx`, `SpreadsheetView.tsx`, `GoogleSheetsModal.tsx` | 24–42 | External spreadsheet links rendered `spreadsheetUrl` directly from database records without verifying the `https://docs.google.com/spreadsheets/` origin. | Medium | Fixed | Added `safeGoogleSheetsUrl` validation across all external sheet links with a safe fallback URL built from the sanitized spreadsheet ID. |
| Document Data URL Validation | `src/components/DocumentInspectorModal.tsx` | 214 | Loaded document chunks were passed directly to `<img src>` and `<a download>` without checking MIME allowlists. | Medium | Fixed | Added `isSafeDocumentDataUrl` validation allowing only base64 image (`png`, `jpeg`, `webp`, `gif`) and `application/pdf` payloads. |
| Prompt Injection Guardrail & Security Headers | `server.ts` | 154–170, 224–227 | Express responses lacked baseline security headers and the OCR prompt did not explicitly isolate document text as untrusted data. | Low | Fixed | Added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` headers (preserving AI Studio iframe embedding) and isolated document contents as untrusted extraction data. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example`, `.gitignore` | `GEMINI_API_KEY` stays strictly server-side in `process.env`, never bundled into browser code, and secret files are gitignored. |
| Database Isolation & Rules | `firestore.rules`, `src/services/firestoreService.ts` | Per-user subcollection ownership (`isOwner(userId)`), strict field allowlists, length limits, and matching `where('userId', '==', userId)` client queries. |
| OAuth Session Tokens | `src/firebase.ts` | Google Sheets OAuth access tokens are stored strictly in JS memory with automatic expiry and cleared on sign-out. |

## PoC Verification

### Untrusted Formula String in OCR Output & CSV Export

#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `src/components/SpreadsheetView.tsx:186` & `src/services/googleSheetsService.ts:387` |
| Test Scenario | Extracted vendor field value `=IMPORTXML("https://example.com", "//a")` exported to CSV or synced to Google Sheets |

#### How It Was Fixed
Neutralized leading `=`, `+`, `-`, `@`, tab, and carriage return characters in CSV export and switched Google Sheets writes from `USER_ENTERED` to `RAW` so values are stored strictly as literal text.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Extracted string `=IMPORTXML(...)` enters `exportActiveSheetCsv` (`SpreadsheetView.tsx:186`) or `syncSingleDocumentToGoogleSheet` (`googleSheetsService.ts:387`) | Value enters export/sync pipeline |
| 2 | `escapeCsv` detects `^[=+\-@\t\r]` and prefixes `'` inside CSV quotes; `googleSheetsService.ts` sends `valueInputOption=RAW` | Formula evaluation is neutralized |
| 3 | Excel / Google Sheets opens or stores the cell as literal text | **Handled Safely** |

#### Conclusion
**Fix Verified** - Untrusted OCR strings starting with formula characters can no longer execute formulas in downloaded CSVs or connected Google Sheets.

### Non-Allowlisted Data URL or External Spreadsheet URL

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URL / Data Scheme Handling |
| Impact | Medium |
| Affected File | `src/components/DocumentInspectorModal.tsx:214` & `src/utils/fileHelpers.ts:17` |
| Test Scenario | Tampered `javascript:alert(1)` in `spreadsheetUrl` or `data:text/html;base64,...` in `originalDataUrl` |

#### How It Was Fixed
Added strict allowlist helpers `safeGoogleSheetsUrl` (enforcing `https://docs.google.com/spreadsheets/`) and `isSafeDocumentDataUrl` (enforcing base64 image/PDF MIME types).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered URL or data URI reaches `safeGoogleSheetsUrl` or `isSafeDocumentDataUrl` | Input enters validator |
| 2 | `URL` hostname/protocol check rejects non-Google Sheets URLs; regex rejects `text/html` data URIs | Unsafe scheme blocked |
| 3 | Anchor uses sanitized fallback URL and preview renders unavailable state | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only verified Google Sheets URLs and safe image/PDF data URLs are rendered or linked.
