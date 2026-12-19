import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BookMarked,
  Compass,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { auth, logOut } from './lib/firebase.ts';
import { apiRequest } from './lib/api.ts';
import type { UserProfile, WorkspaceSummary } from './types.ts';
import { EmptyState, ErrorBanner, Modal, ToastProvider, useToast } from './components/ui.tsx';
import { AuthScreen } from './views/AuthScreen.tsx';
import { OverviewView } from './views/OverviewView.tsx';
import { ContentLibraryView } from './views/ContentLibraryView.tsx';
import { BrandVoiceView } from './views/BrandVoiceView.tsx';
import { MemoryLabView } from './views/MemoryLabView.tsx';
import { StrategyStudioView } from './views/StrategyStudioView.tsx';
import { TeamSettingsView } from './views/TeamSettingsView.tsx';

type NavTab = 'overview' | 'content' | 'voice' | 'memory' | 'strategies' | 'team';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'content', label: 'Content Library', icon: FileText },
  { id: 'voice', label: 'Brand Voice', icon: BookMarked },
  { id: 'memory', label: 'Hindsight Memory', icon: Database },
  { id: 'strategies', label: 'Strategy Studio', icon: Compass },
  { id: 'team', label: 'Workspace & Team', icon: Settings },
];

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Overview',
  content: 'Content Library',
  voice: 'Brand Voice',
  memory: 'Hindsight Memory',
  strategies: 'Strategy Studio',
  team: 'Workspace & Team',
};

function MeridianShell() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWsId, setActiveWsId] = useState<number | null>(null);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [createWsOpen, setCreateWsOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const { pushToast } = useToast();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
      if (!u) {
        setProfile(null);
        setWorkspaces([]);
        setActiveWsId(null);
      }
    });
    return () => unsub();
  }, []);

  const loadAccount = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingWorkspaces(true);
    setLoadError(null);
    try {
      const res = await apiRequest<{ user: UserProfile; workspaces: WorkspaceSummary[] }>('/api/me');
      setProfile(res.data.user);
      setWorkspaces(res.data.workspaces);
      setActiveWsId((current) => {
        if (current && res.data.workspaces.some((w) => w.id === current)) return current;
        return res.data.workspaces[0]?.id ?? null;
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load your workspaces.');
    } finally {
      setLoadingWorkspaces(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (firebaseUser) loadAccount();
  }, [firebaseUser, loadAccount]);

  async function handleSignOut() {
    try {
      await logOut();
    } catch {
      pushToast('Could not sign out. Please try again.', 'error');
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAF9]">
        <p className="font-display text-lg text-zinc-600">Loading Meridian…</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen />;
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWsId) ?? null;

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-zinc-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-zinc-200">
        <div className="px-6 py-5 border-b border-zinc-200">
          <span className="font-display text-2xl font-semibold tracking-tight text-zinc-950 whitespace-nowrap">
            Meridian
          </span>
        </div>

        <div className="px-4 py-4 border-b border-zinc-200 space-y-2">
          <label htmlFor="ws-switcher" className="block px-1 text-[11px] font-medium text-zinc-500">
            Brand workspace
          </label>
          <select
            id="ws-switcher"
            value={activeWsId ?? ''}
            onChange={(e) => {
              setActiveWsId(Number(e.target.value));
              setRefreshKey((k) => k + 1);
            }}
            className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAFAF9] border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          >
            {workspaces.length === 0 ? (
              <option value="">No workspace yet</option>
            ) : (
              workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.role})
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={() => setCreateWsOpen(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Brand Workspace
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-zinc-100 text-zinc-950 font-medium'
                    : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-900 truncate">
              {profile?.displayName || firebaseUser.displayName || 'Account'}
            </p>
            <p className="text-[11px] text-zinc-500 truncate">{firebaseUser.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="p-1.5 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-md transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-zinc-200">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <span className="font-display text-xl font-semibold text-zinc-950">Meridian</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-3 border-b border-zinc-200 space-y-2">
              <select
                value={activeWsId ?? ''}
                onChange={(e) => {
                  setActiveWsId(Number(e.target.value));
                  setRefreshKey((k) => k + 1);
                  setMobileMenuOpen(false);
                }}
                aria-label="Select brand workspace"
                className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAFAF9] border border-zinc-200 rounded-md"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setCreateWsOpen(true);
                }}
                className="w-full py-1.5 text-xs font-medium border border-zinc-200 rounded-md"
              >
                + New Workspace
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-md ${
                      activeTab === item.id
                        ? 'bg-zinc-100 text-zinc-950 font-medium'
                        : 'text-zinc-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-zinc-200 flex items-center justify-between">
              <span className="text-xs text-zinc-600 truncate">{firebaseUser.email}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-xs font-medium text-zinc-800 whitespace-nowrap"
              >
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-[#FAFAF9]/95 backdrop-blur-sm border-b border-zinc-200 px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 text-zinc-700 hover:bg-zinc-100 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm text-zinc-500 truncate">
              <span className="hidden sm:inline">{activeWorkspace?.name ?? 'Workspaces'} / </span>
              <span className="font-medium text-zinc-950">{TAB_TITLES[activeTab]}</span>
            </p>
          </div>
          <div className="shrink-0">
            {activeWorkspace && (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'strategies' ? 'memory' : 'strategies')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                {activeTab === 'strategies' ? 'Inspect Memory' : 'New Strategy'}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8">
          {loadError && (
            <div className="mb-6">
              <ErrorBanner message={loadError} onRetry={loadAccount} />
            </div>
          )}

          {loadingWorkspaces ? (
            <div className="space-y-4">
              <div className="h-6 w-48 bg-zinc-200/60 rounded animate-pulse" />
              <div className="h-64 bg-white border border-zinc-200 rounded-lg animate-pulse" />
            </div>
          ) : !activeWorkspace ? (
            <EmptyState
              title="Create your first brand workspace"
              description="Each brand gets its own isolated Hindsight memory bank, voice profile, content library, and strategy history. Optionally load the Fieldnote Press sample dataset to see memory recall and strategy evolution right away."
              actionLabel="Create Brand Workspace"
              onAction={() => setCreateWsOpen(true)}
            />
          ) : (
            <div key={`${activeWorkspace.id}-${refreshKey}`}>
              {activeTab === 'overview' && (
                <OverviewView
                  workspaceId={activeWorkspace.id}
                  workspaceRole={activeWorkspace.role}
                  onNavigate={(t) => setActiveTab(t)}
                  onWorkspaceDataChanged={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activeTab === 'content' && (
                <ContentLibraryView
                  workspaceId={activeWorkspace.id}
                  workspaceRole={activeWorkspace.role}
                />
              )}
              {activeTab === 'voice' && (
                <BrandVoiceView
                  workspaceId={activeWorkspace.id}
                  workspaceRole={activeWorkspace.role}
                />
              )}
              {activeTab === 'memory' && (
                <MemoryLabView
                  workspaceId={activeWorkspace.id}
                  workspaceRole={activeWorkspace.role}
                />
              )}
              {activeTab === 'strategies' && (
                <StrategyStudioView
                  workspaceId={activeWorkspace.id}
                  workspaceRole={activeWorkspace.role}
                />
              )}
              {activeTab === 'team' && (
                <TeamSettingsView
                  workspace={activeWorkspace}
                  onWorkspaceUpdated={(patch) => {
                    setWorkspaces((prev) =>
                      prev.map((w) => (w.id === activeWorkspace.id ? { ...w, ...patch } : w)),
                    );
                  }}
                  onWorkspaceDeleted={() => {
                    setWorkspaces((prev) => {
                      const next = prev.filter((w) => w.id !== activeWorkspace.id);
                      setActiveWsId(next[0]?.id ?? null);
                      return next;
                    });
                    setActiveTab('overview');
                  }}
                />
              )}
            </div>
          )}
        </main>
      </div>

      <CreateWorkspaceModal
        open={createWsOpen}
        onClose={() => setCreateWsOpen(false)}
        onCreated={(ws) => {
          setWorkspaces((prev) => [ws, ...prev]);
          setActiveWsId(ws.id);
          setActiveTab('overview');
          setCreateWsOpen(false);
          setRefreshKey((k) => k + 1);
        }}
      />
    </div>
  );
}

function CreateWorkspaceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (ws: WorkspaceSummary) => void;
}) {
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('B2B SaaS');
  const [description, setDescription] = useState('');
  const [seedDemo, setSeedDemo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { pushToast } = useToast();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError('Brand name must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<WorkspaceSummary>('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          industry: industry.trim() || 'General',
          description: description.trim(),
          seedDemo,
        }),
      });
      pushToast(
        seedDemo
          ? `Created "${res.data.name}" with Fieldnote Press demo data.`
          : `Created workspace "${res.data.name}".`,
        'success',
      );
      setName('');
      setDescription('');
      onCreated(res.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create workspace.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Create brand workspace"
      description="Each workspace maintains an isolated Hindsight memory bank for voice, posts, and strategies."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && <ErrorBanner message={formError} />}
        <div>
          <label htmlFor="nw-name" className="block text-xs font-medium text-zinc-700 mb-1">
            Brand name
          </label>
          <input
            id="nw-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Fieldnote Press"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="nw-ind" className="block text-xs font-medium text-zinc-700 mb-1">
            Industry
          </label>
          <input
            id="nw-ind"
            required
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            placeholder="e.g., B2B SaaS, Developer Tools, Publishing"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="nw-desc" className="block text-xs font-medium text-zinc-700 mb-1">
            Description (optional)
          </label>
          <textarea
            id="nw-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short summary of the brand and editorial focus."
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <label className="flex items-start gap-2.5 text-xs text-zinc-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={seedDemo}
            onChange={(e) => setSeedDemo(e.target.checked)}
            className="mt-0.5 rounded border-zinc-300"
          />
          <span>
            <strong className="font-medium text-zinc-900">Load Fieldnote Press sample data</strong>{' '}
            (12 published posts across 5 channels, engagement metrics, brand voice, and 7 retained
            Hindsight memories so you can demo Recall, Reflect, and Before vs. After strategy runs
            immediately).
          </span>
        </label>
        <div className="flex justify-end gap-2.5 pt-2 border-t border-zinc-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
          >
            {submitting ? 'Creating…' : 'Create Workspace'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <MeridianShell />
    </ToastProvider>
  );
}
