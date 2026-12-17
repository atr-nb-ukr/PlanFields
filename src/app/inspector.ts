import { Component, computed, inject, signal } from '@angular/core';
import { GardenStore } from './core/garden.store';
import { Rect, expandAll, moveTo, resizeEdge } from './core/geometry';

@Component({
  selector: 'app-inspector',
  template: `
  @if (store.selected(); as p) {
    <h2>{{ store.crop(p.cropId).emoji }} {{ p.name }}
      <span class="tag" [class.fixed]="p.status === 'fixed'">{{ p.status === 'fixed' ? '🔒 зафіксовано' : '✏️ чернетка' }}</span></h2>

    <label>Назва
      <input [value]="p.name" [disabled]="p.status === 'fixed'" (change)="rename($event)"></label>
    <label>Культура
      <select [disabled]="p.status === 'fixed'" (change)="setCrop($event)">
        @for (c of store.state().crops; track c.id) {
          <option [value]="c.id" [selected]="c.id === p.cropId">{{ c.emoji }} {{ c.name }} — {{ c.family }}</option>
        }
      </select></label>

    <div class="grid">
      <label>X, м <input type="number" [value]="p.x" [step]="store.state().snap" [disabled]="p.status === 'fixed'" (change)="num('x', $event)"></label>
      <label>Y, м <input type="number" [value]="p.y" [step]="store.state().snap" [disabled]="p.status === 'fixed'" (change)="num('y', $event)"></label>
      <label>Ширина, м <input type="number" [value]="p.w" [step]="store.state().snap" [disabled]="p.status === 'fixed'" (change)="num('w', $event)"></label>
      <label>Довжина, м <input type="number" [value]="p.h" [step]="store.state().snap" [disabled]="p.status === 'fixed'" (change)="num('h', $event)"></label>
    </div>
    @if (hint()) { <p class="warn">{{ hint() }}</p> }
    <p class="meta">Площа: <b>{{ fmt(p.w * p.h) }} м²</b> · рослин ≈ <b>{{ plants(p.w * p.h, p.cropId) }}</b></p>

    <div class="btns">
      @if (p.status === 'draft') {
        <button class="primary" (click)="store.setStatus(p.id, 'fixed')">🔒 Зафіксувати на сезон</button>
        <button (click)="expand()">↔ Розтягнути до сусідів</button>
        <button class="danger" (click)="store.remove(p.id)">🗑 Видалити</button>
      } @else {
        <button (click)="unfix()">🔓 Зняти фіксацію</button>
      }
    </div>

    <label>Нотатка
      <textarea rows="2" [value]="p.note ?? ''" (change)="note($event)"></textarea></label>

    <h3>🧠 Пам'ять ділянки</h3>
    @if (hits().length === 0) {
      <p class="meta">У попередні {{ store.state().rotationYears }} сезони(и) тут нічого не було записано.</p>
    } @else {
      <ul class="hist">
        @for (h of hits(); track $index) {
          <li>{{ h.year }}: {{ store.crop(h.cropId).emoji }} {{ store.crop(h.cropId).name }}
            <small>({{ (h.frac * 100).toFixed(0) }}% площі)</small></li>
        }
      </ul>
    }
    @if (conflicts().length) {
      <p class="warn">⚠️ Родина «{{ store.crop(p.cropId).family }}» уже росла тут
        ({{ conflictYears() }}). Краще змінити культуру.</p>
    }
    @if (p.status === 'draft' && suggestions().length) {
      <p class="meta">Підходять за сівозміною:</p>
      <div class="chips">
        @for (c of suggestions(); track c.id) {
          <button class="chip" (click)="store.patch(p.id, { cropId: c.id })">{{ c.emoji }} {{ c.name }}</button>
        }
      </div>
    }
  } @else {
    <h2>Сезон {{ store.year() }}</h2>
    <p class="meta">Виберіть ділянку на полотні або оберіть культуру ліворуч і намалюйте нову мишею.</p>
    <table>
      <tr><th>Культура</th><th>м²</th><th>рослин</th></tr>
      @for (r of store.summary(); track r.crop.id) {
        <tr><td>{{ r.crop.emoji }} {{ r.crop.name }} <small>×{{ r.count }}</small></td>
            <td>{{ fmt(r.area) }}</td><td>≈ {{ Math.round(r.plants) }}</td></tr>
      } @empty { <tr><td colspan="3" class="meta">Поки порожньо</td></tr> }
    </table>
    <p class="meta">Зайнято: <b>{{ fmt(used()) }}</b> з {{ fmt(total()) }} м² ({{ pct() }}%) ·
      зафіксовано {{ fixedCount() }} з {{ store.plots().length }}</p>
    @if (store.conflictMap().size) {
      <p class="warn">⚠️ Порушень сівозміни: {{ store.conflictMap().size }}</p>
    }
    <p class="meta keys">Клавіші: стрілки — зсув, Delete — видалити, Esc — зняти вибір, Ctrl+Z — скасувати.</p>
  }`,
  styles: `
    :host { display: block; font-size: 13px; }
    h2 { font-size: 16px; margin: 0 0 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    h3 { font-size: 14px; margin: 16px 0 6px; }
    .tag { font-size: 11px; font-weight: 500; background: #fff3cd; border-radius: 10px; padding: 2px 8px; }
    .tag.fixed { background: #d6ecd8; }
    label { display: block; margin-bottom: 8px; color: #555; }
    input, select, textarea { width: 100%; box-sizing: border-box; padding: 5px 7px; margin-top: 2px;
      border: 1px solid #c9c4b5; border-radius: 6px; font: inherit; background: #fff; }
    input:disabled, select:disabled { background: #eee; color: #777; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }
    .btns { display: flex; flex-direction: column; gap: 6px; margin: 10px 0; }
    button { padding: 7px 10px; border: 1px solid #c9c4b5; border-radius: 6px; background: #fff; cursor: pointer; font: inherit; }
    button:hover { background: #f3efe2; }
    .primary { background: #2e7d32; color: #fff; border-color: #2e7d32; }
    .primary:hover { background: #276b2b; }
    .danger { color: #b3261e; }
    .meta { color: #666; margin: 6px 0; }
    .warn { background: #fff3cd; border-radius: 6px; padding: 6px 8px; margin: 6px 0; }
    .hist { margin: 4px 0; padding-left: 18px; }
    .chips { display: flex; flex-wrap: wrap; gap: 5px; }
    .chip { padding: 3px 8px; border-radius: 12px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #e5e0d0; }
    .keys { font-size: 11px; }
  `,
})
export class InspectorComponent {
  protected readonly store = inject(GardenStore);
  protected readonly Math = Math;
  protected readonly hint = signal('');

  protected readonly hits = computed(() => { const p = this.store.selected(); return p ? this.store.hits(p) : []; });
  protected readonly conflicts = computed(() => { const p = this.store.selected(); return p ? this.store.conflictsOf(p) : []; });
  protected readonly suggestions = computed(() => {
    const p = this.store.selected();
    return p ? this.store.suggestions(p).slice(0, 10) : [];
  });
  protected readonly total = computed(() => this.store.bounds().w * this.store.bounds().h);
  protected readonly used = computed(() => this.store.plots().reduce((s, p) => s + p.w * p.h, 0));
  protected readonly pct = computed(() => Math.round((this.used() / this.total()) * 100));
  protected readonly fixedCount = computed(() => this.store.plots().filter(p => p.status === 'fixed').length);

  protected fmt(n: number) { return +n.toFixed(2); }
  protected plants(area: number, cropId: string) { return Math.round(area * this.store.crop(cropId).perM2); }
  protected conflictYears() { return [...new Set(this.conflicts().map(c => c.year))].join(', '); }

  protected rename(e: Event) {
    const p = this.store.selected();
    const v = (e.target as HTMLInputElement).value.trim();
    if (p && v) this.store.patch(p.id, { name: v });
  }
  protected setCrop(e: Event) {
    const p = this.store.selected();
    if (p) this.store.patch(p.id, { cropId: (e.target as HTMLSelectElement).value });
  }
  protected note(e: Event) {
    const p = this.store.selected();
    if (p) this.store.patch(p.id, { note: (e.target as HTMLTextAreaElement).value });
  }
  protected unfix() {
    const p = this.store.selected();
    if (p && confirm('Зняти фіксацію? Ділянку знову можна буде рухати, а сусіди зможуть її займати.')) this.store.setStatus(p.id, 'draft');
  }

  /** Числове введення проходить через ті самі обмеження, що й перетягування. */
  protected num(k: 'x' | 'y' | 'w' | 'h', e: Event) {
    const p = this.store.selected();
    const input = e.target as HTMLInputElement;
    if (!p || p.status !== 'draft') return;
    const v = parseFloat(input.value);
    if (!isFinite(v)) { input.value = String(p[k]); return; }
    const { gap } = this.store.state();
    const obs = this.store.obstaclesFor(p.id);
    const b = this.store.bounds();
    let r: Rect;
    switch (k) {
      case 'x': r = moveTo(p, v, p.y, obs, gap, b); break;
      case 'y': r = moveTo(p, p.x, v, obs, gap, b); break;
      case 'w': r = resizeEdge(p, 'e', p.x + v, obs, gap, b); break;
      default: r = resizeEdge(p, 's', p.y + v, obs, gap, b);
    }
    if (r[k] !== p[k]) { this.store.checkpoint(); this.store.setRect(p.id, r); }
    input.value = String(r[k]);
    this.hint.set(Math.abs(r[k] - v) > 0.001 ? `Обмежено сусідами або межею саду: ${r[k]} м замість ${v} м` : '');
  }

  protected expand() {
    const p = this.store.selected();
    if (!p) return;
    const r = expandAll(p, this.store.obstaclesFor(p.id), this.store.state().gap, this.store.bounds());
    this.store.checkpoint();
    this.store.setRect(p.id, r);
    this.hint.set('');
  }
}
