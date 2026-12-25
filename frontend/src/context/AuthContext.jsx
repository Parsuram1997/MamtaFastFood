import { createContext, useContext, useEffect, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('mamta_token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setUser(data);
        } else {
          localStorage.removeItem('mamta_token');
          setToken(null);
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    loadUser();
  }, [token]);

  async function login(username, password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || 'Login failed');
    }
    localStorage.setItem('mamta_token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  }

  async function requestOtp(phone, purpose = 'LOGIN') {
    const res = await fetch('/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, purpose }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to send OTP');
    return data;
  }

  async function verifyOtp(phone, otp, purpose = 'LOGIN', tenantId = null) {
    const res = await fetch('/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp, purpose, tenant_id: tenantId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'OTP verification failed');
    if (data.access_token && data.user) {
      localStorage.setItem('mamta_token', data.access_token);
      setToken(data.access_token);
      setUser(data.user);
    }
    return data;
  }

  async function switchTenant(tenantId) {
    const res = await fetch('/api/auth/switch-tenant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ tenant_id: tenantId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to switch restaurant');
    localStorage.setItem('mamta_token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  }

  function setAuthSession(accessToken, userObj) {
    localStorage.setItem('mamta_token', accessToken);
    setToken(accessToken);
    setUser(userObj);
  }

  function logout() {
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    localStorage.removeItem('mamta_token');
    setToken(null);
    setUser(null);
  }

  const isOwner = user?.role?.name === 'OWNER';

  function hasPermission(module, action = 'view') {
    if (!user) return false;
    if (isOwner) return true;
    return Boolean(user?.permissions?.[module]?.[action]);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isOwner,
        hasPermission,
        login,
        requestOtp,
        verifyOtp,
        switchTenant,
        setAuthSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
