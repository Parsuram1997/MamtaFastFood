import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Check,
  CheckCircle2,
  ChefHat,
  Cloud,
  CreditCard,
  Crown,
  Headphones,
  Layers,
  Link2,
  Mail,
  Rocket,
  ShieldCheck,
  Smartphone,
  Sprout,
  Store,
  User,
  UserCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function RegisterRestaurantPage() {
  const { setAuthSession, requestOtp } = useAuth();
  const navigate = useNavigate();

  const [restaurantName, setRestaurantName] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [subCheck, setSubCheck] = useState(null);
  const [plans, setPlans] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState('TRIAL');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch('/api/saas/plans')
      .then((r) => (r.ok ? r.json() : []))
      .then(setPlans)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const clean = subdomain.trim().toLowerCase();
    if (clean.length < 3) {
      setSubCheck(null);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/saas/check-subdomain?slug=${encodeURIComponent(clean)}`)
        .then(async (r) => {
          const data = await r.json();
          if (!r.ok) {
            setSubCheck({ available: false, error: data.detail || 'Invalid subdomain' });
          } else {
            setSubCheck(data);
          }
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [subdomain]);

  function handleNameChange(val) {
    const prevAuto = restaurantName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    setRestaurantName(val);
    if (!subdomain || subdomain === prevAuto) {
      setSubdomain(val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    }
  }

  async function handleSendOtp() {
    setError('');
    try {
      const res = await requestOtp(ownerPhone, 'SIGNUP');
      setOtpSent(true);
      if (res.dev_otp) setDevOtpHint(res.dev_otp);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/saas/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurant_name: restaurantName,
          subdomain,
          owner_name: ownerName,
          owner_phone: ownerPhone,
          owner_email: ownerEmail || null,
          otp: otp || null,
          plan_code: selectedPlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Registration failed');
      setAuthSession(data.access_token, data.user);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const paidPlans = plans.filter((p) => p.code !== 'TRIAL');
  const displayPlans = paidPlans.length > 0
    ? paidPlans
    : [
        { code: 'STARTER', name: 'Starter Plan', description: 'Essential tools for small restaurants', monthly_price_paise: 99900 },
        { code: 'GROWTH', name: 'Growth Plan', description: 'Advanced features for growing business', monthly_price_paise: 199900 },
        { code: 'ENTERPRISE', name: 'Enterprise Plan', description: 'Multi-branch & complete control', monthly_price_paise: 399900 },
      ];

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-[#FFFDF9] via-[#FFF6EC] to-[#FFE7CC] relative overflow-x-hidden">
      {/* Crisp Curved Orange Waves (Top-Right & Bottom-Left) */}
      <svg
        viewBox="0 0 500 300"
        className="pointer-events-none fixed top-0 right-0 w-[420px] h-[240px] z-0"
        preserveAspectRatio="none"
      >
        <path d="M160,0 C250,90 360,110 500,190 L500,0 Z" fill="url(#topOrangeGrad)" />
        <defs>
          <linearGradient id="topOrangeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FB923C" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0.95" />
          </linearGradient>
        </defs>
      </svg>
      <svg
        viewBox="0 0 700 260"
        className="pointer-events-none fixed bottom-0 left-0 w-[560px] h-[200px] z-0"
        preserveAspectRatio="none"
      >
        <path d="M0,70 C190,40 360,165 650,260 L0,260 Z" fill="url(#bottomOrangeGrad)" />
        <defs>
          <linearGradient id="bottomOrangeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FF8A00" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0.9" />
          </linearGradient>
        </defs>
      </svg>

      {/* Top Navigation Bar */}
      <header className="relative z-20 bg-white/90 backdrop-blur border-b border-orange-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#FF7A18] to-[#EA580C] text-white flex items-center justify-center shadow-md shadow-orange-500/25">
              <ChefHat className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <div className="text-lg font-extrabold text-[#EA580C] tracking-tight">Mama&apos;s Fastfood</div>
              <div className="text-[11px] font-medium text-stone-500">Restaurant Management SaaS</div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600">
            <a href="#features" className="hover:text-[#EA580C] transition">Features</a>
            <a href="#pricing" className="hover:text-[#EA580C] transition">Pricing</a>
            <a href="#how-it-works" className="hover:text-[#EA580C] transition">How It Works</a>
            <a href="#support" className="hover:text-[#EA580C] transition">Support</a>
          </nav>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-stone-500">Already have an account?</span>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-white px-4 py-2 text-xs font-bold text-[#EA580C] hover:bg-orange-50 transition shadow-sm"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Main 3-Column Content */}
      <main className="relative z-10 flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-[1.02fr_1.32fr_0.96fr] gap-6 lg:gap-7 items-start w-full">
          {/* LEFT COLUMN: Hero + Feature Pills + Mini Preview + Food Platter */}
          <div id="features" className="space-y-5 pt-1">
            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-stone-900 leading-[1.15] tracking-tight">
                Run Your Restaurant
                <br />
                Smarter &amp;{' '}
                <span className="relative inline-block text-[#EA580C] italic">
                  Grow Faster
                  <svg viewBox="0 0 180 12" className="w-full h-2.5 -mt-1 text-amber-400" preserveAspectRatio="none">
                    <path d="M2 9 Q90 1 178 7" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                All-in-one Restaurant Management Platform for Dine-In, Takeaway, Delivery &amp; Online Orders
              </p>
            </div>

            {/* 2x3 Feature Pills */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                'POS & Billing',
                'Kitchen Order (KDS)',
                'Table Management',
                'Inventory & Recipe',
                'Finance & Reports',
                'Online Storefront',
              ].map((feat) => (
                <div
                  key={feat}
                  className="bg-white/95 rounded-xl border border-orange-100/80 px-3 py-2.5 shadow-sm flex items-center gap-2 text-xs font-semibold text-stone-800"
                >
                  <span className="w-4 h-4 rounded-full bg-gradient-to-br from-[#FF8A00] to-[#EA580C] text-white flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span className="truncate">{feat}</span>
                </div>
              ))}
            </div>

            {/* Live Software Preview Card + Food Platter (Nano Banana) */}
            <div className="relative pt-2 pb-16 hidden sm:block">
              {/* Laptop Frame */}
              <div className="bg-stone-900 rounded-2xl p-2 shadow-2xl border border-stone-800 max-w-[340px]">
                <div className="flex items-center gap-1 px-1.5 pb-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-400" />
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                </div>
                <div className="bg-white rounded-xl overflow-hidden border border-stone-700">
                  <img
                    src="/images/preview-dashboard.png"
                    alt="Admin Dashboard Preview"
                    className="w-full h-44 object-cover object-top"
                  />
                </div>
              </div>

              {/* Overlapping Mobile Storefront Frame */}
              <div className="absolute top-10 right-0 w-28 bg-stone-900 rounded-2xl p-1.5 shadow-2xl border border-stone-700 z-10">
                <div className="mx-auto w-8 h-1 rounded-full bg-stone-700 mb-1" />
                <div className="bg-white rounded-xl overflow-hidden">
                  <img
                    src="/images/preview-mobile.jpg"
                    alt="Mobile Storefront Preview"
                    className="w-full h-44 object-cover object-top"
                  />
                </div>
              </div>

              {/* Nano Banana Fast-Food Platter */}
              <div className="relative -mt-12 -ml-4 z-20 w-[330px] pointer-events-none">
                <img
                  src="/images/food-platter.jpg"
                  alt="Fast Food Platter"
                  className="w-full h-36 object-contain mix-blend-multiply drop-shadow-xl"
                />
              </div>
            </div>
          </div>

          {/* CENTER COLUMN: Main Registration Card */}
          <div id="how-it-works">
            <form
              onSubmit={handleSubmit}
              className="bg-white rounded-3xl border border-orange-100 shadow-2xl shadow-orange-950/10 p-6 sm:p-8 space-y-4"
            >
              <div className="text-center space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-100 to-orange-100 border border-orange-200 px-3.5 py-1 text-xs font-bold text-[#C2410C]">
                  <Rocket className="w-3.5 h-3.5 text-[#EA580C]" />
                  Start Your 15-Day Free Trial
                </div>
                <h2 className="text-xl sm:text-[23px] font-extrabold text-stone-900 tracking-tight whitespace-nowrap">
                  Create Your Restaurant Account
                </h2>
                <p className="text-xs text-stone-500">
                  Get full access for 15 days, no credit card required.
                </p>
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-3.5 py-2.5">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Restaurant Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={restaurantName}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="e.g. Spice Garden"
                      className="w-full rounded-xl border border-stone-200 bg-stone-50/50 pl-9 pr-3 py-2.5 text-xs focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Subdomain <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center rounded-xl border border-stone-200 bg-stone-50/50 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500 focus-within:border-orange-500 overflow-hidden">
                    <Link2 className="w-3.5 h-3.5 text-stone-400 ml-2.5 shrink-0" />
                    <input
                      type="text"
                      required
                      value={subdomain}
                      onChange={(e) => setSubdomain(e.target.value.toLowerCase())}
                      placeholder="spicegarden"
                      className="w-full bg-transparent px-2 py-2.5 text-xs focus:outline-none min-w-0"
                    />
                    <span className="pr-2.5 text-[11px] font-semibold text-stone-500 shrink-0">.mamtafood.in</span>
                  </div>
                  {subCheck && (
                    <p className={`mt-1 text-[11px] flex items-center gap-1 ${subCheck.available ? 'text-emerald-600' : 'text-red-600'}`}>
                      {subCheck.available ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {subCheck.available ? 'Available' : subCheck.error || 'Already taken'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Owner Full Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-xl border border-stone-200 bg-stone-50/50 pl-9 pr-3 py-2.5 text-xs focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Owner Email (Optional)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      placeholder="owner@restaurant.in"
                      className="w-full rounded-xl border border-stone-200 bg-stone-50/50 pl-9 pr-3 py-2.5 text-xs focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Mobile Number <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50/50 pl-9 pr-3 py-2.5 text-xs focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || (subCheck && !subCheck.available)}
                className="w-full rounded-xl bg-gradient-to-r from-[#FF7A18] to-[#EA580C] hover:opacity-95 text-white font-bold py-3 text-sm shadow-lg shadow-orange-500/30 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Rocket className="w-4 h-4" />
                {submitting ? 'Creating Your Restaurant...' : 'Launch 15-Day Free Trial'}
              </button>

              {/* Trust Strip inside Card */}
              <div className="pt-3 border-t border-stone-100 grid grid-cols-3 gap-2 text-center">
                <div className="flex flex-col items-center gap-1 text-[11px] font-semibold text-stone-600">
                  <CreditCard className="w-4 h-4 text-[#EA580C]" />
                  <span>No Credit Card Required</span>
                </div>
                <div className="flex flex-col items-center gap-1 text-[11px] font-semibold text-stone-600 border-x border-stone-100 px-1">
                  <Zap className="w-4 h-4 text-[#EA580C]" />
                  <span>Setup in 2 Minutes</span>
                </div>
                <div className="flex flex-col items-center gap-1 text-[11px] font-semibold text-stone-600">
                  <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
                  <span>Cancel Anytime During Trial</span>
                </div>
              </div>
            </form>
          </div>

          {/* RIGHT COLUMN: Included in Free Trial + Plans + Trust */}
          <div id="pricing" className="space-y-4">
            {/* Included in Your Free Trial Card */}
            <div className="relative bg-white rounded-2xl border border-orange-100 shadow-lg shadow-orange-950/5 p-5 overflow-hidden">
              <div className="absolute top-0 right-5 w-7 h-8 bg-gradient-to-b from-[#FF8A00] to-[#EA580C] rounded-b-md flex items-center justify-center text-white shadow">
                <Crown className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-center gap-2 font-extrabold text-stone-900 text-sm mb-3">
                <Crown className="w-4 h-4 text-amber-500" />
                Included in Your Free Trial
              </div>
              <ul className="space-y-2 text-xs font-medium text-stone-700">
                {[
                  '15-Day Full Feature Access',
                  'Your Own Restaurant Subdomain',
                  'POS, KDS, Tables, Inventory & Finance',
                  'Online Ordering Storefront',
                  'No Credit Card Required',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Plans After Trial */}
            <div className="bg-white rounded-2xl border border-orange-100 shadow-lg shadow-orange-950/5 p-5 space-y-3">
              <div className="flex items-center gap-2 font-extrabold text-stone-900 text-sm">
                <Layers className="w-4 h-4 text-[#EA580C]" />
                Plans After Trial
              </div>
              <div className="space-y-2.5">
                {displayPlans.map((p, idx) => {
                  const isSelected = selectedPlan === p.code;
                  const iconBox =
                    idx === 0
                      ? { bg: 'bg-emerald-100 text-emerald-600', Icon: Sprout }
                      : idx === 1
                        ? { bg: 'bg-blue-100 text-blue-600', Icon: BarChart3 }
                        : { bg: 'bg-purple-100 text-purple-600', Icon: Crown };
                  const PlanIcon = iconBox.Icon;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => setSelectedPlan(p.code)}
                      className={`w-full text-left rounded-xl border p-3 transition flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? 'border-[#EA580C] bg-orange-50/70 ring-1 ring-[#EA580C]'
                          : 'border-stone-200 hover:border-orange-200 hover:bg-stone-50/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl ${iconBox.bg} flex items-center justify-center shrink-0`}>
                          <PlanIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-900">{p.name}</div>
                          <div className="text-[11px] text-stone-500 truncate">{p.description}</div>
                        </div>
                      </div>
                      <div className="text-xs font-extrabold text-[#EA580C] shrink-0">
                        ₹{Math.round((p.monthly_price_paise || 0) / 100)}
                        <span className="font-semibold text-stone-500">/mo</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Support / Reliability Card */}
            <div id="support" className="bg-white rounded-2xl border border-orange-100 shadow-sm p-4 grid grid-cols-3 gap-2 text-center">
              <div className="flex flex-col items-center gap-1 text-[11px] font-semibold text-stone-700">
                <Headphones className="w-4 h-4 text-teal-600" />
                <span>Dedicated Support</span>
              </div>
              <div className="flex flex-col items-center gap-1 text-[11px] font-semibold text-stone-700 border-x border-stone-100 px-1">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <span>Secure &amp; Reliable</span>
              </div>
              <div className="flex flex-col items-center gap-1 text-[11px] font-semibold text-stone-700">
                <Cloud className="w-4 h-4 text-teal-600" />
                <span>Built for All Restaurant Types</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
