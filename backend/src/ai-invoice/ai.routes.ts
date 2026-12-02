import type { FastifyInstance } from 'fastify';
import { EslGatewayBridge } from '../adapters/esl-bridge.js';
import { AiService } from './ai.service.js';
import { CatalogMatcherService, DEFAULT_CATALOG_SKUS } from './catalog-matcher.service.js';

export async function registerAiRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/ai/invoice-scan
   * Upload image/PDF base64 or run calibrated distributor sample invoice,
   * match against store catalog, and compute PRC-04 + margin guardrails.
   */
  app.post('/api/ai/invoice-scan', async (request, reply) => {
    const startTime = performance.now();
    const body = (request.body as any) || {};

    try {
      const ocrResult = await AiService.scanInvoice({
        base64Data: body.base64Data,
        mimeType: body.mimeType,
        sampleKey: body.sampleKey,
      });

      const matchResult = await CatalogMatcherService.matchAndComputeDiffs(ocrResult.items);
      const totalPipelineMs = Math.round((performance.now() - startTime) * 10) / 10;

      return reply.send({
        success: true,
        invoice: {
          distributorName: ocrResult.distributorName,
          invoiceNumber: ocrResult.invoiceNumber,
          invoiceDate: ocrResult.invoiceDate,
          gstin: ocrResult.gstin,
        },
        diffs: matchResult.diffs,
        metrics: {
          extractionLatencyMs: ocrResult.extractionLatencyMs,
          matchingLatencyMs: matchResult.matchingLatencyMs,
          totalAiPipelineMs: totalPipelineMs,
          totalItems: ocrResult.items.length,
          totalMatched: matchResult.totalMatched,
          totalUnmatched: matchResult.totalUnmatched,
          totalViolations: matchResult.totalViolations,
        },
        provider: ocrResult.provider,
        providerNote: ocrResult.providerNote,
      });
    } catch (err: any) {
      request.log.error({ err }, 'Invoice scan failed');
      return reply.status(500).send({
        success: false,
        error: err.message || 'Invoice scan processing error',
      });
    }
  });

  /**
   * POST /api/ai/invoice-approve
   * Human-in-the-loop approval: verifies PRC-04 guardrail and dispatches price updates to ESL tags.
   */
  app.post('/api/ai/invoice-approve', async (request, reply) => {
    const startTime = performance.now();
    const body = (request.body as any) || {};
    const items = Array.isArray(body.items) ? body.items : [];

    if (items.length === 0) {
      return reply.status(400).send({ success: false, error: 'No items provided for approval' });
    }

    const pushResults: any[] = [];
    const errors: any[] = [];

    for (const item of items) {
      const priceMinor = Number(item.newPriceMinor);
      const mrpMinor = item.mrpMinor ? Number(item.mrpMinor) : priceMinor;

      if (priceMinor > mrpMinor) {
        errors.push({
          skuCode: item.skuCode,
          error: `Guardrail Violation (PRC-04): Price ₹${(priceMinor / 100).toFixed(
            2
          )} exceeds MRP ₹${(mrpMinor / 100).toFixed(2)}.`,
        });
        continue;
      }

      const matched = DEFAULT_CATALOG_SKUS.find((s) => s.code === item.skuCode);
      const dispatch = await EslGatewayBridge.pushPriceUpdate({
        tagHardwareId: item.tagHardwareId || matched?.tags[0]?.hardwareId || 'ESL-DEMO-01',
        skuCode: item.skuCode,
        prodName: item.name || matched?.name || item.skuCode,
        priceMinor,
        mrpMinor,
        promoBadge: item.promoBadge ?? null,
      });

      pushResults.push({
        skuCode: item.skuCode,
        newPriceMinor: priceMinor,
        mrpMinor,
        dispatch,
      });
    }

    return reply.send({
      success: pushResults.length > 0,
      pushedCount: pushResults.length,
      errorsCount: errors.length,
      results: pushResults,
      errors,
      pushLatencyMs: Math.round(performance.now() - startTime),
    });
  });

  /**
   * POST /api/ai/copilot-command
   * Parse English/Hindi/Hinglish pricing command and return dry-run SKU diffs under PRC-04.
   */
  app.post('/api/ai/copilot-command', async (request, reply) => {
    const startTime = performance.now();
    const body = (request.body as any) || {};
    const query = String(body.query || '').trim();

    if (!query) {
      return reply.status(400).send({ success: false, error: 'Missing natural language command query' });
    }

    const allSkus = DEFAULT_CATALOG_SKUS;
    const intentResult = await AiService.parseVernacularCommand(query);
    const targetBrand = (intentResult.targetCategoryOrBrand || '').toLowerCase();

    const affectedSkus = allSkus.filter((s) => {
      if (!targetBrand || targetBrand.includes('all')) return true;
      const name = s.name.toLowerCase();
      const code = s.code.toLowerCase();
      if (targetBrand.includes('amul') && (name.includes('amul') || code.includes('amul'))) return true;
      if (targetBrand.includes('cadbury') && (name.includes('cadbury') || name.includes('silk') || code.includes('cad')))
        return true;
      if (targetBrand.includes('maggi') && name.includes('maggi')) return true;
      if (targetBrand.includes('coke') && (name.includes('coca') || name.includes('coke'))) return true;
      if (targetBrand.includes('lay') && name.includes('lay')) return true;
      if (targetBrand.includes('oil') && name.includes('oil')) return true;
      return false;
    });

    const candidates = affectedSkus.length > 0 ? affectedSkus : allSkus.slice(0, 3);
    const diffs = candidates.map((sku) => {
      let proposedPriceMinor = sku.priceMinor;

      if (intentResult.intent === 'DISCOUNT_PERCENT' && intentResult.discountPct) {
        const discountFactor = (100 - intentResult.discountPct) / 100;
        proposedPriceMinor = Math.round(sku.mrpMinor * discountFactor);
      } else if (intentResult.intent === 'PRICE_DROP_AMOUNT' && intentResult.priceDropRupees) {
        proposedPriceMinor = Math.max(100, sku.priceMinor - Math.round(intentResult.priceDropRupees * 100));
      } else if (intentResult.intent === 'SET_FIXED_PRICE' && intentResult.fixedPriceRupees) {
        proposedPriceMinor = Math.round(intentResult.fixedPriceRupees * 100);
      }

      // Guardrail PRC-04: Never exceed MRP
      if (proposedPriceMinor > sku.mrpMinor) {
        proposedPriceMinor = sku.mrpMinor;
      }

      return {
        skuId: sku.id,
        skuCode: sku.code,
        name: sku.name,
        oldPriceMinor: sku.priceMinor,
        proposedPriceMinor,
        mrpMinor: sku.mrpMinor,
        promoBadge: intentResult.promoBadge || sku.promoBadge,
        pairedTagHardwareId: sku.tags?.[0]?.hardwareId || null,
        changeRupees: (proposedPriceMinor - sku.priceMinor) / 100,
        selected: true,
      };
    });

    return reply.send({
      success: true,
      query,
      intent: intentResult,
      diffs,
      latencyMs: Math.round(performance.now() - startTime),
    });
  });
}
