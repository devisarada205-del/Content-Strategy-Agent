import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  MemoryEntity,
  MemoryEntry,
  MemoryKind,
  PaginationMeta,
  RecallResult,
  WorkspaceRole,
} from '../types.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  MEMORY_KIND_LABELS,
  Modal,
  Pagination,
  SkeletonRows,
  useToast,
} from '../components/ui.tsx';

const KIND_OPTIONS: MemoryKind[] = [
  'world_fact',
  'experience',
  'voice_rule',
  'performance_belief',
  'entity_summary',
];

type LabMode = 'browse' | 'recall' | 'reflect';

export function MemoryLabView({
  workspaceId,
  workspaceRole,
}: {
  workspaceId: number;
  workspaceRole: WorkspaceRole;
}) {
  const [mode, setMode] = useState<LabMode>('browse');
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [entities, setEntities] = useState<MemoryEntity[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>();
  const [page, setPage] = useState(1);
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [engineMode, setEngineMode] = useState<string>('builtin');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Recall lab state
  const [recallQuery, setRecallQuery] = useState('Which LinkedIn formats drive the highest saves and conversions?');
  const [recallResults, setRecallResults] = useState<RecallResult[] | null>(null);
  const [recalling, setRecalling] = useState(false);
  const [recallError, setRecallError] = useState<string | null>(null);

  // Reflect state
  const [focusQuestion, setFocusQuestion] = useState('');
  const [reflecting, setReflecting] = useState(false);
  const [reflectError, setReflectError] = useState<string | null>(null);
  const [reflectOutput, setReflectOutput] = useState<{
    synthesis: string;
    createdBeliefs: MemoryEntry[];
    supersededIds: number[];
    engine: string;
  } | null>(null);

  // Retain modal
  const [retainOpen, setRetainOpen] = useState(false);

  const canEdit = workspaceRole !== 'viewer';
  const { pushToast } = useToast();

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '10',
        includeSuperseded: String(includeSuperseded),
      });
      if (kindFilter !== 'all') qs.set('kind', kindFilter);
      if (searchQuery) qs.set('q', searchQuery);

      const res = await apiRequest<{
        memories: MemoryEntry[];
        entities: MemoryEntity[];
        engineMode: string;
      }>(`/api/workspaces/${workspaceId}/memory?${qs.toString()}`);

      setMemories(res.data.memories);
      setEntities(res.data.entities);
      setEngineMode(res.data.engineMode);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load memory bank.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, page, kindFilter, includeSuperseded, searchQuery]);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  async function handleRecall(e: React.FormEvent) {
    e.preventDefault();
    setRecallError(null);
    if (recallQuery.trim().length < 2) {
      setRecallError('Enter at least 2 characters to query memory.');
      return;
    }
    setRecalling(true);
    try {
      const res = await apiRequest<{ results: RecallResult[]; engine: string }>(
        `/api/workspaces/${workspaceId}/memory/recall`,
        {
          method: 'POST',
          body: JSON.stringify({ query: recallQuery.trim(), limit: 8 }),
        },
      );
      setRecallResults(res.data.results);
    } catch (err) {
      setRecallError(err instanceof Error ? err.message : 'Recall query failed.');
    } finally {
      setRecalling(false);
    }
  }

  async function handleReflect(e: React.FormEvent) {
    e.preventDefault();
    setReflectError(null);
    setReflecting(true);
    try {
      const res = await apiRequest<{
        synthesis: string;
        createdBeliefs: MemoryEntry[];
        supersededIds: number[];
        engine: string;
      }>(`/api/workspaces/${workspaceId}/memory/reflect`, {
        method: 'POST',
        body: JSON.stringify({ focusQuestion: focusQuestion.trim() }),
      });
      setReflectOutput(res.data);
      pushToast(
        `Synthesized ${res.data.createdBeliefs.length} belief(s) (${res.data.supersededIds.length} superseded).`,
        'success',
      );
      await loadMemories();
    } catch (err) {
      setReflectError(err instanceof Error ? err.message : 'Reflection failed.');
    } finally {
      setReflecting(false);
    }
  }

  async function handleDelete(memory: MemoryEntry) {
    try {
      await apiRequest(`/api/workspaces/${workspaceId}/memory/${memory.id}`, {
        method: 'DELETE',
      });
      pushToast('Memory entry removed.', 'success');
      await loadMemories();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete memory.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg w-fit">
          {(
            [
              ['browse', 'Browse Bank'],
              ['recall', 'Recall Lab'],
              ['reflect', 'Reflect & Evolve'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === key ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-500 whitespace-nowrap">
            Engine: {engineMode === 'external' ? 'External Hindsight API' : 'Hindsight (PostgreSQL)'}
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => setRetainOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Retain Insight
            </button>
          )}
        </div>
      </div>

      {/* BROWSE MODE */}
      {mode === 'browse' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Filter retained facts…"
                  aria-label="Filter memory entries"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <select
                value={kindFilter}
                onChange={(e) => {
                  setKindFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by memory kind"
                className="px-3 py-2 text-xs font-medium bg-white border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">All memory kinds</option>
                {KIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {MEMORY_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-xs text-zinc-600 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeSuperseded}
                  onChange={(e) => {
                    setIncludeSuperseded(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-zinc-300"
                />
                Show superseded
              </label>
            </div>

            {error && <ErrorBanner message={error} onRetry={loadMemories} />}

            {loading ? (
              <SkeletonRows rows={5} />
            ) : memories.length === 0 ? (
              <EmptyState
                title="No memories found"
                description="Log content, engagement metrics, brand voice rules, or retain a manual insight to populate this brand’s Hindsight memory bank."
                actionLabel={canEdit ? 'Retain First Insight' : undefined}
                onAction={canEdit ? () => setRetainOpen(true) : undefined}
              />
            ) : (
              <div className="bg-white border border-zinc-200 rounded-lg divide-y divide-zinc-200">
                {memories.map((m) => (
                  <article key={m.id} className="px-5 py-4 hover:bg-zinc-50/50 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
                          #{m.id} · {MEMORY_KIND_LABELS[m.memoryKind]} · {m.sourceType} ·{' '}
                          {formatDate(m.eventAt)} · {Math.round(m.confidence * 100)}% conf.
                          {m.supersededById ? (
                            <span className="text-amber-700"> · Superseded by #{m.supersededById}</span>
                          ) : null}
                        </p>
                        <h3 className="mt-1 text-sm font-semibold text-zinc-900 leading-snug">
                          {m.title}
                        </h3>
                        <p className="mt-1 text-sm text-zinc-600 leading-relaxed">{m.content}</p>
                        {(m.entities?.length || m.tags.length > 0) && (
                          <p className="mt-2 text-xs text-zinc-500">
                            {m.entities && m.entities.length > 0
                              ? `Entities: ${m.entities.join(', ')}`
                              : ''}
                            {m.entities && m.entities.length > 0 && m.tags.length > 0 ? ' · ' : ''}
                            {m.tags.length > 0 ? `Tags: ${m.tags.slice(0, 5).join(', ')}` : ''}
                          </p>
                        )}
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          aria-label={`Delete memory ${m.id}`}
                          className="p-1.5 text-zinc-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                <div className="px-5 pb-4">
                  <Pagination meta={meta} onPageChange={setPage} />
                </div>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-lg p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-zinc-950">Tracked entities</h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                Formats, channels, and pillars connected inside the memory graph.
              </p>
            </div>
            {entities.length === 0 ? (
              <p className="text-xs text-zinc-500">Entities appear automatically as memories are retained.</p>
            ) : (
              <div className="divide-y divide-zinc-200">
                {entities.map((ent) => (
                  <div key={ent.id} className="py-2.5 first:pt-0">
                    <p className="text-xs font-medium text-zinc-900">
                      {ent.name}{' '}
                      <span className="font-normal text-zinc-500">· {ent.entityType}</span>
                    </p>
                    {ent.summary && (
                      <p className="mt-0.5 text-xs text-zinc-600 leading-relaxed">{ent.summary}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* RECALL LAB MODE */}
      {mode === 'recall' && (
        <div className="space-y-5 max-w-4xl">
          <form
            onSubmit={handleRecall}
            className="bg-white border border-zinc-200 rounded-lg p-5 space-y-3"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Live Hindsight Recall Lab
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Test natural-language retrieval across keyword overlap, semantic similarity, entity
                links, and temporal recency decay.
              </p>
            </div>
            {recallError && <ErrorBanner message={recallError} />}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={recallQuery}
                onChange={(e) => setRecallQuery(e.target.value)}
                placeholder="Ask what your brand memory knows…"
                aria-label="Recall query"
                className="flex-1 px-3.5 py-2.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={recalling}
                className="px-5 py-2.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {recalling ? 'Recalling…' : 'Run Recall'}
              </button>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
              <span>Try:</span>
              {[
                'What underperformed on LinkedIn and X?',
                'Newsletter open rate benchmarks',
                'Brand voice constraints',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setRecallQuery(sample)}
                  className="text-[#1D4ED8] hover:underline"
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>

          {recallResults && (
            <div className="bg-white border border-zinc-200 rounded-lg divide-y divide-zinc-200">
              {recallResults.length === 0 ? (
                <p className="p-6 text-sm text-zinc-500 text-center">
                  No relevant memories matched this query.
                </p>
              ) : (
                recallResults.map((r, idx) => (
                  <article key={r.memory.id} className="px-5 py-4 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <h3 className="text-sm font-semibold text-zinc-900">
                        <span className="font-mono text-zinc-400 mr-2 tabular-nums">0{idx + 1}</span>
                        {r.memory.title}
                      </h3>
                      <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                        score {r.score.toFixed(3)}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-600 leading-relaxed">{r.memory.content}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-zinc-500 tabular-nums">
                      <span>#{r.memory.id}</span>
                      <span>{MEMORY_KIND_LABELS[r.memory.memoryKind]}</span>
                      <span>kw {r.signals.keyword.toFixed(2)}</span>
                      <span>sem {r.signals.semantic.toFixed(2)}</span>
                      <span>ent {r.signals.entity.toFixed(2)}</span>
                      <span>rec {r.signals.recency.toFixed(2)}</span>
                      {r.matchedEntities.length > 0 && (
                        <span className="text-zinc-800">
                          matched: {r.matchedEntities.join(', ')}
                        </span>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* REFLECT MODE */}
      {mode === 'reflect' && (
        <div className="space-y-5 max-w-4xl">
          <form
            onSubmit={handleReflect}
            className="bg-white border border-zinc-200 rounded-lg p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Reflect &amp; update brand beliefs
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Synthesize all active memories with Gemini to distill higher-level beliefs, cite
                supporting evidence, and mark contradicted older hypotheses as superseded.
              </p>
            </div>
            {reflectError && <ErrorBanner message={reflectError} />}
            <input
              type="text"
              value={focusQuestion}
              onChange={(e) => setFocusQuestion(e.target.value)}
              placeholder="Optional focus (e.g., How should we shift our LinkedIn and X mix next month?)"
              aria-label="Reflection focus question"
              className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={reflecting || !canEdit}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reflecting ? 'animate-spin' : ''}`} />
                {reflecting ? 'Synthesizing beliefs…' : 'Run Hindsight Reflect'}
              </button>
            </div>
          </form>

          {reflectOutput && (
            <div className="bg-white border border-zinc-200 rounded-lg p-6 space-y-5">
              <div>
                <p className="text-xs font-medium text-zinc-500">Synthesis</p>
                <p className="mt-1.5 text-sm text-zinc-800 leading-relaxed">
                  {reflectOutput.synthesis}
                </p>
              </div>
              {reflectOutput.supersededIds.length > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50/70 border border-amber-200 rounded-md px-3.5 py-2.5">
                  Revised belief history: superseded older memory ID(s){' '}
                  <span className="font-mono">{reflectOutput.supersededIds.map((id) => `#${id}`).join(', ')}</span>.
                </p>
              )}
              <div className="divide-y divide-zinc-200 border-t border-zinc-200 pt-2">
                {reflectOutput.createdBeliefs.map((b) => (
                  <article key={b.id} className="py-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-zinc-900">{b.title}</h3>
                      <span className="font-mono text-xs text-zinc-500 tabular-nums">
                        #{b.id} · {Math.round(b.confidence * 100)}% conf.
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-zinc-600 leading-relaxed">{b.content}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Retain Modal */}
      <RetainMemoryModal
        open={retainOpen}
        workspaceId={workspaceId}
        onClose={() => setRetainOpen(false)}
        onSaved={() => {
          setRetainOpen(false);
          loadMemories();
        }}
      />
    </div>
  );
}

function RetainMemoryModal({
  open,
  workspaceId,
  onClose,
  onSaved,
}: {
  open: boolean;
  workspaceId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [memoryKind, setMemoryKind] = useState<MemoryKind>('experience');
  const [content, setContent] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { pushToast } = useToast();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 3) {
      setFormError('Title must be at least 3 characters.');
      return;
    }
    if (content.trim().length < 10) {
      setFormError('Provide at least 10 characters of context.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ entries: MemoryEntry[] }>(
        `/api/workspaces/${workspaceId}/memory/retain`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            memoryKind,
            content: content.trim(),
            tags: tagsRaw
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
          }),
        },
      );
      pushToast(`Retained ${res.data.entries.length} structured memory fact(s).`, 'success');
      setTitle('');
      setContent('');
      setTagsRaw('');
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to retain memory.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Retain brand insight"
      description="Meridian extracts structured facts and entity links into your Hindsight memory bank."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && <ErrorBanner message={formError} />}
        <div>
          <label htmlFor="mem-title" className="block text-xs font-medium text-zinc-700 mb-1">
            Title
          </label>
          <input
            id="mem-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Founder interviews reveal strong demand for pricing teardowns"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="mem-kind" className="block text-xs font-medium text-zinc-700 mb-1">
            Memory kind
          </label>
          <select
            id="mem-kind"
            value={memoryKind}
            onChange={(e) => setMemoryKind(e.target.value as MemoryKind)}
            className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          >
            {KIND_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {MEMORY_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="mem-content" className="block text-xs font-medium text-zinc-700 mb-1">
            Observation or rule
          </label>
          <textarea
            id="mem-content"
            required
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Include concrete metrics, reader quotes, or lessons learned…"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="mem-tags" className="block text-xs font-medium text-zinc-700 mb-1">
            Tags (comma separated)
          </label>
          <input
            id="mem-tags"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="linkedin, pricing, audience feedback"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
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
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
          >
            {saving ? 'Retaining…' : 'Retain to Memory'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
