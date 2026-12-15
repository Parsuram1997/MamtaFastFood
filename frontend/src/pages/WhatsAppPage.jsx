import { useEffect, useState } from 'react';
import { MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function WhatsAppPage() {
  const { token } = useAuth();
  const [cfg, setCfg] = useState(null);
  const [messages, setMessages] = useState([]);
  const [apiKey, setApiKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [bizNumber, setBizNumber] = useState('');
  const [testNumber, setTestNumber] = useState('919999999999');
  const [testResult, setTestResult] = useState('');

  async function loadData() {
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
      loadData();
    }
  }

  async function runTest() {
    setTestResult('Testing...');
    const res = await fetch(`/api/whatsapp/test?recipient_number=${encodeURIComponent(testNumber)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    setTestResult(`Result: ${data.status}${data.error ? ` (${data.error})` : ''}`);
    loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E1410]">AiSensy WhatsApp Integration</h1>
          <p className="text-xs text-stone-500">Server-side credentials &amp; message delivery logs</p>
        </div>
        {cfg && (
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-orange-100 text-[#EA580C]">
            Status: {cfg.status}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={saveConfig} className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#EA580C]" />
            <h2 className="text-base font-bold text-[#1E1410]">Credentials (Server-Side Only)</h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              AiSensy API Key {cfg?.has_api_key ? '(Configured)' : '(Not Set)'}
            </label>
            <input
              type="password"
              placeholder="Enter new AiSensy API key to update"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Webhook Secret (X-Webhook-Secret) {cfg?.has_webhook_secret ? '(Configured)' : '(Not Set)'}
            </label>
            <input
              type="password"
              placeholder="Enter webhook secret"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Business WhatsApp Number
            </label>
            <input
              type="text"
              placeholder="919876543210"
              value={bizNumber}
              onChange={(e) => setBizNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
          >
            Save Configuration
          </button>
        </form>

        <div className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#EA580C]" />
            <h2 className="text-base font-bold text-[#1E1410]">Test Notification</h2>
          </div>
          <p className="text-xs text-stone-500">
            Webhook Endpoint: <code className="bg-orange-50 px-1.5 py-0.5 rounded">/api/webhooks/aisensy/order</code>
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={testNumber}
              onChange={(e) => setTestNumber(e.target.value)}
              placeholder="919999999999"
              className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-sm"
            />
            <button
              type="button"
              onClick={runTest}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1410] text-white text-xs font-semibold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> Send Test
            </button>
          </div>
          {testResult && <p className="text-xs font-medium text-stone-700">{testResult}</p>}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-orange-100 p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#1E1410] mb-3">Recent WhatsApp Message Logs</h2>
        <div className="space-y-2 text-xs">
          {messages.length === 0 ? (
            <p className="text-stone-500">No messages sent yet.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2 border-b border-stone-100">
                <div>
                  <span className="font-semibold">{m.template_name}</span> → {m.recipient_number}
                  {m.error_message && <p className="text-red-600">{m.error_message}</p>}
                </div>
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    m.status === 'SENT' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}
                >
                  {m.status}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
