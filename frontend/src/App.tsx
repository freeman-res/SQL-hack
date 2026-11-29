import { useState } from "react";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import type { Section } from "./sections";
import "./App.css";

export default function App() {
  const [activeSection, setActiveSection] = useState<Section>("Обзор");

  return (
    <div className="app-layout">
      <Sidebar
        activeSection={activeSection}
        onSectionChange={setActiveSection}
      />

      <div className="app-layout__workspace">
        <Header activeSection={activeSection} />

        <main className="page-content">
          <section
            className="page-placeholder"
            aria-label={`Содержимое раздела «${activeSection}»`}
          >
            <p className="page-placeholder__text">
              Здесь будет содержимое выбранного раздела.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
