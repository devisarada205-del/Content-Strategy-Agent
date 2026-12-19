import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { WorkspaceMember, WorkspaceRole, WorkspaceSummary } from '../types.ts';
import { ErrorBanner, formatDate, SkeletonRows, useToast } from '../components/ui.tsx';

export function TeamSettingsView({
  workspace,
  onWorkspaceUpdated,
  onWorkspaceDeleted,
}: {
  workspace: WorkspaceSummary;
  onWorkspaceUpdated: (updated: Partial<WorkspaceSummary>) => void;
  onWorkspaceDeleted: () => void;
}) {
  const [name, setName] = useState(workspace.name);
  const [industry, setIndustry] = useState(workspace.industry);
  const [description, setDescription] = useState(workspace.description);
  const [saving, setSaving] = useState(false);

  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('editor');
  const [inviting, setInviting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isOwner = workspace.role === 'owner';
  const { pushToast } = useToast();

  useEffect(() => {
    setName(workspace.name);
    setIndustry(workspace.industry);
    setDescription(workspace.description);
  }, [workspace]);

  const loadMembers = useCallback(async () => {
    setLoadingMembers(true);
    setError(null);
    try {
      const res = await apiRequest<WorkspaceMember[]>(
        `/api/workspaces/${workspace.id}/members`,
      );
      setMembers(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace members.');
    } finally {
      setLoadingMembers(false);
    }
  }, [workspace.id]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  async function handleSaveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<WorkspaceSummary>(`/api/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          industry: industry.trim(),
          description: description.trim(),
        }),
      });
      onWorkspaceUpdated(res.data);
      pushToast('Workspace details updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update workspace.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await apiRequest(`/api/workspaces/${workspace.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      setInviteEmail('');
      pushToast('Member added to workspace.', 'success');
      await loadMembers();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to add member.', 'error');
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(memberId: number, role: WorkspaceRole) {
    try {
      await apiRequest(`/api/workspaces/${workspace.id}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      pushToast('Updated member role.', 'success');
      await loadMembers();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update role.', 'error');
    }
  }

  async function handleDeleteWorkspace() {
    try {
      await apiRequest(`/api/workspaces/${workspace.id}`, { method: 'DELETE' });
      pushToast(`Deleted workspace "${workspace.name}".`, 'success');
      onWorkspaceDeleted();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not delete workspace.', 'error');
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <form
        onSubmit={handleSaveWorkspace}
        className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
      >
        <div className="border-b border-zinc-200 pb-3">
          <h2 className="font-display text-lg font-semibold text-zinc-950">Brand workspace details</h2>
          <p className="mt-0.5 text-xs text-zinc-500 font-mono">
            Hindsight bank: {workspace.hindsightBankId}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ws-name" className="block text-xs font-medium text-zinc-700 mb-1">
              Brand name
            </label>
            <input
              id="ws-name"
              disabled={!isOwner}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
            />
          </div>
          <div>
            <label htmlFor="ws-ind" className="block text-xs font-medium text-zinc-700 mb-1">
              Industry
            </label>
            <input
              id="ws-ind"
              disabled={!isOwner}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
            />
          </div>
        </div>
        <div>
          <label htmlFor="ws-desc" className="block text-xs font-medium text-zinc-700 mb-1">
            Description
          </label>
          <textarea
            id="ws-desc"
            rows={2}
            disabled={!isOwner}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
          />
        </div>
        {isOwner && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Details'}
            </button>
          </div>
        )}
      </form>

      <section className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-950">Team members &amp; roles</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Owners manage team access; editors manage content, voice, memory, and strategies; viewers
            have read-only access.
          </p>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadMembers} />}

        {isOwner && (
          <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com (must have signed in once)"
              className="flex-1 px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
              className="px-3 py-2 text-xs font-medium bg-white border border-zinc-200 rounded-md"
            >
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
              <option value="owner">Owner</option>
            </select>
            <button
              type="submit"
              disabled={inviting}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {inviting ? 'Adding…' : 'Add Member'}
            </button>
          </form>
        )}

        {loadingMembers ? (
          <SkeletonRows rows={3} />
        ) : (
          <div className="divide-y divide-zinc-200 border-t border-zinc-200">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 truncate">
                    {m.displayName || m.email}
                  </p>
                  <p className="text-xs text-zinc-500 font-mono truncate">
                    {m.email} · joined {formatDate(m.createdAt)}
                  </p>
                </div>
                {isOwner ? (
                  <select
                    value={m.role}
                    onChange={(e) => handleRoleChange(m.id, e.target.value as WorkspaceRole)}
                    aria-label={`Role for ${m.email}`}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-zinc-200 rounded-md"
                  >
                    <option value="owner">Owner</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                ) : (
                  <span className="text-xs text-zinc-600 capitalize">{m.role}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {isOwner && (
        <section className="bg-white border border-red-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-red-900">Delete workspace</h3>
            <p className="text-xs text-zinc-600 mt-0.5">
              Permanently removes this brand, its content, metrics, memories, and strategy runs.
            </p>
          </div>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Workspace
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 text-xs font-medium text-zinc-700 border border-zinc-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteWorkspace}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800"
              >
                Confirm Delete
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
