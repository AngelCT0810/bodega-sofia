import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_SESSION_COOKIE = "bodega_sofia_admin";
const SESSION_TTL_SECONDS = 60 * 60 * 12;

function signingSecret() {
  return process.env.AUTH_SECRET ?? "";
}

export function isAdminAuthConfigured() {
  const username = process.env.ADMIN_USERNAME ?? (process.env.NODE_ENV === "production" ? "" : "admin");
  return Boolean(username && process.env.ADMIN_PASSWORD && signingSecret().length >= 32);
}

function matchesSecret(candidate: string, expectedValue: string) {
  const secret = signingSecret();
  const expected = createHmac("sha256", secret).update(expectedValue).digest();
  const received = createHmac("sha256", secret).update(candidate).digest();
  return timingSafeEqual(expected, received);
}

export function verifyAdminCredentials(usernameCandidate: string, passwordCandidate: string) {
  const username = process.env.ADMIN_USERNAME ?? (process.env.NODE_ENV === "production" ? "" : "admin");
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password || signingSecret().length < 32) return false;
  const usernameMatches = matchesSecret(usernameCandidate, username);
  const passwordMatches = matchesSecret(passwordCandidate, password);
  return usernameMatches && passwordMatches;
}

function signature(expiresAt: number) {
  return createHmac("sha256", signingSecret())
    .update(`bodega-sofia-admin:${expiresAt}`)
    .digest("base64url");
}

export function createAdminSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  return { token: `${expiresAt}.${signature(expiresAt)}`, maxAge: SESSION_TTL_SECONDS };
}

export function verifyAdminSession(token: string | undefined) {
  if (!token || !isAdminAuthConfigured()) return false;
  const separator = token.indexOf(".");
  if (separator < 1) return false;
  const expiresAt = Number(token.slice(0, separator));
  const suppliedSignature = token.slice(separator + 1);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(signature(expiresAt));
  const supplied = Buffer.from(suppliedSignature);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export async function isAdminAuthenticated() {
  const cookieStore = await cookies();
  return verifyAdminSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
}
