import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para registrar clientes." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });

  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Revisa los datos del cliente." }, { status: 400 }); }
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Revisa los datos del cliente." }, { status: 400 });
  const body = payload as Record<string, unknown>;
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
  const dni = typeof body.dni === "string" && body.dni.trim() ? body.dni.trim() : null;
  const email = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
  const address = typeof body.address === "string" && body.address.trim() ? body.address.trim() : null;
  const name = `${firstName} ${lastName}`.trim();
  if (firstName.length < 2 || firstName.length > 60 || lastName.length < 2 || lastName.length > 60) return NextResponse.json({ error: "Ingresa nombres y apellidos (de 2 a 60 caracteres cada uno)." }, { status: 400 });
  if (phone && !/^\+?[\d\s()-]{7,20}$/.test(phone)) return NextResponse.json({ error: "Revisa el teléfono ingresado." }, { status: 400 });
  if (dni && !/^\d{8}$/.test(dni)) return NextResponse.json({ error: "El DNI debe tener 8 dígitos." }, { status: 400 });
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return NextResponse.json({ error: "Revisa el correo ingresado." }, { status: 400 });
  if (address && address.length > 240) return NextResponse.json({ error: "La dirección puede tener hasta 240 caracteres." }, { status: 400 });

  try {
    if (dni) {
      const [existingRows] = await pool.execute<(RowDataPacket & { id: number; is_active: number })[]>("SELECT id, is_active FROM customer WHERE dni = ? LIMIT 1", [dni]);
      const existing = existingRows[0];
      if (existing?.is_active) return NextResponse.json({ error: "Ese DNI ya está registrado." }, { status: 409 });
      if (existing) {
        await pool.execute("UPDATE customer SET name = ?, first_name = ?, last_name = ?, phone = ?, email = ?, address = ?, is_active = 1 WHERE id = ?", [name, firstName, lastName, phone, email, address, existing.id]);
        const [saleRows] = await pool.execute<(RowDataPacket & { sale_count: number; total_spent: string | number })[]>("SELECT COUNT(*) AS sale_count, COALESCE(SUM(total), 0) AS total_spent FROM sale WHERE customer_id = ? AND status = 'COMPLETED'", [existing.id]);
        return NextResponse.json({ id: existing.id, name, firstName, lastName, phone, dni, email, address, saleCount: Number(saleRows[0].sale_count), totalSpent: Number(saleRows[0].total_spent), reactivated: true }, { status: 200 });
      }
    }
    const [result] = await pool.execute<ResultSetHeader>("INSERT INTO customer (name, first_name, last_name, phone, dni, email, address) VALUES (?, ?, ?, ?, ?, ?, ?)", [name, firstName, lastName, phone, dni, email, address]);
    return NextResponse.json({ id: result.insertId, name, firstName, lastName, phone, dni, email, address, saleCount: 0, totalSpent: 0 }, { status: 201 });
  } catch (error) {
    console.error("No se pudo registrar el cliente", error);
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") return NextResponse.json({ error: "Ese DNI ya está registrado." }, { status: 409 });
    return NextResponse.json({ error: "No se pudo registrar el cliente." }, { status: 500 });
  }
}
