import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { signIn } from "../../api/auth";
import type { AuthSession } from "../../api/auth";
import "./LoginPage.css";

interface LoginPageProps {
  onAuthenticated: (session: AuthSession) => void;
  onPreview?: () => Promise<void>;
}

export default function LoginPage({
  onAuthenticated,
  onPreview,
}: LoginPageProps) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOpeningPreview, setIsOpeningPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (requestRef.current || isOpeningPreview) {
      return;
    }

    if (!login.trim() || password.length === 0) {
      setError("Введите логин и пароль");
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;

    setIsSubmitting(true);
    setError(null);

    try {
      const session = await signIn(
        {
          login: login.trim(),
          password,
        },
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }

      setPassword("");
      onAuthenticated(session);
    } catch (requestError: unknown) {
      if (controller.signal.aborted) {
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Не удалось войти. Повторите попытку",
      );
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
      }

      if (!controller.signal.aborted) {
        setIsSubmitting(false);
      }
    }
  }

  async function handlePreview() {
    if (!onPreview || isSubmitting || isOpeningPreview) {
      return;
    }

    setError(null);
    setIsOpeningPreview(true);

    try {
      await onPreview();
    } catch {
      setError(
        "Не удалось открыть просмотр. Обновите страницу и повторите попытку",
      );
    } finally {
      setIsOpeningPreview(false);
    }
  }

  const isBusy = isSubmitting || isOpeningPreview;

  return (
    <main className="login-page">
      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-panel__brand">
          AgroDrone
          <br />
          Intelligence
        </div>

        <div className="login-panel__intro">
          <p className="login-panel__eyebrow">МОНИТОРИНГ И УПРАВЛЕНИЕ</p>

          <h1 id="login-title" className="login-panel__title">
            Вход в систему
          </h1>

          <p className="login-panel__description">
            Войдите в рабочее пространство для мониторинга полей и управления
            мероприятиями
          </p>
        </div>

        <form
          className="login-form"
          onSubmit={handleSubmit}
          aria-busy={isSubmitting}
        >
          <div className="login-form__field">
            <label htmlFor="login">Логин</label>

            <input
              id="login"
              name="login"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={login}
              disabled={isBusy}
              onChange={(event) => setLogin(event.target.value)}
            />
          </div>

          <div className="login-form__field">
            <label htmlFor="password">Пароль</label>

            <div className="login-form__password">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                disabled={isBusy}
                onChange={(event) => setPassword(event.target.value)}
              />

              <button
                className="login-form__visibility"
                type="button"
                aria-controls="password"
                aria-pressed={showPassword}
                disabled={isBusy}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? "Скрыть" : "Показать"}
              </button>
            </div>
          </div>

          {error && (
            <p className="login-form__error" role="alert">
              {error}
            </p>
          )}

          <button
            className="login-form__submit"
            type="submit"
            disabled={isBusy}
          >
            {isSubmitting ? "Входим…" : "Войти"}
          </button>

          {isSubmitting && (
            <p className="login-form__status" role="status">
              Проверяем учётные данные…
            </p>
          )}
        </form>

        {onPreview && (
          <div className="login-preview">
            <button
              className="login-preview__button"
              type="button"
              disabled={isBusy}
              onClick={handlePreview}
            >
              {isOpeningPreview
                ? "Открываем…"
                : "Открыть демонстрационный просмотр"}
            </button>

            <p className="login-preview__description">
              Просмотр интерфейса на демонстрационных данных без подключения к
              серверу
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
