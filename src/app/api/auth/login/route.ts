import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, createAdminSession, isAdminAuthConfigured, verifyAdminCredentials } from "@/lib/auth";
import { clearLoginAttempts, getLoginAttemptKey, getLoginAttemptStatus, recordFailedLogin } from "@/lib/login-attempts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAdminAuthConfigured()) {
    return NextResponse.json({ error: "Falta configurar el acceso en el servidor." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const status = await getLoginAttemptStatus(getLoginAttemptKey(request));
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "No se pudo consultar el estado del acceso." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!isAdminAuthConfigured()) {
    return NextResponse.json({ error: "Falta configurar ADMIN_USERNAME, ADMIN_PASSWORD y AUTH_SECRET en el servidor." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "Solicitud no permitida." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const attemptKey = getLoginAttemptKey(request);
    const attemptStatus = await getLoginAttemptStatus(attemptKey);
    if (attemptStatus.retryAfterSeconds > 0) {
      return NextResponse.json(
        { error: "Se agotaron los 3 intentos. Prueba de nuevo en 15 minutos.", attemptsRemaining: 0, retryAfterSeconds: attemptStatus.retryAfterSeconds },
        { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(attemptStatus.retryAfterSeconds) } },
      );
    }

    let payload: unknown;
    try { payload = await request.json(); } catch {
      return NextResponse.json({ error: "Ingresa usuario y contraseña." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const username = payload && typeof payload === "object" && "username" in payload && typeof payload.username === "string" ? payload.username : "";
    const password = payload && typeof payload === "object" && "password" in payload && typeof payload.password === "string" ? payload.password : "";
    if (!username || username.length > 120 || !password || password.length > 256) {
      return NextResponse.json({ error: "Ingresa un usuario y una contraseña válidos." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }

    if (!verifyAdminCredentials(username, password)) {
      const failedStatus = await recordFailedLogin(attemptKey);
      const locked = failedStatus.retryAfterSeconds > 0;
      return NextResponse.json(
        { error: locked ? "Se agotaron los 3 intentos. Prueba de nuevo en 15 minutos." : "El usuario o la contraseña no son correctos.", attemptsRemaining: failedStatus.attemptsRemaining, retryAfterSeconds: failedStatus.retryAfterSeconds },
        { status: locked ? 429 : 401, headers: { "Cache-Control": "no-store", ...(locked ? { "Retry-After": String(failedStatus.retryAfterSeconds) } : {}) } },
      );
    }

    await clearLoginAttempts(attemptKey);
    const session = createAdminSession();
    const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(ADMIN_SESSION_COOKIE, session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: session.maxAge,
    });
    return response;
  } catch (error) {
    console.error("No se pudo completar el inicio de sesión", error);
    return NextResponse.json({ error: "No se pudo validar el acceso. Revisa la conexión con la base de datos." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
