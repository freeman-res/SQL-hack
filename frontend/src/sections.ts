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

type NavigationGroup = {
  id: string;
  title: string;
  sections: readonly Section[];
};

export const navigationGroups: NavigationGroup[] = [
  {
    id: "monitoring",
    title: "Мониторинг",
    sections: ["Обзор", "Поля", "Полёты", "Наблюдения", "Аналитика"],
  },
  {
    id: "management",
    title: "Управление",
    sections: ["Мероприятия", "Наземные обходы", "Дроны"],
  },
];
