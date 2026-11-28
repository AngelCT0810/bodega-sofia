import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isAdminAuthenticated } from "@/lib/auth";
import { isStoreCategory, isStoreUnit, isWeightUnit } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validQuantity(value: unknown, max: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max && Number(value.toFixed(3)) === value;
}

type ProductListRow = RowDataPacket & {
  id: number; sku: string; name: string; category: string; brand: string | null; supplier: string | null; unit: string;
  purchase_cost: string | number; price: string | number; image_url: string | null; expires_on: string | null;
  stock: string | number; minimum_stock: string | number;
};

export async function GET(request: Request) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para consultar el inventario." }, { status: 401 });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });

  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get("page") ?? "1", 10) || 1));
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(params.get("pageSize") ?? "20", 10) || 20));
  const search = (params.get("q") ?? "").trim().slice(0, 120);
  const category = (params.get("category") ?? "").trim().slice(0, 60);
  const status = params.get("status") ?? "all";
  const includeMeta = params.get("includeMeta") === "true";
  const offset = (page - 1) * pageSize;
  const clauses = ["p.is_active = 1"];
  const values: (string | number)[] = [];
  if (search) {
    clauses.push("(p.sku LIKE ? OR p.name LIKE ? OR c.name LIKE ? OR COALESCE(p.brand, '') LIKE ? OR COALESCE(sup.name, '') LIKE ?)");
    const pattern = `%${search}%`;
    values.push(pattern, pattern, pattern, pattern, pattern);
  }
  if (category && category !== "Todas") {
    clauses.push("c.name = ?");
    values.push(category);
  }
  if (status === "low") clauses.push("i.stock <= i.minimum_stock");
  else if (status === "ok") clauses.push("i.stock > i.minimum_stock");
  else if (status === "out") clauses.push("i.stock = 0");
  else if (status === "expired") clauses.push("EXISTS (SELECT 1 FROM inventory_lot exp WHERE exp.branch_id = i.branch_id AND exp.product_id = p.id AND exp.remaining_quantity > 0 AND exp.expires_on < DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR))");
  else if (status !== "all") return NextResponse.json({ error: "Filtro de inventario inválido." }, { status: 400 });
  const where = clauses.join(" AND ");

  try {
    const [pageRows, countRows] = await Promise.all([
      pool.execute<ProductListRow[]>(`
        SELECT p.id, p.sku, p.name, c.name AS category, p.brand, sup.name AS supplier, p.unit,
               p.purchase_cost, p.price, p.image_url,
               (SELECT DATE_FORMAT(MIN(l.expires_on), '%Y-%m-%d') FROM inventory_lot l
                WHERE l.branch_id = i.branch_id AND l.product_id = p.id AND l.remaining_quantity > 0) AS expires_on,
               i.stock, i.minimum_stock
        FROM product p
        JOIN category c ON c.id = p.category_id
        JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
        LEFT JOIN supplier sup ON sup.id = p.supplier_id
        WHERE ${where}
        ORDER BY p.name, p.id
        LIMIT ${pageSize} OFFSET ${offset}
      `, values),
      pool.execute<(RowDataPacket & { total: number })[]>(`
        SELECT COUNT(*) AS total
        FROM product p
        JOIN category c ON c.id = p.category_id
        JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
        LEFT JOIN supplier sup ON sup.id = p.supplier_id
        WHERE ${where}
      `, values),
    ]);
    let stats: { activeCount: number; lowStockCount: number; stockTotal: number } | undefined;
    let categories: Record<string, number> | undefined;
    if (includeMeta) {
      const [summaryResult, categoryResult] = await Promise.all([
        pool.execute<(RowDataPacket & { active_count: number; low_count: number; stock_total: string | number })[]>(`
          SELECT COUNT(*) AS active_count,
                 COALESCE(SUM(CASE WHEN i.stock <= i.minimum_stock THEN 1 ELSE 0 END), 0) AS low_count,
                 COALESCE(SUM(i.stock), 0) AS stock_total
          FROM product p JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
          WHERE p.is_active = 1
        `),
        pool.execute<(RowDataPacket & { name: string; product_count: number })[]>(`
          SELECT c.name, COUNT(*) AS product_count
          FROM product p JOIN category c ON c.id = p.category_id
          JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
          WHERE p.is_active = 1
          GROUP BY c.id, c.name ORDER BY c.name
        `),
      ]);
      const summary = summaryResult[0][0];
      stats = { activeCount: Number(summary.active_count), lowStockCount: Number(summary.low_count), stockTotal: Number(summary.stock_total) };
      categories = Object.fromEntries(categoryResult[0].map((row) => [row.name, Number(row.product_count)]));
    }
    const total = Number(countRows[0][0].total);
    return NextResponse.json({
      page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)),
      ...(stats ? { stats } : {}),
      ...(categories ? { categories } : {}),
      products: pageRows[0].map((row) => ({
        id: row.id, sku: row.sku, name: row.name, category: row.category, brand: row.brand, supplier: row.supplier,
        unit: row.unit, unitType: isWeightUnit(row.unit) ? "WEIGHT" : "UNIT", purchaseCost: Number(row.purchase_cost),
        price: Number(row.price), imageUrl: row.image_url, expiresOn: row.expires_on, stock: Number(row.stock), minimumStock: Number(row.minimum_stock),
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("No se pudo consultar la página del inventario", error);
    return NextResponse.json({ error: "No se pudo cargar el inventario." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) return NextResponse.json({ error: "Inicia sesión para registrar productos." }, { status: 401 });
  if (process.env.ENABLE_POS_WRITES !== "true") return NextResponse.json({ error: "Las escrituras están desactivadas en este entorno." }, { status: 503 });
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: "No hay una base de datos configurada." }, { status: 503 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Revisa los datos del producto." }, { status: 400 }); }
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Revisa los datos del producto." }, { status: 400 });
  const body = payload as Record<string, unknown>;
  const sku = typeof body.sku === "string" ? body.sku.trim().toUpperCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const unit = typeof body.unit === "string" ? body.unit.trim() : "";
  const brand = typeof body.brand === "string" ? body.brand.trim() : "";
  const supplier = typeof body.supplier === "string" ? body.supplier.trim() : "";
  const purchaseCost = Number(body.purchaseCost);
  const price = Number(body.price);
  const initialPurchaseQuantity = body.stock === undefined ? 0 : Number(body.stock);
  const stock = initialPurchaseQuantity;
  const minimumStock = body.minimumStock === undefined ? 3 : Number(body.minimumStock);
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl ? body.imageUrl.trim() : null;
  const expiresOn = typeof body.expiresOn === "string" && body.expiresOn ? body.expiresOn : null;
  const validImage = !imageUrl || (/^https:\/\//i.test(imageUrl) && imageUrl.length <= 2048) ||
    (/^data:image\/(png|jpeg|webp);base64,/i.test(imageUrl) && imageUrl.length <= 1_400_000);
  const validDate = !expiresOn || isCalendarDate(expiresOn);
  if (!/^[A-Z0-9._-]{3,40}$/.test(sku) || name.length < 2 || name.length > 120 || !isStoreCategory(category) || !isStoreUnit(unit) || brand.length > 80 || supplier.length > 120) return NextResponse.json({ error: "Completa el SKU, nombre, categoría, unidad, marca y proveedor." }, { status: 400 });
  if (!validQuantity(initialPurchaseQuantity, 999999) || !validQuantity(stock, 999999) || !validQuantity(minimumStock, 999999) || !Number.isFinite(purchaseCost) || purchaseCost < 0 || purchaseCost > 99999999 || !Number.isFinite(price) || price <= 0 || price > 99999999 || !validImage || !validDate) return NextResponse.json({ error: "Revisa costo, precio, existencias, imagen o vencimiento." }, { status: 400 });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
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
    const [productResult] = await connection.execute<ResultSetHeader>(
      "INSERT INTO product (category_id, sku, name, brand, supplier_id, unit, purchase_cost, price, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [categoryId, sku, name, brand || null, supplierId, unit, purchaseCost.toFixed(2), price.toFixed(2), imageUrl],
    );
    const productId = productResult.insertId;
    await connection.execute("INSERT INTO inventory (branch_id, product_id, stock, minimum_stock) VALUES (1, ?, ?, ?)", [productId, stock, minimumStock]);
    if (stock > 0) {
      await connection.execute("INSERT INTO inventory_lot (branch_id, product_id, purchase_cost, received_quantity, remaining_quantity, expires_on) VALUES (1, ?, ?, ?, ?, ?)", [productId, purchaseCost.toFixed(2), stock.toFixed(3), stock.toFixed(3), expiresOn]);
      await connection.execute("INSERT INTO inventory_movement (branch_id, product_id, movement_type, quantity, note) VALUES (1, ?, 'PURCHASE', ?, ?)", [productId, stock.toFixed(3), `Carga inicial: ${initialPurchaseQuantity} ${unit}`]);
    }
    await connection.commit();
    return NextResponse.json({ id: productId, sku, name, category, brand: brand || null, supplier: supplier || null, unit, unitType: isWeightUnit(unit) ? "WEIGHT" : "UNIT", purchaseCost, price, imageUrl, expiresOn, stock, minimumStock }, { status: 201 });
  } catch (error) {
    await connection.rollback();
    console.error("No se pudo registrar el producto", error);
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") return NextResponse.json({ error: "Ese SKU ya está registrado. Usa un código diferente." }, { status: 409 });
    return NextResponse.json({ error: "No se pudo registrar el producto." }, { status: 500 });
  } finally { connection.release(); }
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
