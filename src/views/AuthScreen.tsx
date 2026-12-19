import { useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { ErrorBanner } from '../components/ui.tsx';

const HERO_IMG = '/src/assets/images/editorial_studio_desk_1797701648891.jpg';

export function AuthScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  async function handleSignIn() {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in was canceled. Try again whenever you are ready.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-zinc-900 grid lg:grid-cols-12 items-stretch">
      <div className="lg:col-span-6 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 lg:py-12">
        <header className="flex items-center justify-between">
          <span className="font-display text-2xl font-semibold tracking-tight text-zinc-950 whitespace-nowrap shrink-0">
            Meridian
          </span>
        </header>

        <main className="my-12 lg:my-0 max-w-md">
          <p className="text-xs text-zinc-500 tracking-wide">
            Editorial intelligence · Persistent memory
          </p>
          <h1 className="mt-3 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-zinc-950 leading-[1.08]">
            Content strategy that remembers what worked.
          </h1>
          <p className="mt-5 text-[15px] text-zinc-600 leading-relaxed">
            Meridian captures every published piece, engagement swing, brand voice rule, and
            reader reaction inside Hindsight memory—so next month&apos;s topics are sharper than
            last month&apos;s.
          </p>

          <div className="mt-8 space-y-3 border-t border-zinc-200 pt-6">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">01</span>
              <p className="text-sm text-zinc-700">
                <strong className="font-semibold text-zinc-900">Retain</strong> structured facts
                from published posts, metrics, voice edits, and team feedback.
              </p>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">02</span>
              <p className="text-sm text-zinc-700">
                <strong className="font-semibold text-zinc-900">Recall</strong> relevant history
                across semantic, keyword, entity, and recency signals.
              </p>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">03</span>
              <p className="text-sm text-zinc-700">
                <strong className="font-semibold text-zinc-900">Reflect</strong> to revise outdated
                assumptions and back every strategy topic with evidence.
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-4">
            {error && <ErrorBanner message={error} />}
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2.5 w-full sm:w-auto px-6 py-3 text-sm font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{loading ? 'Connecting account…' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-xs text-zinc-500">
              Multi-brand workspaces · Isolated Hindsight memory banks · Blog, LinkedIn, X,
              Newsletter, and YouTube.
            </p>
          </div>
        </main>

        <footer className="text-xs text-zinc-500">
          Meridian Studio
        </footer>
      </div>

      <aside className="hidden lg:block lg:col-span-6 relative overflow-hidden border-l border-zinc-200 bg-zinc-100">
        {!imgFailed ? (
          <img
            src={HERO_IMG}
            alt="Minimal sunlit editorial desk with linen notebook and layout proofs"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-12 bg-gradient-to-br from-zinc-100 to-zinc-200 text-zinc-500">
            <BookOpen className="w-10 h-10 mb-3 text-zinc-400" />
            <p className="font-display text-lg text-zinc-700">Editorial Memory Studio</p>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 p-10 bg-gradient-to-t from-zinc-950/75 via-zinc-950/35 to-transparent text-white">
          <blockquote className="max-w-md font-display text-xl leading-snug">
            &ldquo;Most content calendars fail in week three—not because teams lack ideas, but
            because they forget what their own readers bookmarked last quarter.&rdquo;
          </blockquote>
          <p className="mt-3 text-xs text-zinc-200">
            Sample brand voice rule · Fieldnote Press workspace
          </p>
        </div>
      </aside>
    </div>
  );
}
