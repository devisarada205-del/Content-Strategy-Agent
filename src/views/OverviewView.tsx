import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { OverviewData, WorkspaceRole } from '../types.ts';
import {
  CHANNEL_LABELS,
  EmptyState,
  ErrorBanner,
  formatDate,
  formatNumber,
  useToast,
} from '../components/ui.tsx';

export function OverviewView({
  workspaceId,
  workspaceRole,
  onNavigate,
  onWorkspaceDataChanged,
}: {
  workspaceId: number;
  workspaceRole: WorkspaceRole;
  onNavigate: (tab: 'content' | 'voice' | 'memory' | 'strategies' | 'team') => void;
  onWorkspaceDataChanged: () => void;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const { pushToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<OverviewData>(`/api/workspaces/${workspaceId}/overview`);
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load overview.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSeedDemo() {
    setSeeding(true);
    try {
      const res = await apiRequest<{ seededPosts: number; seededMemories: number }>(
        `/api/workspaces/${workspaceId}/seed-demo`,
        { method: 'POST' },
      );
      pushToast(
        `Loaded Fieldnote Press demo (${res.data.seededPosts} posts and ${res.data.seededMemories} retained memories).`,
        'success',
      );
      onWorkspaceDataChanged();
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load demo data.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-200 border border-zinc-200 rounded-lg overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-white p-5 space-y-2">
              <div className="h-3 w-24 bg-zinc-100 rounded animate-pulse" />
              <div className="h-7 w-16 bg-zinc-100 rounded animate-pulse" />
            </div>
          ))}
        </div>
        <div className="h-72 bg-white border border-zinc-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={load} />;
  }

  if (!data) return null;

  const isEmpty = data.stats.contentCount === 0 && data.stats.memoryCount === 0;

  if (isEmpty) {
    return (
      <EmptyState
        title="Start building your brand’s editorial memory"
        description="Log your first published piece or load the Fieldnote Press sample workspace (12 posts across Blog, LinkedIn, X, Newsletter, and YouTube with engagement data and seeded Hindsight memories)."
        actionLabel={
          workspaceRole !== 'viewer'
            ? seeding
              ? 'Loading demo data…'
              : 'Load Fieldnote Press Demo'
            : undefined
        }
        onAction={workspaceRole !== 'viewer' && !seeding ? handleSeedDemo : undefined}
        secondaryLabel="Go to Content Library"
        onSecondary={() => onNavigate('content')}
      />
    );
  }

  const chartRows = data.channelBreakdown.map((c) => ({
    name: CHANNEL_LABELS[c.channel],
    saves: c.saves,
    conversions: c.conversions,
    posts: c.posts,
  }));

  return (
    <div className="space-y-8">
      {/* Hairline KPI Strip */}
      <section aria-label="Workspace metrics">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-200 border border-zinc-200 rounded-lg overflow-hidden">
          <div className="bg-white px-5 py-4">
            <p className="text-xs text-zinc-500">Published pieces</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
              {formatNumber(data.stats.contentCount)}
            </p>
            <p className="mt-1 text-xs text-zinc-500 font-mono tabular-nums">
              {formatNumber(data.stats.totalImpressions)} impressions
            </p>
          </div>
          <div className="bg-white px-5 py-4">
            <p className="text-xs text-zinc-500">Active memories</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
              {formatNumber(data.stats.memoryCount)}
            </p>
            <p className="mt-1 text-xs text-zinc-500 font-mono tabular-nums">
              {formatNumber(data.stats.beliefCount)} active beliefs
            </p>
          </div>
          <div className="bg-white px-5 py-4">
            <p className="text-xs text-zinc-500">Total saves</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
              {formatNumber(data.stats.totalSaves)}
            </p>
            <p className="mt-1 text-xs text-zinc-500 font-mono tabular-nums">
              {formatNumber(data.stats.totalConversions)} conversions
            </p>
          </div>
          <div className="bg-white px-5 py-4">
            <p className="text-xs text-zinc-500">Strategy runs</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
              {formatNumber(data.stats.strategyCount)}
            </p>
            <p className="mt-1 text-xs text-zinc-500 font-mono tabular-nums">
              {formatNumber(data.stats.acceptedTopics)} accepted topics
            </p>
          </div>
        </div>
      </section>

      {/* Channel Performance Chart & Active Beliefs */}
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Channel performance by saves
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Latest engagement snapshot per published item across five channels
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('content')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
            >
              Inspect content
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#E4E4E7" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#52525B' }}
                  axisLine={{ stroke: '#E4E4E7' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#52525B', fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F4F4F5' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E4E4E7',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'Plus Jakarta Sans, sans-serif',
                  }}
                />
                <Bar dataKey="saves" name="Saves" fill="#18181B" radius={[3, 3, 0, 0]} maxBarSize={42} />
                <Bar
                  dataKey="conversions"
                  name="Conversions"
                  fill="#1D4ED8"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Active performance beliefs
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Synthesized by Hindsight Reflect from past outcomes
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('memory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
            >
              Memory lab
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-zinc-200 flex-1">
            {data.recentBeliefs.length === 0 ? (
              <p className="py-8 text-sm text-zinc-500">
                No performance beliefs synthesized yet. Run Reflect in Hindsight Memory to distill
                trends from your content history.
              </p>
            ) : (
              data.recentBeliefs.map((belief) => (
                <article key={belief.id} className="py-3.5 first:pt-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-medium text-zinc-900 leading-snug">
                      {belief.title}
                    </h3>
                    <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                      {Math.round(belief.confidence * 100)}%
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-600 leading-relaxed line-clamp-2">
                    {belief.content}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 font-mono tabular-nums">
                    Memory #{belief.id} · {formatDate(belief.eventAt)}
                  </p>
                </article>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Top Performers Table */}
      <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
        <div className="flex items-baseline justify-between gap-4 px-6 py-4 border-b border-zinc-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-950">
              Highest-performing content
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Ranked by combined saves and assisted conversions
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('strategies')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
          >
            Generate next strategy
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/70 text-left text-xs font-medium text-zinc-500">
                <th className="py-2.5 px-6">Title</th>
                <th className="py-2.5 px-4">Channel &amp; format</th>
                <th className="py-2.5 px-4 text-right">Impressions</th>
                <th className="py-2.5 px-4 text-right">Saves</th>
                <th className="py-2.5 px-4 text-right">Conversions</th>
                <th className="py-2.5 px-6 text-right">Eng. rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {data.topPerformers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-6 text-center text-zinc-500">
                    Log engagement metrics on published pieces to rank top performers.
                  </td>
                </tr>
              ) : (
                data.topPerformers.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="py-3 px-6 font-medium text-zinc-900 max-w-sm truncate">
                      {item.title}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-600 whitespace-nowrap">
                      {CHANNEL_LABELS[item.channel]} · {item.format}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-zinc-700 tabular-nums">
                      {formatNumber(item.impressions)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-zinc-900 font-medium tabular-nums">
                      {formatNumber(item.saves)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#1D4ED8] font-medium tabular-nums">
                      {formatNumber(item.conversions)}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs text-zinc-700 tabular-nums">
                      {item.engagementRatePct.toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
