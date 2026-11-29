/**
 * Poster frame for a user video wallpaper.
 *
 * The grid needs a still to show in a square tile; decoding the video inside
 * every card would keep six decoders alive on a settings page. One frame is
 * extracted at import time, stored next to the video blob and reused as a plain
 * <img> — no playback in the panel, exactly one decode per video.
 *
 * Failure is normal (codec quirks, a zero-length clip, autoplay policy) and must
 * not block the import: the caller stores the video anyway and the tile renders
 * a gradient placeholder.
 */

/** Wall-clock ceiling for the whole probe; a stuck decoder must not hang the import. */
const COVER_TIMEOUT_MS = 8000

/**
 * Draw one frame out of `blob` and return it as a JPEG blob.
 *
 * @param blob - the video file the user picked.
 * @param width - cover bitmap width (the tile is square, but 16:9 keeps the
 *   composition recognisable when the tile crops it).
 * @param height - cover bitmap height.
 * @returns the encoded frame, or null when the browser refused to decode it.
 */
export function extractVideoCover(blob: Blob, width: number, height: number): Promise<Blob | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  const url = URL.createObjectURL(blob)
  const video = document.createElement('video')
  video.preload = 'metadata'
  video.muted = true
  video.playsInline = true
  video.crossOrigin = 'anonymous'

  return new Promise<Blob | null>((resolve) => {
    let settled = false
    const timer = window.setTimeout(() => { finish(null) }, COVER_TIMEOUT_MS)

    const cleanup = (): void => {
      window.clearTimeout(timer)
      video.onloadedmetadata = null
      video.onseeked = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }

    const finish = (value: Blob | null): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }

    const draw = (): void => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx === null) { finish(null); return }
        ctx.drawImage(video, 0, 0, width, height)
        canvas.toBlob((out) => { finish(out) }, 'image/jpeg', 0.72)
      } catch {
        finish(null)
      }
    }

    video.onloadedmetadata = () => {
      // 0.2s in: the first frame of many clips is a black fade-in.
      const target = Number.isFinite(video.duration) ? Math.min(0.2, video.duration / 4) : 0.2
      try {
        video.currentTime = Math.max(0, target)
      } catch {
        draw()
      }
    }
    // A seek that lands on the current time fires no `seeked`; draw directly
    // when the browser reports the frame is already there.
    video.onseeked = () => { draw() }
    video.onerror = () => { finish(null) }
    video.src = url
  })
}
