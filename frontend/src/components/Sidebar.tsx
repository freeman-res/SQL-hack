import { navigationGroups } from "../sections";
import type { Section } from "../sections";
import NavigationIcon from "./NavigationIcon";

type SidebarProps = {
  activeSection: Section;
  onSectionChange: (section: Section) => void;
};

export default function Sidebar({
  activeSection,
  onSectionChange,
}: SidebarProps) {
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
                  type="button"
                  className={
                    activeSection === section
                      ? "sidebar__link sidebar__link--active"
                      : "sidebar__link"
                  }
                  aria-current={activeSection === section ? "page" : undefined}
                  onClick={() => onSectionChange(section)}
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
