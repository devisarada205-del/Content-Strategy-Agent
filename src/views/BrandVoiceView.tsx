import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.ts';
import type { BrandVoice, WorkspaceRole } from '../types.ts';
import { ErrorBanner, formatDate, SkeletonRows, useToast } from '../components/ui.tsx';

export function BrandVoiceView({
  workspaceId,
  workspaceRole,
}: {
  workspaceId: number;
  workspaceRole: WorkspaceRole;
}) {
  const [active, setActive] = useState<BrandVoice | null>(null);
  const [history, setHistory] = useState<BrandVoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [toneRaw, setToneRaw] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [pillarsRaw, setPillarsRaw] = useState('');
  const [prohibitedRaw, setProhibitedRaw] = useState('');
  const [exemplarCopy, setExemplarCopy] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const canEdit = workspaceRole !== 'viewer';
  const { pushToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ active: BrandVoice | null; history: BrandVoice[] }>(
        `/api/workspaces/${workspaceId}/voice`,
      );
      setActive(res.data.active);
      setHistory(res.data.history);
      if (res.data.active) {
        setToneRaw(res.data.active.toneTraits.join(', '));
        setTargetAudience(res.data.active.targetAudience);
        setPillarsRaw(res.data.active.contentPillars.join('\n'));
        setProhibitedRaw(res.data.active.prohibitedPhrases.join(', '));
        setExemplarCopy(res.data.active.exemplarCopy);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load brand voice.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const toneTraits = toneRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const contentPillars = pillarsRaw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const prohibitedPhrases = prohibitedRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (toneTraits.length === 0) {
      setFormError('Add at least one tone trait.');
      return;
    }
    if (targetAudience.trim().length < 5) {
      setFormError('Describe your target audience.');
      return;
    }
    if (contentPillars.length === 0) {
      setFormError('Add at least one content pillar.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ voice: BrandVoice; retainedMemories: number }>(
        `/api/workspaces/${workspaceId}/voice`,
        {
          method: 'PUT',
          body: JSON.stringify({
            toneTraits,
            targetAudience: targetAudience.trim(),
            contentPillars,
            prohibitedPhrases,
            exemplarCopy: exemplarCopy.trim(),
          }),
        },
      );
      pushToast(
        `Saved Brand Voice v${res.data.voice.version} and retained it into Hindsight memory.`,
        'success',
      );
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save brand voice.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <SkeletonRows rows={4} />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-8 bg-white border border-zinc-200 rounded-lg p-6 space-y-5"
      >
        <div className="border-b border-zinc-200 pb-4">
          <h2 className="font-display text-xl font-semibold text-zinc-950">
            Brand voice profile{active ? ` · v${active.version}` : ''}
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Saving creates a new versioned voice rule and retains it directly into your Hindsight
            memory bank for every future strategy run.
          </p>
        </div>

        {formError && <ErrorBanner message={formError} />}

        <div>
          <label htmlFor="v-tone" className="block text-xs font-medium text-zinc-700 mb-1.5">
            Tone traits (comma separated)
          </label>
          <input
            id="v-tone"
            disabled={!canEdit}
            value={toneRaw}
            onChange={(e) => setToneRaw(e.target.value)}
            placeholder="Direct, Evidence-backed, Editorial, Calmly authoritative"
            className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
          />
        </div>

        <div>
          <label htmlFor="v-aud" className="block text-xs font-medium text-zinc-700 mb-1.5">
            Target audience
          </label>
          <textarea
            id="v-aud"
            rows={3}
            disabled={!canEdit}
            value={targetAudience}
            onChange={(e) => setTargetAudience(e.target.value)}
            placeholder="Who reads your work, what frustrates them, and what makes them bookmark a post?"
            className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
          />
        </div>

        <div>
          <label htmlFor="v-pillars" className="block text-xs font-medium text-zinc-700 mb-1.5">
            Content pillars (one per line)
          </label>
          <textarea
            id="v-pillars"
            rows={4}
            disabled={!canEdit}
            value={pillarsRaw}
            onChange={(e) => setPillarsRaw(e.target.value)}
            placeholder={'Editorial operations & workflows\nOriginal research & teardowns\nBrand voice craft'}
            className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
          />
        </div>

        <div>
          <label htmlFor="v-avoid" className="block text-xs font-medium text-zinc-700 mb-1.5">
            Prohibited phrases (comma separated)
          </label>
          <input
            id="v-avoid"
            disabled={!canEdit}
            value={prohibitedRaw}
            onChange={(e) => setProhibitedRaw(e.target.value)}
            placeholder="game-changing, unlock the power of, 10x overnight"
            className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
          />
        </div>

        <div>
          <label htmlFor="v-exemplar" className="block text-xs font-medium text-zinc-700 mb-1.5">
            Exemplar copy
          </label>
          <textarea
            id="v-exemplar"
            rows={3}
            disabled={!canEdit}
            value={exemplarCopy}
            onChange={(e) => setExemplarCopy(e.target.value)}
            placeholder="Paste one sentence or paragraph that captures the exact cadence you want Meridian to echo."
            className="w-full px-3.5 py-2.5 text-sm font-display border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none disabled:bg-zinc-50"
          />
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2 border-t border-zinc-200">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving & retaining…' : 'Save New Voice Version'}
            </button>
          </div>
        )}
      </form>

      <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-zinc-950">Version history</h3>
          <p className="mt-0.5 text-xs text-zinc-500">Every revision stays auditable in memory.</p>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-zinc-500">No brand voice saved yet.</p>
        ) : (
          <div className="divide-y divide-zinc-200">
            {history.map((v) => (
              <div key={v.id} className="py-3 first:pt-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-mono font-medium text-zinc-900">
                    v{v.version}
                    {v.isActive ? ' · active' : ''}
                  </span>
                  <span className="font-mono text-zinc-500 tabular-nums">
                    {formatDate(v.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-600">{v.toneTraits.join(', ')}</p>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}
