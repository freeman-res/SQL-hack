import { useEffect, useMemo, useState } from "react";
import Layout from "./components/Layout";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/overview/DashboardPage";
import RisksPage from "./pages/overview/RisksPage";
import RecommendationsPage from "./pages/overview/RecommendationsPage";
import FieldsPage from "./pages/fields/FieldsPage";
import FieldDetailsPage from "./pages/fields/FieldDetailsPage";
import FieldNdviPage from "./pages/fields/FieldNdviPage";
import FieldTimelinePage from "./pages/fields/FieldTimelinePage";
import OperationsPage from "./pages/operations/OperationsPage";
import { ApiContext } from "./api/ApiContext";
import type { ProtectedApi } from "./api/ApiContext";
import { apiRequest } from "./api/client";
import type { AuthSession } from "./api/auth";
import type { Section } from "./sections";
import { subsections } from "./subsections";
import type { Subsection } from "./subsections";
import "./App.css";

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);

  const [previewApi, setPreviewApi] = useState<ProtectedApi | null>(null);

  const [activeSection, setActiveSection] = useState<Section>("Обзор");

  const [activeSubsection, setActiveSubsection] = useState<Subsection>(
    subsections["Обзор"][0],
  );

  const [selectedFieldId, setSelectedFieldId] = useState<number | null>(null);

  const httpApi = useMemo<ProtectedApi | null>(() => {
    if (!session) {
      return null;
    }

    const token = session.accessToken;

    return {
      roles: session.user.roles,
      write<T>(path: string, method: "POST" | "PATCH", body: unknown): Promise<T> {
        return apiRequest<T>(path, { token, method, body, onUnauthorized: () => {
          setSession(current => current?.accessToken === token ? null : current);
        } });
      },
      get<T>(path: string, signal?: AbortSignal): Promise<T> {
        return apiRequest<T>(path, {
          token,
          signal,
          onUnauthorized: () => {
            setSession((current) =>
              current?.accessToken === token ? null : current,
            );
          },
        });
      },
    };
  }, [session]);

  useEffect(() => {
    if (!session) {
      return;
    }

    const currentSession = session;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function checkExpiration() {
      const remaining = currentSession.expiresAt - Date.now();

      if (remaining <= 0) {
        setSession((current) => (current === currentSession ? null : current));
        return;
      }

      timer = setTimeout(checkExpiration, Math.min(remaining, 60_000));
    }

    checkExpiration();

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [session]);

  function resetNavigation() {
    setActiveSection("Обзор");
    setActiveSubsection(subsections["Обзор"][0]);
    setSelectedFieldId(null);
  }

  function handleAuthenticated(nextSession: AuthSession) {
    setPreviewApi(null);
    resetNavigation();
    setSession(nextSession);
  }

  async function handlePreview() {
    if (!import.meta.env.DEV) {
      return;
    }

    const module = await import("./api/previewApi");

    setSession(null);
    resetNavigation();
    setPreviewApi(module.previewApi);
  }

  function handleExitPreview() {
    setPreviewApi(null);
    resetNavigation();
  }

  function handleSectionChange(section: Section) {
    if (section === activeSection) {
      return;
    }

    setActiveSection(section);
    setActiveSubsection(subsections[section][0]);
  }

  function handleSelectField(fieldId: number) {
    setSelectedFieldId(fieldId);
    setActiveSubsection("Карточка");
  }

  function handleBackToFields() {
    setActiveSubsection("Список полей");
  }

  function renderFieldPage(fieldId: number) {
    switch (activeSubsection) {
      case "Карточка":
        return (
          <FieldDetailsPage
            key={fieldId}
            fieldId={fieldId}
            onOpenNdvi={() => setActiveSubsection("NDVI")}
            onOpenEvents={() => setActiveSubsection("События")}
          />
        );

      case "NDVI":
        return <FieldNdviPage key={fieldId} fieldId={fieldId} />;

      case "События":
        return <FieldTimelinePage key={fieldId} fieldId={fieldId} />;

      default:
        return null;
    }
  }

  function renderPage() {
    if (activeSection === "Обзор") {
      switch (activeSubsection) {
        case "Сводка":
          return <DashboardPage />;

        case "Риски":
          return <RisksPage />;

        case "Рекомендации":
          return <RecommendationsPage />;
      }
    }

    if (activeSection === "Поля") {
      if (activeSubsection === "Список полей") {
        return <FieldsPage onSelectField={handleSelectField} />;
      }

      if (selectedFieldId === null) {
        return (
          <section className="fields-state">
            <h2>Выберите поле</h2>

            <p>Откройте список полей и нажмите на название нужного поля.</p>

            <button
              className="fields-button"
              type="button"
              onClick={handleBackToFields}
            >
              К списку полей
            </button>
          </section>
        );
      }

      return (
        <div className="fields-page">
          <div className="field-selection">
            <span>Выбранное поле · ID {selectedFieldId}</span>

            <button
              className="fields-button fields-button--secondary"
              type="button"
              onClick={handleBackToFields}
            >
              Выбрать другое поле
            </button>
          </div>

          {renderFieldPage(selectedFieldId)}
        </div>
      );
    }

    return <OperationsPage key={`${activeSection}-${activeSubsection}`} section={activeSection} subsection={activeSubsection} />;
  }

  const isPreview = import.meta.env.DEV && previewApi !== null;

  const api = isPreview ? previewApi : httpApi;

  if (!api) {
    return (
      <LoginPage
        onAuthenticated={handleAuthenticated}
        onPreview={import.meta.env.DEV ? handlePreview : undefined}
      />
    );
  }

  return (
    <ApiContext.Provider value={api}>
      <Layout
        activeSection={activeSection}
        activeSubsection={activeSubsection}
        onSectionChange={handleSectionChange}
        onSubsectionChange={setActiveSubsection}
      >
        {isPreview && (
          <div className="preview-notice">
            <span>
              Демонстрационный просмотр · данные из JSON, срез 31.08.2026
            </span>

            <button type="button" onClick={handleExitPreview}>
              Вернуться ко входу
            </button>
          </div>
        )}

        {!isPreview && session && (
          <div className="preview-notice">
            <span>{session.user.login} · {session.user.roles.map(role => ({ operator: "Оператор", agronomist: "Агроном", admin: "Администратор", engineer: "Инженер" })[role] ?? role).join(", ")}</span>
            <button type="button" onClick={() => { setSession(null); resetNavigation(); }}>Выйти</button>
          </div>
        )}
        {(activeSection === "Обзор" || (activeSection === "Аналитика" && activeSubsection === "Риски")) && (
          <p>Показатели ограничены датой среза. Статусы поручений и проблем — текущие;
            история статусов до импорта CSV неизвестна.</p>
        )}
        <h1 className="page-content__title">{activeSubsection}</h1>

        {renderPage()}
      </Layout>
    </ApiContext.Provider>
  );
}
