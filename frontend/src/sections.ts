export const sections = [
  "Обзор",
  "Поля",
  "Полёты",
  "Наблюдения",
  "Мероприятия",
  "Наземные обходы",
  "Дроны",
  "Аналитика",
] as const;

export type Section = (typeof sections)[number];
