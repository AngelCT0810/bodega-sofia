import "server-only";

import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isWeightUnit } from "@/lib/catalog";

export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  brand: string | null;
  supplier: string | null;
  unit: string;
  unitType: "UNIT" | "WEIGHT";
  purchaseCost: number;
  price: number;
  imageUrl: string | null;
  expiresOn: string | null;
  stock: number;
  minimumStock: number;
};

export type Customer = {
  id: number;
  name: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  dni: string | null;
  email: string | null;
  address: string | null;
  saleCount: number;
  totalSpent: number;
};

export type Supplier = {
  id: number;
  name: string;
  contactName: string | null;
  ruc: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  productCount: number;
};

export type Sale = {
  id: string;
  customerName: string;
  detail: string;
  total: number;
  discountAmount: number;
  igvAmount: number;
  paymentMethod: "CASH" | "DIGITAL" | "OTHER";
  timeLabel: string;
};

export type SalesPeriodSummary = {
  revenue: number;
  tickets: number;
  productsSold: number;
  customersAttended: number;
};

export type SalesOverview = {
  today: SalesPeriodSummary;
  week: SalesPeriodSummary;
  month: SalesPeriodSummary;
  allTime: SalesPeriodSummary;
};

export type DashboardSnapshot = {
  products: Product[];
  productTotalCount: number;
  lowStockProductCount: number;
  totalStockQuantity: number;
  criticalProducts: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  recentSales: Sale[];
  dailySales: { day: string; total: number; isToday: boolean }[];
  bestSellers: { name: string; quantity: number }[];
  slowestSellers: { name: string; quantity: number }[];
  todayRevenue: number;
  todaySaleCount: number;
  totalCustomerCount: number;
  salesOverview: SalesOverview;
  demoMode: boolean;
  dataAvailable: boolean;
  writesEnabled: boolean;
};

export type CustomerInput = {
  firstName: string;
  lastName: string;
  phone: string | null;
  dni: string | null;
  email: string | null;
  address: string | null;
};

export const demoProducts: Product[] = [];

const demoCustomers: Customer[] = [
  { id: 1, name: "Cliente de prueba 01", firstName: "Cliente de prueba", lastName: "01", phone: null, dni: null, email: null, address: null, saleCount: 0, totalSpent: 0 },
  { id: 2, name: "Cliente de prueba 02", firstName: "Cliente de prueba", lastName: "02", phone: null, dni: null, email: null, address: null, saleCount: 0, totalSpent: 0 },
  { id: 3, name: "Cliente de prueba 03", firstName: "Cliente de prueba", lastName: "03", phone: null, dni: null, email: null, address: null, saleCount: 0, totalSpent: 0 },
];

const demoRecentSales: Sale[] = [];

const demoDailySales = [
  { day: "Lun", total: 0, isToday: false }, { day: "Mar", total: 0, isToday: false }, { day: "Mié", total: 0, isToday: false },
  { day: "Jue", total: 0, isToday: false }, { day: "Vie", total: 0, isToday: false }, { day: "Sáb", total: 0, isToday: false }, { day: "Dom", total: 0, isToday: true },
];

const demoBestSellers: { name: string; quantity: number }[] = [];
const demoSlowestSellers: { name: string; quantity: number }[] = [];

const emptySalesPeriod = (): SalesPeriodSummary => ({ revenue: 0, tickets: 0, productsSold: 0, customersAttended: 0 });

export function emptySalesOverview(): SalesOverview {
  return { today: emptySalesPeriod(), week: emptySalesPeriod(), month: emptySalesPeriod(), allTime: emptySalesPeriod() };
}

type ProductRow = RowDataPacket & { id: number; sku: string; name: string; category: string; brand: string | null; supplier: string | null; unit: string; purchase_cost: string | number; price: string | number; image_url: string | null; expires_on: string | null; stock: string | number; minimum_stock: string | number };
type CustomerRow = RowDataPacket & { id: number; name: string; first_name: string; last_name: string; phone: string | null; dni: string | null; email: string | null; address: string | null; sale_count: number; total_spent: string | number | null };
type SaleRow = RowDataPacket & { id: number; customer_name: string | null; detail: string | null; total: string | number; discount_amount: string | number; igv_amount: string | number; payment_method: "CASH" | "DIGITAL" | "OTHER"; created_at: Date | string };
type DailyRow = RowDataPacket & { day_number: number; total: string | number };
type BestSellerRow = RowDataPacket & { name: string; quantity: string | number };
type SupplierRow = RowDataPacket & { id: number; name: string; contact_name: string | null; ruc: string | null; phone: string | null; email: string | null; address: string | null; product_count: number };
type SummaryRow = RowDataPacket & { revenue: string | number; sale_count: number; customer_count: number };

function demoSnapshot(): DashboardSnapshot {
  return {
    products: demoProducts,
    productTotalCount: demoProducts.length,
    lowStockProductCount: 0,
    totalStockQuantity: 0,
    criticalProducts: [],
    customers: demoCustomers,
    suppliers: [],
    recentSales: demoRecentSales,
    dailySales: demoDailySales,
    bestSellers: demoBestSellers,
    slowestSellers: demoSlowestSellers,
    todayRevenue: demoRecentSales.reduce((sum, sale) => sum + sale.total, 0),
    todaySaleCount: demoRecentSales.length,
    totalCustomerCount: demoCustomers.length,
    salesOverview: emptySalesOverview(),
    demoMode: true,
    dataAvailable: true,
    writesEnabled: false,
  };
}

const weekdayLabels = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const LIMA_TIME_ZONE = "America/Lima";

type SalesOverviewRow = RowDataPacket & {
  today_revenue: string | number; today_tickets: number; today_customers: number;
  week_revenue: string | number; week_tickets: number; week_customers: number;
  month_revenue: string | number; month_tickets: number; month_customers: number;
  all_time_revenue: string | number; all_time_tickets: number; all_time_customers: number;
};
type SalesQuantityRow = RowDataPacket & {
  today_products: string | number; week_products: string | number; month_products: string | number; all_time_products: string | number;
};

export async function getSalesOverview(pool: Pool | null = getPool()): Promise<SalesOverview> {
  if (!pool) return emptySalesOverview();
  const limaDate = "DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR)";
  const localSaleDate = "DATE(DATE_SUB(created_at, INTERVAL 5 HOUR))";
  const weekStart = `${limaDate} - INTERVAL WEEKDAY(UTC_TIMESTAMP() - INTERVAL 5 HOUR) DAY`;
  const monthStart = "DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 5 HOUR, '%Y-%m-01')";
  const [salesRows, quantityRows] = await Promise.all([
    pool.execute<SalesOverviewRow[]>(`
      SELECT
        COALESCE(SUM(CASE WHEN ${localSaleDate} = ${limaDate} THEN total ELSE 0 END), 0) AS today_revenue,
        SUM(CASE WHEN ${localSaleDate} = ${limaDate} THEN 1 ELSE 0 END) AS today_tickets,
        COUNT(DISTINCT CASE WHEN ${localSaleDate} = ${limaDate} THEN customer_id END) AS today_customers,
        COALESCE(SUM(CASE WHEN ${localSaleDate} BETWEEN ${weekStart} AND ${limaDate} THEN total ELSE 0 END), 0) AS week_revenue,
        SUM(CASE WHEN ${localSaleDate} BETWEEN ${weekStart} AND ${limaDate} THEN 1 ELSE 0 END) AS week_tickets,
        COUNT(DISTINCT CASE WHEN ${localSaleDate} BETWEEN ${weekStart} AND ${limaDate} THEN customer_id END) AS week_customers,
        COALESCE(SUM(CASE WHEN ${localSaleDate} BETWEEN ${monthStart} AND ${limaDate} THEN total ELSE 0 END), 0) AS month_revenue,
        SUM(CASE WHEN ${localSaleDate} BETWEEN ${monthStart} AND ${limaDate} THEN 1 ELSE 0 END) AS month_tickets,
        COUNT(DISTINCT CASE WHEN ${localSaleDate} BETWEEN ${monthStart} AND ${limaDate} THEN customer_id END) AS month_customers,
        COALESCE(SUM(total), 0) AS all_time_revenue,
        COUNT(*) AS all_time_tickets,
        COUNT(DISTINCT customer_id) AS all_time_customers
      FROM sale
      WHERE status = 'COMPLETED'
    `),
    pool.execute<SalesQuantityRow[]>(`
      SELECT
        COALESCE(SUM(CASE WHEN DATE(DATE_SUB(s.created_at, INTERVAL 5 HOUR)) = ${limaDate} THEN si.quantity ELSE 0 END), 0) AS today_products,
        COALESCE(SUM(CASE WHEN DATE(DATE_SUB(s.created_at, INTERVAL 5 HOUR)) BETWEEN ${weekStart} AND ${limaDate} THEN si.quantity ELSE 0 END), 0) AS week_products,
        COALESCE(SUM(CASE WHEN DATE(DATE_SUB(s.created_at, INTERVAL 5 HOUR)) BETWEEN ${monthStart} AND ${limaDate} THEN si.quantity ELSE 0 END), 0) AS month_products,
        COALESCE(SUM(si.quantity), 0) AS all_time_products
      FROM sale s
      JOIN sale_item si ON si.sale_id = s.id
      WHERE s.status = 'COMPLETED'
    `),
  ]);
  const sales = salesRows[0][0];
  const quantities = quantityRows[0][0];
  return {
    today: { revenue: Number(sales.today_revenue), tickets: Number(sales.today_tickets), productsSold: Number(quantities.today_products), customersAttended: Number(sales.today_customers) },
    week: { revenue: Number(sales.week_revenue), tickets: Number(sales.week_tickets), productsSold: Number(quantities.week_products), customersAttended: Number(sales.week_customers) },
    month: { revenue: Number(sales.month_revenue), tickets: Number(sales.month_tickets), productsSold: Number(quantities.month_products), customersAttended: Number(sales.month_customers) },
    allTime: { revenue: Number(sales.all_time_revenue), tickets: Number(sales.all_time_tickets), productsSold: Number(quantities.all_time_products), customersAttended: Number(sales.all_time_customers) },
  };
}

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  const pool = getPool();
  const writesEnabled = process.env.ENABLE_POS_WRITES === "true";

  if (!pool) {
    return demoSnapshot();
  }

  try {
    const [productResult, criticalProductResult, inventoryStatsResult, customerResult, supplierResult, saleResult, dailyResult, bestSellerResult, slowestSellerResult, summaryResult, salesOverview] = await Promise.all([
      pool.execute<ProductRow[]>(`
        SELECT p.id, p.sku, p.name, c.name AS category, p.brand, sup.name AS supplier, p.unit,
               p.purchase_cost, p.price, p.image_url,
               (SELECT DATE_FORMAT(MIN(l.expires_on), '%Y-%m-%d') FROM inventory_lot l
                WHERE l.branch_id = i.branch_id AND l.product_id = p.id AND l.remaining_quantity > 0) AS expires_on,
               i.stock, i.minimum_stock
        FROM product p
        JOIN category c ON c.id = p.category_id
        JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
        LEFT JOIN supplier sup ON sup.id = p.supplier_id
        WHERE p.is_active = 1
        ORDER BY p.name
        LIMIT 40
      `),
      pool.execute<ProductRow[]>(`
        SELECT p.id, p.sku, p.name, c.name AS category, p.brand, sup.name AS supplier, p.unit,
               p.purchase_cost, p.price, p.image_url,
               (SELECT DATE_FORMAT(MIN(l.expires_on), '%Y-%m-%d') FROM inventory_lot l
                WHERE l.branch_id = i.branch_id AND l.product_id = p.id AND l.remaining_quantity > 0) AS expires_on,
               i.stock, i.minimum_stock
        FROM product p
        JOIN category c ON c.id = p.category_id
        JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
        LEFT JOIN supplier sup ON sup.id = p.supplier_id
        WHERE p.is_active = 1 AND i.stock <= i.minimum_stock
        ORDER BY (i.minimum_stock - i.stock) DESC, p.name
        LIMIT 4
      `),
      pool.execute<(RowDataPacket & { product_count: number; low_count: number; stock_total: string | number })[]>(`
        SELECT COUNT(*) AS product_count,
               COALESCE(SUM(CASE WHEN i.stock <= i.minimum_stock THEN 1 ELSE 0 END), 0) AS low_count,
               COALESCE(SUM(i.stock), 0) AS stock_total
        FROM product p JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
        WHERE p.is_active = 1
      `),
      pool.execute<CustomerRow[]>(`
        SELECT c.id, c.name, c.first_name, c.last_name, c.phone, c.dni, c.email, c.address,
               COUNT(s.id) AS sale_count, COALESCE(SUM(s.total), 0) AS total_spent
        FROM customer c
        LEFT JOIN sale s ON s.customer_id = c.id AND s.status = 'COMPLETED'
        WHERE c.is_active = 1
        GROUP BY c.id, c.name, c.first_name, c.last_name, c.phone, c.dni, c.email, c.address
        ORDER BY c.name
        LIMIT 1000
      `),
      pool.execute<SupplierRow[]>(`
        SELECT sup.id, sup.name, sup.contact_name, sup.ruc, sup.phone, sup.email, sup.address,
               COUNT(DISTINCT p.id) AS product_count
        FROM supplier sup
        LEFT JOIN product p ON p.supplier_id = sup.id AND p.is_active = 1
        WHERE sup.is_active = 1
        GROUP BY sup.id, sup.name, sup.contact_name, sup.ruc, sup.phone, sup.email, sup.address
        ORDER BY sup.name
        LIMIT 200
      `),
      pool.execute<SaleRow[]>(`
        SELECT s.id, COALESCE(c.name, 'Venta de mostrador') AS customer_name,
               GROUP_CONCAT(CONCAT(si.quantity, ' × ', p.name) ORDER BY p.name SEPARATOR ' · ') AS detail,
               s.total, s.discount_amount, s.igv_amount, s.payment_method, s.created_at
        FROM sale s
        LEFT JOIN customer c ON c.id = s.customer_id
        JOIN sale_item si ON si.sale_id = s.id
        JOIN product p ON p.id = si.product_id
        WHERE s.status = 'COMPLETED'
        GROUP BY s.id, c.name, s.total, s.payment_method, s.created_at
        ORDER BY s.created_at DESC
        LIMIT 12
      `),
      pool.execute<DailyRow[]>(`
        SELECT DAYOFWEEK(DATE_SUB(created_at, INTERVAL 5 HOUR)) AS day_number, SUM(total) AS total
        FROM sale
        WHERE status = 'COMPLETED'
          AND DATE(DATE_SUB(created_at, INTERVAL 5 HOUR)) >= DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 6 DAY
        GROUP BY DATE(DATE_SUB(created_at, INTERVAL 5 HOUR)), DAYOFWEEK(DATE_SUB(created_at, INTERVAL 5 HOUR))
        ORDER BY DATE(DATE_SUB(created_at, INTERVAL 5 HOUR))
      `),
      pool.execute<BestSellerRow[]>(`
        SELECT p.name, SUM(si.quantity) AS quantity
        FROM sale_item si
        JOIN sale s ON s.id = si.sale_id AND s.status = 'COMPLETED'
        JOIN product p ON p.id = si.product_id
        WHERE DATE(DATE_SUB(s.created_at, INTERVAL 5 HOUR)) >= DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 6 DAY
        GROUP BY p.id, p.name
        ORDER BY quantity DESC
        LIMIT 5
      `),
      pool.execute<BestSellerRow[]>(`
        SELECT p.name, COALESCE(SUM(CASE WHEN s.id IS NOT NULL THEN si.quantity ELSE 0 END), 0) AS quantity
        FROM product p
        LEFT JOIN sale_item si ON si.product_id = p.id
        LEFT JOIN sale s ON s.id = si.sale_id AND s.status = 'COMPLETED'
          AND DATE(DATE_SUB(s.created_at, INTERVAL 5 HOUR)) >= DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 6 DAY
        WHERE p.is_active = 1
        GROUP BY p.id, p.name
        ORDER BY quantity ASC, p.name ASC
        LIMIT 5
      `),
      pool.execute<SummaryRow[]>(`
        SELECT COALESCE((SELECT SUM(total) FROM sale WHERE status = 'COMPLETED' AND DATE(DATE_SUB(created_at, INTERVAL 5 HOUR)) = DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR)), 0) AS revenue,
               (SELECT COUNT(*) FROM sale WHERE status = 'COMPLETED' AND DATE(DATE_SUB(created_at, INTERVAL 5 HOUR)) = DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR)) AS sale_count,
               (SELECT COUNT(*) FROM customer WHERE is_active = 1) AS customer_count
      `),
      getSalesOverview(pool),
    ]);

    const dayTotals = new Map<number, number>();
    for (const row of dailyResult[0]) dayTotals.set(row.day_number, Number(row.total));
    const limaParts = new Intl.DateTimeFormat("en-US", { timeZone: LIMA_TIME_ZONE, year: "numeric", month: "numeric", day: "numeric" })
      .formatToParts(new Date()).reduce<Record<string, string>>((parts, item) => {
        if (item.type !== "literal") parts[item.type] = item.value;
        return parts;
      }, {});
    const todayLima = new Date(Date.UTC(Number(limaParts.year), Number(limaParts.month) - 1, Number(limaParts.day)));
    const today = todayLima.getUTCDay();
    const dailySales = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(todayLima);
      date.setUTCDate(date.getUTCDate() - (6 - index));
      const dayNumber = date.getUTCDay() + 1;
      return { day: weekdayLabels[date.getUTCDay()], total: dayTotals.get(dayNumber) ?? 0, isToday: date.getUTCDay() === today && date.getTime() === todayLima.getTime() };
    });
    const summary = summaryResult[0][0];
    const inventoryStats = inventoryStatsResult[0][0];
    const mapProduct = (row: ProductRow): Product => ({
      id: row.id, sku: row.sku, name: row.name, category: row.category, brand: row.brand,
      supplier: row.supplier, unit: row.unit, unitType: isWeightUnit(row.unit) ? "WEIGHT" : "UNIT",
      purchaseCost: Number(row.purchase_cost), price: Number(row.price),
      imageUrl: row.image_url, expiresOn: row.expires_on, stock: Number(row.stock), minimumStock: Number(row.minimum_stock),
    });

    return {
      products: productResult[0].map(mapProduct),
      productTotalCount: Number(inventoryStats.product_count),
      lowStockProductCount: Number(inventoryStats.low_count),
      totalStockQuantity: Number(inventoryStats.stock_total),
      criticalProducts: criticalProductResult[0].map(mapProduct),
      customers: customerResult[0].map((row) => ({ id: row.id, name: row.name, firstName: row.first_name, lastName: row.last_name, phone: row.phone, dni: row.dni, email: row.email, address: row.address, saleCount: Number(row.sale_count), totalSpent: Number(row.total_spent) })),
      suppliers: supplierResult[0].map((row) => ({ id: row.id, name: row.name, contactName: row.contact_name, ruc: row.ruc, phone: row.phone, email: row.email, address: row.address, productCount: Number(row.product_count) })),
      recentSales: saleResult[0].map((row) => ({ id: `BS-${String(row.id).padStart(5, "0")}`, customerName: row.customer_name ?? "Venta de mostrador", detail: row.detail ?? "Venta registrada", total: Number(row.total), discountAmount: Number(row.discount_amount), igvAmount: Number(row.igv_amount), paymentMethod: row.payment_method, timeLabel: new Date(row.created_at).toLocaleString("es-PE", { timeZone: LIMA_TIME_ZONE, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) })),
      dailySales,
      bestSellers: bestSellerResult[0].map((row) => ({ name: row.name, quantity: Number(row.quantity) })),
      slowestSellers: slowestSellerResult[0].map((row) => ({ name: row.name, quantity: Number(row.quantity) })),
      todayRevenue: Number(summary.revenue),
      todaySaleCount: Number(summary.sale_count),
      totalCustomerCount: Number(summary.customer_count),
      salesOverview,
      demoMode: false,
      dataAvailable: true,
      writesEnabled,
    };
  } catch (error) {
    console.error("No se pudieron cargar los datos de operación de la base, usando datos de muestra:", error);
    return demoSnapshot();
  }
}

export type SaleInput = { productId: number; quantity: number };

export async function recordSale(input: { customer: CustomerInput | null; discountAmount: number; paymentMethod: "CASH" | "DIGITAL" | "OTHER"; items: SaleInput[] }) {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_UNAVAILABLE");
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const quantities = new Map<number, number>();
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    const productIds = [...quantities.keys()];
    const [rows] = await connection.execute<(RowDataPacket & { id: number; name: string; price: string | number; stock: string | number })[]>(
      `SELECT p.id, p.name, p.price, i.stock
       FROM product p JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
       WHERE p.is_active = 1 AND p.id IN (${productIds.map(() => "?").join(",")}) FOR UPDATE`,
      productIds,
    );
    if (rows.length !== productIds.length) throw new Error("PRODUCT_UNAVAILABLE");

    const products = new Map(rows.map((row) => [row.id, row]));
    const lines = productIds.map((productId) => {
      const product = products.get(productId)!;
      const quantity = quantities.get(productId)!;
      if (Number(product.stock) < quantity) throw new Error(`NO_STOCK:${product.name}`);
      const unitCents = Math.round(Number(product.price) * 100);
      return { productId, quantity, unitCents, lineCents: Math.round(unitCents * quantity) };
    });
    const subtotalCents = lines.reduce((sum, line) => sum + line.lineCents, 0);
    const discountCents = Math.round(input.discountAmount * 100);
    if (!Number.isSafeInteger(discountCents) || discountCents < 0 || discountCents > subtotalCents) throw new Error("INVALID_DISCOUNT");
    const totalCents = subtotalCents - discountCents;
    const taxableBaseCents = Math.round(totalCents / 1.18);
    const igvCents = totalCents - taxableBaseCents;

    let customerId: number | null = null;
    if (input.customer) {
      const customer = input.customer;
      let existingCustomerId: number | null = null;
      if (customer.dni) {
        const [existing] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM customer WHERE dni = ? FOR UPDATE", [customer.dni]);
        existingCustomerId = existing[0]?.id ?? null;
      } else if (customer.phone) {
        const [existing] = await connection.execute<(RowDataPacket & { id: number })[]>("SELECT id FROM customer WHERE phone = ? ORDER BY id LIMIT 1 FOR UPDATE", [customer.phone]);
        existingCustomerId = existing[0]?.id ?? null;
      }
      const fullName = `${customer.firstName} ${customer.lastName}`.trim();
      if (existingCustomerId) {
        customerId = Number(existingCustomerId);
        await connection.execute("UPDATE customer SET name = ?, first_name = ?, last_name = ?, phone = ?, dni = ?, email = ?, address = ?, is_active = 1 WHERE id = ?", [fullName, customer.firstName, customer.lastName, customer.phone, customer.dni, customer.email, customer.address, customerId]);
      } else {
        const [customerResult] = await connection.execute<ResultSetHeader>("INSERT INTO customer (name, first_name, last_name, phone, dni, email, address) VALUES (?, ?, ?, ?, ?, ?, ?)", [fullName, customer.firstName, customer.lastName, customer.phone, customer.dni, customer.email, customer.address]);
        customerId = customerResult.insertId;
      }
    }

    const [saleResult] = await connection.execute<ResultSetHeader>(
      "INSERT INTO sale (branch_id, customer_id, payment_method, status, subtotal, discount_amount, taxable_base, igv_amount, total) VALUES (1, ?, ?, 'COMPLETED', ?, ?, ?, ?, ?)",
      [customerId, input.paymentMethod, (subtotalCents / 100).toFixed(2), (discountCents / 100).toFixed(2), (taxableBaseCents / 100).toFixed(2), (igvCents / 100).toFixed(2), (totalCents / 100).toFixed(2)],
    );
    const saleId = saleResult.insertId;

    for (const line of lines) {
      await connection.execute("INSERT INTO sale_item (sale_id, product_id, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?)", [saleId, line.productId, line.quantity, (line.unitCents / 100).toFixed(2), (line.lineCents / 100).toFixed(2)]);
      const [lots] = await connection.execute<(RowDataPacket & { id: number; remaining_quantity: string | number })[]>(
        "SELECT id, remaining_quantity FROM inventory_lot WHERE branch_id = 1 AND product_id = ? AND remaining_quantity > 0 ORDER BY expires_on IS NULL, expires_on, received_at, id FOR UPDATE",
        [line.productId],
      );
      let remaining = line.quantity;
      for (const lot of lots) {
        if (remaining <= 0) break;
        const lotQuantity = Number(lot.remaining_quantity);
        const deducted = Math.min(remaining, lotQuantity);
        await connection.execute("UPDATE inventory_lot SET remaining_quantity = remaining_quantity - ? WHERE id = ?", [deducted, lot.id]);
        remaining = Number((remaining - deducted).toFixed(3));
      }
      if (remaining > 0) throw new Error("LOT_STOCK_MISMATCH");
      await connection.execute("UPDATE inventory SET stock = stock - ? WHERE branch_id = 1 AND product_id = ?", [line.quantity, line.productId]);
      await connection.execute("INSERT INTO inventory_movement (branch_id, product_id, sale_id, movement_type, quantity, note) VALUES (1, ?, ?, 'SALE', ?, 'Venta de mostrador')", [line.productId, saleId, -line.quantity]);
    }

    await connection.commit();
    return { saleId: `BS-${String(saleId).padStart(5, "0")}`, total: (totalCents / 100).toFixed(2), customerId, subtotal: (subtotalCents / 100).toFixed(2), discountAmount: (discountCents / 100).toFixed(2), taxableBase: (taxableBaseCents / 100).toFixed(2), igvAmount: (igvCents / 100).toFixed(2) };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
