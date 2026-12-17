export interface Rect { x: number; y: number; w: number; h: number }
export interface Bounds { w: number; h: number }
export type Edge = 'n' | 'e' | 's' | 'w';

export const MIN_SIZE = 0.3;
const EPS = 1e-4;

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const snapTo = (v: number, step: number) => r2(Math.round(v / step) * step);

/** Дві ділянки «конфліктують», якщо відстань між ними менша за gap. */
export function conflict(a: Rect, b: Rect, gap: number): boolean {
  return a.x < b.x + b.w + gap - EPS && b.x < a.x + a.w + gap - EPS &&
         a.y < b.y + b.h + gap - EPS && b.y < a.y + a.h + gap - EPS;
}

export function inBounds(r: Rect, b: Bounds): boolean {
  return r.x >= -EPS && r.y >= -EPS && r.x + r.w <= b.w + EPS && r.y + r.h <= b.h + EPS;
}

export function intersectionArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const yClose = (r: Rect, o: Rect, gap: number) => r.y < o.y + o.h + gap - EPS && o.y < r.y + r.h + gap - EPS;
const xClose = (r: Rect, o: Rect, gap: number) => r.x < o.x + o.w + gap - EPS && o.x < r.x + r.w + gap - EPS;

/**
 * Рухає одну сторону ділянки до `desired`, не пускаючи її далі за сусідів
 * (з урахуванням проміжку gap), межі саду та мінімального розміру.
 */
export function resizeEdge(r: Rect, edge: Edge, desired: number, obs: Rect[], gap: number, b: Bounds): Rect {
  switch (edge) {
    case 'e': {
      let lim = b.w;
      for (const o of obs) if (yClose(r, o, gap) && o.x >= r.x + r.w + gap - EPS) lim = Math.min(lim, o.x - gap);
      const right = Math.max(r.x + MIN_SIZE, Math.min(desired, lim));
      return { ...r, w: r2(right - r.x) };
    }
    case 'w': {
      let lim = 0;
      for (const o of obs) if (yClose(r, o, gap) && o.x + o.w <= r.x - gap + EPS) lim = Math.max(lim, o.x + o.w + gap);
      const left = Math.min(r.x + r.w - MIN_SIZE, Math.max(desired, lim));
      return { ...r, x: r2(left), w: r2(r.x + r.w - left) };
    }
    case 's': {
      let lim = b.h;
      for (const o of obs) if (xClose(r, o, gap) && o.y >= r.y + r.h + gap - EPS) lim = Math.min(lim, o.y - gap);
      const bottom = Math.max(r.y + MIN_SIZE, Math.min(desired, lim));
      return { ...r, h: r2(bottom - r.y) };
    }
    case 'n': {
      let lim = 0;
      for (const o of obs) if (xClose(r, o, gap) && o.y + o.h <= r.y - gap + EPS) lim = Math.max(lim, o.y + o.h + gap);
      const top = Math.min(r.y + r.h - MIN_SIZE, Math.max(desired, lim));
      return { ...r, y: r2(top), h: r2(r.y + r.h - top) };
    }
  }
}

/** Зсув ділянки з «ковзанням» уздовж сусідів: спочатку по X, потім по Y. */
export function moveTo(r: Rect, nx: number, ny: number, obs: Rect[], gap: number, b: Bounds): Rect {
  let x = r.x;
  if (nx > r.x) {
    let lim = b.w - r.w;
    for (const o of obs) if (yClose(r, o, gap) && o.x >= r.x + r.w + gap - EPS) lim = Math.min(lim, o.x - gap - r.w);
    x = Math.min(nx, Math.max(lim, r.x));
  } else if (nx < r.x) {
    let lim = 0;
    for (const o of obs) if (yClose(r, o, gap) && o.x + o.w <= r.x - gap + EPS) lim = Math.max(lim, o.x + o.w + gap);
    x = Math.max(nx, Math.min(lim, r.x));
  }
  const m = { ...r, x: r2(x) };
  let y = m.y;
  if (ny > m.y) {
    let lim = b.h - m.h;
    for (const o of obs) if (xClose(m, o, gap) && o.y >= m.y + m.h + gap - EPS) lim = Math.min(lim, o.y - gap - m.h);
    y = Math.min(ny, Math.max(lim, m.y));
  } else if (ny < m.y) {
    let lim = 0;
    for (const o of obs) if (xClose(m, o, gap) && o.y + o.h <= m.y - gap + EPS) lim = Math.max(lim, o.y + o.h + gap);
    y = Math.max(ny, Math.min(lim, m.y));
  }
  return { ...m, y: r2(y) };
}

/** Розтягує ділянку на всі боки до найближчих сусідів / меж саду. */
export function expandAll(r: Rect, obs: Rect[], gap: number, b: Bounds): Rect {
  let cur = r;
  for (let i = 0; i < 2; i++) {
    cur = resizeEdge(cur, 'e', b.w, obs, gap, b);
    cur = resizeEdge(cur, 's', b.h, obs, gap, b);
    cur = resizeEdge(cur, 'w', 0, obs, gap, b);
    cur = resizeEdge(cur, 'n', 0, obs, gap, b);
  }
  return cur;
}

/** Перше вільне місце для нової ділянки (пробує зменшувати розмір). */
export function findFreeSpot(w: number, h: number, obs: Rect[], gap: number, b: Bounds, step = 0.25): Rect | null {
  for (const k of [1, 0.75, 0.5]) {
    const ww = r2(Math.max(MIN_SIZE, w * k));
    const hh = r2(Math.max(MIN_SIZE, h * k));
    for (let y = 0; y + hh <= b.h + EPS; y += step) {
      for (let x = 0; x + ww <= b.w + EPS; x += step) {
        const r = { x: r2(x), y: r2(y), w: ww, h: hh };
        if (!obs.some(o => conflict(r, o, gap))) return r;
      }
    }
  }
  return null;
}
