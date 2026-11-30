import type { ReactNode } from "react";
import type { Section } from "../sections";
import type { Subsection } from "../subsections";
import Header from "./Header";
import Sidebar from "./Sidebar";

type LayoutProps = {
  activeSection: Section;
  activeSubsection: Subsection;
  onSectionChange: (section: Section) => void;
  onSubsectionChange: (subsection: Subsection) => void;
  children: ReactNode;
};

export default function Layout({
  activeSection,
  activeSubsection,
  onSectionChange,
  onSubsectionChange,
  children,
}: LayoutProps) {
  return (
    <div className="app-layout">
      <Sidebar
        activeSection={activeSection}
        onSectionChange={onSectionChange}
      />

      <div className="app-layout__workspace">
        <Header
          activeSection={activeSection}
          activeSubsection={activeSubsection}
          onSubsectionChange={onSubsectionChange}
        />

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
