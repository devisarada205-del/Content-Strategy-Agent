import { db } from '../db/index.ts';
import {
  brandVoices,
  contentItems,
  engagementMetrics,
  memoryEntities,
  memoryEntityLinks,
  memoryEntries,
  type ContentChannel,
} from '../db/schema.ts';

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

interface SeedPost {
  title: string;
  channel: ContentChannel;
  format: string;
  summary: string;
  tags: string[];
  daysAgo: number;
  metrics: {
    impressions: number;
    clicks: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    watchTimeSec?: number;
    openRatePct?: number | null;
    conversions: number;
    notes: string;
  };
}

const DEMO_POSTS: SeedPost[] = [
  {
    title: 'How Our 4-Person Editorial Team Cut Revision Cycles in Half',
    channel: 'blog',
    format: 'Case Study',
    summary: 'Teardown of the brief template, voice checklist, and async review cadence that reduced editing rounds from 5 to 2.',
    tags: ['editorial ops', 'workflow', 'case study'],
    daysAgo: 48,
    metrics: { impressions: 18400, clicks: 1920, likes: 310, comments: 44, shares: 92, saves: 410, conversions: 38, notes: 'Strong newsletter & Slack referrals; readers bookmarked the checklist.' },
  },
  {
    title: 'The Quiet Return of Long-Form Product Essays',
    channel: 'newsletter',
    format: 'Deep Dive Issue',
    summary: 'Issue #42 exploring why B2B founders are trading daily hot takes for one deeply researched biweekly memo.',
    tags: ['long-form', 'strategy', 'b2b'],
    daysAgo: 41,
    metrics: { impressions: 11200, clicks: 1480, likes: 195, comments: 36, shares: 64, saves: 220, openRatePct: 54.2, conversions: 29, notes: 'Highest reply rate of the quarter; 18 founders replied directly.' },
  },
  {
    title: '5 Content Metrics That Waste Your Monday Meeting',
    channel: 'linkedin',
    format: 'Tactical Carousel',
    summary: '7-slide breakdown contrasting vanity impressions against save rate, qualified replies, and assisted demo conversions.',
    tags: ['analytics', 'linkedin', 'carousel'],
    daysAgo: 35,
    metrics: { impressions: 42600, clicks: 1340, likes: 890, comments: 118, shares: 174, saves: 980, conversions: 41, notes: 'Top-saved LinkedIn post of the quarter. Concrete before/after slides drove shares.' },
  },
  {
    title: 'Why Most AI Content Calendars Sound Identical',
    channel: 'x',
    format: 'Thread',
    summary: '8-part thread comparing generic prompt templates against brand memory grounded in past reader objections.',
    tags: ['brand voice', 'ai workflows', 'thread'],
    daysAgo: 30,
    metrics: { impressions: 31800, clicks: 860, likes: 620, comments: 74, shares: 142, saves: 530, conversions: 19, notes: 'Strong quote-tweet discussion from agency leads.' },
  },
  {
    title: 'Building a Repeatable Research Interview Flow (Live Demo)',
    channel: 'youtube',
    format: 'Tutorial Video',
    summary: '14-minute walkthrough showing how we turn 3 customer calls into a month of grounded LinkedIn, Blog, and Newsletter pieces.',
    tags: ['customer research', 'youtube', 'repurposing'],
    daysAgo: 26,
    metrics: { impressions: 15900, clicks: 1210, likes: 480, comments: 63, shares: 88, saves: 390, watchTimeSec: 468, conversions: 27, notes: '55% average retention through minute 9; viewers praised screen-shared templates.' },
  },
  {
    title: 'Generic Thought Leadership: 3 Predictions for Next Year',
    channel: 'linkedin',
    format: 'Text Post',
    summary: 'Broad trend commentary listing AI adoption, video growth, and community building without concrete data or stories.',
    tags: ['predictions', 'opinion'],
    daysAgo: 22,
    metrics: { impressions: 6400, clicks: 72, likes: 54, comments: 6, shares: 4, saves: 11, conversions: 1, notes: 'Underperformed baseline sharply. Audience ignored vague predictions.' },
  },
  {
    title: 'Anatomy of a High-Converting Technical Comparison Page',
    channel: 'blog',
    format: 'Playbook',
    summary: 'Annotated teardown of 6 SaaS comparison pages focusing on neutral framing, honest trade-offs, and objection handling.',
    tags: ['conversion', 'seo', 'playbook'],
    daysAgo: 18,
    metrics: { impressions: 22100, clicks: 2640, likes: 410, comments: 39, shares: 116, saves: 615, conversions: 56, notes: 'Highest demo conversion rate in the last 90 days.' },
  },
  {
    title: 'Reader Mailbag: Should Startups Still Run a Weekly Podcast?',
    channel: 'newsletter',
    format: 'Q&A Issue',
    summary: 'Issue #44 answering reader questions with cost-per-qualified-lead benchmarks from four small B2B teams.',
    tags: ['benchmarks', 'newsletter', 'distribution'],
    daysAgo: 14,
    metrics: { impressions: 11850, clicks: 1290, likes: 164, comments: 41, shares: 52, saves: 185, openRatePct: 51.8, conversions: 22, notes: 'Consistent open rate above 50%; readers appreciated candid budget numbers.' },
  },
  {
    title: 'Quick Tip: Post More Often to Beat the Algorithm',
    channel: 'x',
    format: 'Single Post',
    summary: 'Short motivational nudge encouraging daily posting volume over editorial depth.',
    tags: ['frequency', 'opinion'],
    daysAgo: 10,
    metrics: { impressions: 2900, clicks: 28, likes: 31, comments: 4, shares: 2, saves: 7, conversions: 0, notes: 'Lowest engagement on X this month; contradicted our brand voice rule.' },
  },
  {
    title: 'Behind the Scenes: Repurposing One Teardown into Five Formats',
    channel: 'linkedin',
    format: 'Tactical Carousel',
    summary: 'Visual map showing how one customer teardown became a newsletter memo, blog guide, X thread, video, and slide deck.',
    tags: ['repurposing', 'carousel', 'workflow'],
    daysAgo: 7,
    metrics: { impressions: 38900, clicks: 1510, likes: 810, comments: 97, shares: 162, saves: 845, conversions: 34, notes: 'Confirmed tactical carousels consistently outperform single-text opinion posts.' },
  },
  {
    title: 'How to Audit Your Brand Voice in 25 Minutes',
    channel: 'youtube',
    format: 'Tutorial Video',
    summary: 'Live red-pen edit taking a bland draft and rewriting it to sound sharper, more specific, and data-backed.',
    tags: ['brand voice', 'editing', 'youtube'],
    daysAgo: 5,
    metrics: { impressions: 14200, clicks: 1040, likes: 520, comments: 71, shares: 94, saves: 430, watchTimeSec: 512, conversions: 24, notes: 'High comment depth with viewers pasting sample paragraphs for feedback.' },
  },
  {
    title: 'First-Party Benchmark: What B2B Readers Actually Bookmark',
    channel: 'blog',
    format: 'Original Research',
    summary: 'Analysis of 180 published pieces comparing teardown checklists, templates, opinion essays, and news roundups.',
    tags: ['original research', 'benchmarks', 'case study'],
    daysAgo: 3,
    metrics: { impressions: 26700, clicks: 3180, likes: 640, comments: 82, shares: 205, saves: 890, conversions: 63, notes: 'Checklists and teardowns drove 3.2x more saves and demos than news roundups.' },
  },
];

export async function seedDemoWorkspaceData(workspaceId: number, userId: number) {
  await db.insert(brandVoices).values({
    workspaceId,
    version: 1,
    toneTraits: ['Direct', 'Evidence-backed', 'Editorial', 'Calmly authoritative', 'Practical'],
    targetAudience:
      'B2B founders, heads of content, and small editorial teams tired of generic marketing fluff and looking for repeatable systems backed by real numbers.',
    contentPillars: [
      'Editorial operations & workflows',
      'Original research & teardowns',
      'Brand voice & messaging craft',
      'Multi-channel content repurposing',
    ],
    prohibitedPhrases: [
      'unlock the power of',
      'game-changing',
      'in today’s fast-paced digital landscape',
      'crushing it',
      '10x your growth overnight',
    ],
    exemplarCopy:
      'Most content calendars fail in week three—not because teams lack ideas, but because they forget what their own readers bookmarked last quarter.',
    isActive: true,
    createdBy: userId,
  });

  const insertedPosts = [];
  for (const post of DEMO_POSTS) {
    const pubDate = daysAgo(post.daysAgo);
    const [item] = await db
      .insert(contentItems)
      .values({
        workspaceId,
        title: post.title,
        channel: post.channel,
        format: post.format,
        summary: post.summary,
        bodyExcerpt: `${post.summary} Key takeaway: ${post.metrics.notes}`,
        tags: post.tags,
        status: 'published',
        publishedAt: pubDate,
        createdBy: userId,
      })
      .returning();

    if (item) {
      await db.insert(engagementMetrics).values({
        contentItemId: item.id,
        workspaceId,
        recordedAt: daysAgo(Math.max(1, post.daysAgo - 2)),
        impressions: post.metrics.impressions,
        clicks: post.metrics.clicks,
        likes: post.metrics.likes,
        comments: post.metrics.comments,
        shares: post.metrics.shares,
        saves: post.metrics.saves,
        watchTimeSec: post.metrics.watchTimeSec ?? 0,
        openRatePct: post.metrics.openRatePct ?? null,
        conversions: post.metrics.conversions,
        notes: post.metrics.notes,
      });
      insertedPosts.push({ item, post });
    }
  }

  // Create entities
  const entityDefs = [
    { name: 'Tactical Carousel', entityType: 'format', summary: '7-slide concrete LinkedIn visual format driving top saves.' },
    { name: 'Teardown Checklist', entityType: 'format', summary: 'Annotated breakdown with reusable framework that drives demo conversions.' },
    { name: 'LinkedIn', entityType: 'channel', summary: 'Highest save volume channel when pairing concrete metrics with visual frameworks.' },
    { name: 'Newsletter', entityType: 'channel', summary: 'Biweekly deep dive maintaining 51-54% open rate and direct founder replies.' },
    { name: 'YouTube', entityType: 'channel', summary: 'Screen-share tutorials and live red-pen edits with strong retention.' },
    { name: 'Brand Voice', entityType: 'pillar', summary: 'Core differentiator; readers respond strongly to concrete before/after edits.' },
  ];

  const entityMap = new Map<string, number>();
  for (const ed of entityDefs) {
    const [row] = await db
      .insert(memoryEntities)
      .values({ workspaceId, ...ed })
      .onConflictDoNothing()
      .returning();
    if (row) entityMap.set(ed.name, row.id);
  }

  const seedMemories = [
    {
      sourceType: 'voice' as const,
      memoryKind: 'voice_rule' as const,
      title: 'Core brand voice: direct, calm, evidence-backed',
      content: 'Write with calm editorial authority. Always ground claims in real workflows, numbers, or annotated examples. Never use hype phrases like "game-changing", "unlock the power of", or "10x overnight".',
      confidence: 0.96,
      tags: ['brand voice', 'editorial', 'constraints'],
      daysAgo: 50,
      entities: ['Brand Voice'],
    },
    {
      sourceType: 'seed' as const,
      memoryKind: 'performance_belief' as const,
      title: 'Earlier hypothesis: frequent short opinion posts maintain reach',
      content: 'Initial Q1 assumption suggested publishing frequent short opinion updates on LinkedIn and X would sustain brand visibility even without original data.',
      confidence: 0.58,
      tags: ['linkedin', 'x', 'opinion', 'frequency'],
      daysAgo: 45,
      entities: ['LinkedIn'],
    },
    {
      sourceType: 'metric' as const,
      memoryKind: 'experience' as const,
      title: 'LinkedIn tactical carousels top save benchmarks',
      content: '"5 Content Metrics That Waste Your Monday Meeting" (980 saves, 41 conversions) and "Repurposing One Teardown into Five Formats" (845 saves, 34 conversions) both outperformed broad text opinion posts by over 15x in saves.',
      confidence: 0.93,
      tags: ['linkedin', 'carousel', 'saves', 'conversions'],
      daysAgo: 7,
      entities: ['LinkedIn', 'Tactical Carousel'],
    },
    {
      sourceType: 'metric' as const,
      memoryKind: 'experience' as const,
      title: 'Teardowns & original research drive highest demo conversions',
      content: 'Blog playbooks and original benchmarks ("Anatomy of a High-Converting Technical Comparison Page" with 56 conversions; "What B2B Readers Actually Bookmark" with 63 conversions) deliver 3.2x more conversions than news roundups or broad predictions.',
      confidence: 0.94,
      tags: ['blog', 'teardown', 'research', 'conversions'],
      daysAgo: 3,
      entities: ['Teardown Checklist'],
    },
    {
      sourceType: 'metric' as const,
      memoryKind: 'experience' as const,
      title: 'Broad predictions and motivational tips underperform',
      content: 'LinkedIn text post "3 Predictions for Next Year" yielded only 1 conversion and 11 saves. X single post "Post More Often to Beat the Algorithm" received 0 conversions and 7 saves, conflicting with our evidence-backed voice.',
      confidence: 0.91,
      tags: ['linkedin', 'x', 'underperforming', 'predictions'],
      daysAgo: 10,
      entities: ['LinkedIn', 'Brand Voice'],
    },
    {
      sourceType: 'metric' as const,
      memoryKind: 'world_fact' as const,
      title: 'Newsletter holds 51.8%–54.2% open rate with founder replies',
      content: 'Both biweekly deep-dive memos and Q&A issues featuring candid budget benchmarks sustained open rates above 51% and generated direct replies from B2B founders.',
      confidence: 0.9,
      tags: ['newsletter', 'open rate', 'founders'],
      daysAgo: 14,
      entities: ['Newsletter'],
    },
    {
      sourceType: 'metric' as const,
      memoryKind: 'world_fact' as const,
      title: 'YouTube live red-pen edits earn highest comment depth',
      content: 'Screen-share tutorials and live editing walkthroughs ("How to Audit Your Brand Voice in 25 Minutes", 512s avg watch time) prompt viewers to submit their own drafts in comments for feedback.',
      confidence: 0.89,
      tags: ['youtube', 'brand voice', 'tutorial', 'watch time'],
      daysAgo: 5,
      entities: ['YouTube', 'Brand Voice'],
    },
  ];

  for (const sm of seedMemories) {
    const [mem] = await db
      .insert(memoryEntries)
      .values({
        workspaceId,
        sourceType: sm.sourceType,
        memoryKind: sm.memoryKind,
        title: sm.title,
        content: sm.content,
        confidence: sm.confidence,
        tags: sm.tags,
        eventAt: daysAgo(sm.daysAgo),
      })
      .returning();

    if (mem) {
      for (const eName of sm.entities) {
        const entityId = entityMap.get(eName);
        if (entityId) {
          await db
            .insert(memoryEntityLinks)
            .values({ memoryId: mem.id, entityId })
            .onConflictDoNothing();
        }
      }
    }
  }

  return { seededPosts: insertedPosts.length, seededMemories: seedMemories.length };
}
