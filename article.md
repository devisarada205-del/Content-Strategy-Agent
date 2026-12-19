# Content Strategy Agent

*What I learned giving a content planner a memory it can be wrong in, and fix.*

The first version of this agent could write a perfectly reasonable content strategy for any brand. That was the problem: it would write the *same* reasonable strategy for every brand, every month, and never notice that last quarter's LinkedIn experiment had flopped.

So I stopped working on the prompt and started working on what the agent remembers, how it retrieves it, and, the part that took longest, how it changes its mind.

## What it does

Meridian is a multi-brand content strategy agent. A team creates a workspace per brand, then feeds it three kinds of input: published content (blog, LinkedIn, X, newsletter, YouTube), engagement snapshots for that content, and a versioned brand voice profile. When someone asks for a strategy ("increase qualified demo signups over the next 30 days"), the agent returns five or six concrete topics, each with a channel, format, hook, rationale, and the IDs of the memories that justify it.

The stack is deliberately boring:

- **Frontend:** React 19, Vite, Tailwind, Recharts.
- **Backend:** Express with Zod validation, Helmet, rate limiting.
- **Storage:** PostgreSQL through Drizzle, one schema for content, metrics, voice versions, strategy runs, and memory.
- **Auth:** Firebase ID tokens verified server-side, with `owner` / `editor` / `viewer` roles per workspace.
- **Reasoning:** Gemini with strict JSON response schemas.
- **Memory:** [Hindsight](https://hindsight.vectorize.io/) semantics (retain, recall, reflect), either against a Hindsight server or through a Postgres-backed implementation of the same contract.

Almost everything interesting lives in one directory: `src/lib/hindsight.ts` and `src/lib/hindsight-scoring.ts`. The rest is CRUD with good manners.

## The through-line: memory is a database problem, not a prompt problem

The naive way to give an LLM "memory" is to paste last month's analytics into the context window. It works for a week. Then the context fills with stale numbers, the model treats a six-month-old guess as equal to yesterday's result, and you can't tell why it recommended anything.

I wanted three properties instead:

1. **Retrieval you can inspect.** When the agent cites a memory, I want to see *why* that memory was recalled.
2. **Beliefs that can be superseded.** "Daily motivational posts win" should be able to die, and its death should be recorded rather than silently overwritten.
3. **Citations that can't be invented.** If the model says topic 3 is backed by memory #41, #41 must have been in front of it.

This is the shape [Hindsight's retain/recall/reflect model](https://github.com/vectorize-io/hindsight) gives you, and it's why I built around it rather than around a vector store plus glue. [Vectorize's write-up on agent memory](https://vectorize.io/what-is-agent-memory) draws the distinction I kept running into: storing text is not the same as an agent that learns from what happened. Retain, recall, and reflect are three different operations with three different failure modes, and separating them made each one testable.

### Retain: turn events into typed facts

Every write path (adding a post, logging metrics, saving a voice profile, accepting or rejecting a suggested topic) ends in `retainMemory`. Facts are typed: `world_fact`, `experience`, `voice_rule`, `performance_belief`, `entity_summary`. Where it matters, Gemini extracts one to three durable facts plus the entities they mention (channels, formats, audience segments), constrained by a JSON schema. The extraction prompt ends with a rule I added after getting burned: *"Do not invent metrics that are not present."*

If extraction fails, retain doesn't fail. It stores the structured input directly, with tags promoted to entities. A write to the memory bank should never be blocked on a model call.

Team feedback uses the same path. When an editor rejects a suggested topic, the handler retains it as an experience:

```ts
await retainMemory({
  workspaceId: wsId,
  bankId: ws.hindsightBankId,
  sourceType: 'feedback',
  sourceId: updated.id,
  memoryKind: 'experience',
  title: `Team ${updated.status} ${updated.channel} topic: ${updated.title.slice(0, 70)}`,
  content: `The editorial team marked the suggested ${updated.format} on ${updated.channel} ...`,
  tags: [updated.channel, updated.status, 'team feedback', updated.format.toLowerCase()],
  confidence: 0.92,
  extractWithAi: false,
});
```

Note `extractWithAi: false`. A human clicking Reject is already a clean signal; running it through a model only adds paraphrase noise. This closes the loop: the next strategy run can see that the team turned down a format, without anyone updating a prompt.

Each workspace maps to its own Hindsight bank (`hindsightBankId` is unique in the schema), and every query is scoped by workspace ID. Brand A's memories cannot reach Brand B's strategy, which matters when an agency runs both.

### Recall: a scorer I can read

Recall is where I spent the most time, and where I'm most opinionated. The ranker blends four signals and returns the breakdown with every result:

```ts
const rawScore =
  (keyword * 0.36 + semantic * 0.3 + entity * 0.2 + recency * 0.14) *
  (0.7 + 0.3 * Math.min(1, Math.max(0.2, memory.confidence))) *
  kindWeight;
```

Recency is `Math.exp(-ageDays / 60)`, so a memory loses weight over roughly two months. Entity matches ride on the graph built at retain time. Confidence scales the whole score, and `performance_belief` and `voice_rule` memories get a small boost, because a synthesized belief should usually beat a single anecdote.

The weights are hand-tuned, and I won't pretend otherwise. What I care about is that the Recall Lab UI shows `kw`, `sem`, `ent`, and `rec` next to each hit, so when retrieval is wrong, I can see which signal misled it. The scorer is a pure function with unit tests covering supersession filtering and recency ordering. When someone says "it recommended something weird," I can reproduce the recall in a test with a fixed clock, rather than trying to re-live a stochastic prompt.

The pain here was the "semantic" signal in the built-in engine. It's a trigram Jaccard plus stem overlap, a cheap approximation that catches "carousel" vs "carousels" and misses true paraphrase. It's the weakest signal, which is why it's weighted below keyword. It's also why production points at a dedicated Hindsight server through `HINDSIGHT_API_URL`: real embeddings and graph consolidation are a better answer than my trigrams. The adapter calls the server first, with an 8-second abort, and on timeout or non-2xx logs a warning and continues on the Postgres engine:

```ts
const timeout = setTimeout(() => controller.abort(), 8000);
...
if (!response.ok) {
  console.warn(`External Hindsight API returned ${response.status} on ${path}; falling back to built-in engine.`);
  return null;
}
```

I'd rather degrade to worse recall than return a 502 to someone mid-planning meeting. The engine that served each run is stored on the run (`memoryEngine`), so a degraded run is never mistaken for a normal one.

### Reflect: where beliefs die on the record

Raw experiences pile up and contradict each other. Reflect is the step that reads the active memories and writes 2–4 falsifiable `performance_belief` records, each citing evidence by memory ID. If a new belief contradicts an older one, the model returns `supersedesBeliefId`, and the code does the bookkeeping:

```ts
await db
  .update(memoryEntries)
  .set({ supersededById: newEntry.id })
  .where(and(
    eq(memoryEntries.id, belief.supersedesBeliefId),
    eq(memoryEntries.workspaceId, params.workspaceId),
  ));
await db.insert(memoryEdges).values({
  workspaceId: params.workspaceId,
  fromMemoryId: newEntry.id,
  toMemoryId: belief.supersedesBeliefId,
  relationType: 'supersedes',
});
```

Nothing is deleted. The old belief gets a pointer to its replacement, plus a typed `supersedes` edge, and recall excludes superseded rows by default. Evidence links (`supported_by`) are written the same way, after filtering the model's IDs against the set of memories it was actually shown.

That filtering is the least glamorous and most important part of the system. LLMs will happily cite IDs that look right. The same pattern guards strategy generation:

```ts
const validMemoryIdSet = new Set(recalledIds);
...
const citedIds = params.useMemory
  ? (t.citedMemoryIds ?? []).filter((id) => validMemoryIdSet.has(id))
  : [];
```

A citation survives only if that memory was in the recalled set. A hallucinated `#9999` is dropped before it reaches the database or the UI.

## What it looks like in use

The product has a "compare" mode that I use constantly while developing: it runs the same goal twice, once with `useMemory: false` and once with recall enabled. The cold run's system prompt tells the model it has no access to brand history and must leave `citedMemoryIds` empty. The memory-grounded run receives the active voice profile (including prohibited phrases) and the top 12 recalled memories, and is told every topic must cite real memory IDs and adapt away from patterns the memory shows underperforming.

On the fixture data in the test suite, the memory bank contains a belief that tactical LinkedIn carousels beat generic predictions, and an older, superseded assumption that frequent short opinion posts win. The cold strategy has no way to know either. The grounded one can propose a seven-slide teardown carousel and point at the memory that motivated it, while the superseded assumption never enters the prompt. I'm not going to put a number on the improvement, because the repo doesn't measure one, and the honest claim is narrower: the grounded output is *traceable*. Every topic carries its evidence, and every piece of evidence carries its recall scores.

The feedback loop is where it compounds. Accept a topic, and that's retained. Reject one with a note ("we've done this format to death"), and that's retained. Run Reflect, and the pile of accept/reject signals becomes a revised belief that supersedes the old one. The next generation sees the revision, not the history.

## Lessons learned

**1. Give memories a type before you give them embeddings.** Distinguishing an observation from a belief from a voice rule let me weight them differently and decide what Reflect is allowed to supersede. Most of the value came from the schema, not the retrieval math.

**2. Never delete a belief, supersede it.** A `supersededById` column and an edge table cost almost nothing, and they turn "why did the agent change its mind?" from a mystery into a query.

**3. Validate every ID a model hands back.** Citations, evidence links, and supersession targets all pass through an allowlist built from what the model was actually given. It's three lines of code, and it's what makes the citations worth showing.

**4. Make the fallback explicit and recorded.** Calling an external memory service with a short timeout and degrading to a local engine kept the product usable, but only because each run records which engine produced it. A silent fallback is a bug you haven't found yet.

**5. Keep the ranker pure and legible.** A scorer with no I/O, a fixed clock in tests, and its signal breakdown surfaced in the UI is something a skeptical teammate can debug. Mine has hand-picked weights; the point is that anyone can see them and argue with them.

If you're building something similar, start with the [Hindsight docs](https://hindsight.vectorize.io/) and decide early what your retain, recall, and reflect operations are. Everything else I built is plumbing around those three verbs.
