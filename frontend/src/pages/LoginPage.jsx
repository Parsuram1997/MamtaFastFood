import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChefHat,
  Eye,
  EyeOff,
  Flame,
  Lock,
  LogIn,
  Phone,
  ShoppingCart,
  Store,
  User,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WhatsAppIcon from '../components/WhatsAppIcon';

export default function LoginPage() {
  const { login, requestOtp, verifyOtp } = useAuth();
  const navigate = useNavigate();
  const [loginRole, setLoginRole] = useState('owner');
  const [authMode, setAuthMode] = useState('password'); // 'password' | 'otp'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [brand, setBrand] = useState({ logo_url: null, name: "Mamta's Fastfood", tagline: 'Har Bite Mein Swad!' });
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/settings/public-brand')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setBrand({
          logo_url: data.logo_url || null,
          name: data.restaurant_name || "Mamta's Fastfood",
          tagline: data.tagline || 'Har Bite Mein Swad!',
        });
        setLogoError(false);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      if (authMode === 'otp') {
        if (!otpSent) {
          const res = await requestOtp(otpPhone, 'LOGIN');
          setOtpSent(true);
          if (res.dev_otp) setDevOtpHint(res.dev_otp);
          setInfoMsg(res.message || 'OTP sent to your mobile number.');
        } else {
          await verifyOtp(otpPhone, otpCode, 'LOGIN');
          navigate('/', { replace: true });
        }
      } else {
        await login(username.trim(), password);
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FFF8F0]">
      {/* LEFT HERO PANEL */}
      <div className="relative lg:w-1/2 overflow-hidden bg-gradient-to-br from-[#3B0D06] via-[#991B1B] to-[#EA580C] text-white px-6 py-10 lg:px-14 flex flex-col justify-center items-center text-center">
        <div className="absolute -top-20 -left-20 w-72 h-72 rounded-full bg-amber-400/20 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 right-0 h-44 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />

        {/* Curved orange-white wave divider on desktop */}
        <svg
          viewBox="0 0 120 800"
          preserveAspectRatio="none"
          className="hidden lg:block absolute top-0 right-0 h-full w-20 pointer-events-none"
        >
          <path d="M120,0 L120,800 L20,800 C95,600 -10,250 95,0 Z" fill="#F97316" opacity="0.85" />
          <path d="M120,0 L120,800 L45,800 C110,600 10,250 110,0 Z" fill="#FFF8F0" />
        </svg>

        <div className="relative z-10 max-w-md space-y-6 lg:pr-8">
          {/* Brand Crest */}
          <div className="mx-auto w-32 h-32 rounded-full bg-white p-1.5 ring-4 ring-amber-300/70 shadow-2xl overflow-hidden flex items-center justify-center">
            {brand.logo_url && !logoError ? (
              <img
                src={brand.logo_url}
                alt={brand.name}
                className="w-full h-full object-cover rounded-full"
                onError={() => setLogoError(true)}
              />
            ) : (
              <UtensilsCrossed className="w-14 h-14 text-[#EA580C]" />
            )}
          </div>

          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow">
              {brand.name === "Mamta's Fastfood" ? (
                <>
                  Mamta&apos;s <span className="text-amber-300">Fastfood</span>
                </>
              ) : (
                brand.name
              )}
            </h1>
            <div className="inline-block mt-2 px-5 py-1 rounded-full bg-red-700/80 border border-amber-300/40 text-xs font-bold text-amber-100 shadow">
              {brand.tagline}
            </div>
          </div>

          <p className="text-lg sm:text-xl font-bold leading-snug text-white/95">
            Restaurant Management <br /> &amp; Online Ordering System
          </p>

          {/* 4 Feature Tiles */}
          <div className="grid grid-cols-4 gap-3 pt-2">
            {[
              { label: 'Live Orders', icon: ShoppingCart },
              { label: 'Menu & Products', icon: UtensilsCrossed },
              { label: 'Customers', icon: Users },
              { label: 'Reports', icon: BarChart3 },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.label} className="flex flex-col items-center gap-1.5">
                  <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/20 backdrop-blur-xs flex items-center justify-center shadow-md">
                    <Icon className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-[11px] font-medium text-orange-100 leading-tight">{f.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT LOGIN CARD PANEL */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 bg-gradient-to-br from-[#FFF8F0] via-white to-orange-50">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-orange-100 p-6 sm:p-8 space-y-5">
          {/* Role Switch Pills */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100">
            <button
              type="button"
              onClick={() => setLoginRole('owner')}
              className={`inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                loginRole === 'owner'
                  ? 'bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white shadow'
                  : 'text-stone-600 hover:text-[#1E1410]'
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              Owner Login
            </button>
            <button
              type="button"
              onClick={() => setLoginRole('staff')}
              className={`inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                loginRole === 'staff'
                  ? 'bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white shadow'
                  : 'text-stone-600 hover:text-[#1E1410]'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Staff Login
            </button>
          </div>

          {/* Heading */}
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-2xl font-extrabold text-[#1E1410]">Welcome Back!</h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Login to manage your restaurant, orders and business.
              </p>
            </div>
            <ChefHat className="w-7 h-7 text-orange-200 shrink-0" />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl px-4 py-2.5">
              {error}
            </div>
          )}

          {infoMsg && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium rounded-xl px-4 py-2.5">
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {authMode === 'otp' ? (
              <>
                <div>
                  <label className="block text-xs font-bold text-[#1E1410] mb-1.5">
                    Registered Mobile Number <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={otpPhone}
                      onChange={(e) => setOtpPhone(e.target.value)}
                      placeholder="Enter 10-digit mobile number"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>
                {otpSent && (
                  <div>
                    <label className="block text-xs font-bold text-[#1E1410] mb-1.5">
                      6-Digit OTP {devOtpHint ? <span className="text-emerald-600">(Dev: {devOtpHint})</span> : null}
                    </label>
                    <input
                      type="text"
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Enter 6-digit OTP"
                      className="w-full px-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                )}
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-bold text-[#1E1410] mb-1.5">
                    Mobile Number / User ID <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter mobile number or user ID"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1E1410] mb-1.5">
                    Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPwd ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-[#EA580C]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-stone-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="rounded border-stone-300"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => setInfoMsg('Please contact your Owner / Admin to reset your password or use Mobile OTP Login.')}
                    className="text-[#EA580C] font-semibold hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#F97316] to-[#DC2626] hover:opacity-95 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? 'Signing in...' : 'Login'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-xs text-stone-600">
            <span>Own a restaurant?</span>
            <Link
              to="/register"
              className="px-3 py-1 rounded-lg border border-orange-300 text-[#EA580C] font-bold hover:bg-orange-50 cursor-pointer"
            >
              Start 15-Day Free Trial
            </Link>
            <Link to="/super-admin" className="text-[11px] text-stone-400 hover:text-stone-600 ml-2">
              Super Admin
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
