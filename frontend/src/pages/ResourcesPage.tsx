import { Suspense, lazy, memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileText, LibraryBig, PlayCircle, RotateCcw, Search, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { resourceApi } from '../api/resourceApi';
import { Button } from '../components/ui/Button';
import { Card, CardTitle } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingScreen } from '../components/common/LoadingScreen';
import type { Resource, Topic } from '../types/api';

// Markdown rendering pulls in extra libraries, so load it only when this page is opened.
const MarkdownNotes = lazy(() => import('../components/resources/MarkdownNotes').then((m) => ({ default: m.MarkdownNotes })));

const KIND_ICONS: Record<string, LucideIcon> = { video: PlayCircle };

/* ------------------------------------------------------------------ */
/* Data                                                                 */
/* ------------------------------------------------------------------ */

function useKnowledgeBase() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.all([resourceApi.topics(), resourceApi.list()])
      .then(([nextTopics, nextResources]) => {
        if (cancelled) return;
        setTopics(nextTopics);
        setResources(nextResources);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load the knowledge base.'))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return { topics, resources, loading, error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Selected topic, search text and resource kind live in the URL so a view can be shared or bookmarked. */
function useResourceUrlState() {
  const [params, setParams] = useSearchParams();
  const patch = useCallback(
    (entries: Record<string, string>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(entries).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  return {
    topicSlug: params.get('topic') ?? '',
    search: params.get('q') ?? '',
    kind: params.get('kind') ?? '',
    setTopic: (slug: string) => patch({ topic: slug }),
    setSearch: (q: string) => patch({ q }),
    setKind: (kind: string) => patch({ kind }),
  };
}

/* ------------------------------------------------------------------ */
/* Pieces                                                               */
/* ------------------------------------------------------------------ */

const ResourceCard = memo(function ResourceCard({ resource }: { resource: Resource }) {
  const Icon = KIND_ICONS[resource.kind] ?? FileText;
  return (
    <a
      href={resource.url}
      target="_blank"
      rel="noreferrer noopener"
      className="group rounded-2xl border border-white/[.08] bg-white/[.03] p-4 transition hover:-translate-y-0.5 hover:border-cyan/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan/10 text-cyan">
          <Icon size={17} />
        </div>
        <ExternalLink size={15} className="text-slate-600 transition group-hover:text-cyan" aria-hidden />
      </div>
      <div className="mt-5 font-semibold">
        {resource.title}
        <span className="sr-only"> (opens in a new tab)</span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <Badge>{resource.channel}</Badge>
        <span className="text-xs capitalize text-slate-600">{resource.kind}</span>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">{resource.description}</p>
    </a>
  );
});

const TopicList = memo(function TopicList({
  topics,
  counts,
  selected,
  onSelect,
}: {
  topics: Topic[];
  counts: Map<Topic['id'], number>;
  selected: string;
  onSelect: (slug: string) => void;
}) {
  return (
    <Card className="h-fit lg:sticky lg:top-6">
      <CardTitle>Topics</CardTitle>
      <nav aria-label="Topics" className="mt-4 space-y-1">
        {topics.map((item) => {
          const active = selected === item.slug;
          return (
            <button
              key={item.slug}
              type="button"
              aria-current={active ? 'true' : undefined}
              onClick={() => onSelect(item.slug)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 ${
                active ? 'bg-violet/15 text-white' : 'text-slate-400 hover:bg-white/[.05] hover:text-white'
              }`}
            >
              <span>{item.name}</span>
              <span className="flex items-center gap-2 text-xs text-slate-600">
                {counts.get(item.id) ? <span title="Resources">{counts.get(item.id)} links</span> : null}
                <span title="Problems">{item.problem_count}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </Card>
  );
});

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function ResourcesPage() {
  const { topics, resources, loading, error, retry } = useKnowledgeBase();
  const { topicSlug, search, kind, setTopic, setSearch, setKind } = useResourceUrlState();
  const deferredSearch = useDeferredValue(search);

  // An unknown or missing ?topic= falls back to the first topic.
  const topic = useMemo(() => topics.find((item) => item.slug === topicSlug) ?? topics[0], [topics, topicSlug]);

  const resourceCounts = useMemo(() => {
    const counts = new Map<Topic['id'], number>();
    resources.forEach((r) => counts.set(r.topic_id, (counts.get(r.topic_id) ?? 0) + 1));
    return counts;
  }, [resources]);

  const topicResources = useMemo(() => resources.filter((r) => r.topic_id === topic?.id), [resources, topic?.id]);
  const kinds = useMemo(() => [...new Set(topicResources.map((r) => r.kind))].sort(), [topicResources]);

  const visibleResources = useMemo(() => {
    const needle = deferredSearch.trim().toLowerCase();
    return topicResources.filter(
      (r) => (!kind || r.kind === kind) && (!needle || `${r.title} ${r.channel} ${r.description ?? ''}`.toLowerCase().includes(needle)),
    );
  }, [topicResources, kind, deferredSearch]);

  if (loading) return <LoadingScreen label="Loading the knowledge base..." />;
  if (error) {
    return (
      <div className="space-y-4">
        <ErrorState message={error} />
        <div className="flex justify-center">
          <Button size="sm" variant="secondary" onClick={retry}>
            <RotateCcw size={15} />
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!topics.length) return <EmptyState title="No topics yet" description="Seed the catalog to populate the knowledge base." />;

  const hasFilters = Boolean(search || kind);

  return (
    <div className="space-y-7">
      <header>
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-cyan">
          <LibraryBig size={14} /> Knowledge base
        </div>
        <h1 className="font-display text-4xl font-bold tracking-tight">Learn the pattern, then forge the rep.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
          Accurate notes, complexity reminders, common traps, and links out to free educators. Curated metadata, not copied lessons.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[.35fr_.65fr]">
        <TopicList topics={topics} counts={resourceCounts} selected={topic?.slug ?? ''} onSelect={setTopic} />

        <div className="space-y-5">
          <Card>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <Sparkles size={17} className="text-violet" />
                  <CardTitle>{topic?.name ?? 'Topic notes'}</CardTitle>
                </div>
                <p className="max-w-xl text-sm leading-6 text-slate-400">{topic?.description}</p>
              </div>
              <label className="relative">
                <span className="sr-only">Search resources</span>
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search resources"
                  className="rounded-xl border border-white/10 bg-black/10 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-violet"
                />
              </label>
            </div>
            <div className="mt-7">
              <Suspense fallback={<div aria-hidden className="h-40 animate-pulse rounded-2xl bg-white/[.03]" />}>
                <MarkdownNotes markdown={topic?.notes_markdown ?? '# Select a topic'} />
              </Suspense>
            </div>
          </Card>

          <section aria-label="Curated resources">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold">Curated resources</h2>
              <span className="text-xs text-slate-500" aria-live="polite">
                {visibleResources.length} {visibleResources.length === 1 ? 'link' : 'links'}
              </span>
            </div>

            {kinds.length > 1 && (
              <div role="group" aria-label="Filter by type" className="mb-4 flex flex-wrap gap-2">
                {['', ...kinds].map((value) => (
                  <button
                    key={value || 'all'}
                    type="button"
                    aria-pressed={kind === value}
                    onClick={() => setKind(value)}
                    className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
                      kind === value ? 'border-cyan/40 bg-cyan/10 text-cyan' : 'border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {value || 'All'}
                  </button>
                ))}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setKind('');
                    }}
                    className="inline-flex items-center gap-1 px-2 text-xs text-slate-500 hover:text-white"
                  >
                    <X size={12} /> Clear
                  </button>
                )}
              </div>
            )}

            {visibleResources.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {visibleResources.map((resource) => (
                  <ResourceCard key={resource.id} resource={resource} />
                ))}
              </div>
            ) : (
              <EmptyState
                title={hasFilters ? 'No resources match' : 'No resources yet'}
                description={hasFilters ? 'Try a different search or clear your filters.' : 'Nothing has been curated for this topic yet.'}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
