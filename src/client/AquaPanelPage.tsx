/**
 * Aqua panel page — the glass theme's own surface in the left sidebar.
 *
 * Registered into the `main` slot under the key `aqua`, so clicking the
 * sidebar icon swaps the main column to this page. It owns the master
 * on/off switch and hosts every knob; the plugin no longer borrows a tab
 * inside the built-in Plugins settings section.
 */
import { useEffect, useState } from 'react'
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { AquaPanelContent, type AquaPanelContentComponentProps, type AquaPanelContentInjected } from './AquaPanelContent.tsx'
import css from './AquaPanelPage.module.css'

/** Injected business face: the master enable write. */
export interface AquaPanelPageInjected extends AquaPanelContentInjected {
  /** Switch the glass layer on or off. */
  setEnabled: (enabled: boolean) => void
}

/**
 * Full component props: injected face + locale seat + store selector.
 *
 * The store's baked actions are deliberately NOT part of this contract. The
 * page only reads the snapshot (`useStore`) and writes through the injected
 * setters; the layer->store direction is the inject factory's job, and it
 * receives the actions directly. Requiring them here would also fight the
 * host's composed-props share, which exposes them separately as `actions`.
 */
export type AquaPanelPageComponentProps =
  AquaPanelPageInjected & {
    /** Localized copy seat for the `settings.aqua` namespace. */
    t: AquaPanelContentComponentProps['t']
    /** Selector hook over the panel store snapshot. */
    useStore: AquaPanelContentComponentProps['useStore']
  }

/** Repository the Star pill sends people to (real GitHub Star button lives there). */
const AQUA_REPO_URL = 'https://github.com/ZHUBAI0528/dsh-client-ui-aqua-community-fix'
const AQUA_REPO_API = 'https://api.github.com/repos/ZHUBAI0528/dsh-client-ui-aqua-community-fix'
/** Client-side cache so the unauthenticated GitHub API is hit at most every 6h. */
const STAR_CACHE_KEY = 'dsh-aqua.repoStars'
const STAR_CACHE_TTL = 6 * 60 * 60 * 1000

function formatStarCount(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(count)
}

/**
 * 「点 Star」pill, modeled on dsh-armory's RepoStarChip: real star count from
 * the public repo (cached; omitted when the request fails — never a fake
 * number), star sparkle + burst on hover/click, opens the repo in a new tab
 * (GitHub has no anonymous star API, so the click is what the user expects).
 */
function StarChip({ t }: { t: AquaPanelPageComponentProps['t'] }) {
  const [stars, setStars] = useState<number | null>(null)
  const [burstKey, setBurstKey] = useState(0)

  useEffect(() => {
    let alive = true
    try {
      const raw = window.localStorage.getItem(STAR_CACHE_KEY)
      if (raw !== null) {
        const cached = JSON.parse(raw) as { at?: number, stars?: number }
        if (typeof cached.stars === 'number') {
          setStars(cached.stars)
          if (typeof cached.at === 'number' && Date.now() - cached.at < STAR_CACHE_TTL) {
            return () => { alive = false }
          }
        }
      }
    } catch { /* ignore corrupt cache */ }
    const controller = new AbortController()
    fetch(AQUA_REPO_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!alive || data === null || typeof data.stargazers_count !== 'number') return
        setStars(data.stargazers_count)
        try {
          window.localStorage.setItem(STAR_CACHE_KEY, JSON.stringify({ at: Date.now(), stars: data.stargazers_count }))
        } catch { /* storage full: just skip caching */ }
      })
      .catch(() => { /* offline/blocked: keep whatever cached value we had */ })
    return () => {
      alive = false
      controller.abort()
    }
  }, [])

  useEffect(() => {
    if (burstKey === 0) return undefined
    const timer = window.setTimeout(() => { setBurstKey(0) }, 620)
    return () => { window.clearTimeout(timer) }
  }, [burstKey])

  return (
    <a
      className={burstKey > 0 ? `${css.star} ${css.starBurst}` : css.star}
      href={AQUA_REPO_URL}
      target="_blank"
      rel="noreferrer"
      title={t('aqua.starTitle')}
      aria-label={t('aqua.starAria')}
      onClick={() => { setBurstKey(k => k + 1) }}
    >
      <span className={css.starSparkA} aria-hidden="true" />
      <span className={css.starSparkB} aria-hidden="true" />
      <svg className={css.starSvg} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1l1.7 4.65 4.96.19-3.9 3.14 1.37 4.8L8 10.6l-4.13 3.18 1.37-4.8-3.9-3.14 4.96-.19z" />
      </svg>
      <span className={css.starLabel}>{t('aqua.starLabel')}</span>
      {stars !== null && <span className={css.starCount}>{formatStarCount(stars)}</span>}
    </a>
  )
}

/**
 * Render the Aqua panel page.
 * @param props - composed slot props.
 * @returns the panel page.
 */
export function AquaPanelPage(props: AquaPanelPageComponentProps) {
  const { t, setEnabled, useStore } = props
  const enabled = useStore(s => s.enabled)

  return (
    <div className={css.page}>
      {/* Fixed top bar: title card + master switch never scroll. */}
      <div className={css.headWrap}>
        <div className={css.headInner}>
          {/* A <header> on purpose: the theme's own card recipe keys off that
              element (`[data-dsh-float] header` + `::before`), which is how the
              host's 【插件】page head gets its border, radius, padding and
              frosted depth. Any other tag would need a parallel copy of that
              recipe and drift from it on the next tweak. */}
          <header className={css.master}>
            <div className={css.masterText}>
              <div className={css.masterTitle}>{t('aqua.title')}</div>
              <div className={css.masterDescription}>{t('aqua.description')}</div>
            </div>
            <div className={css.masterActions}>
              <StarChip t={t} />
              <button
                type="button"
                className={enabled ? css.toggleOn : css.toggle}
                aria-pressed={enabled}
                onClick={() => { setEnabled(!enabled) }}
              >
                <span className={css.check}>
                  {enabled && <IconCheckOutlineRegular />}
                </span>
                {enabled ? t('aqua.enable') : t('aqua.disable')}
              </button>
            </div>
          </header>
        </div>
      </div>

      {/* Only the area below the top bar scrolls. */}
      <div className={css.pageScroll}>
        <div className={css.pageContent}>
          {enabled && (
            <div className={css.body}>
              <AquaPanelContent {...props} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
