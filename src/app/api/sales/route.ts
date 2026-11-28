import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { recordSale, type SaleInput } from "@/lib/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const paymentMethods = new Set(["CASH", "DIGITAL", "OTHER"]);

function isSaleItem(value: unknown): value is SaleInput {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return Number.isInteger(item.productId) && Number(item.productId) > 0 &&
    typeof item.quantity === "number" && Number.isFinite(item.quantity) &&
    item.quantity > 0 && item.quantity <= 100 && Number(item.quantity.toFixed(3)) === item.quantity;
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

type SaleHistoryRow = RowDataPacket & {
  id: number; customer_name: string; detail: string | null; total: string | number;
  discount_amount: string | number; igv_amount: string | number;
  payment_method: "CASH" | "DIGITAL" | "OTHER"; created_at: Date | string;
};

export async function GET(request: Request) {
  if (!(await isAdminAuthenticated())) return errorResponse("Inicia sesión para consultar las ventas.", 401);
  const pool = getPool();
  if (!pool) return errorResponse("No hay una base de datos configurada.", 503);

  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get("page") ?? "1", 10) || 1));
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(params.get("pageSize") ?? "20", 10) || 20));
  const search = (params.get("q") ?? "").trim().slice(0, 120);
  const offset = (page - 1) * pageSize;
  const where = ["s.status = 'COMPLETED'"];
  const values: string[] = [];
  if (search) {
    where.push(`(
      CONCAT('BS-', LPAD(s.id, 5, '0')) LIKE ?
      OR CAST(s.id AS CHAR) LIKE ?
      OR COALESCE(c.name, 'Venta de mostrador') LIKE ?
      OR EXISTS (
        SELECT 1 FROM sale_item search_item
        JOIN product search_product ON search_product.id = search_item.product_id
        WHERE search_item.sale_id = s.id AND search_product.name LIKE ?
      )
    )`);
    const pattern = `%${search}%`;
    values.push(pattern, pattern, pattern, pattern);
  }
  const whereSql = where.join(" AND ");

  try {
    const [saleRows, countRows] = await Promise.all([
      pool.execute<SaleHistoryRow[]>(`
        SELECT s.id, COALESCE(c.name, 'Venta de mostrador') AS customer_name,
               GROUP_CONCAT(CONCAT(si.quantity, ' × ', p.name) ORDER BY p.name SEPARATOR ' · ') AS detail,
               s.total, s.discount_amount, s.igv_amount, s.payment_method, s.created_at
        FROM sale s
        LEFT JOIN customer c ON c.id = s.customer_id
        JOIN sale_item si ON si.sale_id = s.id
        JOIN product p ON p.id = si.product_id
        WHERE ${whereSql}
        GROUP BY s.id, c.name, s.total, s.discount_amount, s.igv_amount, s.payment_method, s.created_at
        ORDER BY s.created_at DESC, s.id DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `, values),
      pool.execute<(RowDataPacket & { total: number })[]>(`
        SELECT COUNT(*) AS total
        FROM sale s
        LEFT JOIN customer c ON c.id = s.customer_id
        WHERE ${whereSql}
      `, values),
    ]);

    const total = Number(countRows[0][0].total);
    return NextResponse.json({
      page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)),
      sales: saleRows[0].map((row) => ({
        id: `BS-${String(row.id).padStart(5, "0")}`,
        customerName: row.customer_name,
        detail: row.detail ?? "Venta registrada",
        total: Number(row.total),
        discountAmount: Number(row.discount_amount),
        igvAmount: Number(row.igv_amount),
        paymentMethod: row.payment_method,
        timeLabel: new Date(row.created_at).toLocaleString("es-PE", {
          timeZone: "America/Lima", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
        }),
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("No se pudo consultar el historial de ventas", error);
    return errorResponse("No se pudo cargar el historial de ventas.", 500);
  }
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) return errorResponse("Inicia sesión para registrar ventas.", 401);
  if (process.env.ENABLE_POS_WRITES !== "true") {
    return errorResponse("El registro real de ventas está desactivado hasta validar el catálogo y la operación.", 503);
  }
  if (!getPool()) return errorResponse("Configura la conexión a la base de datos y aplica database/schema.sql antes de registrar ventas.", 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("La venta tiene un formato inválido.", 400);
  }

  if (!body || typeof body !== "object") return errorResponse("La venta tiene un formato inválido.", 400);
  const payload = body as Record<string, unknown>;
  const rawCustomer = payload.customer;
  const customer = rawCustomer === null || rawCustomer === undefined ? null : parseCustomer(rawCustomer);
  const discountAmount = payload.discountAmount === undefined ? 0 : Number(payload.discountAmount);
  const paymentMethod = typeof payload.paymentMethod === "string" ? payload.paymentMethod : "";
  const items = Array.isArray(payload.items) ? payload.items : [];

  if (rawCustomer !== null && rawCustomer !== undefined && !customer) return errorResponse("Completa los nombres y apellidos del cliente; revisa DNI, teléfono, correo y dirección.", 400);
  if (!Number.isFinite(discountAmount) || discountAmount < 0 || discountAmount > 99999999) return errorResponse("El descuento debe ser un monto válido.", 400);
  if (!paymentMethods.has(paymentMethod)) return errorResponse("Selecciona un medio de pago válido.", 400);
  if (items.length < 1 || items.length > 60 || !items.every(isSaleItem)) return errorResponse("Agrega productos y cantidades válidas a la venta.", 400);

  const totalsByProduct = new Map<number, number>();
  for (const item of items as SaleInput[]) totalsByProduct.set(item.productId, (totalsByProduct.get(item.productId) ?? 0) + item.quantity);
  if ([...totalsByProduct.values()].some((quantity) => quantity > 100)) return errorResponse("La cantidad supera el límite por producto.", 400);

  try {
    const result = await recordSale({ customer, discountAmount, paymentMethod: paymentMethod as "CASH" | "DIGITAL" | "OTHER", items: [...totalsByProduct].map(([productId, quantity]) => ({ productId, quantity })) });
    return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NO_STOCK:")) return errorResponse(`Stock insuficiente de ${error.message.slice("NO_STOCK:".length)}.`, 409);
    if (error instanceof Error && error.message === "PRODUCT_UNAVAILABLE") return errorResponse("Uno o más productos no están activos en Bodega Sofía.", 409);
    if (error instanceof Error && error.message === "INVALID_DISCOUNT") return errorResponse("El descuento no puede superar el subtotal de la venta.", 400);
    console.error("No se pudo registrar la venta", error);
    return errorResponse("No se pudo registrar la venta. Revisa la conexión y vuelve a intentarlo.", 500);
  }
}

function parseCustomer(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
  const dni = typeof body.dni === "string" && body.dni.trim() ? body.dni.trim() : null;
  const email = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
  const address = typeof body.address === "string" && body.address.trim() ? body.address.trim() : null;
  const anyData = Boolean(firstName || lastName || phone || dni || email || address);
  if (!anyData) return null;
  if (firstName.length < 2 || firstName.length > 60 || lastName.length < 2 || lastName.length > 60) return null;
  if (phone && !/^\+?[\d\s()-]{7,20}$/.test(phone)) return null;
  if (dni && !/^\d{8}$/.test(dni)) return null;
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return null;
  if (address && address.length > 240) return null;
  return { firstName, lastName, phone, dni, email, address };
}
