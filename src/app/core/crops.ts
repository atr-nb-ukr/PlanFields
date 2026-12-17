import { CropType } from './models';

export const PERENNIAL = 'Ягідні (багаторічні)';

export const FAMILIES = [
  'Пасльонові',
  'Гарбузові',
  'Капустяні',
  'Бобові',
  'Цибулинні',
  'Коренеплоди',
  'Зеленні',
  'Злакові',
  PERENNIAL,
];

const c = (id: string, name: string, emoji: string, color: string, family: string, perM2: number): CropType => ({
  id, name, emoji, color, family, perM2,
});

export const DEFAULT_CROPS: CropType[] = [
  c('tomato', 'Томат', '🍅', '#e8574a', 'Пасльонові', 3),
  c('pepper', 'Перець', '🌶️', '#f0a63a', 'Пасльонові', 5),
  c('eggplant', 'Баклажан', '🍆', '#8a5fb0', 'Пасльонові', 3),
  c('potato', 'Картопля', '🥔', '#c9a36b', 'Пасльонові', 4),
  c('cucumber', 'Огірок', '🥒', '#4caf6a', 'Гарбузові', 3),
  c('zucchini', 'Кабачок', '🥬', '#8bc34a', 'Гарбузові', 1),
  c('pumpkin', 'Гарбуз', '🎃', '#f08a24', 'Гарбузові', 0.7),
  c('cabbage', 'Капуста', '🥬', '#9ccc65', 'Капустяні', 3),
  c('broccoli', 'Броколі', '🥦', '#2e9e5b', 'Капустяні', 3),
  c('radish', 'Редиска', '🌰', '#e0607e', 'Капустяні', 100),
  c('carrot', 'Морква', '🥕', '#f28c28', 'Коренеплоди', 80),
  c('beet', 'Буряк', '🍠', '#b03a5b', 'Коренеплоди', 25),
  c('onion', 'Цибуля', '🧅', '#d9b36c', 'Цибулинні', 40),
  c('garlic', 'Часник', '🧄', '#c8c3d6', 'Цибулинні', 40),
  c('beans', 'Квасоля', '🌱', '#7a9e4d', 'Бобові', 20),
  c('peas', 'Горох', '🟢', '#5fbf7a', 'Бобові', 40),
  c('lettuce', 'Салат', '🥗', '#70c97a', 'Зеленні', 16),
  c('dill', 'Кріп', '🌿', '#3f9a62', 'Зеленні', 100),
  c('corn', 'Кукурудза', '🌽', '#e7c940', 'Злакові', 5),
  c('strawberry', 'Полуниця', '🍓', '#d6455d', PERENNIAL, 5),
];
