import { EslGatewayBridge } from '../adapters/esl-bridge.js';
import { getZohoAccessToken } from './zoho-auth.service.js';

export const DEMO_TAG_MAPPINGS: Record<
  string,
  { sku: string; promo: string; category: string; defaultMrp: number; defaultUnit: string }
> = {
  'ESL-TAG-001': { sku: 'QS-1001', promo: 'Fresh Daily', category: 'Fresh Fruits', defaultMrp: 230, defaultUnit: '/kg' },
  'ESL-TAG-002': { sku: 'QS-1011', promo: 'Daily Essential', category: 'Dairy Farm', defaultMrp: 65, defaultUnit: '/L' },
  'ESL-TAG-003': { sku: 'QS-1019', promo: 'Premium Grain', category: 'Staples & Grains', defaultMrp: 550, defaultUnit: '/5kg' },
  'ESL-TAG-004': { sku: 'QS-1028', promo: 'Super Saver', category: 'Cooking Oil', defaultMrp: 175, defaultUnit: '/L' },
};

interface ItemSnapshot {
  name: string;
  rate: number;
  label_rate: number;
}

const stateCache = new Map<string, ItemSnapshot>();
let isWatcherRunning = false;

/**
 * Background Zoho POS / Zakya Retail polling daemon.
 * Polls active inventory items every 10s, checks for price/MRP/name deltas,
 * enforces PRC-04 (selling rate <= MRP), and dispatches shelf updates via EslGatewayBridge.
 */
export function startZohoWatcherDaemon(): void {
  if (isWatcherRunning) return;

  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN;
  const orgId = process.env.ZOHO_ORG_ID;

  if (!clientId || !clientSecret || !refreshToken || !orgId) {
    console.info('[zoho-watcher] Credentials not configured in env — running in offline demo showcase mode.');
    return;
  }

  isWatcherRunning = true;
  console.info(
    `[zoho-watcher] Live Zoho POS daemon started (10s interval, ${Object.keys(DEMO_TAG_MAPPINGS).length} mapped tags)`
  );

  (async () => {
    while (true) {
      try {
        const token = await getZohoAccessToken(clientId, clientSecret, refreshToken);
        const res = await fetch(
          `https://api.zakya.in/inventory/v1/items?organization_id=${encodeURIComponent(orgId)}&status=active`,
          {
            headers: { Authorization: `Zoho-oauthtoken ${token}` },
          }
        );

        if (!res.ok) {
          throw new Error(`Zoho Inventory API HTTP ${res.status}: ${res.statusText}`);
        }

        const data = (await res.json()) as { items?: any[] };
        const items = data.items || [];
        const itemMap = new Map<string, any>(items.map((i: any) => [i.sku, i]));

        for (const [tagId, meta] of Object.entries(DEMO_TAG_MAPPINGS)) {
          const item = itemMap.get(meta.sku);
          if (!item) continue;

          const currentName = String(item.name).trim();
          const currentMrp = Number(item.label_rate) > 0 ? Number(item.label_rate) : meta.defaultMrp;
          // Guardrail PRC-04: Clamp shelf selling price so it never exceeds printed MRP
          const currentRate = Math.min(Number(item.rate), currentMrp);
          const currentSavings = Math.max(0, currentMrp - currentRate);

          const prev = stateCache.get(meta.sku);
          const isFirstRun = !prev;
          const hasChanged =
            Boolean(prev) &&
            (prev!.name !== currentName ||
              prev!.rate !== currentRate ||
              prev!.label_rate !== currentMrp);

          if (isFirstRun || hasChanged) {
            stateCache.set(meta.sku, {
              name: currentName,
              rate: currentRate,
              label_rate: currentMrp,
            });

            const rawUnit = String(item.unit || '').trim();
            const unitStr = rawUnit ? (rawUnit.startsWith('/') ? rawUnit : `/${rawUnit}`) : meta.defaultUnit;

            await EslGatewayBridge.upsertProductAndBindTag(tagId, {
              uniqueId: meta.sku,
              prodName: currentName,
              price: currentRate,
              priceUnit: '₹',
              commodityUnit: unitStr,
              copyWriting: meta.promo,
              custFeature1: meta.category,
              custFeature2: `MRP ₹${currentMrp}`,
              custFeature3: currentSavings > 0 ? `SAVE ₹${currentSavings}` : '',
              custFeature4: unitStr,
            });
          }
        }
      } catch (err: any) {
        console.warn(`[zoho-watcher] Poll warning: ${err.message}`);
      }

      await new Promise((r) => setTimeout(r, 10_000));
    }
  })().catch((err) => {
    console.error('[zoho-watcher] Daemon stopped unexpectedly:', err);
    isWatcherRunning = false;
  });
}
