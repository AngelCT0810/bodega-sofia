import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { isStoreCategory } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function productIdFrom(params: Promise<{ id: string }>) {
  const { id } = await params;
  const productId = Number(id);
  return Number.isInteger(productId) && productId > 0 ? productId : null;
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para editar productos." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const productId = await productIdFrom(params);
  const pool = getPool();
  if (!productId) return NextResponse.json({ error: "Código de producto inválido." }, { status: 400 });
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });

  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Revisa los datos del producto." }, { status: 400 }); }
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Revisa los datos del producto." }, { status: 400 });
  const body = payload as Record<string, unknown>;
  const sku = typeof body.sku === "string" ? body.sku.trim().toUpperCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const brand = typeof body.brand === "string" ? body.brand.trim() : "";
  const supplier = typeof body.supplier === "string" ? body.supplier.trim() : "";
  const purchaseCost = Number(body.purchaseCost);
  const price = Number(body.price);
  const minimumStock = Number(body.minimumStock);
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl.trim() ? body.imageUrl.trim() : null;
  const validImage = !imageUrl || (/^https:\/\//i.test(imageUrl) && imageUrl.length <= 2048) ||
    (/^data:image\/(png|jpeg|webp);base64,/i.test(imageUrl) && imageUrl.length <= 1_400_000);

  if (!/^[A-Z0-9._-]{3,40}$/.test(sku) || name.length < 2 || name.length > 120 || !isStoreCategory(category) || brand.length > 80 || supplier.length > 120) {
    return NextResponse.json({ error: "Completa SKU, nombre, categoría y marca/proveedor válidos." }, { status: 400 });
  }
  if (!Number.isFinite(purchaseCost) || purchaseCost < 0 || purchaseCost > 99999999 || !Number.isFinite(price) || price <= 0 || price > 99999999 || !Number.isFinite(minimumStock) || minimumStock < 0 || minimumStock > 999999 || Number(minimumStock.toFixed(3)) !== minimumStock || !validImage) {
    return NextResponse.json({ error: "Revisa costo, precio, stock mínimo o imagen." }, { status: 400 });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [currentRows] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM product WHERE id = ? AND is_active = 1 FOR UPDATE", [productId]);
    if (!currentRows.length) { await connection.rollback(); return NextResponse.json({ error: "El producto no existe o está archivado." }, { status: 404 }); }

    const [categoryRows] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM category WHERE name = ? FOR UPDATE", [category]);
    let categoryId = categoryRows[0]?.id;
    if (!categoryId) {
      const [categoryResult] = await connection.execute<ResultSetHeader>("INSERT INTO category (name) VALUES (?)", [category]);
      categoryId = categoryResult.insertId;
    }
    let supplierId: number | null = null;
    if (supplier) {
      const [supplierRows] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM supplier WHERE name = ? FOR UPDATE", [supplier]);
      supplierId = supplierRows[0]?.id ?? null;
      if (!supplierId) {
        const [supplierResult] = await connection.execute<ResultSetHeader>("INSERT INTO supplier (name) VALUES (?)", [supplier]);
        supplierId = supplierResult.insertId;
      } else await connection.execute("UPDATE supplier SET is_active = 1 WHERE id = ?", [supplierId]);
    }

    await connection.execute(
      "UPDATE product SET category_id = ?, sku = ?, name = ?, brand = ?, supplier_id = ?, purchase_cost = ?, price = ?, image_url = ? WHERE id = ?",
      [categoryId, sku, name, brand || null, supplierId, purchaseCost.toFixed(2), price.toFixed(2), imageUrl, productId],
    );
    await connection.execute("UPDATE inventory SET minimum_stock = ? WHERE branch_id = 1 AND product_id = ?", [minimumStock.toFixed(3), productId]);
    await connection.commit();
    return NextResponse.json({ id: productId, sku, name, category, brand: brand || null, supplier: supplier || null, purchaseCost, price, minimumStock, imageUrl });
  } catch (error) {
    await connection.rollback();
    console.error("No se pudo editar el producto", error);
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") return NextResponse.json({ error: "Ese SKU ya está asignado a otro producto." }, { status: 409 });
    return NextResponse.json({ error: "No se pudo editar el producto." }, { status: 500 });
  } finally { connection.release(); }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para archivar productos." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const productId = await productIdFrom(params);
  const pool = getPool();
  if (!productId) return NextResponse.json({ error: "Código de producto inválido." }, { status: 400 });
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });
  const [result] = await pool.execute<ResultSetHeader>("UPDATE product SET is_active = 0 WHERE id = ? AND is_active = 1", [productId]);
  if (!result.affectedRows) return NextResponse.json({ error: "El producto no existe o ya está archivado." }, { status: 404 });
  return NextResponse.json({ id: productId, archived: true });
}
