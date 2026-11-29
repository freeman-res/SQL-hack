import { sections } from "../sections";
import type { Section } from "../sections";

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
        {sections.map((section) => (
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
            {section}
          </button>
        ))}
      </nav>
    </aside>
  );
}
