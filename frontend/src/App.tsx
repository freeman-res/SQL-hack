import { useEffect, useMemo, useState } from "react";
import Layout from "./components/Layout";
import type { RecordListState } from "./components/RecordList";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/overview/DashboardPage";
import RisksPage from "./pages/overview/RisksPage";
import RecommendationsPage from "./pages/overview/RecommendationsPage";
import FieldsPage from "./pages/fields/FieldsPage";
import type { FieldsListState } from "./pages/fields/FieldsPage";
import FieldDetailsPage from "./pages/fields/FieldDetailsPage";
import FieldNdviPage from "./pages/fields/FieldNdviPage";
import FieldTimelinePage from "./pages/fields/FieldTimelinePage";
import OperationsPage from "./pages/operations/OperationsPage";
import TasksPage from "./pages/tasks/TasksPage";
import ObservationsWorkspace from "./pages/observations/ObservationsWorkspace";
import type { ObservationWorkspaceState } from "./pages/observations/ObservationsWorkspace";
import BeforeAfterPage from "./pages/analytics/BeforeAfterPage";
import type { BeforeAfterState } from "./pages/analytics/BeforeAfterPage";
import { ApiContext } from "./api/ApiContext";
import type { ProtectedApi } from "./api/ApiContext";
import { apiBlobRequest, apiRequest, apiUpload } from "./api/client";
import type { AuthSession } from "./api/auth";
import { DEFAULT_AS_OF } from "./api/overview";
import type { RecommendationFilters, RiskFilters } from "./api/overview";
import type { Section } from "./sections";
import { subsections } from "./subsections";
import type { Subsection } from "./subsections";
import "./App.css";
import DemoFeatureHost, {
  FeatureDemoEntry,
} from "./components/DemoFeatureHost";
import FieldMapPage from "./pages/fields/FieldMapPage";
import ImageComparisonPage from "./pages/analytics/ImageComparisonPage";

const roleLabels: Record<string, string> = {
  operator: "Оператор",
  agronomist: "Агроном",
  admin: "Администратор",
  engineer: "Инженер",
};

const initialFieldsState: FieldsListState = {
  offset: 0,
  fieldId: null,
};

const initialObservationState: ObservationWorkspaceState = {
  selectedId: null,
  source: "Фрагменты",
  fragments: { offset: 0, field: "", status: "" },
  problems: { offset: 0, field: "", status: "" },
};

const initialBeforeAfterState: BeforeAfterState = {
  asOf: DEFAULT_AS_OF,
  list: {
    offset: 0,
    field: "",
    status: "",
  },
  selected: null,
};

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeSection, setActiveSection] = useState<Section>("Обзор");

  const [activeSubsection, setActiveSubsection] = useState<Subsection>(
    subsections["Обзор"][0],
  );

  const [selectedFieldId, setSelectedFieldId] = useState<number | null>(null);
  const [selectedFlightId, setSelectedFlightId] = useState<number | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);

  const [fieldsListState, setFieldsListState] =
    useState<FieldsListState>(initialFieldsState);

  const [observationState, setObservationState] =
    useState<ObservationWorkspaceState>(initialObservationState);

  const [flightListState, setFlightListState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
  });

  const [taskListState, setTaskListState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
  });

  const [riskFilters, setRiskFilters] = useState<RiskFilters>({
    asOf: DEFAULT_AS_OF,
    fieldId: null,
    offset: 0,
  });

  const [analyticsRiskFilters, setAnalyticsRiskFilters] = useState<RiskFilters>(
    {
      asOf: DEFAULT_AS_OF,
      fieldId: null,
      offset: 0,
    },
  );

  const [recommendationFilters, setRecommendationFilters] =
    useState<RecommendationFilters>({
      asOf: DEFAULT_AS_OF,
      fieldId: null,
      rule: "",
      offset: 0,
    });

  const [beforeAfterState, setBeforeAfterState] = useState<BeforeAfterState>(
    initialBeforeAfterState,
  );

  const httpApi = useMemo<ProtectedApi | null>(() => {
    if (!session) return null;

    const token = session.accessToken;

    function onUnauthorized() {
      setSession((current) =>
        current?.accessToken === token ? null : current,
      );
    }

    return {
      roles: session.user.roles,

      write<T>(
        path: string,
        method: "POST" | "PATCH" | "PUT",
        body: unknown,
      ): Promise<T> {
        return apiRequest<T>(path, {
          token,
          method,
          body,
          onUnauthorized,
        });
      },

      delete<T>(path: string, signal?: AbortSignal): Promise<T> {
        return apiRequest<T>(path, {
          token,
          method: "DELETE",
          signal,
          onUnauthorized,
        });
      },

      upload<T>(
        path: string,
        body: FormData,
        signal?: AbortSignal,
      ): Promise<T> {
        return apiUpload<T>(path, body, {
          token,
          signal,
          onUnauthorized,
        });
      },

      getBlob(path: string, signal?: AbortSignal): Promise<Blob> {
        return apiBlobRequest(path, {
          token,
          signal,
          onUnauthorized,
        });
      },

      get<T>(path: string, signal?: AbortSignal): Promise<T> {
        return apiRequest<T>(path, {
          token,
          signal,
          onUnauthorized,
        });
      },
    };
  }, [session]);

  useEffect(() => {
    if (!session) return;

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
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [session]);

  function resetNavigation() {
    setActiveSection("Обзор");
    setActiveSubsection(subsections["Обзор"][0]);

    setSelectedFieldId(null);
    setSelectedFlightId(null);
    setSelectedTaskId(null);

    setFieldsListState(initialFieldsState);
    setObservationState(initialObservationState);

    setFlightListState({ offset: 0, field: "", status: "" });
    setTaskListState({ offset: 0, field: "", status: "" });

    setRiskFilters({
      asOf: DEFAULT_AS_OF,
      fieldId: null,
      offset: 0,
    });

    setAnalyticsRiskFilters({
      asOf: DEFAULT_AS_OF,
      fieldId: null,
      offset: 0,
    });

    setRecommendationFilters({
      asOf: DEFAULT_AS_OF,
      fieldId: null,
      rule: "",
      offset: 0,
    });

    setBeforeAfterState(initialBeforeAfterState);
  }

  function handleAuthenticated(nextSession: AuthSession) {
    resetNavigation();
    setSession(nextSession);
  }

  function handleLogout() {
    setSession(null);
    resetNavigation();
  }

  function handleSectionChange(section: Section) {
    if (section === activeSection) return;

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

  function handleBackToFieldCard() {
    setActiveSubsection("Карточка");
  }

  function openFieldFromAnalytics(fieldId: number) {
    setSelectedFieldId(fieldId);
    setActiveSection("Поля");
    setActiveSubsection("Карточка");
  }

  function openFlightFromAnalytics(flightId: number) {
    setSelectedFlightId(flightId);
    setActiveSection("Полёты");
    setActiveSubsection("Детали рейса");
  }

  function openTaskFromAnalytics(taskId: number) {
    setSelectedTaskId(taskId);
    setActiveSection("Мероприятия");
    setActiveSubsection("История");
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
      return (
        <FieldNdviPage
          key={fieldId}
          fieldId={fieldId}
          onBack={handleBackToFieldCard}
        />
      );

    case "События":
      return (
        <FieldTimelinePage
          key={fieldId}
          fieldId={fieldId}
          onBack={handleBackToFieldCard}
        />
      );

    case "Карта":
      return <FieldMapPage key={fieldId} fieldId={fieldId} />;

    case "Изменения":
      return <ImageComparisonPage key={fieldId} fieldId={fieldId} />;

    default:
      return null;
  }
}

  function renderPage() {
    if (
      activeSection === "Аналитика" &&
      activeSubsection === "Изменения"
    ) {
      return <ImageComparisonPage />;
    }
    if (activeSection === "Обзор") {
      switch (activeSubsection) {
        case "Сводка":
          return <DashboardPage />;

        case "Риски":
          return (
            <RisksPage
              serverFiltering
              filters={riskFilters}
              onFiltersChange={setRiskFilters}
            />
          );

        case "Рекомендации":
          return (
            <RecommendationsPage
              filters={recommendationFilters}
              onFiltersChange={setRecommendationFilters}
            />
          );
      }
    }

    if (activeSection === "Поля") {
      if (activeSubsection === "Список полей") {
        return (
          <FieldsPage
            onSelectField={handleSelectField}
            listState={fieldsListState}
            onListStateChange={setFieldsListState}
          />
        );
      }

      if (selectedFieldId === null) {
        return (
          <section className="selection-state">
            <h2>Выберите поле</h2>
            <p>Откройте список полей и нажмите на название нужного поля.</p>

            <button
              className="selection-state__button"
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

    if (activeSection === "Наблюдения") {
      return (
        <ObservationsWorkspace
          subsection={activeSubsection}
          state={observationState}
          onStateChange={setObservationState}
          onSubsectionChange={setActiveSubsection}
        />
      );
    }

    if (activeSection === "Мероприятия") {
      return (
        <TasksPage
          subsection={activeSubsection}
          selectedTaskId={selectedTaskId}
          onSelectedTaskChange={setSelectedTaskId}
          listState={taskListState}
          onListStateChange={setTaskListState}
          onSubsectionChange={setActiveSubsection}
        />
      );
    }

    if (activeSection === "Аналитика") {
      if (activeSubsection === "Риски") {
        return (
          <RisksPage
            serverFiltering
            filters={analyticsRiskFilters}
            onFiltersChange={setAnalyticsRiskFilters}
          />
        );
      }

      if (activeSubsection === "До/после") {
        return (
          <BeforeAfterPage
            state={beforeAfterState}
            onStateChange={setBeforeAfterState}
            onOpenField={openFieldFromAnalytics}
            onOpenFlight={openFlightFromAnalytics}
            onOpenTask={openTaskFromAnalytics}
          />
        );
      }
    }

    return (
      <OperationsPage
        key={
          activeSection === "Полёты"
            ? activeSection
            : `${activeSection}-${activeSubsection}`
        }
        section={activeSection}
        subsection={activeSubsection}
        selectedFlightId={selectedFlightId}
        onSelectedFlightChange={setSelectedFlightId}
        flightListState={flightListState}
        onFlightListStateChange={setFlightListState}
        onFlightSubsectionChange={setActiveSubsection}
      />
    );
  }

  if (!session || !httpApi) {
    return <LoginPage onAuthenticated={handleAuthenticated} />;
  }

  const topBar = (
    <div className="session-bar">
      <span>
        {session.user.login} ·{" "}
        {session.user.roles.map((role) => roleLabels[role] ?? role).join(", ")}
      </span>

      <button type="button" onClick={handleLogout}>
        Выйти
      </button>
    </div>
  );

return (
  <ApiContext.Provider value={httpApi}>
    <DemoFeatureHost>
      <Layout
        activeSection={activeSection}
        activeSubsection={activeSubsection}
        onSectionChange={handleSectionChange}
        onSubsectionChange={setActiveSubsection}
        topBar={topBar}
      >
        <h1 className="page-content__title">{activeSubsection}</h1>

        {(
          (
            activeSection === "Наблюдения" &&
            activeSubsection === "Проблемы"
          ) ||
          activeSection === "Мероприятия"
        ) && <FeatureDemoEntry />}

        {renderPage()}
      </Layout>
    </DemoFeatureHost>
  </ApiContext.Provider>
);
}
