import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { getSalesOverview } from "@/lib/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Inicia sesión para consultar el resumen." }, { status: 401 });
  }
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });

  try {
    const summary = await getSalesOverview(pool);
    return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("No se pudo cargar el resumen de ventas", error);
    return NextResponse.json({ error: "No se pudo cargar el resumen de ventas." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
