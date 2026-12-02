import type { CatalogSkuRecord } from '../adapters/esl-bridge.js';
import type { ExtractedInvoiceLineItem } from './ai.service.js';

export interface MatchedCatalogDiff {
  id: string;
  rawDescription: string;
  hsnCode?: string;
  quantity: number;
  unitCostMinor: number;
  mrpMinor: number;
  gstRatePct: number;
  confidenceScore: number;

  matchedSku: {
    id: string;
    code: string;
    name: string;
    currentPriceMinor: number;
    currentMrpMinor: number;
    promoBadge: string | null;
    pairedTagHardwareId: string | null;
    pairedTagSize: string | null;
  } | null;

  matchScore: number; // 0.0 to 1.0
  proposedPriceMinor: number;
  oldPriceMinor: number;
  marginPct: number;
  marginRupees: number;
  guardrailStatus: 'PASS' | 'WARN_LOW_MARGIN' | 'VIOLATION_EXCEEDS_MRP' | 'UNMATCHED_SKU';
  guardrailMessage: string;
  requiresManualReview: boolean;
  selected: boolean;
}

function cleanAndTokenize(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 1 &&
        !['pack', 'pouch', 'bar', 'bottle', 'can', 'carton', 'pc', 'pcs', 'unit'].includes(w)
    );
}

// Dice's token similarity coefficient (0.0 to 1.0)
function computeStringSimilarity(a: string, b: string): number {
  const tokensA = cleanAndTokenize(a);
  const tokensB = cleanAndTokenize(b);

  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of tokensA) {
    if (setB.has(token)) {
      intersection++;
    } else {
      for (const tB of setB) {
        if (token.startsWith(tB) || tB.startsWith(token)) {
          intersection += 0.8;
          break;
        }
      }
    }
  }

  return (2 * intersection) / (tokensA.length + tokensB.length);
}

// Synthetic baseline catalog for demo & showcase
export const DEFAULT_CATALOG_SKUS: CatalogSkuRecord[] = [
  {
    id: 'sku-cad-silk',
    code: 'CAD-SILK-150',
    name: 'Cadbury Dairy Milk Silk 150g',
    priceMinor: 17500,
    mrpMinor: 19500,
    promoBadge: 'Save ₹20',
    tags: [{ hardwareId: 'ESL-DEMO-01', size: 'T290' }],
  },
  {
    id: 'sku-amul-milk',
    code: 'AMUL-MILK-500',
    name: 'Amul Taaza Milk 500ml',
    priceMinor: 2700,
    mrpMinor: 2700,
    promoBadge: null,
    tags: [{ hardwareId: 'ESL-DEMO-02', size: 'T154' }],
  },
  {
    id: 'sku-maggi-4p',
    code: 'MAGGI-NOODLE-4P',
    name: 'Maggi 2-Minute Noodles 4-Pack',
    priceMinor: 5600,
    mrpMinor: 6000,
    promoBadge: 'Special Offer',
    tags: [{ hardwareId: 'ESL-DEMO-03', size: 'T290' }],
  },
  {
    id: 'sku-coke-zero',
    code: 'COKE-ZERO-300',
    name: 'Coca-Cola Zero Sugar Can 300ml',
    priceMinor: 4000,
    mrpMinor: 4000,
    promoBadge: null,
    tags: [{ hardwareId: 'ESL-DEMO-04', size: 'T154' }],
  },
  {
    id: 'sku-lays-magic',
    code: 'LAYS-MAGIC-MASALA',
    name: "Lay's India's Magic Masala 50g",
    priceMinor: 2000,
    mrpMinor: 2000,
    promoBadge: null,
    tags: [{ hardwareId: 'ESL-DEMO-05', size: 'T154' }],
  },
  {
    id: 'sku-amul-butter',
    code: 'AMUL-BUTTER-500',
    name: 'Amul Pasteurised Butter 500g',
    priceMinor: 27500,
    mrpMinor: 28500,
    promoBadge: null,
    tags: [{ hardwareId: 'ESL-DEMO-06', size: 'T290' }],
  },
  {
    id: 'sku-amul-cheese',
    code: 'AMUL-CHEESE-200',
    name: 'Amul Processed Cheese Slices 200g',
    priceMinor: 13500,
    mrpMinor: 14500,
    promoBadge: null,
    tags: [{ hardwareId: 'ESL-DEMO-07', size: 'T213' }],
  },
];

export class CatalogMatcherService {
  /**
   * Match extracted invoice line items against store catalog & evaluate PRC-04 guardrails
   */
  public static async matchAndComputeDiffs(
    items: ExtractedInvoiceLineItem[],
    catalog: CatalogSkuRecord[] = DEFAULT_CATALOG_SKUS
  ): Promise<{
    diffs: MatchedCatalogDiff[];
    matchingLatencyMs: number;
    totalMatched: number;
    totalUnmatched: number;
    totalViolations: number;
  }> {
    const startTime = performance.now();
    const skus = catalog.length > 0 ? catalog : DEFAULT_CATALOG_SKUS;

    const diffs: MatchedCatalogDiff[] = [];
    let totalMatched = 0;
    let totalUnmatched = 0;
    let totalViolations = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let bestScore = 0;
      let bestSku: CatalogSkuRecord | null = null;

      for (const sku of skus) {
        const nameScore = computeStringSimilarity(item.rawDescription, sku.name);
        const codeScore = computeStringSimilarity(item.rawDescription, sku.code);
        const score = Math.max(nameScore, codeScore);
        if (score > bestScore) {
          bestScore = score;
          bestSku = sku;
        }
      }

      const isMatched = bestScore >= 0.35 && bestSku !== null;
      if (isMatched) totalMatched++;
      else totalUnmatched++;

      const costMinor = item.unitCostMinor;
      const mrpMinor = item.mrpMinor || (bestSku ? bestSku.mrpMinor : costMinor * 1.25);
      const oldPriceMinor = bestSku ? bestSku.priceMinor : mrpMinor;

      let proposedPriceMinor: number;
      if (costMinor > 0) {
        const targetMarkupPrice = Math.round(costMinor * 1.14);
        const maxAcceptablePrice = mrpMinor > 500 ? mrpMinor - 200 : mrpMinor;
        proposedPriceMinor = Math.min(targetMarkupPrice, maxAcceptablePrice);
        if (proposedPriceMinor < costMinor) {
          proposedPriceMinor = costMinor;
        }
      } else {
        proposedPriceMinor = oldPriceMinor;
      }

      let guardrailStatus: MatchedCatalogDiff['guardrailStatus'] = 'PASS';
      let guardrailMessage = 'Commercial margin verified (PRC-04 compliant).';

      if (!isMatched) {
        guardrailStatus = 'UNMATCHED_SKU';
        guardrailMessage = 'No matching SKU found in store catalog. Add SKU to bind with tag.';
      } else if (proposedPriceMinor > mrpMinor) {
        guardrailStatus = 'VIOLATION_EXCEEDS_MRP';
        guardrailMessage = `Guardrail Violation (PRC-04): Proposed price ₹${(
          proposedPriceMinor / 100
        ).toFixed(2)} exceeds printed MRP ₹${(mrpMinor / 100).toFixed(2)}.`;
        proposedPriceMinor = mrpMinor;
        totalViolations++;
      } else {
        const marginPaise = proposedPriceMinor - costMinor;
        const marginPct = costMinor > 0 ? (marginPaise / proposedPriceMinor) * 100 : 0;
        if (marginPct < 8.0) {
          guardrailStatus = 'WARN_LOW_MARGIN';
          guardrailMessage = `Warning: Gross margin (${marginPct.toFixed(1)}%) is below standard MSME threshold (8%).`;
        }
      }

      const marginRupees = (proposedPriceMinor - costMinor) / 100;
      const marginPct =
        proposedPriceMinor > 0 ? ((proposedPriceMinor - costMinor) / proposedPriceMinor) * 100 : 0;
      const requiresManualReview = !isMatched || item.confidenceScore < 0.75 || guardrailStatus !== 'PASS';
      const pairedTag = bestSku?.tags?.[0];

      diffs.push({
        id: `diff-${i + 1}-${Date.now()}`,
        rawDescription: item.rawDescription,
        hsnCode: item.hsnCode,
        quantity: item.quantity,
        unitCostMinor: costMinor,
        mrpMinor,
        gstRatePct: item.gstRatePct,
        confidenceScore: item.confidenceScore,
        matchedSku:
          isMatched && bestSku
            ? {
                id: bestSku.id,
                code: bestSku.code,
                name: bestSku.name,
                currentPriceMinor: bestSku.priceMinor,
                currentMrpMinor: bestSku.mrpMinor,
                promoBadge: bestSku.promoBadge,
                pairedTagHardwareId: pairedTag ? pairedTag.hardwareId : null,
                pairedTagSize: pairedTag ? pairedTag.size : null,
              }
            : null,
        matchScore: Math.round(bestScore * 100) / 100,
        proposedPriceMinor,
        oldPriceMinor,
        marginPct: Math.round(marginPct * 10) / 10,
        marginRupees: Math.round(marginRupees * 100) / 100,
        guardrailStatus,
        guardrailMessage,
        requiresManualReview,
        selected: isMatched && guardrailStatus !== 'VIOLATION_EXCEEDS_MRP',
      });
    }

    return {
      diffs,
      matchingLatencyMs: Math.round((performance.now() - startTime) * 10) / 10,
      totalMatched,
      totalUnmatched,
      totalViolations,
    };
  }
}
