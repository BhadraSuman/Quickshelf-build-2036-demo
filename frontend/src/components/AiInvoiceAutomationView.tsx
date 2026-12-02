import React, { useState } from 'react';
import { parseApiErrorResponse, formatCatchError } from '../utils/apiError';
import {
  Sparkles,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowRight,
  ShieldCheck,
  Zap,
  Tag as TagIcon,
  FileText,
  RefreshCw,
  Info,
  Check,
  RotateCcw,
  Sliders,
  DollarSign
} from 'lucide-react';

interface AiInvoiceAutomationViewProps {
  apiBase: string;
  authToken: string | null;
  onNavigateToTags?: () => void;
  showToast: (msg: string) => void;
}

interface DiffItem {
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
  matchScore: number;
  proposedPriceMinor: number;
  oldPriceMinor: number;
  marginPct: number;
  marginRupees: number;
  guardrailStatus: 'PASS' | 'WARN_LOW_MARGIN' | 'VIOLATION_EXCEEDS_MRP' | 'UNMATCHED_SKU';
  guardrailMessage: string;
  requiresManualReview: boolean;
  selected: boolean;
}

interface ScanMetrics {
  extractionLatencyMs: number;
  matchingLatencyMs: number;
  totalAiPipelineMs: number;
  totalItems: number;
  totalMatched: number;
  totalUnmatched: number;
  totalViolations: number;
}

interface InvoiceInfo {
  distributorName: string;
  invoiceNumber: string;
  invoiceDate: string;
  gstin?: string;
}

export const AiInvoiceAutomationView: React.FC<AiInvoiceAutomationViewProps> = ({
  apiBase,
  authToken,
  onNavigateToTags,
  showToast,
}) => {
  const [isScanning, setIsScanning] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [invoiceInfo, setInvoiceInfo] = useState<InvoiceInfo | null>(null);
  const [diffs, setDiffs] = useState<DiffItem[]>([]);
  const [metrics, setMetrics] = useState<ScanMetrics | null>(null);
  const [provider, setProvider] = useState<string>('gemini-2.5-flash');
  const [uploadedImagePreview, setUploadedImagePreview] = useState<string | null>(null);
  const [pushSuccessResult, setPushSuccessResult] = useState<{
    pushedCount: number;
    pushLatencyMs: number;
  } | null>(null);
  const [targetMarginPct, setTargetMarginPct] = useState<number>(14);

  // Common fetch wrapper
  const callApi = async (url: string, options: RequestInit = {}) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    return fetch(url, { ...options, headers });
  };

  // Trigger invoice scan from sample or base64
  const handleScanInvoice = async (sampleKey?: 'amul' | 'fmcg', base64Data?: string, mimeType?: string) => {
    setIsScanning(true);
    setPushSuccessResult(null);

    try {
      const res = await callApi(`${apiBase}/api/ai/invoice-scan`, {
        method: 'POST',
        body: JSON.stringify({
          sampleKey,
          base64Data,
          mimeType,
        }),
      });

      if (!res.ok) {
        const formatted = await parseApiErrorResponse(res, 'Failed to scan invoice');
        showToast(formatted.message);
        setIsScanning(false);
        return;
      }
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'Failed to scan invoice');
        setIsScanning(false);
        return;
      }

      setInvoiceInfo(data.invoice);
      setDiffs(data.diffs || []);
      setMetrics(data.metrics || null);
      setProvider(data.provider || 'gemini-2.5-flash');
      showToast(`AI extracted ${data.diffs.length} items in ${data.metrics.totalAiPipelineMs}ms!`);
    } catch (err: any) {
      showToast(formatCatchError(err, 'Failed to scan invoice').message);
    } finally {
      setIsScanning(false);
    }
  };

  // Handle local file upload (image / PDF)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setUploadedImagePreview(result);
      handleScanInvoice(undefined, result, file.type || 'image/jpeg');
    };
    reader.readAsDataURL(file);
  };

  // Toggle item selection
  const handleToggleSelect = (id: string) => {
    setDiffs((prev) =>
      prev.map((d) => (d.id === id ? { ...d, selected: !d.selected } : d))
    );
  };

  // Select all / deselect all
  const handleToggleSelectAll = () => {
    const allSelected = diffs.every((d) => d.selected);
    setDiffs((prev) => prev.map((d) => ({ ...d, selected: !allSelected })));
  };

  // Update proposed price manually in table
  const handlePriceChange = (id: string, newRupees: string) => {
    const val = parseFloat(newRupees);
    if (isNaN(val) || val <= 0) return;
    const newMinor = Math.round(val * 100);

    setDiffs((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const marginPaise = newMinor - d.unitCostMinor;
        const marginPct = (marginPaise / newMinor) * 100;
        const exceedsMrp = newMinor > d.mrpMinor;

        return {
          ...d,
          proposedPriceMinor: newMinor,
          marginPct: Math.round(marginPct * 10) / 10,
          marginRupees: Math.round(marginPaise) / 100,
          guardrailStatus: exceedsMrp ? 'VIOLATION_EXCEEDS_MRP' : marginPct < 8 ? 'WARN_LOW_MARGIN' : 'PASS',
          guardrailMessage: exceedsMrp
            ? `Price ₹${val.toFixed(2)} exceeds MRP ₹${(d.mrpMinor / 100).toFixed(2)}`
            : marginPct < 8
            ? `Low margin (${marginPct.toFixed(1)}%)`
            : 'Commercial margin verified.',
        };
      })
    );
  };

  // Recalculate target margin across all items
  const handleApplyGlobalMargin = (newMarginPct: number) => {
    setTargetMarginPct(newMarginPct);
    setDiffs((prev) =>
      prev.map((d) => {
        if (d.unitCostMinor <= 0) return d;
        const markupPrice = Math.round(d.unitCostMinor * (1 + newMarginPct / 100));
        const maxAcceptable = d.mrpMinor > 500 ? d.mrpMinor - 200 : d.mrpMinor;
        const proposedPriceMinor = Math.min(markupPrice, maxAcceptable);
        const marginPaise = proposedPriceMinor - d.unitCostMinor;
        const marginPct = (marginPaise / proposedPriceMinor) * 100;

        return {
          ...d,
          proposedPriceMinor,
          marginPct: Math.round(marginPct * 10) / 10,
          marginRupees: Math.round(marginPaise) / 100,
          guardrailStatus: marginPct < 8 ? 'WARN_LOW_MARGIN' : 'PASS',
        };
      })
    );
  };

  // Approve and push to physical tags
  const handleApproveAndPush = async () => {
    const selectedItems = diffs.filter((d) => d.selected && d.matchedSku);
    if (selectedItems.length === 0) {
      showToast('No matched items selected for dispatch.');
      return;
    }

    setIsPushing(true);
    try {
      const payload = {
        items: selectedItems.map((d) => ({
          skuCode: d.matchedSku!.code,
          newPriceMinor: d.proposedPriceMinor,
          mrpMinor: d.mrpMinor,
          promoBadge: d.marginPct > 15 ? `SAVE ₹${((d.mrpMinor - d.proposedPriceMinor) / 100).toFixed(0)}` : null,
        })),
      };

      const res = await callApi(`${apiBase}/api/ai/invoice-approve`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const formatted = await parseApiErrorResponse(res, 'Failed to dispatch ESL price updates');
        showToast(formatted.message);
        setIsPushing(false);
        return;
      }
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || 'Failed to dispatch ESL price updates.');
        setIsPushing(false);
        return;
      }

      setPushSuccessResult({
        pushedCount: data.pushedCount,
        pushLatencyMs: data.pushLatencyMs,
      });

      showToast(`Pushed ${data.pushedCount} price updates to shelf tags in ${data.pushLatencyMs}ms!`);
    } catch (err: any) {
      showToast(formatCatchError(err, 'Failed to push ESL price updates').message);
    } finally {
      setIsPushing(false);
    }
  };

  const selectedCount = diffs.filter((d) => d.selected).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '40px' }}>
      {/* Top Banner / Hero Header */}
      <div
        style={{
          background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4338ca 100%)',
          borderRadius: '16px',
          padding: '24px 32px',
          color: '#ffffff',
          boxShadow: '0 10px 25px -5px rgba(49, 46, 129, 0.3)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
            <span
              style={{
                backgroundColor: 'rgba(238, 242, 255, 0.2)',
                color: '#e0e7ff',
                padding: '4px 10px',
                borderRadius: '20px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Sparkles size={13} color="#a5b4fc" /> TiE BUILD 2036 • Frontier 06: MSME Digitization
            </span>
            <span
              style={{
                backgroundColor: '#10b981',
                color: '#ffffff',
                padding: '3px 8px',
                borderRadius: '12px',
                fontSize: '11px',
                fontWeight: 700,
              }}
            >
              Live ESL Hardware Connected
            </span>
          </div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', letterSpacing: '-0.02em' }}>
            AI Wholesaler Invoice-to-Shelf Automation
          </h1>
          <p style={{ margin: 0, color: '#c7d2fe', fontSize: '13.5px', maxWidth: '680px', lineHeight: 1.5 }}>
            Snap a photo of any printed Indian distributor tax bill (HUL, ITC, Amul). Multimodal Vision extracts line items, applies Legal Metrology margin guardrails, and synchronizes live electronic shelf tags in under 2 seconds.
          </p>
        </div>

        {/* Quick Sample Triggers */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '240px' }}>
          <span style={{ fontSize: '11px', color: '#a5b4fc', fontWeight: 600, textTransform: 'uppercase' }}>
            Instant Demo Sample Bills:
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => {
                setUploadedImagePreview(null);
                handleScanInvoice('amul');
              }}
              disabled={isScanning}
              style={{
                flex: 1,
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                color: '#ffffff',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
            >
              <FileText size={14} /> Amul Dairy
            </button>
            <button
              onClick={() => {
                setUploadedImagePreview(null);
                handleScanInvoice('fmcg');
              }}
              disabled={isScanning}
              style={{
                flex: 1,
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                color: '#ffffff',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
            >
              <FileText size={14} /> HUL FMCG
            </button>
          </div>

          {/* Upload Custom Photo Button */}
          <label
            style={{
              backgroundColor: '#4f46e5',
              border: '1px solid #6366f1',
              color: '#ffffff',
              padding: '9px 14px',
              borderRadius: '8px',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: isScanning ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              textAlign: 'center',
            }}
          >
            <Upload size={14} />
            {isScanning ? 'AI Reading Invoice...' : 'Upload Bill Photo / PDF'}
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileUpload}
              disabled={isScanning}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Left Column: Invoice Document Visualizer */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '14px 18px',
              borderBottom: '1px solid #f1f5f9',
              backgroundColor: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FileText size={16} color="#475569" />
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b' }}>
                Wholesaler Tax Document
              </span>
            </div>
            {invoiceInfo && (
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                {invoiceInfo.invoiceNumber}
              </span>
            )}
          </div>

          <div style={{ padding: '16px' }}>
            {uploadedImagePreview ? (
              <div style={{ borderRadius: '8px', overflow: 'hidden', border: '1px solid #cbd5e1', marginBottom: '12px' }}>
                <img
                  src={uploadedImagePreview}
                  alt="Uploaded Bill"
                  style={{ width: '100%', maxHeight: '380px', objectFit: 'contain', display: 'block', backgroundColor: '#f1f5f9' }}
                />
              </div>
            ) : invoiceInfo ? (
              /* High-Fidelity Indian Wholesaler Bill Card Mockup */
              <div
                style={{
                  backgroundColor: '#fffbeb',
                  border: '1px dashed #f59e0b',
                  borderRadius: '8px',
                  padding: '14px',
                  fontFamily: 'Courier New, monospace',
                  fontSize: '11.5px',
                  lineHeight: 1.5,
                  color: '#451a03',
                  marginBottom: '12px',
                }}
              >
                <div style={{ textAlign: 'center', fontWeight: 800, borderBottom: '1px dashed #d97706', paddingBottom: '6px', marginBottom: '8px' }}>
                  TAX INVOICE / DISPATCH MEMO<br />
                  <span style={{ fontSize: '13px', color: '#1e293b' }}>{invoiceInfo.distributorName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px' }}>
                  <span>Inv: {invoiceInfo.invoiceNumber}</span>
                  <span>Date: {invoiceInfo.invoiceDate}</span>
                </div>
                {invoiceInfo.gstin && (
                  <div style={{ fontSize: '10.5px', color: '#78350f', marginTop: '2px' }}>
                    GSTIN: {invoiceInfo.gstin}
                  </div>
                )}
                <div style={{ borderBottom: '1px solid #d97706', margin: '8px 0' }} />
                <div style={{ fontSize: '10.5px', fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
                  <span>ITEM / HSN</span>
                  <span>QTY | COST | MRP</span>
                </div>
                <div style={{ borderBottom: '1px dashed #d97706', margin: '4px 0 8px 0' }} />

                {diffs.map((d, idx) => (
                  <div key={idx} style={{ marginBottom: '6px', fontSize: '10px' }}>
                    <div style={{ fontWeight: 600 }}>{d.rawDescription}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#78350f' }}>
                      <span>HSN: {d.hsnCode || 'N/A'}</span>
                      <span>
                        {d.quantity}x @ ₹{(d.unitCostMinor / 100).toFixed(2)} (MRP ₹{(d.mrpMinor / 100).toFixed(0)})
                      </span>
                    </div>
                  </div>
                ))}
                <div style={{ borderTop: '1px dashed #d97706', paddingTop: '6px', marginTop: '8px', textAlign: 'right', fontWeight: 800 }}>
                  TOTAL ITEMS: {diffs.length}
                </div>
              </div>
            ) : (
              <div
                style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: '10px',
                  padding: '40px 20px',
                  textAlign: 'center',
                  color: '#64748b',
                }}
              >
                <Upload size={32} color="#94a3b8" style={{ marginBottom: '10px' }} />
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                  No bill loaded yet
                </div>
                <div style={{ fontSize: '11.5px', marginTop: '4px' }}>
                  Click one of the demo buttons above or upload a paper receipt.
                </div>
              </div>
            )}

            {/* AI Extraction Confidence Card */}
            {metrics && (
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '12px',
                  fontSize: '11.5px',
                }}
              >
                <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ShieldCheck size={14} color="#10b981" />
                  <span>AI Extraction Verification</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', marginBottom: '4px' }}>
                  <span>Vision Model:</span>
                  <span style={{ fontWeight: 600, color: '#4338ca' }}>{provider}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', marginBottom: '4px' }}>
                  <span>Extraction Latency:</span>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{metrics.extractionLatencyMs} ms</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
                  <span>Store Catalog Match:</span>
                  <span style={{ fontWeight: 600, color: '#10b981' }}>{metrics.matchingLatencyMs} ms</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Matched Items, Guardrails, and Approval Grid */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Controls & Quick Pricing Bar */}
          <div
            style={{
              padding: '14px 20px',
              borderBottom: '1px solid #f1f5f9',
              backgroundColor: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                Human-in-the-Loop Approval Queue
              </span>
              <span style={{ fontSize: '12px', color: '#64748b', marginLeft: '8px' }}>
                ({selectedCount} of {diffs.length} items ready to push)
              </span>
            </div>

            {/* Target Markup Margin Adjuster */}
            {diffs.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Sliders size={13} /> Target Markup:
                </span>
                {[10, 14, 18].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => handleApplyGlobalMargin(pct)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 700,
                      border: targetMarginPct === pct ? '1px solid #4338ca' : '1px solid #cbd5e1',
                      backgroundColor: targetMarginPct === pct ? '#e0e7ff' : '#ffffff',
                      color: targetMarginPct === pct ? '#3730a3' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Diffs Table */}
          {diffs.length === 0 ? (
            <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
              <Sparkles size={36} color="#a5b4fc" style={{ marginBottom: '12px' }} />
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#1e293b' }}>
                Ready to Process Wholesaler Invoices
              </div>
              <div style={{ fontSize: '13px', color: '#64748b', marginTop: '6px', maxWidth: '420px', margin: '6px auto 0 auto' }}>
                Click <strong>"Amul Dairy"</strong> or <strong>"HUL FMCG"</strong> in the top header to run a real-time extraction test, or upload a paper receipt photo.
              </div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', color: '#475569', fontWeight: 700, fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    <th style={{ padding: '10px 14px', width: '36px' }}>
                      <input
                        type="checkbox"
                        checked={diffs.length > 0 && diffs.every((d) => d.selected)}
                        onChange={handleToggleSelectAll}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    <th style={{ padding: '10px 14px' }}>Invoiced Item & Store Match</th>
                    <th style={{ padding: '10px 14px' }}>ESL Tag Bound</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Cost</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>MRP</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Proposed Price</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Margin</th>
                    <th style={{ padding: '10px 14px' }}>Guardrail Status</th>
                  </tr>
                </thead>
                <tbody>
                  {diffs.map((item) => {
                    const isPass = item.guardrailStatus === 'PASS';
                    const isWarn = item.guardrailStatus === 'WARN_LOW_MARGIN';
                    const isViolation = item.guardrailStatus === 'VIOLATION_EXCEEDS_MRP';

                    return (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: item.selected ? '#fafafa' : '#ffffff',
                          transition: 'background-color 0.1s ease',
                        }}
                      >
                        <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={() => handleToggleSelect(item.id)}
                            disabled={!item.matchedSku}
                            style={{ cursor: item.matchedSku ? 'pointer' : 'not-allowed' }}
                          />
                        </td>

                        {/* Raw Description + Match Link */}
                        <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.rawDescription}</div>
                          {item.matchedSku ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                              <span
                                style={{
                                  backgroundColor: '#dbeafe',
                                  color: '#1e40af',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                }}
                              >
                                {Math.round(item.matchScore * 100)}% match
                              </span>
                              <span style={{ fontSize: '11px', color: '#475569' }}>
                                → {item.matchedSku.name} ({item.matchedSku.code})
                              </span>
                            </div>
                          ) : (
                            <div style={{ color: '#dc2626', fontSize: '11px', marginTop: '3px', fontWeight: 600 }}>
                              ⚠ No SKU in Store Catalog
                            </div>
                          )}
                        </td>

                        {/* Bound ESL Tag Hardware ID */}
                        <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                          {item.matchedSku?.pairedTagHardwareId ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#f0fdf4',
                                color: '#166534',
                                border: '1px solid #bbf7d0',
                                padding: '3px 7px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 600,
                              }}
                            >
                              <TagIcon size={11} /> {item.matchedSku.pairedTagHardwareId}
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '11px' }}>No tag paired</span>
                          )}
                        </td>

                        {/* Invoiced Unit Cost */}
                        <td style={{ padding: '12px 14px', textAlign: 'right', verticalAlign: 'middle', fontWeight: 600, color: '#475569' }}>
                          ₹{(item.unitCostMinor / 100).toFixed(2)}
                        </td>

                        {/* Printed MRP */}
                        <td style={{ padding: '12px 14px', textAlign: 'right', verticalAlign: 'middle', fontWeight: 600, color: '#0f172a' }}>
                          ₹{(item.mrpMinor / 100).toFixed(2)}
                        </td>

                        {/* Proposed Selling Price (Inline Editable) */}
                        <td style={{ padding: '12px 14px', textAlign: 'right', verticalAlign: 'middle' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontSize: '12px', color: '#64748b' }}>₹</span>
                            <input
                              type="number"
                              step="0.5"
                              value={(item.proposedPriceMinor / 100).toString()}
                              onChange={(e) => handlePriceChange(item.id, e.target.value)}
                              disabled={!item.matchedSku}
                              style={{
                                width: '74px',
                                padding: '4px 6px',
                                textAlign: 'right',
                                borderRadius: '5px',
                                border: isViolation ? '1px solid #ef4444' : '1px solid #cbd5e1',
                                fontWeight: 700,
                                fontSize: '12.5px',
                                color: isViolation ? '#dc2626' : '#0f172a',
                              }}
                            />
                          </div>
                        </td>

                        {/* Gross Margin % */}
                        <td style={{ padding: '12px 14px', textAlign: 'right', verticalAlign: 'middle' }}>
                          <span
                            style={{
                              fontWeight: 700,
                              color: item.marginPct < 8 ? '#d97706' : '#15803d',
                            }}
                          >
                            {item.marginPct.toFixed(1)}%
                          </span>
                          <div style={{ fontSize: '10px', color: '#64748b' }}>
                            +₹{item.marginRupees.toFixed(2)}
                          </div>
                        </td>

                        {/* Guardrail Status Badge */}
                        <td style={{ padding: '12px 14px', verticalAlign: 'middle' }}>
                          {isPass && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#dcfce7',
                                color: '#15803d',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: 700,
                              }}
                            >
                              <CheckCircle2 size={12} /> PRC-04 PASS
                            </span>
                          )}
                          {isWarn && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#fef3c7',
                                color: '#b45309',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: 700,
                              }}
                              title={item.guardrailMessage}
                            >
                              <AlertTriangle size={12} /> Low Margin
                            </span>
                          )}
                          {isViolation && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#fee2e2',
                                color: '#b91c1c',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: 700,
                              }}
                              title={item.guardrailMessage}
                            >
                              <AlertTriangle size={12} /> Exceeds MRP
                            </span>
                          )}
                          {!item.matchedSku && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#f1f5f9',
                                color: '#64748b',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: 600,
                              }}
                            >
                              Unpaired
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Bottom Action Footer with Live Benchmarks and Approve Push Button */}
          {diffs.length > 0 && (
            <div
              style={{
                padding: '16px 20px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '16px',
              }}
            >
              {/* Benchmark Latency Indicator */}
              {metrics && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#475569' }}>
                    <Clock size={14} color="#6366f1" />
                    <span>AI Vision: <strong>{metrics.extractionLatencyMs}ms</strong></span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#475569' }}>
                    <Zap size={14} color="#10b981" />
                    <span>Fuzzy Match: <strong>{metrics.matchingLatencyMs}ms</strong></span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#1e293b', fontWeight: 700 }}>
                    <span>Total AI Time: <strong>{metrics.totalAiPipelineMs}ms</strong></span>
                  </div>
                </div>
              )}

              {/* Push Action Button */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                {pushSuccessResult && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: '#15803d',
                      fontSize: '12.5px',
                      fontWeight: 700,
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>{pushSuccessResult.pushedCount} Tags Refreshed in {pushSuccessResult.pushLatencyMs}ms!</span>
                  </div>
                )}

                <button
                  onClick={handleApproveAndPush}
                  disabled={isPushing || selectedCount === 0}
                  style={{
                    backgroundColor: isPushing || selectedCount === 0 ? '#94a3b8' : '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    padding: '10px 22px',
                    borderRadius: '8px',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    cursor: isPushing || selectedCount === 0 ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(22, 163, 74, 0.25)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Zap size={16} />
                  {isPushing ? 'Broadcasting OTA to AP...' : `Approve & Push to Shelf Tags (${selectedCount})`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
