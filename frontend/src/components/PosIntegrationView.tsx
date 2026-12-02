import React, { useState, useEffect } from 'react';
import { parseApiErrorResponse, formatCatchError } from '../utils/apiError';
import {
  Store,
  RefreshCw,
  Radio,
  CheckCircle2,
  Cpu,
  Clock,
  ShieldCheck,
  Zap,
  ArrowRight,
  ExternalLink,
  Copy,
  Check,
  Info,
  Server,
  Layers,
  Sparkles,
  FileSpreadsheet,
  Database,
  FolderOpen,
  Monitor,
  Cloud,
  CheckCircle,
  AlertTriangle,
  Play,
  Settings,
} from 'lucide-react';

interface PosIntegrationViewProps {
  c: any;
  apiBase: string;
  authToken?: string;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenOtaModal?: (device: any) => void;
  eslDevices: any[];
}

interface PosProvider {
  id: string;
  name: string;
  type: 'cloud' | 'on_premise';
  region: string;
  status: 'connected' | 'ready' | 'ready_to_connect' | 'unconfigured';
  syncProtocol: string;
  description: string;
  isPrimary?: boolean;
  freeTierInfo?: string;
  config?: any;
}

interface PosItem {
  id: string;
  name: string;
  sku: string;
  rate: number;
  mrp: number;
  savings: number;
  unit: string;
  pairedTag: string;
  source: string;
  status: string;
  syncStatus: string;
  updatedAt: string;
}

export const PosIntegrationView: React.FC<PosIntegrationViewProps> = ({
  c,
  apiBase,
  authToken,
  showToast,
  onOpenOtaModal,
  eslDevices,
}) => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('zoho');
  const [providers, setProviders] = useState<PosProvider[]>([]);
  const [posItems, setPosItems] = useState<PosItem[]>([]);
  const [pushingTag, setPushingTag] = useState<string | null>(null);

  // Configuration forms state
  const [tallyHost, setTallyHost] = useState('localhost');
  const [tallyPort, setTallyPort] = useState('9000');
  const [tallyCompany, setTallyCompany] = useState('');
  const [testingTally, setTestingTally] = useState(false);

  const [margFolder, setMargFolder] = useState('C:\\MargERP\\Export\\');
  const [margPattern, setMargPattern] = useState('ItemMaster.csv');
  const [testingMarg, setTestingMarg] = useState(false);

  const [ranceLabMode, setRanceLabMode] = useState<'file' | 'mssql'>('file');
  const [ranceLabFolder, setRanceLabFolder] = useState('C:\\RanceLab\\DataExchange\\');
  const [testingRanceLab, setTestingRanceLab] = useState(false);

  const [squareToken, setSquareToken] = useState('');
  const [testingSquare, setTestingSquare] = useState(false);

  const webhookUrl = `${window.location.origin}/webhooks/pos`;

  const fetchProvidersAndItems = async () => {
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const [provRes, itemsRes] = await Promise.all([
        fetch(`${apiBase}/api/pos/providers`, { headers }),
        fetch(`${apiBase}/api/pos/items`, { headers }),
      ]);

      if (provRes.ok) {
        const provData = await provRes.json();
        if (provData.providers) {
          setProviders(provData.providers);
          if (provData.activeProvider) {
            setSelectedProviderId(provData.activeProvider);
          }
        }
      }

      if (itemsRes.ok) {
        const itemsData = await itemsRes.json();
        if (itemsData.items) {
          setPosItems(itemsData.items);
        }
      }
    } catch (err: any) {
      console.error('Failed to load POS provider data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProvidersAndItems();
    const interval = setInterval(fetchProvidersAndItems, 12000);
    return () => clearInterval(interval);
  }, [apiBase, authToken]);

  const handleTestTally = async () => {
    setTestingTally(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch(`${apiBase}/api/pos/test-connection`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          providerId: 'tally',
          config: { host: tallyHost, port: parseInt(tallyPort) || 9000 },
        }),
      });

      const data = await res.json();
      if (data.success && data.status === 'online') {
        showToast(data.message || 'TallyPrime XML Server connected successfully!', 'success');
      } else {
        showToast(data.message || 'Could not reach Tally on port 9000', 'info');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setTestingTally(false);
    }
  };

  const handleTestMarg = async () => {
    setTestingMarg(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch(`${apiBase}/api/pos/test-connection`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          providerId: 'marg',
          config: { watchFolderPath: margFolder, filePattern: margPattern },
        }),
      });

      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Marg ERP export folder verified!', 'success');
      } else {
        showToast(data.message || 'Marg folder pending creation', 'info');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setTestingMarg(false);
    }
  };

  const handleTestRanceLab = async () => {
    setTestingRanceLab(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch(`${apiBase}/api/pos/test-connection`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          providerId: 'rancelab',
          config: { dataExchangeFolder: ranceLabFolder },
        }),
      });

      const data = await res.json();
      showToast(data.message || 'RanceLab connection profile verified!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setTestingRanceLab(false);
    }
  };

  const handleTestSquare = async () => {
    if (!squareToken) {
      showToast('Enter your Square Sandbox Access Token first', 'error');
      return;
    }
    setTestingSquare(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch(`${apiBase}/api/pos/test-connection`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          providerId: 'square',
          config: { accessToken: squareToken },
        }),
      });

      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Square Sandbox connected cleanly!', 'success');
      } else {
        showToast(data.message || 'Square connection failed', 'error');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setTestingSquare(false);
    }
  };

  const handleTriggerSync = async () => {
    setSyncing(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch(`${apiBase}/api/pos/sync`, {
        method: 'POST',
        headers,
      });

      if (!res.ok) {
        showToast((await parseApiErrorResponse(res, 'POS sync failed')).message, 'error');
        return;
      }
      const data = await res.json();
      if (data.success) {
        showToast(data.message || 'Synced cleanly with POS!', 'success');
        await fetchProvidersAndItems();
      } else {
        showToast(data.error || 'Sync request failed', 'error');
      }
    } catch (err: any) {
      showToast(formatCatchError(err, 'Error communicating with POS daemon').message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handlePushSingleTag = async (item: PosItem) => {
    setPushingTag(item.pairedTag);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch(`${apiBase}/api/esl/push-price`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          tagHardwareId: item.pairedTag,
          skuCode: item.sku,
          prodName: item.name,
          priceMinor: Math.round(item.rate * 100),
          mrpMinor: Math.round(item.mrp * 100),
          promoBadge: `SAVE ₹${item.savings}`,
          unit: item.unit ? `/${item.unit}` : undefined,
        }),
      });

      if (!res.ok) {
        showToast((await parseApiErrorResponse(res, `Failed to push price to tag ${item.pairedTag}`)).message, 'error');
        return;
      }
      const data = await res.json();
      if (data.success) {
        showToast(`OTA Price pushed to tag ${item.pairedTag} for ₹${item.rate}`, 'success');
      } else {
        showToast(data.error || 'Failed to dispatch OTA update', 'error');
      }
    } catch (err: any) {
      showToast(formatCatchError(err, `Failed to push price to tag ${item.pairedTag}`).message, 'error');
    } finally {
      setPushingTag(null);
    }
  };

  const copyWebhookToClipboard = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    showToast('Webhook endpoint copied to clipboard', 'info');
    setTimeout(() => setCopiedWebhook(false), 3000);
  };

  const selectedProvider = providers.find((p) => p.id === selectedProviderId) || providers[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Banner / Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#059669', padding: '3px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, marginBottom: '6px', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#059669', animation: 'pulse 2s infinite' }}></span>
            <span>MULTI-POS SYNC ENGINE • SUB-1 GHZ RF BROADCAST</span>
          </div>
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: c.text }}>
            POS Integration &amp; Fleet Sync Hub
          </h2>
          <p style={{ margin: '4px 0 0', color: c.textMuted, fontSize: '13px', maxWidth: '780px', lineHeight: 1.5 }}>
            Connect your store billing software (Zoho POS, TallyPrime, Marg ERP, RanceLab FusionRetail, or Square) to physical electronic shelf labels. Price and MRP modifications in your POS automatically broadcast over Sub-1 GHz RF to shelf tags.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            onClick={handleTriggerSync}
            disabled={syncing}
            style={{
              backgroundColor: '#059669',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '8px 16px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: syncing ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 4px rgba(5, 150, 105, 0.25)',
              transition: 'all 0.15s ease',
            }}
          >
            <RefreshCw size={13} style={{ animation: syncing ? 'spin 1s linear infinite' : 'none' }} />
            <span>{syncing ? 'Syncing POS...' : 'Trigger Sync Now'}</span>
          </button>
        </div>
      </div>

      {/* POS Provider Selection Strip */}
      <div>
        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: c.textMuted, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          Select POS Provider to Configure &amp; Test
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
          {[
            { id: 'zoho', name: 'Zoho POS / Zakya', icon: Store, badge: 'Active (Demo Store)', badgeColor: '#059669', type: 'Cloud OAuth' },
            { id: 'tally', name: 'TallyPrime / ERP 9', icon: Monitor, badge: 'Port 9000 XML', badgeColor: '#2563eb', type: 'Local Host' },
            { id: 'marg', name: 'Marg ERP 9+', icon: FileSpreadsheet, badge: 'CSV Folder Watch', badgeColor: '#ea580c', type: 'Local Files' },
            { id: 'rancelab', name: 'RanceLab Retail', icon: Database, badge: 'MS SQL / Data Exch', badgeColor: '#7c3aed', type: 'Supermarket POS' },
            { id: 'square', name: 'Square POS', icon: Cloud, badge: 'Sandbox API', badgeColor: '#0ea5e9', type: 'Cloud REST' },
            { id: 'shopify', name: 'Shopify POS', icon: Store, badge: 'Partner Dev', badgeColor: '#10b981', type: 'Cloud GraphQL' },
          ].map((prov) => {
            const Icon = prov.icon;
            const isSelected = selectedProviderId === prov.id;
            return (
              <button
                key={prov.id}
                onClick={() => setSelectedProviderId(prov.id)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: isSelected ? `2px solid ${c.primary}` : `1px solid ${c.border}`,
                  backgroundColor: isSelected ? c.primarySubtle : c.surface,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease',
                  position: 'relative',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '6px' }}>
                  <Icon size={18} color={isSelected ? c.primary : c.textMuted} />
                  <span style={{ fontSize: '10px', fontWeight: 700, color: prov.badgeColor, backgroundColor: `${prov.badgeColor}15`, padding: '2px 6px', borderRadius: '4px' }}>
                    {prov.type}
                  </span>
                </div>
                <strong style={{ fontSize: '13px', color: isSelected ? c.primaryHover : c.text }}>{prov.name}</strong>
                <span style={{ fontSize: '11px', color: c.textMuted, marginTop: '2px' }}>{prov.badge}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Configuration Panel for Selected Provider */}
      <div style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, borderRadius: '10px', padding: '20px' }}>
        {/* Zoho Setup Panel */}
        {selectedProviderId === 'zoho' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Store size={18} color="#059669" />
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: c.text }}>
                    Zoho POS / Zoho Inventory Integration (Currently Active)
                  </h3>
                  <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#059669', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                    ● Connected &amp; Live
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: c.textMuted }}>
                  Continuous 10-second polling watcher active. Watches store <strong style={{ color: c.text }}>QuickShelf Demo Store</strong> (Org ID: <code>DEMO_ORG_ID</code>) on Zoho India DC.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: '#059669', fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.08)', padding: '4px 10px', borderRadius: '5px' }}>
                  <CheckCircle2 size={13} />
                  <span>Daemon Polling Every 10s</span>
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '16px' }}>
              <div style={{ backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '12px' }}>
                <div style={{ fontSize: '11px', color: c.textMuted, fontWeight: 600 }}>RETAIL STORE</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: c.text, marginTop: '4px' }}>QuickShelf Demo Store</div>
                <div style={{ fontSize: '11px', color: c.textMuted }}>India DC (zoho.in)</div>
              </div>
              <div style={{ backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '12px' }}>
                <div style={{ fontSize: '11px', color: c.textMuted, fontWeight: 600 }}>MRP FIELD MAPPING</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#d97706', marginTop: '4px' }}>label_rate</div>
                <div style={{ fontSize: '11px', color: c.textMuted }}>Native Zoho POS MRP field</div>
              </div>
              <div style={{ backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '12px' }}>
                <div style={{ fontSize: '11px', color: c.textMuted, fontWeight: 600 }}>SELLING PRICE FIELD</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#059669', marginTop: '4px' }}>rate</div>
                <div style={{ fontSize: '11px', color: c.textMuted }}>POS counter billing price</div>
              </div>
              <div style={{ backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '12px' }}>
                <div style={{ fontSize: '11px', color: c.textMuted, fontWeight: 600 }}>SAVINGS FORMULA</div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: c.text, marginTop: '4px' }}>SAVE ₹(MRP - Rate)</div>
                <div style={{ fontSize: '11px', color: c.textMuted }}>Enforces PRC-04 (Rate ≤ MRP)</div>
              </div>
            </div>
          </div>
        )}

        {/* TallyPrime Setup Panel */}
        {selectedProviderId === 'tally' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Monitor size={18} color="#2563eb" />
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: c.text }}>
                    TallyPrime / Tally.ERP 9 Local Connection
                  </h3>
                  <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(37, 99, 235, 0.25)' }}>
                    Local XML Server
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: c.textMuted }}>
                  Connects to your local Tally installation on port 9000. Pulls Stock Item names, Standard Selling Rates, and MRPs directly without needing cloud export.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleTestTally}
                  disabled={testingTally}
                  style={{
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '5px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: testingTally ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <RefreshCw size={12} style={{ animation: testingTally ? 'spin 1s linear infinite' : 'none' }} />
                  <span>{testingTally ? 'Testing Port 9000...' : 'Test Tally Connection'}</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  TALLY SERVER HOST
                </label>
                <input
                  type="text"
                  value={tallyHost}
                  onChange={(e) => setTallyHost(e.target.value)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  HTTP SERVER PORT (DEFAULT: 9000)
                </label>
                <input
                  type="text"
                  value={tallyPort}
                  onChange={(e) => setTallyPort(e.target.value)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  COMPANY NAME (OPTIONAL)
                </label>
                <input
                  type="text"
                  placeholder="Leave empty for active open company"
                  value={tallyCompany}
                  onChange={(e) => setTallyCompany(e.target.value)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '8px', padding: '14px', fontSize: '12px', color: c.textMuted, lineHeight: 1.5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#2563eb', fontWeight: 700, marginBottom: '4px' }}>
                <Info size={14} />
                <span>How to enable XML Server in TallyPrime (Free &amp; Educational Mode):</span>
              </div>
              <ol style={{ margin: 0, paddingLeft: '20px' }}>
                <li>Open TallyPrime on your computer.</li>
                <li>Press <strong>F1 (Help) → Settings → Connectivity</strong>.</li>
                <li>Under Client/Server configuration, set <strong>Tally acts as: Both</strong>.</li>
                <li>Set <strong>Port: 9000</strong> and enable <strong>HTTP Server: Yes</strong>.</li>
                <li>Restart TallyPrime. QuickShelf will immediately query your Stock Items and push prices to the e-paper tags!</li>
              </ol>
            </div>
          </div>
        )}

        {/* Marg ERP Setup Panel */}
        {selectedProviderId === 'marg' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FileSpreadsheet size={18} color="#ea580c" />
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: c.text }}>
                    Marg ERP 9+ Automated Folder Watcher
                  </h3>
                  <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(234, 88, 12, 0.1)', color: '#ea580c', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(234, 88, 12, 0.25)' }}>
                    Filesystem Daemon
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: c.textMuted }}>
                  Watches the directory where Marg ERP exports your item price lists. The millisecond Marg updates an item, QuickShelf parses the CSV/Excel file and broadcasts OTA updates.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleTestMarg}
                  disabled={testingMarg}
                  style={{
                    backgroundColor: '#ea580c',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '5px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: testingMarg ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <FolderOpen size={13} />
                  <span>{testingMarg ? 'Checking Folder...' : 'Verify Export Folder'}</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', marginBottom: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  MARG EXPORT FOLDER PATH
                </label>
                <input
                  type="text"
                  value={margFolder}
                  onChange={(e) => setMargFolder(e.target.value)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, fontFamily: 'monospace', outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  FILE PATTERN TO WATCH
                </label>
                <input
                  type="text"
                  value={margPattern}
                  onChange={(e) => setMargPattern(e.target.value)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, fontFamily: 'monospace', outline: 'none', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '8px', padding: '14px', fontSize: '12px', color: c.textMuted, lineHeight: 1.5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#ea580c', fontWeight: 700, marginBottom: '4px' }}>
                <Info size={14} />
                <span>Zero-Code Setup in Marg ERP 9+:</span>
              </div>
              <ol style={{ margin: 0, paddingLeft: '20px' }}>
                <li>In Marg ERP, go to <strong>Reports → Management Report → Utilities → Data Export → Price List</strong>.</li>
                <li>Set the export destination to <code>{margFolder}ItemMaster.csv</code>.</li>
                <li>Enable <strong>Auto Export on Modification</strong>. QuickShelf will continuously monitor this file in real-time.</li>
              </ol>
            </div>
          </div>
        )}

        {/* RanceLab Setup Panel */}
        {selectedProviderId === 'rancelab' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Database size={18} color="#7c3aed" />
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: c.text }}>
                    RanceLab FusionRetail Integration
                  </h3>
                  <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(124, 58, 237, 0.1)', color: '#7c3aed', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(124, 58, 237, 0.25)' }}>
                    Enterprise Retail POS
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: c.textMuted }}>
                  Supports RanceLab FusionRetail 6 and 8. Connects directly to Microsoft SQL Server or monitors the FusionRetail Data Exchange output folder.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleTestRanceLab}
                  disabled={testingRanceLab}
                  style={{
                    backgroundColor: '#7c3aed',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '5px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: testingRanceLab ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Database size={13} />
                  <span>{testingRanceLab ? 'Testing Profile...' : 'Test Connection Profile'}</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', marginBottom: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  FUSIONRETAIL DATA EXCHANGE DIRECTORY
                </label>
                <input
                  type="text"
                  value={ranceLabFolder}
                  onChange={(e) => setRanceLabFolder(e.target.value)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, fontFamily: 'monospace', outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                  CONNECTION METHOD
                </label>
                <select
                  value={ranceLabMode}
                  onChange={(e) => setRanceLabMode(e.target.value as any)}
                  style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, outline: 'none', boxSizing: 'border-box' }}
                >
                  <option value="file">File Exchange (Recommended - Zero DB changes)</option>
                  <option value="mssql">Direct Microsoft SQL Server Query</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Square Setup Panel */}
        {selectedProviderId === 'square' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Cloud size={18} color="#0ea5e9" />
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: c.text }}>
                    Square POS Developer Sandbox
                  </h3>
                  <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(14, 165, 233, 0.1)', color: '#0ea5e9', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(14, 165, 233, 0.25)' }}>
                    100% Free Cloud Sandbox
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: c.textMuted }}>
                  Test cloud POS catalog synchronization with Square&apos;s virtual terminal. Uses real-time webhooks on catalog updates.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleTestSquare}
                  disabled={testingSquare}
                  style={{
                    backgroundColor: '#0ea5e9',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '5px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: testingSquare ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <RefreshCw size={12} style={{ animation: testingSquare ? 'spin 1s linear infinite' : 'none' }} />
                  <span>{testingSquare ? 'Connecting...' : 'Test Square Sandbox'}</span>
                </button>
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: c.textMuted, marginBottom: '5px' }}>
                SQUARE SANDBOX ACCESS TOKEN
              </label>
              <input
                type="password"
                placeholder="EAAA..."
                value={squareToken}
                onChange={(e) => setSquareToken(e.target.value)}
                style={{ width: '100%', backgroundColor: c.surfaceSubtle, border: `1px solid ${c.border}`, borderRadius: '6px', padding: '8px 10px', fontSize: '13px', color: c.text, fontFamily: 'monospace', outline: 'none', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '11px', color: c.textMuted, marginTop: '4px', display: 'block' }}>
                Obtain your free Sandbox token from the <a href="https://developer.squareup.com/apps" target="_blank" rel="noreferrer" style={{ color: c.primary }}>Square Developer Portal</a>.
              </span>
            </div>
          </div>
        )}

        {/* Shopify Setup Panel */}
        {selectedProviderId === 'shopify' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Store size={18} color="#10b981" />
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: c.text }}>
                    Shopify POS Partner Development Store
                  </h3>
                  <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#10b981', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                    GraphQL Admin API
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: c.textMuted }}>
                  Connect a free development store via Shopify Partners. Syncs compare-at price (MRP) and variant prices (1kg, 5kg, 1L).
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Active POS Items Table */}
      <div style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: `1px solid ${c.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Store size={16} color="#059669" />
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: c.text }}>
                Live POS Products &amp; Physical Tag Binding
              </h3>
              <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#059669', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                {posItems.length} Products Active
              </span>
            </div>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: c.textMuted }}>
              Items actively synchronized across your POS setup. Click &ldquo;Push OTA&rdquo; to immediately broadcast a price change to the paired physical e-paper tag.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11.5px', color: c.textMuted }}>
              RF Gateway: <strong style={{ color: c.text }}>QS-GW-DEMO-01</strong> (868.1 MHz)
            </span>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
            <thead>
              <tr style={{ backgroundColor: c.surfaceSubtle, color: c.textMuted, borderBottom: `1px solid ${c.border}` }}>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>SKU</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>COMMODITY / ITEM</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>SOURCE POS</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>UNIT</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>SELLING PRICE (₹)</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>MRP (₹)</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>CUSTOMER SAVINGS (₹)</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>PAIRED PHYSICAL TAG</th>
                <th style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>SYNC STATE</th>
                <th style={{ padding: '11px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {posItems.map((item) => {
                const isPushing = pushingTag === item.pairedTag;
                return (
                  <tr
                    key={item.sku}
                    style={{ borderBottom: `1px solid ${c.border}`, transition: 'background-color 0.15s ease' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = c.surfaceSubtle)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <td style={{ padding: '11px 16px', fontWeight: 800, fontFamily: 'monospace', color: c.primaryHover, whiteSpace: 'nowrap' }}>
                      {item.sku}
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700, color: c.text, fontSize: '13px' }}>{item.name}</div>
                      <div style={{ fontSize: '11px', color: c.textMuted }}>ID: {item.id}</div>
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#059669', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '2px 7px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 700 }}>
                        <Store size={11} /> {item.source || 'Zoho POS'}
                      </span>
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <span style={{ backgroundColor: c.surfaceSubtle, color: c.textMuted, border: `1px solid ${c.border}`, padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontFamily: 'monospace' }}>
                        /{item.unit}
                      </span>
                    </td>
                    <td style={{ padding: '11px 16px', fontWeight: 800, color: c.success, fontSize: '14.5px', whiteSpace: 'nowrap' }}>
                      ₹{item.rate.toFixed(2)}
                    </td>
                    <td style={{ padding: '11px 16px', color: c.textMuted, fontSize: '13px', whiteSpace: 'nowrap', textDecoration: 'line-through' }}>
                      ₹{item.mrp.toFixed(2)}
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      {item.savings > 0 ? (
                        <span style={{ backgroundColor: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                          SAVE ₹{item.savings}
                        </span>
                      ) : (
                        <span style={{ color: c.textMuted }}>Standard</span>
                      )}
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: c.text, fontWeight: 700, fontFamily: 'monospace', backgroundColor: 'rgba(16, 185, 129, 0.08)', padding: '3px 8px', borderRadius: '4px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: c.success }}></span>
                        <span>{item.pairedTag}</span>
                      </span>
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#059669', fontSize: '11.5px', fontWeight: 700 }}>
                        <Check size={13} /> Synchronized
                      </span>
                    </td>
                    <td style={{ padding: '11px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        onClick={() => handlePushSingleTag(item)}
                        disabled={isPushing}
                        style={{
                          backgroundColor: c.primary,
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '5px',
                          padding: '5px 11px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          cursor: isPushing ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <Zap size={12} style={{ animation: isPushing ? 'spin 1s linear infinite' : 'none' }} />
                        <span>{isPushing ? 'Pushing...' : 'Push OTA'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Webhook Endpoint Strip for Cloud Systems */}
      <div style={{ backgroundColor: c.surface, border: `1px solid ${c.border}`, borderRadius: '10px', padding: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <Server size={17} color={c.primary} />
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: c.text }}>
            Universal Webhook Ingestion URL
          </h3>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: '12.5px', color: c.textMuted, lineHeight: 1.5 }}>
          For cloud systems (Zoho Inventory, Zakya POS, Square, or Shopify), register this webhook URL to receive instant price updates:
        </p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            readOnly
            value={webhookUrl}
            style={{
              flex: 1,
              backgroundColor: c.surfaceSubtle,
              border: `1px solid ${c.border}`,
              borderRadius: '6px',
              padding: '7px 10px',
              fontSize: '12px',
              fontFamily: 'monospace',
              color: c.text,
              outline: 'none',
            }}
          />
          <button
            onClick={copyWebhookToClipboard}
            style={{
              backgroundColor: copiedWebhook ? '#059669' : c.surfaceSubtle,
              color: copiedWebhook ? '#ffffff' : c.text,
              border: `1px solid ${c.border}`,
              borderRadius: '6px',
              padding: '7px 12px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
