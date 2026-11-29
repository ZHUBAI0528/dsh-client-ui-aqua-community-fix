/**
 * Large wallpaper storage: videos and user images are too big for localStorage
 * (its ~5MB quota), so they live in IndexedDB as raw blobs while the setting
 * keeps a tiny marker (`idb:<id>` for video, `img:<id>` for an image). On boot
 * the layer loads the blob, wraps it in an object URL and hands it to the
 * <img>/<video> element — no quota trouble, survives restarts.
 *
 * v2 adds the `images` store (user wallpapers + video cover frames). Bundled
 * wallpapers never come here: they ship inside the bundle as data URLs.
 */

const DB_NAME = 'dsh-aqua-media'
/** Video blobs (v1 layout, kept as-is so existing users keep their wallpaper). */
const STORE_MEDIA = 'wallpaper'
/** User images and video cover frames (v2). */
const STORE_IMAGES = 'images'
const DB_VERSION = 2

/** Fixed key holding the File System Access handle (the browser's remembered
 *  file authorization — the closest the web allows to "remember the path"). */
const HANDLE_KEY = 'videoHandle'
/** Cover frames are keyed `cover:<videoId>` inside the images store. */
const COVER_PREFIX = 'cover:'

declare global {
  interface Window {
    /** Chromium-only File System Access picker (absent elsewhere). */
    showOpenFilePicker?: (options?: {
      multiple?: boolean
      types?: Array<{ description?: string, accept: Record<string, string[]> }>
    }) => Promise<FileSystemFileHandle[]>
  }
}

export interface MediaBlob {
  /** Marker written into the setting (`img:<id>` / `idb:<id>`). */
  marker: string
  /** Raw store key without its marker prefix. */
  id: string
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_MEDIA)) db.createObjectStore(STORE_MEDIA)
      if (!db.objectStoreNames.contains(STORE_IMAGES)) db.createObjectStore(STORE_IMAGES)
    }
    request.onsuccess = () => { resolve(request.result) }
    request.onerror = () => { reject(request.error ?? new Error('indexedDB open failed')) }
  })
}

function tx(db: IDBDatabase, store: string, mode: IDBTransactionMode): IDBObjectStore {
  return db.transaction(store, mode).objectStore(store)
}

function putBlob(store: string, key: string, blob: Blob): Promise<void> {
  return openDb().then(db => new Promise<void>((resolve, reject) => {
    const request = tx(db, store, 'readwrite').put(blob, key)
    request.onsuccess = () => { db.close(); resolve() }
    request.onerror = () => { db.close(); reject(request.error ?? new Error('blob put failed')) }
  }))
}

function putValue(store: string, key: string, value: unknown): Promise<void> {
  return openDb().then(db => new Promise<void>((resolve, reject) => {
    const request = tx(db, store, 'readwrite').put(value, key)
    request.onsuccess = () => { db.close(); resolve() }
    request.onerror = () => { db.close(); reject(request.error ?? new Error('value put failed')) }
  }))
}

async function getValue<T>(store: string, key: string): Promise<T | null> {
  try {
    const db = await openDb()
    const value = await new Promise<T | undefined>((resolve, reject) => {
      const request = tx(db, store, 'readonly').get(key) as IDBRequest<T | undefined>
      request.onsuccess = () => { resolve(request.result) }
      request.onerror = () => { reject(request.error ?? new Error('value get failed')) }
    })
    db.close()
    return value ?? null
  } catch {
    return null
  }
}

async function deleteKey(store: string, key: string): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve) => {
      const request = tx(db, store, 'readwrite').delete(key)
      request.onsuccess = () => { resolve() }
      request.onerror = () => { resolve() }
    })
    db.close()
  } catch {
    /* nothing to clean */
  }
}

/** Id generator shared by images and videos (timestamp + 6 random chars). */
function newId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/* ------------------------------------------------------------------ video */

/** Store a video blob and return its `idb:<id>` marker ('' on failure). */
export async function saveVideoBlob(blob: Blob): Promise<string> {
  const id = newId('v')
  try {
    await putBlob(STORE_MEDIA, id, blob)
    return `idb:${id}`
  } catch {
    return ''
  }
}

/** Load a stored video blob by id (null when absent). */
export function loadVideoBlob(id: string): Promise<Blob | null> {
  return getValue<Blob>(STORE_MEDIA, id)
}

/** Drop a stored video blob (ignores failures). */
export function deleteVideoBlob(id: string): Promise<void> {
  return deleteKey(STORE_MEDIA, id)
}

/* ------------------------------------------------------------------ image */

/** Store a user image blob and return its `img:<id>` marker ('' on failure). */
export async function saveImageBlob(blob: Blob): Promise<string> {
  const id = newId('i')
  try {
    await putBlob(STORE_IMAGES, id, blob)
    return `img:${id}`
  } catch {
    return ''
  }
}

/** Load a stored user image by id (null when absent). */
export function loadImageBlob(id: string): Promise<Blob | null> {
  return getValue<Blob>(STORE_IMAGES, id)
}

/** Drop a stored user image (ignores failures). */
export function deleteImageBlob(id: string): Promise<void> {
  return deleteKey(STORE_IMAGES, id)
}

/* ------------------------------------------------------------------ cover */

/** Persist the first-frame cover of a video so the grid can show a thumbnail
 *  without decoding the video itself. */
export function saveVideoCover(videoId: string, blob: Blob): Promise<void> {
  return putBlob(STORE_IMAGES, COVER_PREFIX + videoId, blob).catch(() => { /* cover is optional */ })
}

/** Load a video's cover frame (null when it was never captured). */
export function loadVideoCover(videoId: string): Promise<Blob | null> {
  return getValue<Blob>(STORE_IMAGES, COVER_PREFIX + videoId)
}

/** Drop a video's cover frame alongside the video. */
export function deleteVideoCover(videoId: string): Promise<void> {
  return deleteKey(STORE_IMAGES, COVER_PREFIX + videoId)
}

/* ----------------------------------------------------------------- handle */

/** Persist a File System Access handle so the next visit can re-read the
 *  ORIGINAL file without the user picking it again. */
export async function saveVideoHandle(handle: FileSystemFileHandle): Promise<boolean> {
  try {
    await putValue(STORE_MEDIA, HANDLE_KEY, handle)
    return true
  } catch {
    return false
  }
}

/** Load the remembered file handle (null when absent or storage fails). */
export function loadVideoHandle(): Promise<FileSystemFileHandle | null> {
  return getValue<FileSystemFileHandle>(STORE_MEDIA, HANDLE_KEY)
}

/**
 * Forget the remembered file handle.
 *
 * The handle is a standing read grant on a file outside the app; once the
 * wallpaper it belonged to is gone there is no reason to keep it, and every
 * residual grant is a privacy liability the user cannot see or revoke from
 * the UI. The file on disk is untouched — only the stored permission record
 * is dropped.
 */
export function deleteVideoHandle(): Promise<void> {
  return deleteKey(STORE_MEDIA, HANDLE_KEY)
}
