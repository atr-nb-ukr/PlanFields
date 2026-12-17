import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { GardenStore } from './core/garden.store';
import { Edge, MIN_SIZE, Rect, conflict, inBounds, moveTo, resizeEdge, snapTo } from './core/geometry';
import { Plot } from './core/models';

interface Drag {
  kind: 'move' | 'resize' | 'draw' | 'pan';
  id: string | null;
  handle: string;
  start: { x: number; y: number };
  rect: Rect;
  cp: boolean;
}

const HANDLES = [
  { k: 'nw', fx: 0, fy: 0, c: 'nwse-resize' }, { k: 'n', fx: .5, fy: 0, c: 'ns-resize' },
  { k: 'ne', fx: 1, fy: 0, c: 'nesw-resize' }, { k: 'e', fx: 1, fy: .5, c: 'ew-resize' },
  { k: 'se', fx: 1, fy: 1, c: 'nwse-resize' }, { k: 's', fx: .5, fy: 1, c: 'ns-resize' },
  { k: 'sw', fx: 0, fy: 1, c: 'nesw-resize' }, { k: 'w', fx: 0, fy: .5, c: 'ew-resize' },
];

@Component({
  selector: 'app-board',
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
  <div class="wrap">
  <div class="zoom">
    <button (click)="zoomBy(1.4)" title="Збільшити">＋</button>
    <button (click)="zoomBy(1 / 1.4)" title="Зменшити">－</button>
    <button (click)="view.set(null)" title="Вписати весь сад">⤢</button>
    <span>{{ zoomPct() }}%</span>
  </div>
  <svg #svg class="board" [class.drawing]="store.activeCropId()" [attr.viewBox]="viewBox()"
       (wheel)="onWheel($event)" (pointerdown)="bgDown($event)" (pointermove)="onMove($event)"
       (pointerup)="onUp($event)" (pointercancel)="onUp($event)">
    <defs>
      <pattern id="hatch" [attr.width]="8 / cur().s" [attr.height]="8 / cur().s" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" [attr.y2]="8 / cur().s" stroke="#00000030" [attr.stroke-width]="2 / cur().s"/>
      </pattern>
    </defs>
    <rect class="soil" x="0" y="0" [attr.width]="b().w" [attr.height]="b().h" rx="0.1"/>
    @for (x of vLines(); track x) {
      <line class="grid" [attr.x1]="x" y1="0" [attr.x2]="x" [attr.y2]="b().h"/>
      <text class="ruler" [attr.x]="x" [attr.y]="-6 / cur().s" [attr.font-size]="12 / cur().s" text-anchor="middle">{{ x }}</text>
    }
    @for (y of hLines(); track y) {
      <line class="grid" x1="0" [attr.y1]="y" [attr.x2]="b().w" [attr.y2]="y"/>
      <text class="ruler" [attr.x]="-6 / cur().s" [attr.y]="y" [attr.font-size]="12 / cur().s" text-anchor="end" dominant-baseline="middle">{{ y }}</text>
    }

    @if (store.showPrev()) {
      @for (p of store.prevPlots(); track p.id) {
        <g class="ghost" pointer-events="none">
          <rect [attr.x]="p.x" [attr.y]="p.y" [attr.width]="p.w" [attr.height]="p.h"/>
          <text [attr.x]="p.x + p.w / 2" [attr.y]="p.y + p.h / 2" text-anchor="middle" dominant-baseline="middle"
                [attr.font-size]="fs(p) * 1.6">{{ store.crop(p.cropId).emoji }}</text>
        </g>
      }
    }

    @if (dragging()) {
      @for (o of halos(); track $index) {
        <rect class="halo" [attr.x]="o.x" [attr.y]="o.y" [attr.width]="o.w" [attr.height]="o.h" rx="0.1"/>
      }
    }

    @for (p of store.plots(); track p.id) {
      <g class="plot" [class.fixed]="p.status === 'fixed'" [class.sel]="p.id === store.selectedId()"
         (pointerdown)="plotDown($event, p)">
        <clipPath [attr.id]="'c' + p.id"><rect [attr.x]="p.x" [attr.y]="p.y" [attr.width]="p.w" [attr.height]="p.h"/></clipPath>
        <rect class="body" [attr.x]="p.x" [attr.y]="p.y" [attr.width]="p.w" [attr.height]="p.h" rx="0.06"
              [attr.fill]="store.crop(p.cropId).color"/>
        @if (p.status === 'fixed') {
          <rect [attr.x]="p.x" [attr.y]="p.y" [attr.width]="p.w" [attr.height]="p.h" rx="0.06" fill="url(#hatch)" pointer-events="none"/>
        }
        <g [attr.clip-path]="'url(#c' + p.id + ')'" pointer-events="none">
          <text class="lbl" [attr.x]="p.x + p.w / 2" [attr.y]="p.y + p.h / 2 - fs(p) * 0.5" text-anchor="middle"
                dominant-baseline="middle" [attr.font-size]="fs(p) * 1.8">{{ store.crop(p.cropId).emoji }}</text>
          <text class="lbl" [attr.x]="p.x + p.w / 2" [attr.y]="p.y + p.h / 2 + fs(p) * 0.9" text-anchor="middle"
                dominant-baseline="middle" [attr.font-size]="fs(p)">{{ p.name }}</text>
          <text class="dim" [attr.x]="p.x + p.w / 2" [attr.y]="p.y + p.h / 2 + fs(p) * 2.1" text-anchor="middle"
                dominant-baseline="middle" [attr.font-size]="fs(p) * 0.8">{{ p.w }} × {{ p.h }} м</text>
        </g>
        @if (p.status === 'fixed') {
          <text class="badge" [attr.x]="p.x + 0.08" [attr.y]="p.y + 0.08" dominant-baseline="hanging"
                [attr.font-size]="fs(p) * 1.2" pointer-events="none">🔒</text>
        }
        @if (store.conflictMap().has(p.id)) {
          <text class="badge" [attr.x]="p.x + p.w - 0.08" [attr.y]="p.y + 0.08" text-anchor="end" dominant-baseline="hanging"
                [attr.font-size]="fs(p) * 1.2" pointer-events="none">⚠️</text>
        }
      </g>
    }

    @for (h of handles(); track h.k) {
      <rect class="handle" [attr.x]="h.x - hs() / 2" [attr.y]="h.y - hs() / 2" [attr.width]="hs()" [attr.height]="hs()"
            [style.cursor]="h.c" (pointerdown)="handleDown($event, h.k)"/>
    }
  </svg>
  </div>
  <div class="legend">
    <span>🖱 колесо — масштаб, перетягування фону / середня кнопка — переміщення</span>
    <span><i class="sw draft"></i> чернетка — можна рухати й змінювати розмір</span>
    <span><i class="sw fixed"></i> зафіксована на сезон — нерухома, обмежує сусідів</span>
    <span>⚠️ порушення сівозміни</span>
  </div>`,
  styles: `
    :host { display: block; }
    .wrap { position: relative; }
    .zoom { position: absolute; top: 8px; right: 8px; z-index: 2; display: flex; gap: 4px; align-items: center;
            background: #ffffffd9; border-radius: 8px; padding: 4px 6px; font-size: 12px; }
    .zoom button { width: 28px; height: 28px; border: 1px solid #c9c4b5; border-radius: 6px; background: #fff; cursor: pointer; font-size: 15px; }
    .zoom span { min-width: 40px; text-align: center; color: #555; }
    .board { width: 100%; height: calc(100vh - 150px); display: block; touch-action: none;
             user-select: none; background: #f4f1e6; border-radius: 10px; }
    .board.drawing { cursor: crosshair; }
    .board * { vector-effect: non-scaling-stroke; }
    .soil { fill: #e6d9bd; stroke: #8d6e4a; stroke-width: 3px; }
    .grid { stroke: #00000018; stroke-width: 1px; }
    .ruler { fill: #8a7d64; }
    .ghost rect { fill: #0000000a; stroke: #00000050; stroke-width: 1.5px; stroke-dasharray: 6 4; }
    .ghost text { opacity: .45; }
    .halo { fill: #ff3b3b14; stroke: #ff3b3b66; stroke-width: 1px; stroke-dasharray: 5 4; pointer-events: none; }
    .plot { cursor: grab; }
    .plot.fixed { cursor: pointer; }
    .plot .body { fill-opacity: .6; stroke: #333; stroke-width: 1.5px; stroke-dasharray: 7 4; }
    .plot.fixed .body { fill-opacity: .95; stroke-dasharray: none; stroke-width: 2.5px; }
    .plot.sel .body { stroke: #1a73e8; stroke-width: 3px; stroke-dasharray: none; }
    .lbl { fill: #1f1f1f; font-weight: 600; paint-order: stroke; stroke: #ffffffaa; stroke-width: 2px; stroke-linejoin: round; }
    .dim { fill: #333; paint-order: stroke; stroke: #ffffffaa; stroke-width: 2px; }
    .handle { fill: #fff; stroke: #1a73e8; stroke-width: 1.5px; }
    .legend { display: flex; gap: 18px; flex-wrap: wrap; font-size: 12px; color: #5b5b5b; margin-top: 8px; }
    .sw { display: inline-block; width: 14px; height: 10px; border: 2px solid #333; vertical-align: middle; margin-right: 4px; background: #9ccc6599; }
    .sw.draft { border-style: dashed; }
    .sw.fixed { background: #9ccc65; }
  `,
})
export class BoardComponent {
  protected readonly store = inject(GardenStore);
  protected readonly Math = Math;
  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  protected readonly dragging = signal(false);
  private readonly dragId = signal<string | null>(null);
  private drag: Drag | null = null;

  protected readonly b = this.store.bounds;

  // ----- масштаб і переміщення -----
  /** Рядок змінюється лише при зміні розмірів саду (не при кожній правці ділянок) */
  private readonly dims = computed(() => `${this.b().w}x${this.b().h}`);
  private readonly size = signal({ w: 800, h: 600 });
  /** null = «вписати весь сад»; інакше s — пікселів на метр, (cx, cy) — центр огляду, м */
  protected readonly view = signal<{ s: number; cx: number; cy: number } | null>(null);
  private readonly fitS = computed(() => Math.min(this.size().w / (this.b().w + 1.4), this.size().h / (this.b().h + 1.4)));
  protected readonly cur = computed(() => {
    const v = this.view();
    const s = v ? v.s : this.fitS();
    const cx = v ? v.cx : this.b().w / 2;
    const cy = v ? v.cy : this.b().h / 2;
    const w = this.size().w / s, h = this.size().h / s;
    return { s, cx, cy, x: cx - w / 2, y: cy - h / 2, w, h };
  });
  protected readonly viewBox = computed(() => { const c = this.cur(); return `${c.x} ${c.y} ${c.w} ${c.h}`; });
  protected readonly zoomPct = computed(() => Math.round((this.cur().s / this.fitS()) * 100));

  /** Крок сітки/лінійки залежно від масштабу, щоб підписи не зливались. */
  private readonly stepLines = computed(() => [1, 2, 5, 10, 20, 50].find(st => st * this.cur().s >= 30) ?? 50);
  protected readonly vLines = computed(() => this.range(this.b().w));
  protected readonly hLines = computed(() => this.range(this.b().h));
  protected readonly hs = computed(() => 9 / this.cur().s);

  constructor() {
    effect(onCleanup => {
      const el = this.svg().nativeElement;
      const ro = new ResizeObserver(() => this.size.set({ w: el.clientWidth || 800, h: el.clientHeight || 600 }));
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });
    effect(() => { this.dims(); this.view.set(null); });
  }

  private setView(s: number, cx: number, cy: number) {
    const fit = this.fitS();
    const ns = Math.min(Math.max(s, fit * 0.5), fit * 60);
    const { w, h } = this.b();
    this.view.set({ s: ns, cx: Math.min(Math.max(cx, 0), w), cy: Math.min(Math.max(cy, 0), h) });
  }

  /** Масштаб навколо точки (мм) — точка під курсором лишається на місці. */
  private zoomAt(factor: number, mx: number, my: number) {
    const c = this.cur();
    const s2 = Math.min(Math.max(c.s * factor, this.fitS() * 0.5), this.fitS() * 60);
    const k = c.s / s2;
    this.setView(s2, mx - (mx - c.cx) * k, my - (my - c.cy) * k);
  }

  protected zoomBy(f: number) { const c = this.cur(); this.zoomAt(f, c.cx, c.cy); }

  protected onWheel(e: WheelEvent) {
    e.preventDefault();
    const p = this.pt(e);
    this.zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  }

  protected readonly handles = computed(() => {
    const p = this.store.selected();
    if (!p || p.status !== 'draft') return [];
    return HANDLES.map(h => ({ k: h.k, c: h.c, x: p.x + p.w * h.fx, y: p.y + p.h * h.fy }));
  });

  protected readonly halos = computed(() => {
    const g = this.store.state().gap;
    return this.store.obstaclesFor(this.dragId()).map(o => ({ x: o.x - g, y: o.y - g, w: o.w + 2 * g, h: o.h + 2 * g }));
  });

  private range(n: number): number[] {
    const out: number[] = [];
    const st = this.stepLines();
    for (let i = 0; i <= n + 1e-9; i += st) out.push(i);
    return out;
  }

  protected fs(p: Rect): number {
    return Math.min(1.2, Math.max(0.14, Math.min(p.w, p.h) * 0.2));
  }

  private pt(e: MouseEvent) {
    const el = this.svg().nativeElement;
    const m = el.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  }

  private begin(e: PointerEvent, d: Drag) {
    this.drag = d;
    this.dragId.set(d.id);
    this.dragging.set(true);
    this.svg().nativeElement.setPointerCapture(e.pointerId);
  }

  private startPan(e: PointerEvent) {
    const c = this.cur();
    this.begin(e, { kind: 'pan', id: null, handle: '', start: { x: e.clientX, y: e.clientY }, rect: { x: c.cx, y: c.cy, w: c.s, h: 0 }, cp: false });
    this.dragging.set(false);
  }

  protected bgDown(e: PointerEvent) {
    if (e.button === 1) { e.preventDefault(); this.startPan(e); return; }
    if (e.button !== 0) return;
    const crop = this.store.activeCropId();
    if (!crop) { this.store.selectedId.set(null); this.startPan(e); return; }
    const snap = this.store.state().snap;
    const p = this.pt(e);
    this.begin(e, { kind: 'draw', id: null, handle: '', start: { x: snapTo(p.x, snap), y: snapTo(p.y, snap) }, rect: { x: 0, y: 0, w: 0, h: 0 }, cp: false });
  }

  protected plotDown(e: PointerEvent, p: Plot) {
    if (e.button !== 0) return;
    e.stopPropagation();
    this.store.selectedId.set(p.id);
    if (p.status !== 'draft') return;
    this.begin(e, { kind: 'move', id: p.id, handle: '', start: this.pt(e), rect: { x: p.x, y: p.y, w: p.w, h: p.h }, cp: false });
  }

  protected handleDown(e: PointerEvent, handle: string) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const p = this.store.selected();
    if (!p) return;
    this.begin(e, { kind: 'resize', id: p.id, handle, start: this.pt(e), rect: { x: p.x, y: p.y, w: p.w, h: p.h }, cp: false });
  }

  protected onMove(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const { snap, gap } = this.store.state();
    const bounds = this.b();
    if (d.kind === 'pan') {
      const s = d.rect.w;
      this.setView(s, d.rect.x - (e.clientX - d.start.x) / s, d.rect.y - (e.clientY - d.start.y) / s);
      return;
    }
    const q = this.pt(e);

    if (d.kind === 'draw') {
      const sx = snapTo(q.x, snap), sy = snapTo(q.y, snap);
      const r: Rect = {
        x: Math.min(d.start.x, sx), y: Math.min(d.start.y, sy),
        w: Math.abs(sx - d.start.x), h: Math.abs(sy - d.start.y),
      };
      if (r.w < MIN_SIZE || r.h < MIN_SIZE || !inBounds(r, bounds)) return;
      if (this.store.obstaclesFor(d.id, true).some(o => conflict(r, o, gap))) return;
      if (!d.id) {
        const crop = this.store.activeCropId();
        if (!crop) return;
        this.store.checkpoint();
        d.id = this.store.insertPlot(crop, r, false)?.id ?? null;
        this.dragId.set(d.id);
      } else {
        this.store.setRect(d.id, r);
      }
      return;
    }

    const cur = this.store.plots().find(p => p.id === d.id);
    if (!cur || cur.status !== 'draft') return;
    const obs = this.store.obstaclesFor(cur.id);
    let next: Rect = cur;

    if (d.kind === 'move') {
      const nx = snapTo(d.rect.x + q.x - d.start.x, snap);
      const ny = snapTo(d.rect.y + q.y - d.start.y, snap);
      next = moveTo(cur, nx, ny, obs, gap, bounds);
    } else {
      for (const ch of d.handle) {
        const edge = ch as Edge;
        const v = snapTo(edge === 'e' || edge === 'w' ? q.x : q.y, snap);
        next = resizeEdge(next, edge, v, obs, gap, bounds);
      }
    }
    if (next.x !== cur.x || next.y !== cur.y || next.w !== cur.w || next.h !== cur.h) {
      if (!d.cp) { this.store.checkpoint(); d.cp = true; }
      this.store.setRect(cur.id, next);
    }
  }

  protected onUp(e: PointerEvent) {
    const el = this.svg().nativeElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (this.drag?.kind === 'draw' && this.drag.id) this.store.selectedId.set(this.drag.id);
    this.drag = null;
    this.dragging.set(false);
    this.dragId.set(null);
  }

  protected onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { this.store.undo(); e.preventDefault(); return; }
    if (e.key === 'Escape') { this.store.activeCropId.set(null); this.store.selectedId.set(null); return; }
    const p = this.store.selected();
    if (!p || p.status !== 'draft') return;
    if (e.key === 'Delete') { this.store.remove(p.id); return; }
    const s = this.store.state().snap;
    const dir: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] };
    const v = dir[e.key];
    if (!v) return;
    e.preventDefault();
    const next = moveTo(p, p.x + v[0], p.y + v[1], this.store.obstaclesFor(p.id), this.store.state().gap, this.b());
    if (next.x !== p.x || next.y !== p.y) { this.store.checkpoint(); this.store.setRect(p.id, next); }
  }
}
