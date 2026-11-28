import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function supplierIdFrom(params: Promise<{ id: string }>) {
  const { id } = await params;
  const value = Number(id);
  return Number.isInteger(value) && value > 0 ? value : null;
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para editar proveedores." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const id = await supplierIdFrom(params);
  const pool = getPool();
  if (!id) return NextResponse.json({ error: "Código de proveedor inválido." }, { status: 400 });
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Revisa los datos del proveedor." }, { status: 400 }); }
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Revisa los datos del proveedor." }, { status: 400 });
  const body = payload as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const contactName = typeof body.contactName === "string" && body.contactName.trim() ? body.contactName.trim() : null;
  const ruc = typeof body.ruc === "string" && body.ruc.trim() ? body.ruc.trim() : null;
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
  const email = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
  const address = typeof body.address === "string" && body.address.trim() ? body.address.trim() : null;
  if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "Ingresa una razón social de 2 a 120 caracteres." }, { status: 400 });
  if (contactName && contactName.length > 120) return NextResponse.json({ error: "El contacto puede tener hasta 120 caracteres." }, { status: 400 });
  if (ruc && !/^\d{11}$/.test(ruc)) return NextResponse.json({ error: "El RUC debe tener 11 dígitos." }, { status: 400 });
  if (phone && !/^\+?[\d\s()-]{7,30}$/.test(phone)) return NextResponse.json({ error: "Revisa el teléfono ingresado." }, { status: 400 });
  if (email && (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return NextResponse.json({ error: "Revisa el correo ingresado." }, { status: 400 });
  if (address && address.length > 240) return NextResponse.json({ error: "La dirección puede tener hasta 240 caracteres." }, { status: 400 });
  try {
    const [result] = await pool.execute<ResultSetHeader>("UPDATE supplier SET name = ?, contact_name = ?, ruc = ?, phone = ?, email = ?, address = ? WHERE id = ? AND is_active = 1", [name, contactName, ruc, phone, email, address, id]);
    if (!result.affectedRows) {
      const [rows] = await pool.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM supplier WHERE id = ? AND is_active = 1", [id]);
      if (!rows.length) return NextResponse.json({ error: "El proveedor no existe o está archivado." }, { status: 404 });
    }
    return NextResponse.json({ id, name, contactName, ruc, phone, email, address });
  } catch (error) {
    console.error("No se pudo editar el proveedor", error);
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") return NextResponse.json({ error: ruc ? "Ese nombre o RUC ya está registrado." : "Ese proveedor ya está registrado." }, { status: 409 });
    return NextResponse.json({ error: "No se pudo editar el proveedor." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para archivar proveedores." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const id = await supplierIdFrom(params);
  const pool = getPool();
  if (!id) return NextResponse.json({ error: "Código de proveedor inválido." }, { status: 400 });
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });
  const [result] = await pool.execute<ResultSetHeader>("UPDATE supplier SET is_active = 0 WHERE id = ? AND is_active = 1", [id]);
  if (!result.affectedRows) return NextResponse.json({ error: "El proveedor no existe o ya está archivado." }, { status: 404 });
  return NextResponse.json({ id, archived: true });
}
