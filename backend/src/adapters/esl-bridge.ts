/**
 * Hardware & Database Abstraction Layer (Sanitized Demo Adapter)
 *
 * Proprietary ESL gateway RF protocols, internal device serial mappings, and production
 * database drivers are abstracted behind this interface for public demo showcase.
 */

export interface EslPricePushPayload {
  tagHardwareId: string;
  skuCode: string;
  prodName: string;
  priceMinor: number;
  mrpMinor: number;
  promoBadge?: string | null;
  unit?: string;
}

export interface EslProductBindPayload {
  uniqueId: string;
  prodName: string;
  price: number;
  priceUnit: string;
  commodityUnit: string;
  copyWriting: string;
  custFeature1: string;
  custFeature2: string;
  custFeature3: string;
  custFeature4: string;
}

export interface CatalogSkuRecord {
  id: string;
  code: string;
  name: string;
  priceMinor: number;
  mrpMinor: number;
  promoBadge: string | null;
  tags: Array<{ hardwareId: string; size: string }>;
}

/**
 * In-memory showcase catalog & simulated ESL dispatch bridge.
 * In production, this dispatches Sub-1 GHz / BLE frames through the store gateway
 * and persists immutable PriceEvent audit rows in PostgreSQL.
 */
export const EslGatewayBridge = {
  async upsertProductAndBindTag(
    tagId: string,
    payload: EslProductBindPayload
  ): Promise<{ latencyMs: number; status: 'DISPATCHED' }> {
    const start = performance.now();
    // Production sends e-ink render frames + LED flash to the in-store ESL gateway
    console.info(
      `[ESL-BRIDGE] Dispatching SKU ${payload.uniqueId} ("${payload.prodName}") ₹${payload.price} -> Tag ${tagId}`
    );
    return {
      latencyMs: Math.max(12, Math.round(performance.now() - start)),
      status: 'DISPATCHED',
    };
  },

  async pushPriceUpdate(payload: EslPricePushPayload): Promise<{
    tagHardwareId: string;
    skuCode: string;
    newPriceRupees: number;
    mrpRupees: number;
    status: 'OTA_QUEUED';
    dispatchedAt: string;
  }> {
    console.info(
      `[ESL-BRIDGE] OTA push -> Tag ${payload.tagHardwareId} | ${payload.skuCode} ₹${(
        payload.priceMinor / 100
      ).toFixed(2)} (MRP ₹${(payload.mrpMinor / 100).toFixed(2)})`
    );
    return {
      tagHardwareId: payload.tagHardwareId,
      skuCode: payload.skuCode,
      newPriceRupees: payload.priceMinor / 100,
      mrpRupees: payload.mrpMinor / 100,
      status: 'OTA_QUEUED',
      dispatchedAt: new Date().toISOString(),
    };
  },
};
