import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  FileText,
  LogOut,
  Menu,
  Settings,
  Shield,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AdminAuthGate } from './AdminAuthGate';
import {
  AnalyticsSection,
  AuditLogsSection,
  ContentModulesSection,
  OverviewSection,
  SettingsSection,
  UsersRolesSection,
} from './PanelSections';
import { SecurityThreatsSection } from './SecurityTables';
import {
  adminApiRequest,
  type AdminIdentity,
  type AuthStatusResponse,
  type PanelSection,
} from './types';

interface SecurityCommandPanelProps {
  adminBasePath: string;
}

const NAV_ITEMS: Array<{ id: PanelSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'security', label: 'Security & Threats', icon: ShieldAlert },
  { id: 'users', label: 'Users & Roles', icon: Users },
  { id: 'content', label: 'Content & Modules', icon: BookOpen },
  { id: 'analytics', label: 'Traffic & Analytics', icon: BarChart3 },
  { id: 'audit', label: 'Audit Logs', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const SecurityCommandPanel: React.FC<SecurityCommandPanelProps> = ({ adminBasePath }) => {
  const apiBase = `/api${adminBasePath}`;
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [admin, setAdmin] = useState<AdminIdentity | null>(null);
  const [section, setSection] = useState<PanelSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  const loadStatus = useCallback(async () => {
    const res = await adminApiRequest<AuthStatusResponse>(apiBase, '/auth/status');
    if (res.ok && res.data) {
      setStatus(res.data);
      if (res.data.authenticated && res.data.admin) {
        setAdmin(res.data.admin);
        lastActivityRef.current = Date.now();
      } else {
        setAdmin(null);
      }
    }
  }, [apiBase]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleLogout = useCallback(async () => {
    await adminApiRequest(apiBase, '/auth/logout', { method: 'POST' });
    setAdmin(null);
    loadStatus();
  }, [apiBase, loadStatus]);

  // Client-side idle lock aligned with server-enforced idle timeout
  useEffect(() => {
    if (!admin || !status) return;
    const idleMs = status.idleTimeoutMinutes * 60_000;
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current > idleMs) {
        handleLogout();
      }
    }, 15_000);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
      window.clearInterval(interval);
    };
  }, [admin, status, handleLogout]);

  if (!status) {
    return (
      <div className="min-h-screen bg-[#0B0D12] text-slate-300 flex items-center justify-center text-xs">
        Verifying administrator session...
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminAuthGate
        apiBase={apiBase}
        status={status}
        onAuthenticated={(identity) => {
          setAdmin(identity);
          setStatus((prev) => (prev ? { ...prev, initialized: true, authenticated: true, mfaPending: false, admin: identity } : prev));
          lastActivityRef.current = Date.now();
        }}
        onRefreshStatus={loadStatus}
      />
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B0D12] text-slate-300">
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#6D28D9] flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">SCARVEX Security</p>
            <p className="text-[10px] text-slate-400 truncate">Admin Command Panel</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#6D28D9] text-white'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2.5">
        <div className="px-2.5 py-2 rounded-lg bg-white/5">
          <p className="text-[10px] uppercase tracking-wider text-slate-400">Signed in as</p>
          <p className="text-xs text-white font-mono truncate">{admin.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 h-8 rounded-lg border border-white/10 hover:bg-white/10 text-xs text-slate-300 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full flex bg-[#F8F9FB] text-[#0B0D12]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-black/50" onClick={() => setMobileMenuOpen(false)}>
          <div className="w-64 h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Light Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 sm:px-6 bg-white border-b border-[#E5E7EB] flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[#E5E7EB] text-slate-600"
            >
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-sm font-semibold text-[#0B0D12] truncate">
              SCARVEX LABS · {NAV_ITEMS.find((i) => i.id === section)?.label}
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500 shrink-0">
            <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-[#6D28D9] font-medium">
              MFA Verified
            </span>
            <span className="font-mono hidden md:inline">{status.idleTimeoutMinutes}m idle lock</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {section === 'overview' && (
            <OverviewSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
              onJumpSecurity={() => setSection('security')}
            />
          )}
          {section === 'security' && (
            <SecurityThreatsSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
            />
          )}
          {section === 'users' && (
            <UsersRolesSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
            />
          )}
          {section === 'content' && (
            <ContentModulesSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
            />
          )}
          {section === 'analytics' && (
            <AnalyticsSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
            />
          )}
          {section === 'audit' && (
            <AuditLogsSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
            />
          )}
          {section === 'settings' && (
            <SettingsSection
              apiBase={apiBase}
              admin={admin}
              onUnauthorized={loadStatus}
            />
          )}
        </main>
      </div>
    </div>
  );
};
