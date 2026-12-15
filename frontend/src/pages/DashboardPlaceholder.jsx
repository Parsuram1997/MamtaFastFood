import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function DashboardPlaceholder({ title = 'Dashboard' }) {
  const { user } = useAuth();

  return (
    <div className="w-full space-y-6">
      <div className="bg-white rounded-xl border border-orange-100 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <ShieldCheck className="w-6 h-6 text-[#EA580C]" />
          <h1 className="text-xl font-bold text-[#1E1410]">{title}</h1>
        </div>
        <p className="text-sm text-stone-600">
          Welcome, <span className="font-semibold">{user?.full_name}</span> ({user?.role?.name}).
        </p>
        <p className="text-xs text-stone-500 mt-2">
          Phase 1 (Project Foundation, Database &amp; Authentication) is active. Upcoming phases will populate this module.
        </p>
      </div>
    </div>
  );
}
