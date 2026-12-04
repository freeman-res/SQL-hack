import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { navigationGroups } from "../sections";
import type { Section } from "../sections";
import NavigationIcon from "./NavigationIcon";

type SidebarProps = {
  activeSection: Section;
  onSectionChange: (section: Section) => void;
};

const orderedSections: Section[] = [];

for (const group of navigationGroups) {
  orderedSections.push(...group.sections);
}

export default function Sidebar({
  activeSection,
  onSectionChange,
}: SidebarProps) {
  const buttonRefs = useRef<Partial<Record<Section, HTMLButtonElement | null>>>(
    {},
  );

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    section: Section,
  ) {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const currentIndex = orderedSections.indexOf(section);
    let nextIndex: number;

    switch (event.key) {
      case "ArrowDown":
        nextIndex = (currentIndex + 1) % orderedSections.length;
        break;

      case "ArrowUp":
        nextIndex =
          (currentIndex - 1 + orderedSections.length) % orderedSections.length;
        break;

      case "Home":
        nextIndex = 0;
        break;

      case "End":
        nextIndex = orderedSections.length - 1;
        break;

      default:
        return;
    }

    event.preventDefault();

    const nextSection = orderedSections[nextIndex];

    buttonRefs.current[nextSection]?.focus();
    onSectionChange(nextSection);
  }

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">AgroDrone Intelligence</div>

      <nav className="sidebar__nav" aria-label="Основная навигация">
        {navigationGroups.map((group) => (
          <div
            key={group.id}
            className="sidebar__group"
            role="group"
            aria-labelledby={`sidebar-group-${group.id}`}
          >
            <h2
              id={`sidebar-group-${group.id}`}
              className="sidebar__group-title"
            >
              {group.title}
            </h2>

            <div className="sidebar__links">
              {group.sections.map((section) => (
                <button
                  key={section}
                  ref={(element) => {
                    buttonRefs.current[section] = element;
                  }}
                  type="button"
                  className={
                    activeSection === section
                      ? "sidebar__link sidebar__link--active"
                      : "sidebar__link"
                  }
                  aria-current={activeSection === section ? "page" : undefined}
                  onClick={() => onSectionChange(section)}
                  onKeyDown={(event) => handleKeyDown(event, section)}
                >
                  <NavigationIcon section={section} />
                  <span>{section}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
