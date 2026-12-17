export interface CropType {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** Родина для сівозміни (пасльонові, гарбузові…) */
  family: string;
  /** Орієнтовна кількість рослин на 1 м² */
  perM2: number;
}

export type PlotStatus = 'draft' | 'fixed';

export interface Plot {
  id: string;
  name: string;
  cropId: string;
  /** Усі розміри — у метрах */
  x: number;
  y: number;
  w: number;
  h: number;
  status: PlotStatus;
  note?: string;
}

export interface Season {
  year: number;
  plots: Plot[];
}

export interface GardenState {
  version: 1;
  width: number;
  height: number;
  /** Мінімальна відстань (стежка) між ділянками, м */
  gap: number;
  /** Крок сітки прив'язки, м */
  snap: number;
  /** Чи заважають чернетки одна одній (інакше — лише зафіксовані ділянки) */
  blockDrafts: boolean;
  /** Скільки попередніх сезонів враховувати у сівозміні */
  rotationYears: number;
  crops: CropType[];
  seasons: Season[];
  currentYear: number;
}
