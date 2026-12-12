import { useEffect, useState } from 'react'
import { useAuth } from './store/auth'
import { KarmaRing } from './components/KarmaRing'
import { OfflineBanner } from './components/OfflineBanner'
import { IS_NATIVE } from './api/config'
import { Auth } from './routes/Auth'
import { Feed } from './routes/Feed'
import { Book } from './routes/Book'
import { Gigs } from './routes/Gigs'
import { Karma } from './routes/Karma'
import { Profile } from './routes/Profile'
import { Studio } from './routes/Studio'

type Route = 'feed' | 'book' | 'gigs' | 'karma' | 'profile'
const NAV: { id: Route; label: string; glyph: string }[] = [
  { id: 'feed', label: 'Home', glyph: '⌂' },
  { id: 'book', label: 'Post a gig', glyph: '⟡' },
  { id: 'gigs', label: 'Gigs', glyph: '▤' },
  { id: 'karma', label: 'Karma', glyph: '◐' },
  { id: 'profile', label: 'You', glyph: '◉' },
]
function currentRoute(): Route {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0]
  return (NAV.find((n) => n.id === hash)?.id ?? 'feed') as Route
}

/** Existing KARMA community app, retained at /karma. */
function KarmaApp() {
  const { user, ready, load, logout } = useAuth()
  const [route, setRoute] = useState<Route>(currentRoute)
  useEffect(() => {
    void load()
    if (IS_NATIVE) void import('./native').then((m) => m.initNativeShell())
  }, [load])
  useEffect(() => {
    const onHash = () => setRoute(currentRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => { if (ready && IS_NATIVE) void import('./native').then((m) => m.hideSplash()) }, [ready])
  if (!ready) return <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}><KarmaRing value={50} size={56} label="Loading" /></main>
  if (!user) return <Auth />
  return <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', maxWidth: 1080, margin: '0 auto', width: '100%' }}>
    <a href="#main" className="sr-only" style={{ position: 'absolute' }} onFocus={(e) => { e.currentTarget.style.position = 'static'; e.currentTarget.style.padding = '12px' }} onBlur={(e) => { e.currentTarget.style.position = 'absolute' }}>Skip to content</a>
    <OfflineBanner />
    <header style={{ position: 'sticky', top: 0, paddingTop: 'env(safe-area-inset-top, 0px)', zIndex: 10, background: 'rgba(250,250,248,0.92)', backdropFilter: 'blur(8px)', borderBottom: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s3)', padding: '10px var(--s4)', maxWidth: 'var(--max-w)', margin: '0 auto', width: '100%' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', flex: 1 }}>KARMA <a href="/" style={{ marginLeft: 10, font: '500 11px var(--font-body)', color: 'var(--text-muted)', textDecoration: 'none' }}>Cutroom studio ↗</a></h1>
        <a href="#/karma" aria-label={`Your karma is ${user.karma} of 100. View your ledger.`} style={{ display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}><KarmaRing value={user.karma} size={34} /></a>
        <button type="button" onClick={logout} aria-label="Sign out" style={{ minHeight: 36, minWidth: 36, border: '1px solid var(--line-strong)', borderRadius: 'var(--r-input)', background: 'var(--surface)', cursor: 'pointer', fontSize: 14 }}>⎋</button>
      </div>
    </header>
    <main id="main" style={{ flex: 1, padding: 'var(--s4)' }}>
      {route === 'feed' && <Feed />}{route === 'book' && <Book />}{route === 'gigs' && <Gigs />}{route === 'karma' && <Karma />}{route === 'profile' && <Profile />}
    </main>
    <nav aria-label="Main navigation" style={{ position: 'sticky', bottom: 0, paddingBottom: 'env(safe-area-inset-bottom, 0px)', background: 'var(--surface)', borderTop: '1px solid var(--line)' }}><ul style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', listStyle: 'none', padding: '4px var(--s3)', margin: 0, maxWidth: 'var(--max-w)', marginInline: 'auto' }}>
      {NAV.map((item) => { const active = route === item.id, create = item.id === 'book'; return <li key={item.id} style={{ flex: create ? '0 0 auto' : 1 }}><a href={`#/${item.id}`} aria-current={active ? 'page' : undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, minHeight: 48, minWidth: 48, padding: create ? 0 : '6px 4px', borderRadius: 'var(--r-input)', textDecoration: 'none', color: active ? 'var(--violet)' : 'var(--text-muted)', fontSize: 11, fontWeight: active ? 700 : 500 }}>{create ? <span aria-hidden="true" style={{ width: 46, height: 46, borderRadius: 'var(--r-pill)', background: active ? 'var(--violet-ink)' : 'var(--violet)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 300, lineHeight: 1 }}>+</span> : <span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1.2 }}>{item.glyph}</span>}{!create && <span>{item.label}</span>}{create && <span className="sr-only">{item.label}</span>}</a></li> })}
    </ul></nav>
  </div>
}

/** Cutroom AI opens as the product's primary experience; KARMA remains accessible at /karma. */
export function App() {
  const isKarma = window.location.pathname === '/karma' || window.location.hash.startsWith('#/karma')
  return isKarma ? <KarmaApp /> : <Studio />
}
