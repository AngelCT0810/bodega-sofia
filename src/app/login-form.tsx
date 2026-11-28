"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

export default function LoginForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [attemptsRemaining, setAttemptsRemaining] = useState(3);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const isLocked = retryAfterSeconds > 0;
  const displayedAttemptsRemaining = retryAfterSeconds === 0 && attemptsRemaining === 0 ? 3 : attemptsRemaining;

  useEffect(() => {
    if (!configured) return;
    const controller = new AbortController();
    void fetch("/api/auth/login", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((status) => {
        if (!status || controller.signal.aborted) return;
        setAttemptsRemaining(Number(status.attemptsRemaining ?? 3));
        setRetryAfterSeconds(Number(status.retryAfterSeconds ?? 0));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [configured]);

  useEffect(() => {
    if (!isLocked) return;
    const timer = window.setInterval(() => {
      setRetryAfterSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLocked]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || pending) return;
    setError("");
    setPending(true);
    try {
      const formData = new FormData(event.currentTarget);
      const submittedUsername = formData.get("username");
      const submittedPassword = formData.get("password");
      if (typeof submittedUsername !== "string" || !submittedUsername || typeof submittedPassword !== "string" || !submittedPassword) {
        setError("Ingresa tu usuario y contraseña.");
        return;
      }
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: submittedUsername, password: submittedPassword }),
      });
      const result = await response.json();
      if (typeof result.attemptsRemaining === "number") setAttemptsRemaining(result.attemptsRemaining);
      if (typeof result.retryAfterSeconds === "number") setRetryAfterSeconds(result.retryAfterSeconds);
      if (!response.ok) throw new Error(result.error ?? "No se pudo iniciar sesión.");
      setUsername("");
      setPassword("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo iniciar sesión.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <Image className="login-logo" src="/logo-bodega-sofia.png" alt="Bodega Sofía" width={72} height={72} priority />
        <h1 id="login-title">Punto de venta</h1>
        <p className="login-description">Ingresa con la clave autorizada para el personal de Bodega Sofía.</p>
        {!configured ? (
          <div className="login-error" role="alert">
            Configura ADMIN_USERNAME, ADMIN_PASSWORD y AUTH_SECRET en las variables privadas del servidor para habilitar el acceso.
          </div>
        ) : (
          <form className="login-form" onSubmit={submit}>
            <label htmlFor="admin-username">Usuario</label>
            <input
              id="admin-username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={120}
              value={username}
              aria-invalid={Boolean(error)}
              onChange={(event) => {
                setUsername(event.target.value);
                if (error) setError("");
              }}
              required
            />
            <label htmlFor="admin-password">Contraseña</label>
            <div className="login-password-field">
              <input
                id="admin-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={256}
                value={password}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (error) setError("");
                }}
                required
              />
              <button className="login-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-pressed={showPassword} aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
            {error && <p className="login-error" id="login-error" role="alert">{error}</p>}
            <p className={`login-attempt-status${retryAfterSeconds > 0 ? " is-locked" : ""}`} aria-live="polite">
              {retryAfterSeconds > 0
                ? `Acceso bloqueado. Intenta en ${Math.floor(retryAfterSeconds / 60)}:${String(retryAfterSeconds % 60).padStart(2, "0")}.`
                : `Intentos disponibles: ${displayedAttemptsRemaining} de 3.`}
            </p>
            <button className="button button-primary" type="submit" disabled={pending || retryAfterSeconds > 0} aria-live="polite">
              {pending ? "Validando…" : "Ingresar al sistema"}
            </button>
          </form>
        )}
        <small>Acceso reservado para la propietaria y el personal.</small>
      </section>
    </main>
  );
}
