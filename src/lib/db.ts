import "server-only";

import mysql, { type Pool } from "mysql2/promise";

const globalForMySql = globalThis as typeof globalThis & { bodegaSofiaPool?: Pool };

export function getPool(): Pool | null {
  const tidbHost = process.env.TIDB_HOST;
  const useTiDB = Boolean(tidbHost);
  if (!useTiDB && !process.env.DATABASE_URL) return null;
  if (globalForMySql.bodegaSofiaPool) return globalForMySql.bodegaSofiaPool;

  const pool = mysql.createPool({
    ...(useTiDB
      ? {
          host: tidbHost,
          port: Number(process.env.TIDB_PORT ?? 4000),
          user: process.env.TIDB_USER,
          password: process.env.TIDB_PASSWORD,
          database: process.env.TIDB_DATABASE ?? "sys",
          ssl: process.env.TIDB_ENABLE_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
        }
      : { uri: process.env.DATABASE_URL }),
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT ?? 5),
    maxIdle: 2,
    idleTimeout: 30_000,
    enableKeepAlive: true,
    decimalNumbers: false,
  });

  // Reuse the pool across warm serverless invocations (including Vercel).
  globalForMySql.bodegaSofiaPool = pool;
  return pool;
}
