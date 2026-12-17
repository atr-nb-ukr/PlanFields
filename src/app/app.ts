import { Component, inject } from '@angular/core';
import { GardenStore } from './core/garden.store';
import { BoardComponent } from './board';
import { InspectorComponent } from './inspector';
import { SidebarComponent } from './sidebar';

@Component({
  selector: 'app-root',
  imports: [BoardComponent, InspectorComponent, SidebarComponent],
  template: `
  <header>
    <h1>🌱 Планувальник городу</h1>
    <div class="season">
      <label>Сезон
        <select (change)="store.selectYear(+$any($event.target).value)">
          @for (y of store.years(); track y) { <option [value]="y" [selected]="y === store.year()">{{ y }}</option> }
        </select></label>
      <button (click)="store.newSeason()" title="Копіює ділянки останнього сезону як чернетки">＋ Новий сезон</button>
      <button class="primary" (click)="fixAll()" [disabled]="!hasDrafts()">🔒 Зафіксувати все</button>
    </div>
    <div class="tools">
      <button (click)="store.undo()" [disabled]="!store.canUndo()">↶ Скасувати</button>
      <button (click)="exportJson()">⭳ Експорт</button>
      <button (click)="file.click()">⭱ Імпорт</button>
      <input #file type="file" accept="application/json" hidden (change)="importJson($event)">
      <button (click)="reset()">Очистити</button>
    </div>
  </header>
  <main>
    <aside class="left"><app-sidebar/></aside>
    <section class="center"><app-board/></section>
    <aside class="right"><app-inspector/></aside>
  </main>`,
  styles: `
    :host { display: flex; flex-direction: column; height: 100vh; }
    header { display: flex; align-items: center; gap: 20px; padding: 8px 16px; background: #2e7d32; color: #fff; flex-wrap: wrap; }
    h1 { font-size: 18px; margin: 0; }
    .season, .tools { display: flex; gap: 8px; align-items: center; }
    .tools { margin-left: auto; }
    header label { display: flex; gap: 6px; align-items: center; }
    header select { padding: 4px 6px; border-radius: 6px; border: 0; }
    button { padding: 5px 10px; border: 0; border-radius: 6px; background: #ffffff26; color: #fff; cursor: pointer; font: inherit; }
    button:hover:not(:disabled) { background: #ffffff40; }
    button:disabled { opacity: .45; cursor: default; }
    .primary { background: #fff; color: #2e7d32; font-weight: 600; }
    .primary:hover:not(:disabled) { background: #e9f5ea; }
    main { flex: 1; display: grid; grid-template-columns: 260px 1fr 290px; min-height: 0; }
    aside { padding: 12px; overflow: auto; background: #fbf9f2; }
    .left { border-right: 1px solid #e5e0d0; } .right { border-left: 1px solid #e5e0d0; }
    .center { padding: 14px; overflow: auto; }
    @media (max-width: 1000px) { main { grid-template-columns: 1fr; } :host { height: auto; } }
  `,
})
export class App {
  protected readonly store = inject(GardenStore);

  protected hasDrafts() { return this.store.plots().some(p => p.status === 'draft'); }

  protected fixAll() {
    if (confirm(`Зафіксувати всі ділянки сезону ${this.store.year()}?`)) this.store.fixAll();
  }

  protected reset() {
    if (confirm('Видалити ВЕСЬ сад і історію сезонів? (Ctrl+Z скасує до перезавантаження сторінки)')) this.store.reset();
  }

  protected exportJson() {
    const blob = new Blob([this.store.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `garden-${this.store.year()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  protected async importJson(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f && !this.store.importJson(await f.text())) alert('Файл не схожий на збережений сад.');
    input.value = '';
  }
}
