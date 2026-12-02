# QuickShelf — AI-Driven POS & Invoice-to-ESL Automation (Build 2036 Demo)

> **TiE Global Summit 2026 Indore — BUILD 2036 Showcase**
> **Problem Statement:** Frontier 06 — *The Rise of New India (MSME Digitization): AI-driven Electronic Shelf Label automation for Indian retail stores*
> **Team:** QuickShelf | **Team Leader:** Suman Bhadra | **Web:** [quickshelf.in](https://quickshelf.in)

---

## Overview

**QuickShelf** connects Indian MSME billing/POS systems and paper/PDF supplier invoices directly to wireless e-ink **Electronic Shelf Labels (ESL)** so store owners no longer re-print and stick paper price tags manually whenever an MRP or distributor cost changes.

This public demo repository showcases **two core software engines** from QuickShelf with proprietary infrastructure, database credentials, hardware RF gateway drivers, and secrets removed:

1. **Zoho POS / Zakya Retail Real-Time Sync Engine** (`backend/src/zoho-pos/`)
2. **AI Invoice Ingestion & Commercial Guardrail Engine (`PRC-04`)** (`backend/src/ai-invoice/`)

---

## What Problem It Solves

Across an estimated **12–13 million traditional kirana and neighbourhood retail stores in India**, prices change frequently due to supplier invoices, GST slabs, and MRP revisions:
- Manual paper tag replacement wastes staff hours.
- Shelf-to-checkout price mismatches cause customer billing disputes and margin loss.
- Pricing above printed MRP violates India's **Legal Metrology Act**.

**QuickShelf in one line:** *Snap a supplier bill (or update POS) → review extracted margins & `PRC-04` guardrails → approve once → physical e-ink shelf tags refresh automatically.*

---

## Architecture of the Showcased Modules

```mermaid
flowchart LR
    A["Wholesaler Bill (Photo / PDF)"] --> B["Gemini 2.5 Flash Vision OCR"]
    C["English / Hindi / Hinglish Command"] --> D["Vernacular Intent Parser"]
    E["Zoho POS / Zakya India (OAuth 2.0)"] --> F["10s Delta Polling Watcher"]

    B --> G["Fuzzy FMCG Catalog Matcher"]
    D --> G
    G --> H["PRC-04 Guardrail (Selling Price <= MRP & Margin Check)"]
    F --> H

    H --> I["Human Approval / Auto-Sync"]
    I --> J["EslGatewayBridge Interface (Demo / Gateway Dispatch)"]
```

---

## Repository Structure

```text
Quickshelf-build-2036-demo/
├── README.md
├── .env.example                                  # Placeholder env vars (zero secrets)
├── .gitignore
├── backend/
│   ├── package.json                              # Standalone Fastify + TypeScript config
│   ├── tsconfig.json
│   └── src/
│       ├── server.ts                             # API entrypoint (/health, /api/pos/*, /api/ai/*)
│       ├── adapters/
│       │   └── esl-bridge.ts                     # Hardware/DB abstraction interface (demo stub)
│       ├── zoho-pos/
│       │   ├── zoho-auth.service.ts              # Shared Zoho India OAuth 2.0 token cache & refresh coalescing
│       │   ├── zoho-watcher.service.ts           # Continuous 10s Zoho inventory diff watcher + PRC-04 clamp
│       │   └── pos.routes.ts                     # /api/pos/providers, /api/pos/status, /api/pos/items, /api/pos/sync
│       └── ai-invoice/
│           ├── ai.service.ts                     # Gemini 2.5 Flash Vision invoice OCR + Hindi/English copilot
│           ├── catalog-matcher.service.ts        # Dice token similarity FMCG matcher + PRC-04 & margin guardrails
│           └── ai.routes.ts                      # /api/ai/invoice-scan, /api/ai/invoice-approve, /api/ai/copilot-command
└── frontend/
    └── src/
        ├── utils/
        │   └── apiError.ts                       # Structured Network vs 4xx vs 5xx error formatter
        └── components/
            ├── AiInvoiceAutomationView.tsx       # Bill upload, margin slider, PRC-04 badges & Approve & Push UI
            └── PosIntegrationView.tsx            # Zoho POS live catalog view & single-tag OTA push UI
```

---

## Key Features Highlighted

### 1. Zoho POS / Zakya Live Sync (`backend/src/zoho-pos/`)
- **OAuth 2.0 Token Coalescing (`zoho-auth.service.ts`):** Caches `accounts.zoho.in` access tokens in memory and deduplicates concurrent refresh calls across the polling daemon and HTTP endpoints.
- **Delta Watcher (`zoho-watcher.service.ts`):** Polls active Zoho inventory items (`rate`, `label_rate` MRP, `unit`), computes customer savings (`SAVE ₹(MRP - Rate)`), clamps prices under `PRC-04`, and dispatches updates only when a SKU changes.
- **Offline Demo Fallback (`pos.routes.ts`):** Automatically serves calibrated demo retail SKUs when `ZOHO_*` environment variables are not configured so the demo works reliably on stage.

### 2. AI Invoice Ingestion & Vernacular Copilot (`backend/src/ai-invoice/`)
- **Multimodal Bill Extraction (`ai.service.ts`):** Calls Google **Gemini 2.5 Flash** with strict JSON schema prompting to extract distributor name, invoice number, GSTIN, HSN codes, unit cost (paise), MRP, and GST% from photos or PDFs, with deterministic fallback samples (`amul`, `fmcg`).
- **Vernacular Command Parser:** Translates English, Hindi, and Hinglish store prompts (e.g., `"Apply 5% off on dairy"`, `"₹10 kam karo oil par"`) into structured price diffs.
- **Fuzzy FMCG Matcher & `PRC-04` Guardrail (`catalog-matcher.service.ts`):**
  - Token-based Dice similarity matches noisy wholesale invoice text against store SKUs.
  - Targets healthy retail markup while guaranteeing **`PRC-04`**: **Selling Price ≤ Printed MRP** (`VIOLATION_EXCEEDS_MRP` auto-clamps and flags manual review).
  - Warns store owners when gross margin drops below **8%** (`WARN_LOW_MARGIN`).

---

## Quick Start (Backend Showcase)

> **Prerequisites:** Node.js 20+ and npm (or pnpm).

1. **Install dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Configure environment (optional for offline demo mode):**
   ```bash
   cp ../.env.example ../.env
   ```
   - Leave credentials unset to run in resilient **Demo Fallback Mode** (serves pre-calibrated Indian FMCG distributor bills and sample Zoho POS items).
   - Add `GEMINI_API_KEY` to enable live Gemini 2.5 Flash invoice OCR on uploaded images/PDFs.
   - Add `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, and `ZOHO_ORG_ID` to connect a live Zoho India / Zakya store.

3. **Run the API server:**
   ```bash
   npm run dev
   ```
   Or build and verify TypeScript types:
   ```bash
   npm run build
   ```

4. **Test the endpoints locally:**
   ```bash
   # Health check
   curl http://localhost:3000/health

   # AI Invoice scan (demo distributor bill)
   curl -X POST http://localhost:3000/api/ai/invoice-scan \
     -H "Content-Type: application/json" \
     -d '{"sampleKey":"fmcg"}'

   # Vernacular Hindi/Hinglish pricing command
   curl -X POST http://localhost:3000/api/ai/copilot-command \
     -H "Content-Type: application/json" \
     -d '{"query":"Amul milk par 5% off lagao"}'

   # Zoho POS catalog sync status & items
   curl http://localhost:3000/api/pos/status
   curl http://localhost:3000/api/pos/items
   ```

---

## What Is Intentionally Excluded

To protect commercial IP and security in this public competition repository, the following are **not included** (replaced by `EslGatewayBridge` interfaces where needed):
- Cloud deployment IaC, Azure telemetry, internal hostnames, and database schemas
- Proprietary wireless ESL gateway protocols, template layouts, and live device serial IDs
- All API keys, OAuth secrets, refresh tokens, and real store organization IDs
