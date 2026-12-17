import { Component, inject, signal } from '@angular/core';
import { GardenStore } from './core/garden.store';
import { FAMILIES } from './core/crops';

@Component({
  selector: 'app-sidebar',
  template: `
  <h2>Культури</h2>
  <p class="meta">Клік — режим малювання: протягніть мишею по саду. «＋» — додати у вільне місце.</p>
  <div class="crops">
    @for (c of store.state().crops; track c.id) {
      <div class="crop" [class.active]="store.activeCropId() === c.id" (click)="toggle(c.id)">
        <i class="sw" [style.background]="c.color"></i>
        <span class="n">{{ c.emoji }} {{ c.name }}<small>{{ c.family }}</small></span>
        <button title="Додати у вільне місце" (click)="add($event, c.id)">＋</button>
        @if (!store.isCropUsed(c.id)) {
          <button class="x" title="Видалити культуру" (click)="del($event, c.id)">×</button>
        }
      </div>
    }
  </div>
  @if (msg()) { <p class="warn">{{ msg() }}</p> }

  <details>
    <summary>Додати свою культуру</summary>
    <label>Назва <input #n></label>
    <div class="row">
      <label>Емодзі <input #e value="🌱" maxlength="4"></label>
      <label>Колір <input #c type="color" value="#6aa84f"></label>
    </div>
    <label>Родина
      <select #f>@for (x of families; track x) { <option>{{ x }}</option> }</select></label>
    <label>Рослин на м² <input #d type="number" value="4" min="0.1" step="0.1"></label>
    <button (click)="addCrop(n.value, e.value, c.value, f.value, +d.value); n.value=''">Додати</button>
  </details>

  <h2>Сад і правила</h2>
  <div class="row">
    <label>Ширина, м <input type="number" min="1" step="0.5" [value]="store.state().width" (change)="size($event, 'w')"></label>
    <label>Довжина, м <input type="number" min="1" step="0.5" [value]="store.state().height" (change)="size($event, 'h')"></label>
  </div>
  <div class="row">
    <label>Стежка між ділянками, м
      <input type="number" min="0" max="2" step="0.05" [value]="store.state().gap" (change)="set($event, 'gap')"></label>
    <label>Крок сітки
      <select (change)="set($event, 'snap')">
        @for (s of snaps; track s) { <option [value]="s" [selected]="s === store.state().snap">{{ s }} м</option> }
      </select></label>
  </div>
  <label>Сівозміна: враховувати попередніх сезонів
    <input type="number" min="1" max="6" step="1" [value]="store.state().rotationYears" (change)="set($event, 'rotationYears')"></label>
  <label class="chk"><input type="checkbox" [checked]="store.state().blockDrafts"
      (change)="store.setSetting({ blockDrafts: $any($event.target).checked })">
    Чернетки не накладаються одна на одну</label>
  <label class="chk"><input type="checkbox" [checked]="store.showPrev()"
      (change)="store.showPrev.set($any($event.target).checked)">
    Показувати минулий сезон під ділянками</label>
  @if (sizeErr()) { <p class="warn">{{ sizeErr() }}</p> }`,
  styles: `
    :host { display: block; font-size: 13px; }
    h2 { font-size: 15px; margin: 14px 0 6px; } h2:first-child { margin-top: 0; }
    .meta { color: #666; margin: 4px 0 8px; font-size: 12px; }
    .crops { display: flex; flex-direction: column; gap: 3px; max-height: 42vh; overflow: auto; }
    .crop { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
    .crop:hover { background: #f3efe2; }
    .crop.active { border-color: #1a73e8; background: #e8f0fe; }
    .sw { width: 12px; height: 12px; border-radius: 3px; border: 1px solid #0003; flex: none; }
    .n { flex: 1; display: flex; flex-direction: column; line-height: 1.15; }
    .n small { color: #888; font-size: 10px; }
    button { border: 1px solid #c9c4b5; background: #fff; border-radius: 5px; cursor: pointer; padding: 1px 7px; font: inherit; }
    .x { color: #b3261e; }
    details { margin: 8px 0; } summary { cursor: pointer; color: #1a73e8; }
    label { display: block; margin: 6px 0; color: #555; }
    input:not([type=checkbox]), select { width: 100%; box-sizing: border-box; padding: 4px 6px; margin-top: 2px;
      border: 1px solid #c9c4b5; border-radius: 6px; font: inherit; background: #fff; }
    input[type=color] { padding: 0; height: 28px; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }
    .chk { display: flex; gap: 6px; align-items: center; }
    .warn { background: #fff3cd; border-radius: 6px; padding: 6px 8px; }
  `,
})
export class SidebarComponent {
  protected readonly store = inject(GardenStore);
  protected readonly families = FAMILIES;
  protected readonly snaps = [0.05, 0.1, 0.25, 0.5, 1];
  protected readonly msg = signal('');
  protected readonly sizeErr = signal('');

  protected toggle(id: string) {
    this.store.activeCropId.update(c => (c === id ? null : id));
  }
  protected add(e: Event, id: string) {
    e.stopPropagation();
    this.msg.set(this.store.insertPlot(id) ? '' : 'Немає вільного місця для нової ділянки.');
  }
  protected del(e: Event, id: string) {
    e.stopPropagation();
    this.store.removeCrop(id);
  }
  protected addCrop(name: string, emoji: string, color: string, family: string, perM2: number) {
    if (!name.trim()) return;
    this.store.addCrop({ name: name.trim(), emoji: emoji || '🌱', color, family, perM2: perM2 > 0 ? perM2 : 1 });
  }
  protected size(e: Event, which: 'w' | 'h') {
    const input = e.target as HTMLInputElement;
    const v = parseFloat(input.value);
    const s = this.store.state();
    const old = which === 'w' ? s.width : s.height;
    if (!(v >= 1 && v <= 100)) { input.value = String(old); return; }
    const err = this.store.setGarden(which === 'w' ? v : s.width, which === 'h' ? v : s.height);
    this.sizeErr.set(err ?? '');
    if (err) input.value = String(old);
  }
  protected set(e: Event, key: 'gap' | 'snap' | 'rotationYears') {
    const input = e.target as HTMLInputElement | HTMLSelectElement;
    const v = parseFloat(input.value);
    if (isFinite(v) && v >= 0) this.store.setSetting({ [key]: v });
    else input.value = String(this.store.state()[key]);
  }
}
