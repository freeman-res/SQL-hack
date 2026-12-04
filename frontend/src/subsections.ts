import type { Section } from "./sections";

export const subsections = {
  Обзор: ["Сводка", "Риски", "Рекомендации"],
  Поля: ["Список полей", "Карточка", "NDVI", "События"],
  Полёты: ["Журнал", "Детали рейса", "Снимки"],
  Наблюдения: ["Фрагменты", "Проблемы", "Карточка"],
  Мероприятия: ["Поручения", "История"],
  "Наземные обходы": ["Журнал", "Сверка"],
  Дроны: ["Парк", "Статистика"],
  Аналитика: ["Риски", "Сопоставление"],
} as const satisfies Record<Section, readonly string[]>;

export type Subsection = (typeof subsections)[Section][number];
