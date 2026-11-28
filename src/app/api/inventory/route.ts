import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para ajustar el inventario." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Revisa el ajuste ingresado." }, { status: 400 }); }
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Revisa el ajuste ingresado." }, { status: 400 });
  const body = payload as Record<string, unknown>;
  const productId = Number(body.productId);
  const delta = Number(body.delta);
  const note = typeof body.note === "string" ? body.note.trim() : "";
  const expiresOn = typeof body.expiresOn === "string" && body.expiresOn ? body.expiresOn : null;
  const purchaseCostInput = body.purchaseCost === undefined || body.purchaseCost === null || body.purchaseCost === "" ? null : Number(body.purchaseCost);
  if (!Number.isInteger(productId) || productId < 1 || !Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 999999 || Number(delta.toFixed(3)) !== delta || note.length < 3 || note.length > 180) return NextResponse.json({ error: "Indica un producto, una cantidad distinta de cero y el motivo del ajuste." }, { status: 400 });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute<(RowDataPacket & { stock: string | number; purchase_cost: string | number })[]>("SELECT i.stock, p.purchase_cost FROM inventory i JOIN product p ON p.id = i.product_id WHERE i.branch_id = 1 AND i.product_id = ? FOR UPDATE", [productId]);
    if (rows.length === 0) { await connection.rollback(); return NextResponse.json({ error: "No encontramos ese producto en el inventario." }, { status: 404 }); }
    const stock = Number(rows[0].stock);
    const actualDelta = delta;
    const unitCost = purchaseCostInput ?? Number(rows[0].purchase_cost);
    if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 99999999 || (expiresOn && !isCalendarDate(expiresOn))) { await connection.rollback(); return NextResponse.json({ error: "Revisa el costo o la fecha de vencimiento." }, { status: 400 }); }
    const nextStock = Number((stock + actualDelta).toFixed(3));
    if (nextStock < 0) { await connection.rollback(); return NextResponse.json({ error: "El ajuste no puede dejar existencias negativas." }, { status: 409 }); }
    await connection.execute("UPDATE inventory SET stock = ? WHERE branch_id = 1 AND product_id = ?", [nextStock, productId]);
    if (actualDelta > 0) {
      await connection.execute("INSERT INTO inventory_lot (branch_id, product_id, purchase_cost, received_quantity, remaining_quantity, expires_on) VALUES (1, ?, ?, ?, ?, ?)", [productId, unitCost.toFixed(2), actualDelta.toFixed(3), actualDelta.toFixed(3), expiresOn]);
    } else {
      let remaining = Math.abs(actualDelta);
      const [lots] = await connection.execute<(RowDataPacket & { id: number; remaining_quantity: string | number })[]>("SELECT id, remaining_quantity FROM inventory_lot WHERE branch_id = 1 AND product_id = ? AND remaining_quantity > 0 ORDER BY expires_on IS NULL, expires_on, received_at, id FOR UPDATE", [productId]);
      for (const lot of lots) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(lot.remaining_quantity));
        await connection.execute("UPDATE inventory_lot SET remaining_quantity = remaining_quantity - ? WHERE id = ?", [take, lot.id]);
        remaining = Number((remaining - take).toFixed(3));
      }
      if (remaining > 0) { await connection.rollback(); return NextResponse.json({ error: "El historial de lotes no coincide con el stock; revisa el inventario antes de ajustar." }, { status: 409 }); }
    }
    await connection.execute("INSERT INTO inventory_movement (branch_id, product_id, movement_type, quantity, note) VALUES (1, ?, ?, ?, ?)", [productId, actualDelta > 0 ? "PURCHASE" : "ADJUSTMENT", actualDelta, note]);
    await connection.commit();
    return NextResponse.json({ productId, stock: nextStock });
  } catch (error) {
    await connection.rollback();
    console.error("No se pudo ajustar el inventario", error);
    return NextResponse.json({ error: "No se pudo guardar el ajuste." }, { status: 500 });
  } finally { connection.release(); }
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
