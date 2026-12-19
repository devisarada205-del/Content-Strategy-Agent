import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, GitCompare, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  ContentChannel,
  StrategyRun,
  StrategyTopic,
  TopicStatus,
  WorkspaceRole,
} from '../types.ts';
import {
  CHANNEL_LABELS,
  EmptyState,
  ErrorBanner,
  formatDate,
  SkeletonRows,
  TOPIC_STATUS_LABELS,
  useToast,
} from '../components/ui.tsx';

const CHANNELS: ContentChannel[] = ['blog', 'linkedin', 'x', 'newsletter', 'youtube'];

export function StrategyStudioView({
  workspaceId,
  workspaceRole,
}: {
  workspaceId: number;
  workspaceRole: WorkspaceRole;
}) {
  const [runs, setRuns] = useState<StrategyRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [comparePair, setComparePair] = useState<{
    baseline: StrategyRun;
    evolved: StrategyRun;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Generator state
  const [goal, setGoal] = useState(
    'Drive qualified inbound demos and high-intent saves across our core channels',
  );
  const [channels, setChannels] = useState<ContentChannel[]>([
    'blog',
    'linkedin',
    'newsletter',
    'youtube',
  ]);
  const [timeframe, setTimeframe] = useState('Next 30 days');
  const [audienceFocus, setAudienceFocus] = useState('');
  const [useMemory, setUseMemory] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [runningDemo, setRunningDemo] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const canEdit = workspaceRole !== 'viewer';
  const { pushToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<StrategyRun[]>(
        `/api/workspaces/${workspaceId}/strategies?limit=20`,
      );
      setRuns(res.data);
      if (res.data.length > 0 && !selectedRunId) {
        setSelectedRunId(res.data[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load strategy runs.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, selectedRunId]);

  useEffect(() => {
    load();
  }, [load]);

  function toggleChannel(ch: ContentChannel) {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch],
    );
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenError(null);
    if (goal.trim().length < 6) {
      setGenError('Describe your content goal (at least 6 characters).');
      return;
    }
    setGenerating(true);
    setComparePair(null);
    try {
      const res = await apiRequest<{ run: StrategyRun; topics: StrategyTopic[] }>(
        `/api/workspaces/${workspaceId}/strategies/generate`,
        {
          method: 'POST',
          body: JSON.stringify({
            goal: goal.trim(),
            channels,
            timeframe,
            audienceFocus: audienceFocus.trim(),
            useMemory,
          }),
        },
      );
      const created: StrategyRun = { ...res.data.run, topics: res.data.topics };
      setRuns((prev) => [created, ...prev]);
      setSelectedRunId(created.id);
      pushToast(
        useMemory
          ? `Generated v${created.versionNum} grounded in ${created.recalledMemoryIds.length} recalled memories.`
          : `Generated cold-start baseline v${created.versionNum} (no memory).`,
        'success',
      );
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Strategy generation failed.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleRunEvolutionDemo() {
    setGenError(null);
    setRunningDemo(true);
    try {
      const res = await apiRequest<{
        baseline: { run: StrategyRun; topics: StrategyTopic[] };
        evolved: { run: StrategyRun; topics: StrategyTopic[] };
      }>(`/api/workspaces/${workspaceId}/strategies/demo-evolution`, { method: 'POST' });

      const baseline: StrategyRun = {
        ...res.data.baseline.run,
        topics: res.data.baseline.topics,
      };
      const evolved: StrategyRun = {
        ...res.data.evolved.run,
        topics: res.data.evolved.topics,
      };

      setRuns((prev) => [evolved, baseline, ...prev]);
      setComparePair({ baseline, evolved });
      setSelectedRunId(evolved.id);
      pushToast('Generated side-by-side comparison: Cold Start vs. Hindsight Memory.', 'success');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Unable to run comparison demo.');
    } finally {
      setRunningDemo(false);
    }
  }

  async function handleTopicFeedback(
    topic: StrategyTopic,
    status: TopicStatus,
    note?: string,
  ) {
    try {
      const res = await apiRequest<{ topic: StrategyTopic; retainedMemories: number }>(
        `/api/workspaces/${workspaceId}/strategies/topics/${topic.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            ...(note !== undefined ? { userFeedbackNote: note } : {}),
          }),
        },
      );
      const updated = res.data.topic;
      setRuns((prev) =>
        prev.map((run) => ({
          ...run,
          topics: run.topics.map((t) => (t.id === updated.id ? updated : t)),
        })),
      );
      if (comparePair) {
        setComparePair({
          baseline: {
            ...comparePair.baseline,
            topics: comparePair.baseline.topics.map((t) => (t.id === updated.id ? updated : t)),
          },
          evolved: {
            ...comparePair.evolved,
            topics: comparePair.evolved.topics.map((t) => (t.id === updated.id ? updated : t)),
          },
        });
      }
      pushToast(
        res.data.retainedMemories > 0
          ? `Marked "${updated.title.slice(0, 36)}…" as ${status} and retained feedback to memory.`
          : `Updated topic status to ${status}.`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update topic.', 'error');
    }
  }

  function exportRunMarkdown(run: StrategyRun) {
    const lines = [
      `# ${run.label}`,
      `Date: ${formatDate(run.createdAt)} | Goal: ${run.goal} | Timeframe: ${run.timeframe}`,
      `Memory grounded: ${run.usedMemory ? `Yes (${run.recalledMemoryIds.length} memories recalled)` : 'No (baseline)'}`,
      '',
      '## Executive Summary',
      run.executiveSummary,
      '',
      '## Brand Voice Alignment',
      run.voiceAlignmentNotes,
      '',
      '## Recommended Topics',
      ...run.topics.map(
        (t, idx) =>
          `\n### ${idx + 1}. ${t.title}\n- Channel: ${CHANNEL_LABELS[t.channel]} (${t.format})\n- Status: ${TOPIC_STATUS_LABELS[t.status]}\n- Hook: ${t.hookAngle}\n- Rationale: ${t.rationale}\n- Cited Memories: ${t.citedMemoryIds.length > 0 ? t.citedMemoryIds.map((id) => `#${id}`).join(', ') : 'None'}`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian-strategy-v${run.versionNum}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeRun = runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Generator Panel */}
      <form
        onSubmit={handleGenerate}
        className="bg-white border border-zinc-200 rounded-lg p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-zinc-200 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-zinc-950">
              Generate content strategy
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Meridian recalls your brand voice, top-performing formats, and team feedback before
              drafting topics.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={runningDemo || generating}
              onClick={handleRunEvolutionDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D4ED8] bg-white border border-blue-200 rounded-md hover:bg-blue-50/50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <GitCompare className="w-3.5 h-3.5" />
              {runningDemo ? 'Running comparison…' : 'Compare Before vs. After Memory'}
            </button>
          )}
        </div>

        {genError && <ErrorBanner message={genError} />}

        <div className="grid md:grid-cols-12 gap-4">
          <div className="md:col-span-8">
            <label htmlFor="s-goal" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Strategic goal
            </label>
            <input
              id="s-goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              disabled={!canEdit}
              placeholder="e.g., Grow newsletter replies and LinkedIn saves from B2B founders"
              className="w-full px-3.5 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="s-time" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Timeframe
            </label>
            <select
              id="s-time"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              disabled={!canEdit}
              className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            >
              <option>Next 14 days</option>
              <option>Next 30 days</option>
              <option>Next quarter</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-700">Target channels</span>
            <div className="flex flex-wrap gap-2">
              {CHANNELS.map((ch) => {
                const active = channels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => toggleChannel(ch)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    {CHANNEL_LABELS[ch]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 md:max-w-xs">
            <label htmlFor="s-aud" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Audience focus (optional)
            </label>
            <input
              id="s-aud"
              value={audienceFocus}
              onChange={(e) => setAudienceFocus(e.target.value)}
              disabled={!canEdit}
              placeholder="e.g., Seed-stage founders"
              className="w-full px-3 py-1.5 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={useMemory}
              onChange={(e) => setUseMemory(e.target.checked)}
              className="rounded border-zinc-300"
            />
            Ground strategy with Hindsight persistent memory &amp; brand voice
          </label>
          {canEdit && (
            <button
              type="submit"
              disabled={generating || runningDemo}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? 'Generating strategy…' : 'Generate Strategy'}
            </button>
          )}
        </div>
      </form>

      {/* Side-by-side Evolution Comparison */}
      {comparePair && (
        <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 bg-zinc-50/70">
            <div>
              <h3 className="font-display text-lg font-semibold text-zinc-950">
                Proof of memory improvement
              </h3>
              <p className="text-xs text-zinc-600">
                Identical goal and channels — left runs cold without memory, right recalls retained
                facts, voice rules, and past engagement.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComparePair(null)}
              className="text-xs text-zinc-500 hover:text-zinc-900"
            >
              Close comparison
            </button>
          </div>

          <div className="grid lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200">
            {[comparePair.baseline, comparePair.evolved].map((run) => (
              <div key={run.id} className="p-6 space-y-4">
                <div>
                  <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
                    v{run.versionNum} ·{' '}
                    {run.usedMemory
                      ? `${run.recalledMemoryIds.length} memories recalled`
                      : '0 memories (cold start)'}
                  </p>
                  <h4 className="mt-1 font-display text-base font-semibold text-zinc-950">
                    {run.label}
                  </h4>
                  <p className="mt-1.5 text-xs text-zinc-600 leading-relaxed">
                    {run.executiveSummary}
                  </p>
                </div>
                <div className="divide-y divide-zinc-200 border-t border-zinc-200">
                  {run.topics.map((t) => (
                    <div key={t.id} className="py-3">
                      <p className="text-[11px] text-zinc-500">
                        {CHANNEL_LABELS[t.channel]} · {t.format}
                        {t.citedMemoryIds.length > 0 ? (
                          <span className="font-mono text-[#1D4ED8]">
                            {' '}
                            · cites {t.citedMemoryIds.map((id) => `#${id}`).join(', ')}
                          </span>
                        ) : (
                          ' · no citations'
                        )}
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-zinc-900">{t.title}</p>
                      <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{t.hookAngle}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : runs.length === 0 ? (
        <EmptyState
          title="No strategy runs yet"
          description="Generate a strategy above or run the Before vs. After comparison to watch Hindsight memory steer angles, formats, and citations."
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* History List */}
          <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-lg divide-y divide-zinc-200">
            <div className="px-4 py-3 border-b border-zinc-200 bg-zinc-50/70">
              <h3 className="text-xs font-medium text-zinc-700">Strategy history</h3>
            </div>
            {runs.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRunId(r.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors ${
                  activeRun?.id === r.id ? 'bg-zinc-50' : 'hover:bg-zinc-50/60'
                }`}
              >
                <p className="text-[11px] font-mono text-zinc-500 tabular-nums">
                  v{r.versionNum} · {r.usedMemory ? `${r.recalledMemoryIds.length} mem` : 'baseline'} ·{' '}
                  {formatDate(r.createdAt)}
                </p>
                <p className="mt-0.5 text-sm font-medium text-zinc-900 truncate">{r.label}</p>
                <p className="mt-0.5 text-xs text-zinc-500 truncate">{r.goal}</p>
              </button>
            ))}
          </aside>

          {/* Selected Strategy Detail */}
          {activeRun && (
            <div className="lg:col-span-8 space-y-5">
              <div className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-4">
                  <div>
                    <p className="text-xs font-mono text-zinc-500 tabular-nums">
                      Version {activeRun.versionNum} · {activeRun.timeframe} ·{' '}
                      {activeRun.usedMemory
                        ? `${activeRun.recalledMemoryIds.length} memories recalled`
                        : 'Cold start (no memory)'}
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-semibold text-zinc-950">
                      {activeRun.label}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportRunMarkdown(activeRun)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Brief
                  </button>
                </div>

                <div>
                  <h4 className="text-xs font-medium text-zinc-500">Executive summary</h4>
                  <p className="mt-1 text-sm text-zinc-800 leading-relaxed">
                    {activeRun.executiveSummary}
                  </p>
                </div>

                {activeRun.voiceAlignmentNotes && (
                  <div className="border-t border-zinc-200 pt-3">
                    <h4 className="text-xs font-medium text-zinc-500">Voice alignment notes</h4>
                    <p className="mt-1 text-xs text-zinc-600 leading-relaxed">
                      {activeRun.voiceAlignmentNotes}
                    </p>
                  </div>
                )}

                {activeRun.recallSnapshot.length > 0 && (
                  <div className="border-t border-zinc-200 pt-3">
                    <h4 className="text-xs font-medium text-zinc-500 mb-2">
                      Memories recalled for this run
                    </h4>
                    <div className="space-y-1.5">
                      {activeRun.recallSnapshot.slice(0, 6).map((snap) => (
                        <p key={snap.memoryId} className="text-xs text-zinc-600">
                          <span className="font-mono text-[#1D4ED8] tabular-nums">
                            #{snap.memoryId}
                          </span>{' '}
                          <span className="text-zinc-800">{snap.title}</span>{' '}
                          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                            (score {snap.score.toFixed(2)})
                          </span>
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white border border-zinc-200 rounded-lg divide-y divide-zinc-200">
                {activeRun.topics.map((topic, idx) => (
                  <TopicCard
                    key={topic.id}
                    topic={topic}
                    index={idx}
                    canEdit={canEdit}
                    onFeedback={handleTopicFeedback}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TopicCard({
  topic,
  index,
  canEdit,
  onFeedback,
}: {
  topic: StrategyTopic;
  index: number;
  canEdit: boolean;
  onFeedback: (topic: StrategyTopic, status: TopicStatus, note?: string) => void;
}) {
  const [note, setNote] = useState(topic.userFeedbackNote);
  const [editingNote, setEditingNote] = useState(false);

  const statusClass =
    topic.status === 'accepted' || topic.status === 'scheduled' || topic.status === 'published'
      ? 'text-emerald-700'
      : topic.status === 'rejected'
        ? 'text-red-700'
        : 'text-zinc-500';

  return (
    <article className="p-5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-zinc-500">
            <span className="font-mono tabular-nums">0{index + 1}</span> ·{' '}
            {CHANNEL_LABELS[topic.channel]} · {topic.format} ·{' '}
            <span className={`font-medium ${statusClass}`}>
              {TOPIC_STATUS_LABELS[topic.status]}
            </span>
          </p>
          <h4 className="mt-1 font-display text-lg font-semibold text-zinc-950 leading-snug">
            {topic.title}
          </h4>
        </div>

        {canEdit && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onFeedback(topic, 'accepted', note.trim() || undefined)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                topic.status === 'accepted'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              Accept
            </button>
            <button
              type="button"
              onClick={() => setEditingNote((v) => !v)}
              className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50"
            >
              Note
            </button>
            <button
              type="button"
              onClick={() => onFeedback(topic, 'rejected', note.trim() || undefined)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                topic.status === 'rejected'
                  ? 'bg-red-700 text-white border-red-700'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <X className="w-3.5 h-3.5" />
              Reject
            </button>
          </div>
        )}
      </div>

      <p className="text-sm text-zinc-800 leading-relaxed">
        <strong className="font-medium text-zinc-900">Hook:</strong> {topic.hookAngle}
      </p>
      <p className="text-xs text-zinc-600 leading-relaxed">{topic.rationale}</p>

      {topic.citedMemoryIds.length > 0 && (
        <p className="text-[11px] font-mono text-[#1D4ED8] tabular-nums">
          Cited evidence: {topic.citedMemoryIds.map((id) => `#${id}`).join(', ')}
        </p>
      )}

      {editingNote && (
        <div className="pt-2 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why accept or reject? Stored in Hindsight memory for future runs."
            className="flex-1 px-3 py-1.5 text-xs border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onFeedback(topic, topic.status, note.trim());
              setEditingNote(false);
            }}
            className="px-3 py-1.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            Save &amp; Retain
          </button>
        </div>
      )}

      {!editingNote && topic.userFeedbackNote && (
        <p className="text-xs text-zinc-500 italic">Team note: &ldquo;{topic.userFeedbackNote}&rdquo;</p>
      )}
    </article>
  );
}
