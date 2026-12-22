import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Link2,
  Phone,
  RefreshCw,
  Save,
  Send,
  Shield,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from '../components/WhatsAppIcon';

export default function WhatsAppPage() {
  const { token } = useAuth();
  const [cfg, setCfg] = useState(null);
  const [messages, setMessages] = useState([]);
  const [apiKey, setApiKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [bizNumber, setBizNumber] = useState('');
  const [testNumber, setTestNumber] = useState('919999999999');
  const [testResult, setTestResult] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const [cRes, mRes] = await Promise.all([
        fetch('/api/whatsapp/integration', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/whatsapp/messages', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (cRes.ok) {
        const data = await cRes.json();
        setCfg(data);
        setBizNumber(data.business_whatsapp_number || '');
      }
      if (mRes.ok) setMessages(await mRes.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [token]);

  async function saveConfig(e) {
    e.preventDefault();
    const res = await fetch('/api/whatsapp/integration', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        api_key: apiKey || undefined,
        webhook_secret: webhookSecret || undefined,
        business_whatsapp_number: bizNumber,
      }),
    });
    if (res.ok) {
      setApiKey('');
      setWebhookSecret('');
      setTestResult('Configuration saved!');
      loadData();
    }
  }

  async function sendTest() {
    setTestResult('');
    const res = await fetch('/api/whatsapp/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ to_number: testNumber }),
    });
    if (res.ok) {
      setTestResult('Test message sent!');
      loadData();
    } else {
      setTestResult('Failed to send test message');
    }
  }

  function copyWebhook() {
    navigator.clipboard?.writeText('/api/webhooks/aisensy/order');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const isConnected = Boolean(cfg?.is_connected || cfg?.api_key_set);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <WhatsAppIcon className="w-9 h-9 shrink-0" />
          <div>
            <h1 className="text-2xl font-bold text-[#1E1410]">AiSensy WhatsApp Integration</h1>
            <p className="text-xs text-stone-500">Connect, configure and manage your AiSensy WhatsApp automation</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold ${
            isConnected ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-red-500'}`} />
          Status: {isConnected ? 'CONNECTED' : 'NOT CONNECTED'}
        </span>
      </div>

      {/* 2-Column Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Credentials */}
        <form onSubmit={saveConfig} className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-2xs flex flex-col justify-between">
          <div className="bg-gradient-to-r from-orange-50 via-amber-50/60 to-orange-100/70 px-5 py-4 border-b border-orange-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#EA580C] text-white flex items-center justify-center shrink-0 shadow-xs">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1E1410]">Credentials (Server-Side Only)</h2>
                <p className="text-xs text-stone-500">Add your AiSensy credentials to enable WhatsApp order automation</p>
              </div>
            </div>
            <WhatsAppIcon className="w-7 h-7 opacity-80 shrink-0" />
          </div>

          <div className="p-5 space-y-4">
            <div className="space-y-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#1E1410] mb-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#EA580C]" /> AiSensy API Key *
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    placeholder="Enter your AiSensy API key (e.g. AS-xxxxxxxx)"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="w-full pr-9 pl-3 py-2 rounded-lg border border-stone-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-600 cursor-pointer"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#1E1410] mb-1">
                  <Shield className="w-3.5 h-3.5 text-amber-600" /> Webhook Secret (X-Webhook-Secret) *
                </label>
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    placeholder="Enter webhook secret"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    className="w-full pr-9 pl-3 py-2 rounded-lg border border-stone-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((s) => !s)}
                    className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-600 cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#1E1410] mb-1">
                  <WhatsAppIcon className="w-3.5 h-3.5" /> Business WhatsApp Number *
                </label>
                <input
                  type="text"
                  placeholder="Enter business WhatsApp number (e.g. 919876543210)"
                  value={bizNumber}
                  onChange={(e) => setBizNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Configuration
            </button>
          </div>
        </form>

        {/* Right: Test Notification */}
        <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-2xs flex flex-col justify-between">
          <div className="bg-gradient-to-r from-emerald-50/80 via-teal-50/50 to-emerald-100/60 px-5 py-4 border-b border-emerald-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <FlaskConical className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1E1410]">Test Notification</h2>
                <p className="text-xs text-stone-500">Send a test WhatsApp message using your configured webhook</p>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E1410] mb-1">Webhook Endpoint</label>
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-50/70 border border-orange-100 text-xs font-mono text-[#1E1410]">
                  <Link2 className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                  <span>/api/webhooks/aisensy/order</span>
                </div>
                <button
                  type="button"
                  onClick={copyWebhook}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E1410] mb-1">Send Test To (WhatsApp Number)</label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Phone className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={testNumber}
                    onChange={(e) => setTestNumber(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-stone-200 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={sendTest}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Test
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-emerald-900">Test Message Preview</p>
                <p className="text-emerald-800 mt-0.5">
                  {testResult || '"This is a test message from Mamta Fast Food Center. Your AiSensy integration is working!"'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent WhatsApp Message Logs */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-[#EA580C]" />
            <div>
              <h2 className="text-sm font-bold text-[#1E1410]">Recent WhatsApp Message Logs</h2>
              <p className="text-[11px] text-stone-500">Latest webhook events and notifications from AiSensy</p>
            </div>
          </div>
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-orange-50/50 text-stone-500 uppercase text-[11px] border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3">#</th>
                <th className="text-left px-4 py-3">Date &amp; Time</th>
                <th className="text-left px-4 py-3">Event</th>
                <th className="text-left px-4 py-3">WhatsApp Number</th>
                <th className="text-left px-4 py-3">Order ID</th>
                <th className="text-left px-4 py-3">Message</th>
                <th className="text-left px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-stone-400">
                    No WhatsApp message logs yet.
                  </td>
                </tr>
              ) : (
                messages.map((m, idx) => {
                  const rawDt = m.created_at;
                  const utcStr = typeof rawDt === 'string' && !rawDt.endsWith('Z') && !rawDt.includes('+') ? `${rawDt}Z` : rawDt;
                  const isFailed = (m.status || '').toUpperCase() === 'FAILED';
                  return (
                    <tr key={m.id || idx} className="hover:bg-orange-50/20">
                      <td className="px-4 py-3 text-stone-500">{idx + 1}</td>
                      <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                        {utcStr ? new Date(utcStr).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-700 font-semibold text-[10px]">
                          {m.event_type || m.template_name || 'Message'}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-stone-700">
                          <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                          {m.recipient_number || m.whatsapp_number || '-'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#1E1410] whitespace-nowrap">
                        {m.order_number ? `#${m.order_number}` : m.order_id ? `#${m.order_id}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-stone-600 max-w-xs truncate" title={m.error_message || m.message_body || m.template_name || ''}>
                        {m.message_body || m.error_message || (m.template_name ? `Template: ${m.template_name}` : '-')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${isFailed ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          <CheckCircle2 className="w-3 h-3" />
                          {m.status || 'Success'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
