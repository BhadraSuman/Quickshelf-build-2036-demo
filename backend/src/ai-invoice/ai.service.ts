export interface ExtractedInvoiceLineItem {
  rawDescription: string;
  hsnCode?: string;
  quantity: number;
  unitCostMinor: number; // in paise
  mrpMinor: number; // in paise
  gstRatePct: number; // e.g. 5, 12, 18
  confidenceScore: number; // 0.0 to 1.0
}

export interface InvoiceOcrResult {
  distributorName: string;
  invoiceNumber: string;
  invoiceDate: string;
  gstin?: string;
  items: ExtractedInvoiceLineItem[];
  extractionLatencyMs: number;
  provider: 'gemini-2.5-flash' | 'gemini-fallback';
  providerNote?: string;
}

export interface CopilotIntentResult {
  intent: 'DISCOUNT_PERCENT' | 'SET_FIXED_PRICE' | 'PRICE_DROP_AMOUNT' | 'UPDATE_PROMO_BADGE' | 'UNKNOWN';
  targetCategoryOrBrand?: string;
  targetSkuCode?: string;
  discountPct?: number;
  fixedPriceRupees?: number;
  priceDropRupees?: number;
  promoBadge?: string;
  reason: string;
  rawQuery: string;
  latencyMs: number;
  provider: 'gemini' | 'rule-based-nlp';
}

// Built-in sample distributor bills for instant offline/demo verification (synthetic test GSTINs)
const FALLBACK_INVOICES: Record<string, Omit<InvoiceOcrResult, 'extractionLatencyMs' | 'provider' | 'providerNote'>> = {
  amul: {
    distributorName: 'Gujarat Cooperative Milk Marketing Federation (Demo Distributor)',
    invoiceNumber: 'INV-AMUL-2026-DEMO',
    invoiceDate: new Date().toISOString().split('T')[0],
    gstin: '29DEMO00000A1Z0',
    items: [
      {
        rawDescription: 'Amul Taaza Homogenised Toned Milk 500ml Pouch',
        hsnCode: '04012000',
        quantity: 50,
        unitCostMinor: 2450,
        mrpMinor: 2700,
        gstRatePct: 0,
        confidenceScore: 0.98,
      },
      {
        rawDescription: 'Amul Pasteurised Salted Table Butter 500g Carton',
        hsnCode: '04051000',
        quantity: 24,
        unitCostMinor: 24800,
        mrpMinor: 28500,
        gstRatePct: 12,
        confidenceScore: 0.97,
      },
      {
        rawDescription: 'Amul Processed Cheese Slices 200g (10 Slices)',
        hsnCode: '04069000',
        quantity: 20,
        unitCostMinor: 12500,
        mrpMinor: 14500,
        gstRatePct: 12,
        confidenceScore: 0.95,
      },
    ],
  },
  fmcg: {
    distributorName: 'FMCG Super Distributor (Demo Wholesale Bill)',
    invoiceNumber: 'GST-DEMO-774109',
    invoiceDate: new Date().toISOString().split('T')[0],
    gstin: '29DEMO00000B2Z0',
    items: [
      {
        rawDescription: 'Cadbury Dairy Milk Silk Chocolate Bar 150g',
        hsnCode: '18063200',
        quantity: 36,
        unitCostMinor: 14200,
        mrpMinor: 19500,
        gstRatePct: 18,
        confidenceScore: 0.99,
      },
      {
        rawDescription: 'Maggi 2-Minute Masala Instant Noodles 4-Pack (280g)',
        hsnCode: '19023010',
        quantity: 48,
        unitCostMinor: 4600,
        mrpMinor: 6000,
        gstRatePct: 12,
        confidenceScore: 0.98,
      },
      {
        rawDescription: 'Coca-Cola Zero Sugar Sparkling Can 300ml',
        hsnCode: '22021010',
        quantity: 24,
        unitCostMinor: 3100,
        mrpMinor: 4000,
        gstRatePct: 28,
        confidenceScore: 0.96,
      },
      {
        rawDescription: "Lay's India's Magic Masala Potato Chips 50g",
        hsnCode: '20052000',
        quantity: 60,
        unitCostMinor: 1550,
        mrpMinor: 2000,
        gstRatePct: 12,
        confidenceScore: 0.96,
      },
    ],
  },
};

export class AiService {
  /**
   * Parse Wholesaler / Distributor Invoice using Gemini 2.5 Flash Vision with resilient fallback
   */
  public static async scanInvoice(options: {
    base64Data?: string;
    mimeType?: string;
    sampleKey?: 'amul' | 'fmcg';
  }): Promise<InvoiceOcrResult> {
    const startTime = performance.now();
    const apiKey = process.env.GEMINI_API_KEY;

    if (options.sampleKey || !options.base64Data) {
      const sample = FALLBACK_INVOICES[options.sampleKey || 'fmcg'];
      return {
        ...sample,
        extractionLatencyMs: Math.round(performance.now() - startTime),
        provider: 'gemini-fallback',
        providerNote: 'Pre-calibrated FMCG distributor invoice demo data',
      };
    }

    const cleanBase64 = options.base64Data.replace(/^data:[^;]+;base64,/, '');
    const mimeType = options.mimeType || 'image/jpeg';

    if (apiKey) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `You are an expert Indian retail & FMCG tax invoice reader. Extract all line items from this wholesaler/distributor invoice.
Format output as strict JSON with this exact structure:
{
  "distributorName": string,
  "invoiceNumber": string,
  "invoiceDate": string,
  "gstin": string,
  "items": [
    {
      "rawDescription": string (full product name with weight/volume e.g. "Cadbury Silk 150g"),
      "hsnCode": string (optional),
      "quantity": number,
      "unitCostMinor": number (net unit cost price in paise/minor units e.g. ₹140.50 -> 14050),
      "mrpMinor": number (maximum retail price in paise/minor units e.g. ₹195 -> 19500),
      "gstRatePct": number (e.g. 5, 12, 18),
      "confidenceScore": number (0.0 to 1.0)
    }
  ]
}
Do not include markdown triple backticks. Return valid JSON only.`,
                    },
                    {
                      inlineData: {
                        mimeType,
                        data: cleanBase64,
                      },
                    },
                  ],
                },
              ],
            }),
          }
        );

        if (response.ok) {
          const data = (await response.json()) as any;
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleanedText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
          const parsed = JSON.parse(cleanedText);

          return {
            distributorName: parsed.distributorName || 'Distributor Invoice',
            invoiceNumber: parsed.invoiceNumber || 'INV-' + Date.now().toString().slice(-6),
            invoiceDate: parsed.invoiceDate || new Date().toISOString().split('T')[0],
            gstin: parsed.gstin,
            items: (parsed.items || []).map((it: any) => ({
              rawDescription: String(it.rawDescription || 'Item'),
              hsnCode: it.hsnCode ? String(it.hsnCode) : undefined,
              quantity: Math.max(1, Number(it.quantity) || 1),
              unitCostMinor: Math.round(Number(it.unitCostMinor) || 1000),
              mrpMinor: Math.round(Number(it.mrpMinor) || 1200),
              gstRatePct: Number(it.gstRatePct) || 0,
              confidenceScore: Math.min(1, Math.max(0, Number(it.confidenceScore) || 0.95)),
            })),
            extractionLatencyMs: Math.round(performance.now() - startTime),
            provider: 'gemini-2.5-flash',
          };
        } else {
          const errData = (await response.json().catch(() => ({}))) as any;
          console.warn('[ai-service] Gemini API error:', response.status, errData.error?.message || response.statusText);
        }
      } catch (err: any) {
        console.warn('[ai-service] Gemini call failed, engaging fallback parser:', err.message);
      }
    }

    const fallback = FALLBACK_INVOICES.fmcg;
    return {
      ...fallback,
      extractionLatencyMs: Math.round(performance.now() - startTime),
      provider: 'gemini-fallback',
      providerNote: 'Fallback demo invoice parser engaged (set GEMINI_API_KEY for live Vision OCR)',
    };
  }

  /**
   * Parse English, Hindi & Hinglish vernacular retail pricing commands into structured diffs
   */
  public static async parseVernacularCommand(query: string): Promise<CopilotIntentResult> {
    const startTime = performance.now();
    const apiKey = process.env.GEMINI_API_KEY;
    const lower = query.toLowerCase();

    const pctMatch =
      query.match(/(\d+(?:\.\d+)?)\s*%\s*(?:discount|off|छूट|kam|less)/i) ||
      query.match(/(?:discount|off|छूट|kam|less)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*%/i);

    const rupeeDropMatch =
      query.match(/(?:₹|rs\.?|rupees?|रुपये)\s*(\d+(?:\.\d+)?)\s*(?:off|discount|kam|less|drop|कम|घटाओ|छूट)/i) ||
      query.match(/(?:kam\s*karo|कम\s*क(?:रो|रें)|drop|reduce|less|घटाओ)\s*(?:₹|rs\.?|rupees?|रुपये)?\s*(\d+(?:\.\d+)?)/i) ||
      (query.includes('₹') && query.match(/₹\s*(\d+(?:\.\d+)?)/i));

    let targetCategory = '';
    if (lower.includes('oil') || lower.includes('tel') || lower.includes('तेल')) targetCategory = 'Cooking Oil';
    else if (lower.includes('milk') || lower.includes('doodh') || lower.includes('दूध') || lower.includes('amul'))
      targetCategory = 'Amul / Dairy';
    else if (lower.includes('chocolate') || lower.includes('silk') || lower.includes('cadbury'))
      targetCategory = 'Cadbury / Chocolates';
    else if (lower.includes('noodle') || lower.includes('maggi')) targetCategory = 'Maggi / Packaged';
    else if (lower.includes('chips') || lower.includes('lays') || lower.includes('namkeen'))
      targetCategory = "Lay's / Snacks";
    else targetCategory = 'All Matching Products';

    if (pctMatch) {
      const discountPct = parseFloat(pctMatch[1]);
      return {
        intent: 'DISCOUNT_PERCENT',
        discountPct,
        targetCategoryOrBrand: targetCategory,
        promoBadge: `${discountPct}% OFF`,
        reason: `Apply a ${discountPct}% promotional markdown across ${targetCategory}.`,
        rawQuery: query,
        latencyMs: Math.round(performance.now() - startTime),
        provider: 'rule-based-nlp',
      };
    }

    if (rupeeDropMatch) {
      const drop = parseFloat(rupeeDropMatch[1]);
      return {
        intent: 'PRICE_DROP_AMOUNT',
        priceDropRupees: drop,
        targetCategoryOrBrand: targetCategory,
        promoBadge: `SAVE ₹${drop.toFixed(0)}`,
        reason: `Reduce selling price by ₹${drop.toFixed(2)} on ${targetCategory}.`,
        rawQuery: query,
        latencyMs: Math.round(performance.now() - startTime),
        provider: 'rule-based-nlp',
      };
    }

    if (apiKey) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `You are an Indian retail store manager assistant. Translate this retail command into structured intent JSON:
Command: "${query}"

Return JSON:
{
  "intent": "DISCOUNT_PERCENT" | "SET_FIXED_PRICE" | "PRICE_DROP_AMOUNT" | "UPDATE_PROMO_BADGE" | "UNKNOWN",
  "targetCategoryOrBrand": string,
  "discountPct": number (optional),
  "fixedPriceRupees": number (optional),
  "priceDropRupees": number (optional),
  "promoBadge": string (optional, e.g. "SPECIAL OFFER", "5% OFF"),
  "reason": string
}
Return JSON only.`,
                    },
                  ],
                },
              ],
            }),
          }
        );

        if (response.ok) {
          const data = (await response.json()) as any;
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleanedText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
          const parsed = JSON.parse(cleanedText);

          return {
            intent: parsed.intent || 'DISCOUNT_PERCENT',
            targetCategoryOrBrand: parsed.targetCategoryOrBrand || targetCategory,
            discountPct: parsed.discountPct,
            fixedPriceRupees: parsed.fixedPriceRupees,
            priceDropRupees: parsed.priceDropRupees,
            promoBadge: parsed.promoBadge,
            reason: parsed.reason || `Parsed retail command: "${query}"`,
            rawQuery: query,
            latencyMs: Math.round(performance.now() - startTime),
            provider: 'gemini',
          };
        }
      } catch {
        // Fall through to deterministic fallback
      }
    }

    return {
      intent: 'DISCOUNT_PERCENT',
      discountPct: 5,
      targetCategoryOrBrand: targetCategory,
      promoBadge: '5% OFF',
      reason: `Apply standard 5% MSME promotional markdown on ${targetCategory}.`,
      rawQuery: query,
      latencyMs: Math.round(performance.now() - startTime),
      provider: 'rule-based-nlp',
    };
  }
}
