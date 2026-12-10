// Land editing: raise new land (with a chosen biome) or sink land into sea.
// `added[biome]` and `sunk` are MultiPolygons; raising over existing land repaints its biome.
import { union, difference, closeRing } from './geom.js';

export const LAND_BIOMES = [
  ['grassland', 'Grassland'],
  ['forest', 'Forest'],
  ['farmland', 'Farmland'],
  ['wetland', 'Wetland'],
  ['barren', 'Desert / barren'],
  ['ice', 'Snow & ice'],
  ['mountain', 'Mountains'],
  ['settlement', 'Settlement'],
];

const STORE = 'mapforge.land';

export class Land {
  constructor(journal, onChange) {
    this.journal = journal;
    this.onChange = onChange;
    this.added = {};
    this.sunk = [];
    this.history = [];
    this._all = null;
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved) { this.added = saved.added || {}; this.sunk = saved.sunk || []; }
    } catch { /* ignore */ }
  }

  isEmpty() {
    return !this.sunk.length && Object.values(this.added).every((g) => !g.length);
  }

  /** All raised land, whatever its biome. */
  allAdded() {
    if (!this._all) this._all = Object.values(this.added).reduce((acc, g) => union(acc, g), []);
    return this._all;
  }

  snapshot() {
    this.history.push(JSON.stringify({ added: this.added, sunk: this.sunk }));
    if (this.history.length > 40) this.history.shift();
    this.journal.push(this);
  }

  /** Restores the last snapshot. Returns false when there is nothing to undo. */
  undo(notify = true) {
    const prev = this.history.pop();
    if (!prev) return false;
    Object.assign(this, JSON.parse(prev));
    if (notify) this.changed();
    return true;
  }

  changed() {
    this._all = null;
    try { localStorage.setItem(STORE, JSON.stringify({ added: this.added, sunk: this.sunk })); } catch { /* too big */ }
    this.onChange();
  }

  edit(fn) {
    this.snapshot();
    try {
      fn();
    } catch (e) {
      console.warn('land edit failed', e);
      this.undo(false);
      this.journal.drop(this);
      return;
    }
    this.changed();
  }

  raise(ring, biome) {
    const poly = [closeRing(ring)];
    this.edit(() => {
      for (const [b] of LAND_BIOMES) {
        const g = this.added[b] || [];
        this.added[b] = b === biome ? union(g, poly) : difference(g, poly);
      }
      this.sunk = difference(this.sunk, poly);
    });
  }

  sink(ring) {
    const poly = [closeRing(ring)];
    this.edit(() => {
      for (const b of Object.keys(this.added)) this.added[b] = difference(this.added[b], poly);
      this.sunk = union(this.sunk, poly);
    });
  }

  clear() {
    if (this.isEmpty()) return;
    this.edit(() => { this.added = {}; this.sunk = []; });
  }
}

/** Shared undo order across stores (land, territories). */
export class Journal {
  constructor() { this.order = []; }
  push(store) { this.order.push(store); if (this.order.length > 80) this.order.shift(); }
  drop(store) {
    const i = this.order.lastIndexOf(store);
    if (i >= 0) this.order.splice(i, 1);
  }
  undo() {
    while (this.order.length) if (this.order.pop().undo()) return;
  }
}
