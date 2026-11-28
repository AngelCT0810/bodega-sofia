import "server-only";

import { createHmac } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { getPool } from "@/lib/db";

const MAX_FAILED_ATTEMPTS = 3;

type LoginAttemptRow = RowDataPacket & {
  failed_attempts: number;
  retry_after_seconds: number;
};

function hashedAddress(address: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("La clave de sesión no está configurada.");
  return createHmac("sha256", secret).update(`bodega-login:${address}`).digest("hex");
}

export function getLoginAttemptKey(request: Request) {
  const address = request.headers.get("x-real-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "local";
  return hashedAddress(address);
}

async function readLoginAttempt(key: string) {
  const pool = getPool();
  if (!pool) throw new Error("No hay una base de datos configurada para controlar los intentos.");
  const [rows] = await pool.execute<LoginAttemptRow[]>(`
    SELECT failed_attempts,
           COALESCE(GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(3), locked_until)), 0) AS retry_after_seconds
    FROM admin_login_attempt
    WHERE attempt_key = ?
    LIMIT 1
  `, [key]);
  return rows[0] ?? { failed_attempts: 0, retry_after_seconds: 0 };
}

export async function getLoginAttemptStatus(key: string) {
  const row = await readLoginAttempt(key);
  const retryAfterSeconds = Number(row.retry_after_seconds);
  return {
    attemptsRemaining: retryAfterSeconds > 0 ? 0 : Math.max(0, MAX_FAILED_ATTEMPTS - Number(row.failed_attempts)),
    retryAfterSeconds,
  };
}

export async function recordFailedLogin(key: string) {
  const pool = getPool();
  if (!pool) throw new Error("No hay una base de datos configurada para controlar los intentos.");

  await pool.execute(`
    INSERT INTO admin_login_attempt (attempt_key, failed_attempts, window_started_at, locked_until, updated_at)
    VALUES (?, 1, UTC_TIMESTAMP(3), NULL, UTC_TIMESTAMP(3))
    ON DUPLICATE KEY UPDATE
      locked_until = CASE
        WHEN window_started_at < UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE
          OR (locked_until IS NOT NULL AND locked_until <= UTC_TIMESTAMP(3)) THEN NULL
        WHEN failed_attempts + 1 >= ${MAX_FAILED_ATTEMPTS} THEN UTC_TIMESTAMP(3) + INTERVAL 15 MINUTE
        ELSE locked_until
      END,
      failed_attempts = CASE
        WHEN window_started_at < UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE
          OR (locked_until IS NOT NULL AND locked_until <= UTC_TIMESTAMP(3)) THEN 1
        ELSE failed_attempts + 1
      END,
      window_started_at = CASE
        WHEN window_started_at < UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE
          OR (locked_until IS NOT NULL AND locked_until <= UTC_TIMESTAMP(3)) THEN UTC_TIMESTAMP(3)
        ELSE window_started_at
      END,
      updated_at = UTC_TIMESTAMP(3)
  `, [key]);

  const [rows] = await pool.execute<LoginAttemptRow[]>(`
    SELECT failed_attempts,
           COALESCE(GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(3), locked_until)), 0) AS retry_after_seconds
    FROM admin_login_attempt
    WHERE attempt_key = ?
    LIMIT 1
  `, [key]);
  const row = rows[0] ?? { failed_attempts: MAX_FAILED_ATTEMPTS, retry_after_seconds: 0 };
  const retryAfterSeconds = Number(row.retry_after_seconds);
  return {
    attemptsRemaining: retryAfterSeconds > 0 ? 0 : Math.max(0, MAX_FAILED_ATTEMPTS - Number(row.failed_attempts)),
    retryAfterSeconds,
  };
}

export async function clearLoginAttempts(key: string) {
  const pool = getPool();
  if (!pool) throw new Error("No hay una base de datos configurada para controlar los intentos.");
  await pool.execute("DELETE FROM admin_login_attempt WHERE attempt_key = ?", [key]);
}
