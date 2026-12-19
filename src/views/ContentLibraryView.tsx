import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  ContentChannel,
  ContentItem,
  ContentStatus,
  EngagementMetric,
  MemoryEntry,
  PaginationMeta,
  WorkspaceRole,
} from '../types.ts';
import {
  CHANNEL_LABELS,
  EmptyState,
  ErrorBanner,
  formatDate,
  formatNumber,
  isValidSafeUrl,
  MEMORY_KIND_LABELS,
  Modal,
  Pagination,
  SkeletonRows,
  useToast,
} from '../components/ui.tsx';

const CHANNEL_OPTIONS: ContentChannel[] = ['blog', 'linkedin', 'x', 'newsletter', 'youtube'];

interface ParsedImportRow {
  title: string;
  channel: ContentChannel;
  format: string;
  summary: string;
  tags: string[];
  publishedAt?: string;
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  conversions: number;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function ContentLibraryView({
  workspaceId,
  workspaceRole,
}: {
  workspaceId: number;
  workspaceRole: WorkspaceRole;
}) {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>();
  const [page, setPage] = useState(1);
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [metricTarget, setMetricTarget] = useState<ContentItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    item: ContentItem;
    metrics: EngagementMetric[];
    memories: MemoryEntry[];
  } | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const canEdit = workspaceRole !== 'viewer';
  const { pushToast } = useToast();

  // Debounce search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '10',
      });
      if (channelFilter !== 'all') qs.set('channel', channelFilter);
      if (searchQuery) qs.set('q', searchQuery);

      const res = await apiRequest<ContentItem[]>(
        `/api/workspaces/${workspaceId}/content?${qs.toString()}`,
      );
      setItems(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load content library.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId, page, channelFilter, searchQuery]);

  useEffect(() => {
    load();
  }, [load]);

  async function openDetail(id: number) {
    try {
      const res = await apiRequest<{
        item: ContentItem;
        metrics: EngagementMetric[];
        memories: MemoryEntry[];
      }>(`/api/workspaces/${workspaceId}/content/${id}`);
      setDetailTarget(res.data);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load item details.', 'error');
    }
  }

  async function handleDelete(item: ContentItem) {
    try {
      await apiRequest(`/api/workspaces/${workspaceId}/content/${item.id}`, {
        method: 'DELETE',
      });
      pushToast(`Removed "${item.title}".`, 'success');
      if (detailTarget?.item.id === item.id) setDetailTarget(null);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete item.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => {
              setChannelFilter('all');
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              channelFilter === 'all'
                ? 'bg-white text-zinc-900 shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            All Channels
          </button>
          {CHANNEL_OPTIONS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setChannelFilter(ch);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                channelFilter === ch
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {CHANNEL_LABELS[ch]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title, format, tag…"
              aria-label="Search content library"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-zinc-200 rounded-md placeholder:text-zinc-400 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Content
              </button>
            </>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          title={searchQuery || channelFilter !== 'all' ? 'No matching content found' : 'No published content yet'}
          description={
            searchQuery || channelFilter !== 'all'
              ? 'Try clearing your search or switching channels.'
              : 'Log a published piece or import metrics via CSV so Meridian can retain facts into Hindsight memory.'
          }
          actionLabel={canEdit && !searchQuery && channelFilter === 'all' ? 'Log First Piece' : undefined}
          onAction={canEdit ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-left text-xs font-medium text-zinc-500">
                  <th className="py-2.5 px-5">Piece</th>
                  <th className="py-2.5 px-4">Published</th>
                  <th className="py-2.5 px-4 text-right">Impressions</th>
                  <th className="py-2.5 px-4 text-right">Saves</th>
                  <th className="py-2.5 px-4 text-right">Conv.</th>
                  <th className="py-2.5 px-4 text-right">Eng.</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-50/60 transition-colors">
                    <td className="py-3.5 px-5 min-w-[260px]">
                      <button
                        type="button"
                        onClick={() => openDetail(item.id)}
                        className="text-left font-medium text-zinc-900 hover:text-[#1D4ED8] transition-colors leading-snug"
                      >
                        {item.title}
                      </button>
                      <p className="mt-1 text-xs text-zinc-500">
                        {CHANNEL_LABELS[item.channel]} · {item.format} · {item.status}
                        {item.tags.length > 0 ? ` · ${item.tags.slice(0, 2).join(', ')}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-zinc-600 font-mono tabular-nums whitespace-nowrap">
                      {formatDate(item.publishedAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-zinc-700 tabular-nums">
                      {formatNumber(item.latestMetric?.impressions)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-zinc-900 tabular-nums">
                      {formatNumber(item.latestMetric?.saves)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-[#1D4ED8] tabular-nums">
                      {formatNumber(item.latestMetric?.conversions)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-zinc-700 tabular-nums">
                      {item.latestMetric ? `${(item.engagementRatePct ?? 0).toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setMetricTarget(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 transition-colors"
                          >
                            <Activity className="w-3.5 h-3.5" />
                            Metrics
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            aria-label={`Delete ${item.title}`}
                            className="p-1.5 text-zinc-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 pb-4">
            <Pagination meta={meta} onPageChange={setPage} />
          </div>
        </div>
      )}

      {/* Create Content Modal */}
      <CreateContentModal
        open={createOpen}
        workspaceId={workspaceId}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          setCreateOpen(false);
          load();
        }}
      />

      {/* Log Engagement Metric Modal */}
      <LogMetricModal
        item={metricTarget}
        workspaceId={workspaceId}
        onClose={() => setMetricTarget(null)}
        onSaved={() => {
          setMetricTarget(null);
          load();
        }}
      />

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailTarget)}
        title={detailTarget?.item.title ?? ''}
        description={
          detailTarget
            ? `${CHANNEL_LABELS[detailTarget.item.channel]} · ${detailTarget.item.format} · Published ${formatDate(detailTarget.item.publishedAt)}`
            : ''
        }
        onClose={() => setDetailTarget(null)}
        maxWidthClass="max-w-2xl"
      >
        {detailTarget && (
          <div className="space-y-6 text-sm">
            <div>
              <h3 className="text-xs font-medium text-zinc-500">Summary</h3>
              <p className="mt-1 text-zinc-800 leading-relaxed">{detailTarget.item.summary}</p>
              {detailTarget.item.externalUrl && isValidSafeUrl(detailTarget.item.externalUrl) && (
                <a
                  href={detailTarget.item.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline"
                >
                  Open original URL
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="border-t border-zinc-200 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium text-zinc-500">Engagement snapshots</h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const it = detailTarget.item;
                      setDetailTarget(null);
                      setMetricTarget(it);
                    }}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline"
                  >
                    + Add snapshot
                  </button>
                )}
              </div>
              {detailTarget.metrics.length === 0 ? (
                <p className="mt-2 text-xs text-zinc-500">No metrics recorded yet.</p>
              ) : (
                <div className="mt-2 divide-y divide-zinc-200 border border-zinc-200 rounded-md">
                  {detailTarget.metrics.map((m) => (
                    <div key={m.id} className="px-3.5 py-2.5 text-xs">
                      <div className="flex flex-wrap justify-between gap-2 font-mono tabular-nums text-zinc-700">
                        <span>{formatDate(m.recordedAt)}</span>
                        <span>
                          {formatNumber(m.impressions)} impr · {formatNumber(m.clicks)} clicks ·{' '}
                          {formatNumber(m.saves)} saves · {formatNumber(m.conversions)} conv
                        </span>
                      </div>
                      {m.notes && <p className="mt-1 text-zinc-600 font-sans">{m.notes}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-zinc-200 pt-4">
              <h3 className="text-xs font-medium text-zinc-500">Linked Hindsight memories</h3>
              {detailTarget.memories.length === 0 ? (
                <p className="mt-2 text-xs text-zinc-500">No retained memories linked directly yet.</p>
              ) : (
                <div className="mt-2 divide-y divide-zinc-200 border border-zinc-200 rounded-md">
                  {detailTarget.memories.map((mem) => (
                    <div key={mem.id} className="px-3.5 py-2.5">
                      <p className="text-xs font-medium text-zinc-900">{mem.title}</p>
                      <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{mem.content}</p>
                      <p className="mt-1 text-[11px] font-mono text-zinc-500 tabular-nums">
                        #{mem.id} · {MEMORY_KIND_LABELS[mem.memoryKind]} · {formatDate(mem.eventAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk CSV Import Modal */}
      <ImportCsvModal
        open={importOpen}
        workspaceId={workspaceId}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setImportOpen(false);
          load();
        }}
      />
    </div>
  );
}

function CreateContentModal({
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
  const [channel, setChannel] = useState<ContentChannel>('linkedin');
  const [format, setFormat] = useState('Tactical Carousel');
  const [status, setStatus] = useState<ContentStatus>('published');
  const [summary, setSummary] = useState('');
  const [bodyExcerpt, setBodyExcerpt] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [publishedAt, setPublishedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { pushToast } = useToast();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 3) {
      setFormError('Title must be at least 3 characters.');
      return;
    }
    if (summary.trim().length < 10) {
      setFormError('Summary must be at least 10 characters.');
      return;
    }
    if (externalUrl.trim() && !isValidSafeUrl(externalUrl.trim())) {
      setFormError('URL must start with http:// or https://.');
      return;
    }

    setSubmitting(true);
    try {
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await apiRequest<{ retainedMemories: number }>(
        `/api/workspaces/${workspaceId}/content`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            channel,
            format: format.trim() || 'Article',
            status,
            summary: summary.trim(),
            bodyExcerpt: bodyExcerpt.trim(),
            externalUrl: externalUrl.trim() || null,
            tags,
            publishedAt,
          }),
        },
      );
      pushToast(
        `Saved content and retained ${res.data.retainedMemories} memory fact${res.data.retainedMemories === 1 ? '' : 's'} into Hindsight.`,
        'success',
      );
      setTitle('');
      setSummary('');
      setBodyExcerpt('');
      setExternalUrl('');
      setTagsRaw('');
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save content.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Log published content"
      description="Saving extracts structured facts into your brand’s Hindsight memory bank."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && <ErrorBanner message={formError} />}

        <div>
          <label htmlFor="c-title" className="block text-xs font-medium text-zinc-700 mb-1">
            Title
          </label>
          <input
            id="c-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., How We Structured Our Q3 Product Teardown Series"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="c-channel" className="block text-xs font-medium text-zinc-700 mb-1">
              Channel
            </label>
            <select
              id="c-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as ContentChannel)}
              className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            >
              {CHANNEL_OPTIONS.map((ch) => (
                <option key={ch} value={ch}>
                  {CHANNEL_LABELS[ch]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="c-format" className="block text-xs font-medium text-zinc-700 mb-1">
              Format
            </label>
            <input
              id="c-format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              placeholder="Carousel, Thread, Case Study…"
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="c-status" className="block text-xs font-medium text-zinc-700 mb-1">
              Status
            </label>
            <select
              id="c-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ContentStatus)}
              className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="c-summary" className="block text-xs font-medium text-zinc-700 mb-1">
            Summary &amp; core angle
          </label>
          <textarea
            id="c-summary"
            required
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="What was the hook, thesis, and main takeaway?"
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="c-excerpt" className="block text-xs font-medium text-zinc-700 mb-1">
            Key excerpt (optional)
          </label>
          <textarea
            id="c-excerpt"
            rows={2}
            value={bodyExcerpt}
            onChange={(e) => setBodyExcerpt(e.target.value)}
            placeholder="Paste a representative paragraph to sharpen voice memory."
            className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="c-tags" className="block text-xs font-medium text-zinc-700 mb-1">
              Tags (comma separated)
            </label>
            <input
              id="c-tags"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="workflow, benchmarks, teardown"
              className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="c-date" className="block text-xs font-medium text-zinc-700 mb-1">
              Publish date
            </label>
            <input
              id="c-date"
              type="date"
              value={publishedAt}
              onChange={(e) => setPublishedAt(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="c-url" className="block text-xs font-medium text-zinc-700 mb-1">
            URL (optional)
          </label>
          <input
            id="c-url"
            type="url"
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            placeholder="https://..."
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
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
          >
            {submitting ? 'Saving & retaining…' : 'Save & Retain'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function LogMetricModal({
  item,
  workspaceId,
  onClose,
  onSaved,
}: {
  item: ContentItem | null;
  workspaceId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [impressions, setImpressions] = useState('0');
  const [clicks, setClicks] = useState('0');
  const [likes, setLikes] = useState('0');
  const [comments, setComments] = useState('0');
  const [shares, setShares] = useState('0');
  const [saves, setSaves] = useState('0');
  const [conversions, setConversions] = useState('0');
  const [watchTimeSec, setWatchTimeSec] = useState('0');
  const [openRatePct, setOpenRatePct] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { pushToast } = useToast();

  useEffect(() => {
    if (item?.latestMetric) {
      const m = item.latestMetric;
      setImpressions(String(m.impressions));
      setClicks(String(m.clicks));
      setLikes(String(m.likes));
      setComments(String(m.comments));
      setShares(String(m.shares));
      setSaves(String(m.saves));
      setConversions(String(m.conversions));
      setWatchTimeSec(String(m.watchTimeSec ?? 0));
      setOpenRatePct(m.openRatePct !== null ? String(m.openRatePct) : '');
      setNotes('');
    } else if (item) {
      setImpressions('0');
      setClicks('0');
      setLikes('0');
      setComments('0');
      setShares('0');
      setSaves('0');
      setConversions('0');
      setWatchTimeSec('0');
      setOpenRatePct('');
      setNotes('');
    }
  }, [item]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ engagementRatePct: number; retainedMemories: number }>(
        `/api/workspaces/${workspaceId}/content/${item.id}/metrics`,
        {
          method: 'POST',
          body: JSON.stringify({
            impressions: Number(impressions) || 0,
            clicks: Number(clicks) || 0,
            likes: Number(likes) || 0,
            comments: Number(comments) || 0,
            shares: Number(shares) || 0,
            saves: Number(saves) || 0,
            conversions: Number(conversions) || 0,
            watchTimeSec: Number(watchTimeSec) || 0,
            openRatePct: openRatePct.trim() === '' ? null : Number(openRatePct),
            notes: notes.trim(),
          }),
        },
      );
      pushToast(
        `Snapshot logged (${res.data.engagementRatePct}% engagement) and retained ${res.data.retainedMemories} observation(s).`,
        'success',
      );
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save metrics.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(item)}
      title="Log engagement snapshot"
      description={item ? `${item.title} · ${CHANNEL_LABELS[item.channel]}` : ''}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && <ErrorBanner message={formError} />}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Impressions', impressions, setImpressions],
            ['Clicks', clicks, setClicks],
            ['Likes', likes, setLikes],
            ['Comments', comments, setComments],
            ['Shares', shares, setShares],
            ['Saves', saves, setSaves],
            ['Conversions', conversions, setConversions],
            ['Avg watch (s)', watchTimeSec, setWatchTimeSec],
          ].map(([label, val, setter]) => (
            <div key={label as string}>
              <label className="block text-xs font-medium text-zinc-700 mb-1">{label as string}</label>
              <input
                type="number"
                min={0}
                value={val as string}
                onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="m-open" className="block text-xs font-medium text-zinc-700 mb-1">
              Open rate % (newsletter)
            </label>
            <input
              id="m-open"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={openRatePct}
              onChange={(e) => setOpenRatePct(e.target.value)}
              placeholder="e.g., 52.4"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="m-notes" className="block text-xs font-medium text-zinc-700 mb-1">
            Reader reaction / notes
          </label>
          <textarea
            id="m-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., High reply volume asking for the template; weak click-through from slide 1."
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
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
          >
            {submitting ? 'Saving & retaining…' : 'Save Metrics'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ImportCsvModal({
  open,
  workspaceId,
  onClose,
  onImported,
}: {
  open: boolean;
  workspaceId: number;
  onClose: () => void;
  onImported: () => void;
}) {
  const [raw, setRaw] = useState(
    'title,channel,format,summary,tags,impressions,clicks,likes,comments,shares,saves,conversions\n"Field Guide to Async Editing",blog,Playbook,"Step-by-step guide reducing editorial review loops","workflow|editing",12400,1150,210,28,55,340,22',
  );
  const [previewRows, setPreviewRows] = useState<ParsedImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const { pushToast } = useToast();

  function handlePreview() {
    setParseError(null);
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setParseError('Include a header row and at least one data row.');
      return;
    }
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idx = (name: string) => headers.indexOf(name);
    if (idx('title') === -1 || idx('channel') === -1 || idx('summary') === -1) {
      setParseError('CSV header must include title, channel, and summary columns.');
      return;
    }

    const parsed: ParsedImportRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const channel = (cols[idx('channel')] || '').toLowerCase() as ContentChannel;
      if (!CHANNEL_OPTIONS.includes(channel)) {
        setParseError(`Row ${i + 1}: invalid channel "${cols[idx('channel')]}". Use blog, linkedin, x, newsletter, or youtube.`);
        return;
      }
      const title = cols[idx('title')] || '';
      const summary = cols[idx('summary')] || '';
      if (title.length < 3 || summary.length < 5) {
        setParseError(`Row ${i + 1}: title or summary is too short.`);
        return;
      }
      parsed.push({
        title,
        channel,
        format: idx('format') >= 0 && cols[idx('format')] ? cols[idx('format')] : 'Article',
        summary,
        tags:
          idx('tags') >= 0 && cols[idx('tags')]
            ? cols[idx('tags')]
                .split('|')
                .map((t) => t.trim())
                .filter(Boolean)
            : [],
        impressions: Number(idx('impressions') >= 0 ? cols[idx('impressions')] : 0) || 0,
        clicks: Number(idx('clicks') >= 0 ? cols[idx('clicks')] : 0) || 0,
        likes: Number(idx('likes') >= 0 ? cols[idx('likes')] : 0) || 0,
        comments: Number(idx('comments') >= 0 ? cols[idx('comments')] : 0) || 0,
        shares: Number(idx('shares') >= 0 ? cols[idx('shares')] : 0) || 0,
        saves: Number(idx('saves') >= 0 ? cols[idx('saves')] : 0) || 0,
        conversions: Number(idx('conversions') >= 0 ? cols[idx('conversions')] : 0) || 0,
      });
    }
    setPreviewRows(parsed);
  }

  async function handleImport() {
    if (previewRows.length === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      const res = await apiRequest<{ importedCount: number; retainedCount: number }>(
        `/api/workspaces/${workspaceId}/content/import`,
        {
          method: 'POST',
          body: JSON.stringify({ rows: previewRows }),
        },
      );
      pushToast(
        `Imported ${res.data.importedCount} item(s) and retained ${res.data.retainedCount} memories.`,
        'success',
      );
      setPreviewRows([]);
      onImported();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Bulk import content & metrics (CSV)"
      description="Paste up to 100 rows. Validate the preview before importing into PostgreSQL and Hindsight memory."
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {parseError && <ErrorBanner message={parseError} />}
        <textarea
          rows={6}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setPreviewRows([]);
          }}
          className="w-full p-3 text-xs font-mono border border-zinc-200 rounded-md focus:border-[#1D4ED8] focus:outline-none"
          aria-label="CSV content input"
        />

        {previewRows.length > 0 && (
          <div className="border border-zinc-200 rounded-md overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 text-left">
                <tr>
                  <th className="py-2 px-3">Title</th>
                  <th className="py-2 px-3">Channel</th>
                  <th className="py-2 px-3 text-right">Impr.</th>
                  <th className="py-2 px-3 text-right">Saves</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {previewRows.slice(0, 8).map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 px-3 font-medium text-zinc-900">{r.title}</td>
                    <td className="py-2 px-3 text-zinc-600">{CHANNEL_LABELS[r.channel]}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(r.impressions)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(r.saves)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2 border-t border-zinc-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50"
          >
            Cancel
          </button>
          {previewRows.length === 0 ? (
            <button
              type="button"
              onClick={handlePreview}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800"
            >
              Validate Preview
            </button>
          ) : (
            <button
              type="button"
              disabled={importing}
              onClick={handleImport}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60"
            >
              {importing ? 'Importing…' : `Import ${previewRows.length} Row(s)`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
