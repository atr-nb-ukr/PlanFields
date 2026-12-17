import { Injectable, computed, effect, signal } from '@angular/core';
import { CropType, GardenState, Plot } from './models';
import { DEFAULT_CROPS, PERENNIAL } from './crops';
import { Rect, findFreeSpot, intersectionArea, r2 } from './geometry';

const KEY = 'planfields.garden.v1';

export interface HistoryHit { year: number; cropId: string; frac: number }

const uid = () => Math.random().toString(36).slice(2, 10);

function emptyState(): GardenState {
  return {
    version: 1, width: 10, height: 6, gap: 0.3, snap: 0.1, blockDrafts: true, rotationYears: 3,
    crops: structuredClone(DEFAULT_CROPS), seasons: [{ year: new Date().getFullYear(), plots: [] }],
    currentYear: new Date().getFullYear(),
  };
}

function demoState(): GardenState {
  const s = emptyState();
  const y = s.currentYear;
  const p = (cropId: string, name: string, x: number, yy: number, w: number, h: number, status: 'draft' | 'fixed'): Plot =>
    ({ id: uid(), name, cropId, x, y: yy, w, h, status });
  s.seasons = [
    { year: y - 1, plots: [
      p('tomato', 'Томати', 0.5, 0.5, 3, 2, 'fixed'),
      p('cucumber', 'Огірки', 4, 0.5, 2.5, 2, 'fixed'),
      p('beans', 'Квасоля', 0.5, 3, 3, 1.5, 'fixed'),
      p('onion', 'Цибуля', 4, 3, 2.5, 1.5, 'fixed'),
    ] },
    { year: y, plots: [
      p('carrot', 'Морква', 7, 0.5, 2.5, 2, 'fixed'),
      p('tomato', 'Томати', 0.5, 0.5, 3, 2, 'draft'),
      p('cabbage', 'Капуста', 4, 0.5, 2.5, 2, 'draft'),
    ] },
  ];
  return s;
}

@Injectable({ providedIn: 'root' })
export class GardenStore {
  readonly state = signal<GardenState>(this.load());
  readonly selectedId = signal<string | null>(null);
  /** Обрана культура для малювання нових ділянок мишею */
  readonly activeCropId = signal<string | null>(null);
  readonly showPrev = signal(true);
  readonly canUndo = signal(false);
  private undoStack: string[] = [];

  readonly year = computed(() => this.state().currentYear);
  readonly years = computed(() => this.state().seasons.map(s => s.year).sort((a, b) => a - b));
  readonly plots = computed(() => this.state().seasons.find(s => s.year === this.year())?.plots ?? []);
  readonly prevPlots = computed(() => {
    const prev = this.state().seasons.filter(s => s.year < this.year()).sort((a, b) => b.year - a.year)[0];
    return prev?.plots ?? [];
  });
  readonly bounds = computed(() => ({ w: this.state().width, h: this.state().height }));
  readonly cropMap = computed(() => new Map(this.state().crops.map(c => [c.id, c])));
  readonly selected = computed(() => this.plots().find(p => p.id === this.selectedId()) ?? null);

  readonly conflictMap = computed(() => {
    const m = new Map<string, HistoryHit[]>();
    for (const p of this.plots()) {
      const c = this.conflictsOf(p);
      if (c.length) m.set(p.id, c);
    }
    return m;
  });

  readonly summary = computed(() => {
    const acc = new Map<string, { crop: CropType; area: number; plants: number; count: number }>();
    for (const p of this.plots()) {
      const crop = this.crop(p.cropId);
      const e = acc.get(crop.id) ?? { crop, area: 0, plants: 0, count: 0 };
      const a = p.w * p.h;
      e.area += a; e.plants += a * crop.perM2; e.count++;
      acc.set(crop.id, e);
    }
    return [...acc.values()].sort((a, b) => b.area - a.area);
  });

  constructor() {
    effect(() => {
      const s = this.state();
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
    });
  }

  // ---------- читання ----------
  crop(id: string): CropType {
    return this.cropMap().get(id) ?? { id, name: 'Невідома', emoji: '❓', color: '#999', family: '—', perM2: 1 };
  }

  /** Перешкоди для ділянки: зафіксовані завжди, чернетки — якщо ввімкнено blockDrafts. */
  obstaclesFor(id: string | null, all = false): Rect[] {
    const block = this.state().blockDrafts;
    return this.plots().filter(p => p.id !== id && (all || block || p.status === 'fixed'));
  }

  /** Що росло на цьому місці у попередні сезони (пам'ять саду). */
  hits(plot: Rect): HistoryHit[] {
    const s = this.state();
    const area = plot.w * plot.h;
    const out: HistoryHit[] = [];
    for (const se of s.seasons) {
      if (se.year >= s.currentYear || se.year < s.currentYear - s.rotationYears) continue;
      for (const p of se.plots) {
        const frac = intersectionArea(plot, p) / area;
        if (frac >= 0.2) out.push({ year: se.year, cropId: p.cropId, frac });
      }
    }
    return out.sort((a, b) => b.year - a.year);
  }

  conflictsOf(plot: Plot): HistoryHit[] {
    const fam = this.crop(plot.cropId).family;
    if (fam === PERENNIAL) return [];
    return this.hits(plot).filter(h => this.crop(h.cropId).family === fam);
  }

  suggestions(plot: Plot): CropType[] {
    const bad = new Set(this.hits(plot).map(h => this.crop(h.cropId).family));
    return this.state().crops.filter(c => c.family !== PERENNIAL && !bad.has(c.family) && c.id !== plot.cropId);
  }

  isCropUsed(id: string): boolean {
    return this.state().seasons.some(s => s.plots.some(p => p.cropId === id));
  }

  // ---------- undo ----------
  checkpoint() {
    this.undoStack.push(JSON.stringify(this.state()));
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.canUndo.set(true);
  }

  undo() {
    const snap = this.undoStack.pop();
    if (snap) this.state.set(JSON.parse(snap));
    this.canUndo.set(this.undoStack.length > 0);
  }

  // ---------- ділянки ----------
  private mapPlots(fn: (p: Plot[]) => Plot[]) {
    this.state.update(s => ({
      ...s,
      seasons: s.seasons.map(se => (se.year === s.currentYear ? { ...se, plots: fn(se.plots) } : se)),
    }));
  }

  /** Додає ділянку. Без rect — шукає вільне місце. Повертає null, якщо місця немає. */
  insertPlot(cropId: string, rect?: Rect | null, withCheckpoint = true): Plot | null {
    const s = this.state();
    const r = rect ?? findFreeSpot(2, 1.5, this.obstaclesFor(null, true), s.gap, this.bounds());
    if (!r) return null;
    if (withCheckpoint) this.checkpoint();
    const crop = this.crop(cropId);
    const n = this.plots().filter(p => p.cropId === cropId).length + 1;
    const plot: Plot = { id: uid(), name: n > 1 ? `${crop.name} ${n}` : crop.name, cropId, ...r, status: 'draft' };
    this.mapPlots(ps => [...ps, plot]);
    this.selectedId.set(plot.id);
    return plot;
  }

  setRect(id: string, r: Rect) {
    this.mapPlots(ps => ps.map(p => (p.id === id && p.status === 'draft' ? { ...p, x: r.x, y: r.y, w: r.w, h: r.h } : p)));
  }

  patch(id: string, patch: Partial<Pick<Plot, 'name' | 'cropId' | 'note'>>) {
    this.checkpoint();
    // Зміна культури без явної назви → назва стає відповідною новій культурі
    if (patch.cropId && patch.name === undefined) {
      const crop = this.crop(patch.cropId);
      const n = this.plots().filter(p => p.id !== id && p.cropId === crop.id).length + 1;
      patch = { ...patch, name: n > 1 ? `${crop.name} ${n}` : crop.name };
    }
    this.mapPlots(ps => ps.map(p => (p.id === id ? { ...p, ...patch } : p)));
  }

  setStatus(id: string, status: 'draft' | 'fixed') {
    this.checkpoint();
    this.mapPlots(ps => ps.map(p => (p.id === id ? { ...p, status } : p)));
  }

  fixAll() {
    this.checkpoint();
    this.mapPlots(ps => ps.map(p => ({ ...p, status: 'fixed' as const })));
  }

  remove(id: string) {
    const p = this.plots().find(x => x.id === id);
    if (!p || p.status === 'fixed') return;
    this.checkpoint();
    this.mapPlots(ps => ps.filter(x => x.id !== id));
    if (this.selectedId() === id) this.selectedId.set(null);
  }

  // ---------- сезони ----------
  selectYear(y: number) {
    this.state.update(s => ({ ...s, currentYear: y }));
    this.selectedId.set(null);
  }

  /** Новий сезон: геометрію попереднього копіюємо як чернетки — їх можна змінювати. */
  newSeason() {
    this.checkpoint();
    this.state.update(s => {
      const last = [...s.seasons].sort((a, b) => b.year - a.year)[0];
      const year = (last?.year ?? s.currentYear) + 1;
      const plots = (last?.plots ?? []).map(p => ({ ...p, id: uid(), status: 'draft' as const }));
      return { ...s, seasons: [...s.seasons, { year, plots }], currentYear: year };
    });
    this.selectedId.set(null);
  }

  // ---------- налаштування ----------
  setGarden(w: number, h: number): string | null {
    let mx = 0, my = 0;
    for (const se of this.state().seasons) for (const p of se.plots) { mx = Math.max(mx, p.x + p.w); my = Math.max(my, p.y + p.h); }
    if (w < mx || h < my) return `Менше за наявні ділянки: потрібно щонайменше ${r2(mx)} × ${r2(my)} м`;
    this.checkpoint();
    this.state.update(s => ({ ...s, width: w, height: h }));
    return null;
  }

  setSetting(patch: Partial<Pick<GardenState, 'gap' | 'snap' | 'blockDrafts' | 'rotationYears'>>) {
    this.state.update(s => ({ ...s, ...patch }));
  }

  addCrop(c: Omit<CropType, 'id'>) {
    this.checkpoint();
    this.state.update(s => ({ ...s, crops: [...s.crops, { ...c, id: 'c_' + uid() }] }));
  }

  removeCrop(id: string): boolean {
    if (this.isCropUsed(id)) return false;
    this.checkpoint();
    this.state.update(s => ({ ...s, crops: s.crops.filter(c => c.id !== id) }));
    if (this.activeCropId() === id) this.activeCropId.set(null);
    return true;
  }

  // ---------- збереження ----------
  exportJson(): string { return JSON.stringify(this.state(), null, 2); }

  importJson(text: string): boolean {
    try {
      const s = JSON.parse(text);
      if (!this.valid(s)) return false;
      this.checkpoint();
      this.state.set(this.ensureSeason(s));
      this.selectedId.set(null);
      return true;
    } catch { return false; }
  }

  reset() {
    this.checkpoint();
    this.state.set(emptyState());
    this.selectedId.set(null);
  }

  private valid(s: any): s is GardenState {
    return !!s && s.version === 1 && Array.isArray(s.seasons) && Array.isArray(s.crops) &&
      typeof s.width === 'number' && typeof s.height === 'number' && typeof s.currentYear === 'number';
  }

  private ensureSeason(s: GardenState): GardenState {
    return s.seasons.some(x => x.year === s.currentYear)
      ? s : { ...s, seasons: [...s.seasons, { year: s.currentYear, plots: [] }] };
  }

  private load(): GardenState {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (this.valid(s)) return this.ensureSeason(s);
      }
    } catch { /* ignore */ }
    return demoState();
  }
}
