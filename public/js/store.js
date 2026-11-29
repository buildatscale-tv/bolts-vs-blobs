// Saved settings, the game in progress, and wins per level, in localStorage.
const KEY = 'bolts-vs-blobs-v1';

const DEFAULTS = {
  settings: { sound: true, music: true, dots: true, flip: true, coords: true, zoom: true },
  game: null,
  stats: { beat: {}, played: 0 },
};

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const d = JSON.parse(raw);
    return {
      settings: { ...DEFAULTS.settings, ...(d.settings || {}) },
      game: d.game || null,
      stats: { ...DEFAULTS.stats, ...(d.stats || {}), beat: { ...(d.stats?.beat || {}) } },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const store = read();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Private mode or full storage: the game still works, it just does not remember.
  }
}

// beat[level] = { w: wins with robots, b: wins with aliens }
export function recordWin(level, side) {
  const b = (store.stats.beat[level] ||= { w: 0, b: 0 });
  b[side]++;
  save();
}

export const hasBeaten = (level) => {
  const b = store.stats.beat[level];
  return !!b && b.w + b.b > 0;
};
