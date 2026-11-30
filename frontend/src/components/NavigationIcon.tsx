import type { Section } from "../sections";

type NavigationIconProps = {
  section: Section;
};

const iconPaths: Record<Section, string> = {
  Обзор: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",

  Поля: "M12 21v-9 M12 16C6 16 3 12 3 7c6 0 9 3 9 9z M12 12c0-6 3-9 9-9 0 6-3 9-9 9z M8 21h8",

  Полёты:
    "M12 2c-1.1 0-2 1.3-2 3v4l-7 4v2l7-2v5l-2 2v1l4-1 4 1v-1l-2-2v-5l7 2v-2l-7-4V5c0-1.7-.9-3-2-3z",

  Наблюдения:
    "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",

  Мероприятия:
    "M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3 M9 3h6v4H9z M8 11h1 M12 11h4 M8 15h1 M12 15h4 M8 18h1 M12 18h4",

  "Наземные обходы":
    "M8 9c0 2-1 3-2.5 3S3 11 3 9V5a2.5 2.5 0 0 1 5 0z M3.5 15h4v1a2 2 0 0 1-4 0z M21 14c0 2-1 3-2.5 3S16 16 16 14v-4a2.5 2.5 0 0 1 5 0z M16.5 20h4v1a2 2 0 0 1-4 0z",

  Дроны:
    "M9 9h6v6H9z M9 9L6 6 M15 9l3-3 M9 15l-3 3 M15 15l3 3 M7 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M23 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M7 20a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M23 20a3 3 0 1 1-6 0 3 3 0 0 1 6 0",

  Аналитика: "M4 3v18h17 M8 17v-5 M13 17V8 M18 17V5",
};

export default function NavigationIcon({ section }: NavigationIconProps) {
  return (
    <svg
      className="sidebar__icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={iconPaths[section]} />
    </svg>
  );
}
