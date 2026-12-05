import type { ReactNode } from "react";
import type { Section } from "../sections";
import { subsections } from "../subsections";
import type { Subsection } from "../subsections";

type HeaderProps = {
  activeSection: Section;
  activeSubsection: Subsection;
  onSubsectionChange: (subsection: Subsection) => void;
  topBar?: ReactNode;
};

export default function Header({
  activeSection,
  activeSubsection,
  onSubsectionChange,
  topBar,
}: HeaderProps) {
  return (
    <header className="header">
      <div className="header__top-row">
        <p className="header__context">Рабочая область / {activeSection}</p>

        {topBar && <div className="header__account">{topBar}</div>}
      </div>

      <nav
        className="header__nav"
        aria-label={`Подразделы раздела «${activeSection}»`}
      >
        {subsections[activeSection].map((subsection) => (
          <button
            key={subsection}
            type="button"
            className={
              activeSubsection === subsection
                ? "header__tab header__tab--active"
                : "header__tab"
            }
            aria-current={activeSubsection === subsection ? "page" : undefined}
            onClick={() => onSubsectionChange(subsection)}
          >
            {subsection}
          </button>
        ))}
      </nav>
    </header>
  );
}
