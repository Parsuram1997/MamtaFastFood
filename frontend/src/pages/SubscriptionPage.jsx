import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Crown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function SubscriptionPage() {
  const { token } = useAuth();
  const [billing, setBilling] = useState(null);
  const [plans, setPlans] = useState([]);
  const [cycle, setCycle] = useState('MONTHLY');
  const [msg, setMsg] = useState('');

  async function loadData() {
    const [bRes, pRes] = await Promise.all([
      fetch('/api/saas/billing/current', { headers: { Authorization: `Bearer ${token}` } }),
      fetch('/api/saas/plans'),
    ]);
    if (bRes.ok) setBilling(await bRes.json());
    if (pRes.ok) setPlans(await pRes.json());
  }

  useEffect(() => {
    loadData();
  }, [token]);

  async function handleSubscribe(planCode) {
    setMsg('');
    const res = await fetch('/api/saas/billing/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ plan_code: planCode, billing_cycle: cycle, gateway: 'UPI' }),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg(`Activated ${data.plan} (${data.invoice_number})`);
      loadData();
    } else {
      setMsg(data.detail || 'Subscription failed');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Subscription & Billing</h1>
          <p className="text-xs text-stone-500">Manage your restaurant plan, trial status and invoices</p>
        </div>
        <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 text-xs font-semibold">
          <button
            onClick={() => setCycle('MONTHLY')}
            className={`px-3 py-1.5 rounded-lg ${cycle === 'MONTHLY' ? 'bg-[#EA580C] text-white' : 'text-stone-600'}`}
          >
            Monthly
          </button>
          <button
            onClick={() => setCycle('YEARLY')}
            className={`px-3 py-1.5 rounded-lg ${cycle === 'YEARLY' ? 'bg-[#EA580C] text-white' : 'text-stone-600'}`}
          >
            Yearly (Save 2 mo)
          </button>
        </div>
      </div>

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 text-sm">{msg}</div>}

      {billing?.tenant && (
        <div className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-orange-100 text-[#EA580C] flex items-center justify-center">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <div className="text-sm font-bold text-stone-900">
                {billing.subscription?.plan_name || 'Trial'} ({billing.tenant.status})
              </div>
              <div className="text-xs text-stone-500">
                Subdomain: {billing.tenant.slug}
                {billing.tenant.status === 'TRIAL' ? ` • ${billing.tenant.trial_days_left} days left in trial` : ''}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.filter((p) => p.code !== 'TRIAL').map((p) => (
          <div key={p.code} className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col justify-between space-y-4">
            <div>
              <div className="text-base font-bold text-stone-900">{p.name}</div>
              <div className="text-xs text-stone-500 mt-1">{p.description}</div>
              <div className="text-2xl font-extrabold text-[#EA580C] mt-3">
                ₹{((cycle === 'YEARLY' ? p.yearly_price_paise : p.monthly_price_paise) / 100).toFixed(0)}
                <span className="text-xs font-normal text-stone-500">/{cycle === 'YEARLY' ? 'yr' : 'mo'}</span>
              </div>
              <ul className="mt-4 space-y-1.5 text-xs text-stone-600">
                {p.features.filter((f) => f.enabled).map((f) => (
                  <li key={f.key} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{f.label}{f.limit_value ? ` (up to ${f.limit_value})` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              onClick={() => handleSubscribe(p.code)}
              className="w-full rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <CreditCard className="w-4 h-4" /> Activate {p.name}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
