import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function customerIdFrom(params: Promise<{ id: string }>) {
  const { id } = await params;
  const value = Number(id);
  return Number.isInteger(value) && value > 0 ? value : null;
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para editar clientes." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const id = await customerIdFrom(params);
  const pool = getPool();
  if (!id) return NextResponse.json({ error: "Código de cliente inválido." }, { status: 400 });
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
    const [result] = await pool.execute<ResultSetHeader>("UPDATE customer SET name = ?, first_name = ?, last_name = ?, phone = ?, dni = ?, email = ?, address = ? WHERE id = ? AND is_active = 1", [name, firstName, lastName, phone, dni, email, address, id]);
    if (!result.affectedRows) {
      const [rows] = await pool.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM customer WHERE id = ? AND is_active = 1", [id]);
      if (!rows.length) return NextResponse.json({ error: "El cliente no existe o está archivado." }, { status: 404 });
    }
    return NextResponse.json({ id, name, firstName, lastName, phone, dni, email, address });
  } catch (error) {
    console.error("No se pudo editar el cliente", error);
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") return NextResponse.json({ error: "Ese DNI ya está registrado en otro cliente." }, { status: 409 });
    return NextResponse.json({ error: "No se pudo editar el cliente." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para archivar clientes." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const id = await customerIdFrom(params);
  const pool = getPool();
  if (!id) return NextResponse.json({ error: "Código de cliente inválido." }, { status: 400 });
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });
  const [result] = await pool.execute<ResultSetHeader>("UPDATE customer SET is_active = 0 WHERE id = ? AND is_active = 1", [id]);
  if (!result.affectedRows) return NextResponse.json({ error: "El cliente no existe o ya está archivado." }, { status: 404 });
  return NextResponse.json({ id, archived: true });
}
