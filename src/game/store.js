// Everything the game keeps between visits lives in the browser's own
// database (IndexedDB): levels saved from the editor, quick saves and campaign
// progress. Nothing is sent anywhere, so the game needs no backend.
//
// Keys:  level:<id>   a level saved in this browser (a new one, or an edited copy of a built-in)
//        save:<id>    the quick save for that level: { state, t, when }
//        progress     { <id>: { done, bonus, time } }
//        draft        the level the editor's Play button hands to the game
//
// If IndexedDB is unavailable (some private modes), it falls back to
// localStorage, and failing that to memory for the life of the page.

const NAME = 'pdoom-tactics';
const TABLE = 'kv';
const LS = 'pdoom:';
const memory = new Map();
let opening = null;

function database() {
  if (!opening) {
    opening = new Promise((resolve) => {
      try {
        const req = indexedDB.open(NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(TABLE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
        // A database that never answers (it happens: some private modes, and headless
        // Chrome under virtual time) must not hang the game: fall back instead.
        setTimeout(() => resolve(null), 1200);
      } catch {
        resolve(null);
      }
    });
  }
  return opening;
}

function request(mode, run) {
  return database().then(
    (db) =>
      db &&
      new Promise((resolve, reject) => {
        const tx = db.transaction(TABLE, mode);
        const req = run(tx.objectStore(TABLE));
        tx.oncomplete = () => resolve({ value: req.result });
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

function lsGet(key) {
  try {
    const raw = localStorage.getItem(LS + key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return memory.get(key);
  }
}

export const store = {
  /** Which kind of storage is in use: 'indexeddb', 'localstorage' or 'memory'. */
  async kind() {
    if (await database()) return 'indexeddb';
    try {
      localStorage.setItem(LS + '_probe', '1');
      localStorage.removeItem(LS + '_probe');
      return 'localstorage';
    } catch {
      return 'memory';
    }
  },
  async get(key) {
    const r = await request('readonly', (t) => t.get(key)).catch(() => null);
    return r ? r.value : lsGet(key);
  },
  async set(key, value) {
    const r = await request('readwrite', (t) => t.put(value, key)).catch(() => null);
    if (r) return;
    try {
      localStorage.setItem(LS + key, JSON.stringify(value));
    } catch {
      memory.set(key, value);
    }
  },
  async del(key) {
    const r = await request('readwrite', (t) => t.delete(key)).catch(() => null);
    if (r) return;
    try {
      localStorage.removeItem(LS + key);
    } catch {
      /* nothing to remove */
    }
    memory.delete(key);
  },
  /** Every key starting with `prefix`. */
  async keys(prefix = '') {
    const r = await request('readonly', (t) => t.getAllKeys()).catch(() => null);
    let all;
    if (r) all = r.value.map(String);
    else {
      all = [...memory.keys()];
      try {
        for (let n = 0; n < localStorage.length; n++) {
          const k = localStorage.key(n);
          if (k.startsWith(LS)) all.push(k.slice(LS.length));
        }
      } catch {
        /* memory only */
      }
    }
    return all.filter((k) => k.startsWith(prefix)).sort();
  },
};

/** Levels saved in this browser, as [{ id, title, source, blurb }]. */
export async function savedLevels() {
  const out = [];
  for (const key of await store.keys('level:')) {
    const json = await store.get(key);
    if (json && json.id) out.push({ id: json.id, title: json.title || json.id, source: json.source || '', blurb: json.blurb || '' });
  }
  return out;
}
