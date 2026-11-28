"use client";

import { useMemo, useState, useEffect, useRef, type FormEvent } from "react";
import Image from "next/image";
import FaIcon from "@/components/FaIcon";
import { cartIncrement, isWeightUnit, PRODUCT_UNITS, quantityStep, STORE_CATEGORIES } from "@/lib/catalog";
import type { Customer, DashboardSnapshot, Product, Sale, SalesOverview, Supplier } from "@/lib/operations";

type Section = "overview" | "new-sale" | "sales" | "inventory" | "customers" | "analytics" | "providers" | "profile" | "help";
type PaymentMethod = Sale["paymentMethod"];
type CartLine = { productId: number; quantity: number };
type Notice = { kind: "success" | "error"; message: string };
type ProductForm = {
  sku: string; name: string; category: string; brand: string; supplier: string; unit: string;
  purchaseCost: string; price: string; stock: string; minimumStock: string; expiresOn: string; imageUrl: string;
};
type CustomerForm = { firstName: string; lastName: string; phone: string; dni: string; email: string; address: string };
type SupplierForm = { name: string; contactName: string; ruc: string; phone: string; email: string; address: string };
type SaleCustomer = { firstName: string; lastName: string; phone: string | null; dni: string | null; email: string | null; address: string | null };

type CompletedSaleReceipt = {
  id: string;
  customerName: string;
  items: { name: string; quantity: number; unit: string; price: number; lineTotal: number }[];
  subtotal: number;
  discountAmount: number;
  taxableBase: number;
  igvAmount: number;
  total: number;
  paymentMethod: PaymentMethod;
  amountReceived: number;
  change: number;
  timeLabel: string;
  dateLabel: string;
};

const money = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });
function saleUnitPrice(product: Product) { return product.price; }

const IGV_RATE = 0.18;
const LIMA_TIME_ZONE = "America/Lima";
const emptyCustomerForm: CustomerForm = { firstName: "", lastName: "", phone: "", dni: "", email: "", address: "" };
const emptySupplierForm: SupplierForm = { name: "", contactName: "", ruc: "", phone: "", email: "", address: "" };

const emptyProductForm: ProductForm = {
  sku: "", name: "", category: "Abarrotes", brand: "", supplier: "", unit: "und",
  purchaseCost: "", price: "", stock: "0", minimumStock: "3", expiresOn: "", imageUrl: "",
};

const sections: { id: Section; label: string; icon: string }[] = [
  { id: "overview", label: "Resumen", icon: "fa-solid fa-gauge-high" },
  { id: "new-sale", label: "Registrar venta", icon: "fa-solid fa-cash-register" },
  { id: "sales", label: "Historial de venta", icon: "fa-solid fa-receipt" },
  { id: "inventory", label: "Productos e inventario", icon: "fa-solid fa-boxes-stacked" },
  { id: "customers", label: "Clientes", icon: "fa-solid fa-users" },
  { id: "analytics", label: "Analíticas", icon: "fa-solid fa-chart-column" },
  { id: "providers", label: "Proveedores", icon: "fa-solid fa-truck" },
  { id: "profile", label: "Perfil", icon: "fa-solid fa-user" },
  { id: "help", label: "Ayuda", icon: "fa-regular fa-circle-question" },
];

const categoryIcons: Record<string, string> = {
  Todas: "fa-solid fa-layer-group",
  Abarrotes: "fa-solid fa-wheat-awn",
  Lácteos: "fa-solid fa-cheese",
  Desayuno: "fa-solid fa-mug-saucer",
  Bebidas: "fa-solid fa-wine-bottle",
  Golosinas: "fa-solid fa-cookie-bite",
  Limpieza: "fa-solid fa-spray-can-sparkles",
  "Cuidado personal": "fa-solid fa-pump-soap",
  Panadería: "fa-solid fa-bread-slice",
};

const paymentConfig: Record<PaymentMethod, { label: string; icon: string; sub: string }> = {
  CASH: { label: "Efectivo", icon: "fa-solid fa-money-bill-wave", sub: "Billetes y monedas" },
  DIGITAL: { label: "Pago digital", icon: "fa-solid fa-qrcode", sub: "Yape / Plin / QR" },
  OTHER: { label: "Tarjeta / Otro", icon: "fa-solid fa-credit-card", sub: "Débito / Crédito" },
};

function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">
          <FaIcon name="fa-solid fa-circle" className="text-[7px]" />
          {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="page-heading-action">{action}</div>}
    </div>
  );
}

function PanelTitle({
  title,
  caption,
  action,
}: {
  title: string;
  caption?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-title">
      <div>
        <h2>{title}</h2>
        {caption && <p>{caption}</p>}
      </div>
      {action}
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  helper,
  tone,
}: {
  icon: string;
  label: string;
  value: string;
  helper: string;
  tone: string;
}) {
  return (
    <article className="metric-card">
      <div className="metric-card-top">
        <span className="metric-label">{label}</span>
        <div className={`metric-icon ${tone}`}>
          <FaIcon name={icon} />
        </div>
      </div>
      <strong>{value}</strong>
      <small>{helper}</small>
    </article>
  );
}

function SaleTable({ sales }: { sales: Sale[] }) {
  if (!sales.length) {
    return (
      <div className="empty-panel">
        <div className="empty-mark">
          <FaIcon name="fa-solid fa-receipt" className="text-xl" />
        </div>
        <strong>Aún no hay ventas registradas</strong>
        <p>Las ventas realizadas en caja aparecerán aquí organizadas por fecha y hora.</p>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Ticket / Código</th>
            <th>Cliente</th>
            <th>Detalle de compra</th>
            <th>Medio de pago</th>
            <th>Fecha y hora</th>
            <th className="align-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {sales.map((sale) => (
            <tr key={sale.id}>
              <td>
                <b className="sale-code">{sale.id}</b>
                <span className="table-sub">Venta de mostrador</span>
              </td>
              <td>
                <span className="font-semibold text-slate-800">{sale.customerName}</span>
              </td>
              <td className="detail-cell">{sale.detail}</td>
              <td>
                <span className="payment-chip">
                  <FaIcon name={paymentConfig[sale.paymentMethod]?.icon ?? "fa-solid fa-wallet"} />
                  {paymentConfig[sale.paymentMethod]?.label ?? sale.paymentMethod}
                </span>
              </td>
              <td className="muted-cell">{sale.timeLabel}</td>
              <td className="align-right">
                <div className="sale-total-cell">
                  <b>{money.format(sale.total)}</b>
                  <span>IGV {money.format(sale.igvAmount)}</span>
                  {sale.discountAmount > 0 && <span>Descuento {money.format(sale.discountAmount)}</span>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ==========================================================================
   VIEW: OVERVIEW (RESUMEN)
   ========================================================================== */
function DashboardView({
  lowStockProductCount,
  criticalProducts,
  sales,
  dailySales,
  bestSellers,
  todayRevenue,
  todaySaleCount,
  totalCustomerCount,
  onNavigate,
}: {
  lowStockProductCount: number;
  criticalProducts: Product[];
  sales: Sale[];
  dailySales: DashboardSnapshot["dailySales"];
  bestSellers: DashboardSnapshot["bestSellers"];
  todayRevenue: number;
  todaySaleCount: number;
  totalCustomerCount: number;
  onNavigate: (section: Section) => void;
}) {
  const lowStock = criticalProducts;
  const averageTicket = todaySaleCount ? todayRevenue / todaySaleCount : 0;
  const maxDay = Math.max(1, ...dailySales.map((item) => item.total));
  const maxSeller = Math.max(1, ...bestSellers.map((item) => item.quantity));

  return (
    <>
      <PageHeading
        eyebrow="Panel de control"
        title="Resumen de Operación"
        description="Gestión integral de ventas, inventario y rendimiento diario de Bodega Sofía."
        action={
          <button className="button button-accent" onClick={() => onNavigate("new-sale")}>
            <FaIcon name="fa-solid fa-cash-register" /> Abrir terminal de venta
          </button>
        }
      />

      <section className="metric-grid" aria-label="Indicadores del día">
        <MetricCard
          icon="fa-solid fa-sack-dollar"
          label="Ventas de hoy"
          value={money.format(todayRevenue)}
          helper="Total cobrado en caja hoy"
          tone="metric-orange"
        />
        <MetricCard
          icon="fa-solid fa-receipt"
          label="Tickets registrados"
          value={String(todaySaleCount)}
          helper="Operaciones completadas"
          tone="metric-rose"
        />
        <MetricCard
          icon="fa-solid fa-calculator"
          label="Ticket promedio"
          value={money.format(averageTicket)}
          helper="Importe medio por venta"
          tone="metric-sand"
        />
        <MetricCard
          icon="fa-solid fa-triangle-exclamation"
          label="Alertas de stock"
          value={String(lowStockProductCount)}
          helper="Productos en nivel mínimo"
          tone="metric-coral"
        />
      </section>

      <section className="dashboard-grid dashboard-grid-main">
        <article className="panel weekly-panel">
          <PanelTitle
            title="Ventas de la semana"
            caption="Ventas registradas en caja"
            action={
              <span className="panel-period">
                <FaIcon name="fa-solid fa-arrow-trend-up" /> Últimos 7 días
              </span>
            }
          />
          <div className="chart-total">
            <strong>
              {money.format(dailySales.reduce((sum, item) => sum + item.total, 0))}
            </strong>
            <span>acumulado en los últimos 7 días</span>
          </div>
          <div className="bar-chart" role="img" aria-label="Gráfico de ventas diarias">
            {dailySales.map((day, index) => (
              <div className={`bar-column ${day.isToday ? "bar-today" : ""}`} key={`${day.day}-${index}`}>
                <span className="bar-value">{day.total ? money.format(day.total) : ""}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ height: `${Math.max(day.total ? 8 : 0, (day.total / maxDay) * 100)}%` }}
                  />
                </div>
                <small>{day.day}</small>
              </div>
            ))}
          </div>
        </article>

        <article className="panel popular-panel">
          <PanelTitle title="Productos más vendidos" caption="Unidades despachadas esta semana" />
          {bestSellers.length ? (
            <div className="ranking-list">
              {bestSellers.slice(0, 5).map((item, index) => (
                <div className="ranking-row" key={item.name}>
                  <span className="ranking-number">{String(index + 1).padStart(2, "0")}</span>
                  <div className="ranking-content">
                    <div>
                      <b>{item.name}</b>
                      <small>{item.quantity} unidades</small>
                    </div>
                    <div className="ranking-track">
                      <span style={{ width: `${Math.max(6, (item.quantity / maxSeller) * 100)}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-inline">Aún no se registran ventas para este periodo.</div>
          )}
          <button className="text-link" onClick={() => onNavigate("analytics")}>
            Ver analítica detallada <FaIcon name="fa-solid fa-arrow-right" />
          </button>
        </article>
      </section>

      <section className="dashboard-grid dashboard-grid-bottom">
        <article className="panel recent-panel">
          <PanelTitle
            title="Últimas ventas de mostrador"
            caption={`Operaciones recientes · ${totalCustomerCount} clientes registrados`}
            action={
              <button className="text-link" onClick={() => onNavigate("sales")}>
                Ver historial completo <FaIcon name="fa-solid fa-arrow-right" />
              </button>
            }
          />
          <SaleTable sales={sales.slice(0, 5)} />
        </article>

        <article className="panel low-stock-panel">
          <PanelTitle
            title="Existencias críticas"
            caption="Reponer artículos en mínimo de seguridad"
            action={
              <button
                className="icon-button"
                aria-label="Ir a inventario"
                onClick={() => onNavigate("inventory")}
              >
                <FaIcon name="fa-solid fa-arrow-right" />
              </button>
            }
          />
          {lowStock.length ? (
            <div className="low-stock-list">
              {lowStock.slice(0, 4).map((product) => (
                <div className="low-stock-row" key={product.id}>
                  <span className="product-mini-icon">
                    <FaIcon name="fa-solid fa-box" />
                  </span>
                  <div className="low-product-name">
                    <b>{product.name}</b>
                    <small>Mínimo sugerido: {product.minimumStock} {product.unit}</small>
                  </div>
                  <span className="stock-alert">
                    <FaIcon name="fa-solid fa-triangle-exclamation" className="mr-1" />
                    {product.stock} {product.unit}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="stock-ok">
              <FaIcon name="fa-solid fa-circle-check" className="text-emerald-600 text-lg" />
              No hay alertas de inventario bajo.
            </div>
          )}
        </article>
      </section>
    </>
  );
}

/* ==========================================================================
   VIEW: NEW SALE / BRUTAL POS TERMINAL
   ========================================================================== */
function NewSaleView({
  products,
  setProducts,
  serverMode,
  cart,
  setCart,
  onComplete,
  saving,
  notice,
  onDismissNotice,
}: {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  serverMode: boolean;
  cart: CartLine[];
  setCart: React.Dispatch<React.SetStateAction<CartLine[]>>;
  onComplete: (customer: SaleCustomer | null, discountAmount: number, payment: PaymentMethod, receivedAmount: number, onSuccess: () => void) => void;
  saving: boolean;
  notice: Notice | null;
  onDismissNotice: () => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Todas");
  const [visibleProductCount, setVisibleProductCount] = useState(40);
  const [catalogProducts, setCatalogProducts] = useState(products.slice(0, 40));
  const [catalogTotal, setCatalogTotal] = useState(products.length);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogCategories, setCatalogCategories] = useState<Record<string, number>>({});
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [customerForm, setCustomerForm] = useState<CustomerForm>(emptyCustomerForm);
  const [discountInput, setDiscountInput] = useState("0.00");
  const [payment, setPayment] = useState<PaymentMethod>("CASH");
  const [cashGiven, setCashGiven] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => serverMode ? ["Todas", ...STORE_CATEGORIES] : ["Todas", ...new Set(products.map((p) => p.category))], [products, serverMode]);

  const filtered = useMemo(() => {
    if (serverMode) return catalogProducts;
    const q = search.trim().toLocaleLowerCase("es-PE");
    return products.filter((product) => {
      const matchCategory = category === "Todas" || product.category === category;
      const matchSearch = !q || `${product.name} ${product.category}`.toLocaleLowerCase("es-PE").includes(q);
      return matchCategory && matchSearch;
    });
  }, [products, category, search, serverMode, catalogProducts]);
  const visibleProducts = serverMode ? filtered : filtered.slice(0, visibleProductCount);

  useEffect(() => {
    if (!serverMode) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCatalogLoading(true);
      setCatalogError("");
      try {
        const params = new URLSearchParams({ page: String(catalogPage), pageSize: "40", q: search.trim(), category, status: "all", includeMeta: catalogPage === 1 ? "true" : "false" });
        const response = await fetch(`/api/products?${params}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo cargar el catálogo.");
        const nextProducts = result.products as Product[];
        setCatalogProducts((current) => catalogPage === 1 ? nextProducts : [...current, ...nextProducts]);
        setCatalogTotal(Number(result.total));
        if (result.categories) setCatalogCategories(result.categories);
        const refreshedById = new Map(nextProducts.map((product) => [product.id, product]));
        setProducts((current) => current.map((product) => refreshedById.get(product.id) ?? product));
      } catch (error) {
        if (!controller.signal.aborted) setCatalogError(error instanceof Error ? error.message : "No se pudo cargar el catálogo.");
      } finally {
        if (!controller.signal.aborted) setCatalogLoading(false);
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [serverMode, catalogPage, search, category, setProducts]);

  const cartProducts = useMemo(() => {
    return cart.flatMap((line) => {
      const product = products.find((p) => p.id === line.productId);
      return product ? [{ product, quantity: line.quantity }] : [];
    });
  }, [cart, products]);

  const subtotal = useMemo(() => {
    return cartProducts.reduce((sum, line) => sum + Math.round(saleUnitPrice(line.product) * line.quantity * 100) / 100, 0);
  }, [cartProducts]);
  const discountAmount = Math.round((Number(discountInput) || 0) * 100) / 100;
  const total = Math.max(0, subtotal - discountAmount);
  const taxableBase = Math.round((total / (1 + IGV_RATE) + Number.EPSILON) * 100) / 100;
  const igvAmount = Number((total - taxableBase).toFixed(2));
  const discountIsValid = discountAmount >= 0 && discountAmount <= subtotal;

  const totalItemsCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const cashGivenNum = parseFloat(cashGiven) || 0;
  const isCashSufficient = payment !== "CASH" || cashGivenNum >= total;
  const customerHasData = Object.values(customerForm).some((value) => value.trim().length > 0);
  const customerIsValid = !customerHasData || (
    customerForm.firstName.trim().length >= 2 && customerForm.lastName.trim().length >= 2 &&
    (!customerForm.dni.trim() || /^\d{8}$/.test(customerForm.dni.trim())) &&
    (!customerForm.phone.trim() || /^\+?[\d\s()-]{7,20}$/.test(customerForm.phone.trim())) &&
    (!customerForm.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerForm.email.trim()))
  );

  // Keyboard shortcut listener for POS
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeElement = document.activeElement;
      const isEditing =
        activeElement instanceof HTMLElement &&
        (activeElement.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(activeElement.tagName));

      if ((e.key === "F2" || e.key === "/") && !isEditing) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "Escape" && search) {
        setSearch("");
        setVisibleProductCount(40);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [search]);

  function resetSaleFields() {
    setCashGiven("");
    setDiscountInput("0.00");
    setCustomerForm(emptyCustomerForm);
  }

  function addToCart(product: Product) {
    const step = cartIncrement(product.unit);
    const currentQty = cart.find((l) => l.productId === product.id)?.quantity ?? 0;
    if (currentQty + step > product.stock) return;

    setCart((prev) => {
      const exists = prev.some((l) => l.productId === product.id);
      if (exists) {
        return prev.map((l) => (l.productId === product.id ? { ...l, quantity: Number((l.quantity + step).toFixed(3)) } : l));
      }
      return [...prev, { productId: product.id, quantity: step }];
    });
  }

  function updateQuantity(product: Product, quantity: number) {
    quantity = Number(quantity.toFixed(3));
    if (quantity > product.stock) return;
    const nextCart = quantity <= 0
      ? cart.filter((line) => line.productId !== product.id)
      : cart.map((line) => line.productId === product.id ? { ...line, quantity } : line);
    setCart(nextCart);
    if (!nextCart.length) resetSaleFields();
  }

  function handleClearCart() {
    if (cart.length === 0) return;
    if (confirm("¿Deseas vaciar la venta actual?")) {
      setCart([]);
      resetSaleFields();
    }
  }

  function handleQuickCash(amount: number) {
    setCashGiven(String(amount));
  }

  function handleQuickExact() {
    setCashGiven(total.toFixed(2));
  }

  return (
    <>
      {notice && (
        <div className={`global-notice notice-${notice.kind}`} role="status">
          <span>
            <FaIcon name={notice.kind === "success" ? "fa-solid fa-circle-check" : "fa-solid fa-triangle-exclamation"} />
            {notice.message}
          </span>
          <button className="icon-button" onClick={onDismissNotice} aria-label="Cerrar aviso">
            <FaIcon name="fa-solid fa-xmark" />
          </button>
        </div>
      )}

      <PageHeading
        eyebrow="Operaciones"
        title="Realizar venta"
        description="Registra la compra, identifica al cliente si corresponde y cobra en caja."
      />

      <div className="pos-workspace">
        {/* Left Column: Products Catalog */}
        <section className="pos-catalog-panel">
          <div className="pos-catalog-header">
            <div>
              <h2>Catálogo de Productos</h2>
              <p>Haz clic sobre un producto para agregarlo al ticket de venta de mostrador.</p>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              {(serverMode ? catalogTotal : filtered.length)} {(serverMode ? catalogTotal : filtered.length) === 1 ? "producto" : "productos"} disponibles
            </span>
          </div>

          {/* Búsqueda manual: no requiere lector de código de barras */}
          <div className="pos-search-wrapper">
            <label className="search-box">
              <FaIcon name="fa-solid fa-magnifying-glass" className="text-slate-400" />
              <input
                ref={searchInputRef}
                aria-label="Buscar productos por nombre o categoría"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setVisibleProductCount(40); setCatalogPage(1); }}
                placeholder="Buscar por nombre o categoría…"
              />
              {search && (
                <button
                  type="button"
                  className="search-icon-btn"
                  onClick={() => { setSearch(""); setVisibleProductCount(40); setCatalogPage(1); }}
                  aria-label="Limpiar búsqueda"
                >
                  <FaIcon name="fa-solid fa-xmark" />
                </button>
              )}
            </label>
          </div>

          {/* Category Filter Pills Carousel */}
          <div className="pos-categories-carousel" role="group" aria-label="Filtrar por categoría">
            {categories.map((cat) => {
              const icon = categoryIcons[cat] ?? "fa-solid fa-tag";
              const count = serverMode ? (cat === "Todas" ? Object.values(catalogCategories).reduce((sum, value) => sum + value, 0) : catalogCategories[cat] ?? 0) : cat === "Todas" ? products.length : products.filter((p) => p.category === cat).length;
              return (
                <button
                  type="button"
                  key={cat}
                  className={`pos-cat-btn ${category === cat ? "active" : ""}`}
                  onClick={() => { setCategory(cat); setVisibleProductCount(40); setCatalogPage(1); }}
                  aria-pressed={category === cat}
                >
                  <FaIcon name={icon} />
                  <span>{cat}</span>
                  <span className="text-[11px] opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Products Grid */}
          <div className="pos-product-grid">
            {visibleProducts.map((catalogProduct) => {
              const cachedProduct = products.find((item) => item.id === catalogProduct.id);
              const product = cachedProduct ?? catalogProduct;
              const cartItem = cart.find((l) => l.productId === product.id);
              const inCartQty = cartItem?.quantity ?? 0;
              const remainingStock = product.stock - inCartQty;
              const isAvailable = remainingStock > 0;
              const isLow = product.stock <= product.minimumStock;

              return (
                <button
                  type="button"
                  key={product.id}
                  className={`pos-product-card ${inCartQty > 0 ? "in-cart" : ""}`}
                  onClick={() => {
                    setProducts((current) => current.some((item) => item.id === product.id)
                      ? current
                      : [...current, product]);
                    addToCart(product);
                  }}
                  disabled={!isAvailable}
                  title={isAvailable ? `Agregar ${product.name} (S/ ${product.price.toFixed(2)})` : "Sin existencias"}
                >
                  <div className="pos-card-head">
                    <span className="pos-cat-tag">
                      <FaIcon name={categoryIcons[product.category] ?? "fa-solid fa-tag"} />
                      {product.category}
                    </span>
                    {inCartQty > 0 && (
                      <span className="pos-card-cart-badge" title={`${inCartQty} en ticket`}>
                        {inCartQty}
                      </span>
                    )}
                  </div>

                  <div>
                    {product.imageUrl ? <img className="pos-product-image" src={product.imageUrl} width={56} height={56} alt="" loading="lazy" /> : null}
                    <div className="pos-product-name">{product.name}</div>
                    <div className="pos-product-unit">{product.brand ? `${product.brand} · ` : ""}{product.unit}</div>
                  </div>

                  <div className="pos-card-footer">
                    <span className="pos-product-price">{money.format(product.price)} / {product.unit}</span>
                    <span
                      className={`pos-stock-chip ${
                        remainingStock <= 0
                          ? "stock-depleted"
                          : isLow
                          ? "stock-warning"
                          : "stock-good"
                      }`}
                    >
                      <FaIcon
                        name={
                          remainingStock <= 0
                            ? "fa-solid fa-ban"
                            : isLow
                            ? "fa-solid fa-triangle-exclamation"
                            : "fa-solid fa-check"
                        }
                      />
                      {remainingStock > 0 ? `${remainingStock} disp.` : "Agotado"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {serverMode && catalogProducts.length < catalogTotal ? (
            <div className="flex justify-center py-3">
              <button type="button" className="button button-quiet" onClick={() => setCatalogPage((page) => page + 1)} disabled={catalogLoading}>
                {catalogLoading ? "Cargando productos…" : `Cargar 40 productos más (${catalogTotal - catalogProducts.length} restantes)`}
              </button>
            </div>
          ) : !serverMode && filtered.length > visibleProductCount ? (
            <div className="flex justify-center py-3">
              <button type="button" className="button button-quiet" onClick={() => setVisibleProductCount((count) => count + 40)}>
                Cargar 40 productos más ({filtered.length - visibleProductCount} restantes)
              </button>
            </div>
          ) : null}

          {catalogError && <div className="notice-error mt-3" role="alert">{catalogError}</div>}

          {!filtered.length && (
            <div className="empty-panel py-12">
              <div className="empty-mark">
                <FaIcon name="fa-solid fa-box-open" className="text-xl" />
              </div>
              <strong>No se encontraron productos</strong>
              <p>Intenta con otro término de búsqueda o selecciona otra categoría.</p>
              <button
                type="button"
                className="button button-quiet mt-4"
                onClick={() => {
                  setSearch("");
                  setCategory("Todas");
                  setVisibleProductCount(40);
                  setCatalogPage(1);
                }}
              >
                <FaIcon name="fa-solid fa-rotate-left" /> Restablecer filtros
              </button>
            </div>
          )}
        </section>

        {/* Right Column: POS Ticket & Checkout */}
        <aside className="pos-ticket-panel">
          <div className="pos-ticket-header">
            <div className="pos-ticket-title">
              <div className="pos-ticket-icon">
                <FaIcon name="fa-solid fa-receipt" />
              </div>
              <div>
                <h2>Ticket de Venta</h2>
                <small>{totalItemsCount.toLocaleString("es-PE")} {totalItemsCount === 1 ? "artículo" : "artículos"} en el ticket</small>
              </div>
            </div>
            <button
              type="button"
              className="clear-cart-btn"
              onClick={handleClearCart}
              disabled={cart.length === 0}
              title="Vaciar ticket"
            >
              <FaIcon name="fa-solid fa-trash-can" /> Vaciar
            </button>
          </div>

          {/* Cart Item Lines */}
          <div className="pos-ticket-items">
            {cartProducts.length ? (
              cartProducts.map(({ product, quantity }) => {
                const step = cartIncrement(product.unit);
                return <div className="pos-ticket-line" key={product.id}>
                  <div className="pos-line-info">
                    <div className="pos-line-name" title={product.name}>
                      {product.name}
                    </div>
                    <div className="pos-line-price">
                      {money.format(product.price)} / {product.unit}
                    </div>
                  </div>

                  <div className="pos-quantity-stepper">
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => updateQuantity(product, quantity - step)}
                      aria-label={`Restar ${step} ${product.unit}`}
                    >
                      <FaIcon name="fa-solid fa-minus" />
                    </button>
                    <input className="stepper-value" type="number" min={quantityStep(product.unit)} step={quantityStep(product.unit)} value={quantity} onChange={(event) => updateQuantity(product, Number(event.target.value))} aria-label={`Cantidad de ${product.name}`} />
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => updateQuantity(product, quantity + step)}
                      disabled={quantity >= product.stock}
                      aria-label={`Sumar ${step} ${product.unit}`}
                    >
                      <FaIcon name="fa-solid fa-plus" />
                    </button>
                  </div>

                  <div className="pos-line-total">
                    {money.format(Math.round(saleUnitPrice(product) * quantity * 100) / 100)}
                  </div>

                  <button
                    type="button"
                    className="pos-line-delete"
                    onClick={() => updateQuantity(product, 0)}
                    title="Eliminar de ticket"
                  >
                    <FaIcon name="fa-solid fa-xmark" />
                  </button>
                </div>
              })
            ) : (
              <div className="pos-empty-cart">
                <FaIcon name="fa-solid fa-cart-shopping" />
                <b>Ticket vacío</b>
                <span>Haz clic en los productos para agregarlos a la venta.</span>
              </div>
            )}
          </div>

          {/* Checkout Configuration & Payment */}
          <div className="pos-checkout-section">
            <section className="pos-customer-card" aria-labelledby="sale-customer-title">
              <div className="pos-checkout-heading">
                <h3 id="sale-customer-title">Datos del cliente</h3>
                <span>Opcional</span>
              </div>
              <div className="pos-customer-fields">
                <label>Nombres<input autoComplete="given-name" maxLength={60} value={customerForm.firstName} onChange={(e) => setCustomerForm({ ...customerForm, firstName: e.target.value })} placeholder="Nombres" /></label>
                <label>Apellidos<input autoComplete="family-name" maxLength={60} value={customerForm.lastName} onChange={(e) => setCustomerForm({ ...customerForm, lastName: e.target.value })} placeholder="Apellidos" /></label>
                <label>Teléfono<input type="tel" autoComplete="tel" maxLength={20} value={customerForm.phone} onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })} placeholder="999 000 111" /></label>
                <label>DNI<input inputMode="numeric" autoComplete="off" maxLength={8} value={customerForm.dni} onChange={(e) => setCustomerForm({ ...customerForm, dni: e.target.value.replace(/\D/g, "").slice(0, 8) })} placeholder="8 dígitos" /></label>
                <label>Correo electrónico<input type="email" autoComplete="email" maxLength={120} value={customerForm.email} onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })} placeholder="cliente@correo.com" /></label>
                <label>Dirección<input autoComplete="street-address" maxLength={240} value={customerForm.address} onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })} placeholder="Dirección" /></label>
              </div>
              {!customerIsValid && <small className="form-validation-note">Completa nombres y apellidos; verifica el DNI, teléfono y correo.</small>}
            </section>

            {/* Payment Method Selector */}
            <div>
              <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                Método de pago:
              </div>
              <div className="pos-payment-selector">
                {(["CASH", "DIGITAL", "OTHER"] as PaymentMethod[]).map((method) => {
                  const conf = paymentConfig[method];
                  const isActive = payment === method;
                  return (
                    <button
                      type="button"
                      key={method}
                      className={`pos-pay-tab ${isActive ? "active" : ""}`}
                      onClick={() => setPayment(method)}
                    >
                      <FaIcon name={conf.icon} />
                      <span>{conf.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cash Calculator (Shown when payment is CASH) */}
            {payment === "CASH" && (
              <div className="pos-cash-calculator">
              <div className="pos-cash-heading">
                  <span>Vuelto:</span>
                  <div className="pos-cash-quick-chips" role="group" aria-label="Montos rápidos recibidos">
                    <button
                      type="button"
                      className="cash-chip-btn"
                      onClick={handleQuickExact}
                      disabled={total <= 0}
                    >
                      Exacto
                    </button>
                    {[10, 20, 50, 100].map((bill) => (
                      <button
                        type="button"
                        key={bill}
                        className="cash-chip-btn"
                        onClick={() => handleQuickCash(bill)}
                        disabled={total <= 0}
                      >
                        S/ {bill}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pos-cash-input-row">
                  <label htmlFor="cash-given-input">Monto recibido:</label>
                  <div className="pos-cash-input-wrapper">
                    <span>S/</span>
                    <input
                      id="cash-given-input"
                      type="number"
                      min="0"
                      step="0.5"
                      value={cashGiven}
                      onChange={(e) => setCashGiven(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                {total > 0 && cashGivenNum > 0 && (
                  <div
                    className={`pos-change-banner ${
                      cashGivenNum >= total ? "change-ready" : "change-needed"
                    }`}
                  >
                    <span>
                      <FaIcon
                        name={cashGivenNum >= total ? "fa-solid fa-coins" : "fa-solid fa-circle-exclamation"}
                        className="mr-1.5"
                      />
                      {cashGivenNum >= total ? "Vuelto a entregar:" : "Falta por pagar:"}
                    </span>
                    <span className="text-sm">
                      {money.format(Math.abs(cashGivenNum - total))}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="pos-totals-box">
              <div className="pos-breakdown-row"><span>Subtotal</span><strong>{money.format(subtotal)}</strong></div>
              <label className="pos-discount-row">Descuento
                <span className="pos-cash-input-wrapper pos-discount-input"><span>S/</span><input type="number" min="0" max={subtotal.toFixed(2)} step="0.01" value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} aria-label="Descuento en soles" /></span>
              </label>
              {!discountIsValid && <small className="form-validation-note">El descuento no puede superar el subtotal.</small>}
              <div className="pos-breakdown-row"><span>Base imponible</span><strong>{money.format(taxableBase)}</strong></div>
              <div className="pos-breakdown-row"><span>IGV incluido (18%)</span><strong>{money.format(igvAmount)}</strong></div>
              <div className="pos-total-row">
                <span>Total a cobrar</span>
                <strong>{money.format(total)}</strong>
              </div>
            </div>

            {/* Huge POS Pay Action */}
            <button
              type="button"
              className="pos-pay-btn"
              onClick={() => {
                const received = payment === "CASH" ? cashGivenNum : total;
                const customer = customerHasData ? {
                  firstName: customerForm.firstName.trim(), lastName: customerForm.lastName.trim(),
                  phone: customerForm.phone.trim() || null, dni: customerForm.dni.trim() || null,
                  email: customerForm.email.trim() || null, address: customerForm.address.trim() || null,
                } : null;
                onComplete(customer, Number(discountAmount.toFixed(2)), payment, received, resetSaleFields);
              }}
              disabled={!cartProducts.length || saving || !isCashSufficient || !discountIsValid || !customerIsValid}
            >
              {saving ? (
                <>
                  <FaIcon name="fa-solid fa-spinner" spin /> Procesando ticket...
                </>
              ) : (
                <>
                  <FaIcon name="fa-solid fa-cash-register" /> COBRAR {money.format(total)}
                </>
              )}
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}

/* ==========================================================================
   VIEW: SALES HISTORY (HISTORIAL)
   ========================================================================== */
function SalesView({ sales, serverMode, onNavigate }: { sales: Sale[]; serverMode: boolean; onNavigate: (section: Section) => void }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [remoteSales, setRemoteSales] = useState<Sale[]>([]);
  const [remoteTotal, setRemoteTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const pageSize = 20;

  useEffect(() => {
    if (!serverMode) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), q: query.trim() });
        const response = await fetch(`/api/sales?${params}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json() as { sales?: Sale[]; total?: number; totalPages?: number; error?: string };
        if (!response.ok) throw new Error(result.error ?? "No se pudo cargar el historial de ventas.");
        if (page > (result.totalPages ?? 1)) {
          setPage(result.totalPages ?? 1);
          return;
        }
        setRemoteSales(result.sales ?? []);
        setRemoteTotal(Number(result.total ?? 0));
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "No se pudo cargar el historial de ventas.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 120);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [serverMode, page, query]);

  const filtered = serverMode ? remoteSales : sales.filter((sale) =>
    `${sale.id} ${sale.customerName} ${sale.detail}`
      .toLocaleLowerCase("es-PE")
      .includes(query.trim().toLocaleLowerCase("es-PE"))
  );
  const total = serverMode ? remoteTotal : filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <>
      <PageHeading
        eyebrow="Operaciones"
        title="Historial de Ventas"
        description="Consulta las ventas registradas, tickets internos y medios de pago utilizados."
        action={
          <button className="button button-accent" onClick={() => onNavigate("new-sale")}>
            <FaIcon name="fa-solid fa-cash-register" /> Registrar venta
          </button>
        }
      />
      <section className="panel history-panel">
        <PanelTitle
          title={`${total.toLocaleString("es-PE")} ${total === 1 ? "venta" : "ventas"} en registro`}
          caption="Ordenadas cronológicamente. Busca por código de ticket, cliente o producto."
        />
        <div className="search-box history-search mb-4">
          <FaIcon name="fa-solid fa-magnifying-glass" className="text-slate-400" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder="Buscar por código de ticket, cliente o producto..."
          />
        </div>
        {error && <div className="notice-error mb-3" role="alert">{error}</div>}
        {loading && <div className="text-xs text-slate-500 mb-2" role="status">Cargando ventas…</div>}
        {!loading && !error && total === 0 ? (
          <div className="empty-inline">No se encontraron ventas con esa búsqueda.</div>
        ) : <SaleTable sales={filtered} />}
        {total > 0 && (
          <div className="inventory-pagination" aria-label="Paginación del historial de ventas">
            <span>Mostrando {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total.toLocaleString("es-PE")}</span>
            <div className="inventory-pagination-controls">
              <button className="button button-quiet text-xs" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</button>
              <span aria-live="polite">Página {page} de {totalPages}</span>
              <button className="button button-quiet text-xs" disabled={page >= totalPages || loading} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Siguiente</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/* ==========================================================================
   VIEW: INVENTORY (PRODUCTOS E INVENTARIO)
   ========================================================================== */
function InventoryView({
  products,
  serverMode,
  initialStats,
  onAddProduct,
  onEditProduct,
  onArchiveProduct,
  onAdjust,
}: {
  products: Product[];
  serverMode: boolean;
  initialStats: { activeCount: number; lowStockCount: number; stockTotal: number };
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onArchiveProduct: (product: Product) => void;
  onAdjust: (product: Product) => void;
}) {
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [inventoryPage, setInventoryPage] = useState(1);
  const [remoteProducts, setRemoteProducts] = useState<Product[]>([]);
  const [remoteTotal, setRemoteTotal] = useState(0);
  const [remoteStats, setRemoteStats] = useState(initialStats);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState("");
  const inventoryPageSize = 20;

  useEffect(() => {
    if (!serverMode) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingPage(true);
      setPageError("");
      try {
        const params = new URLSearchParams({ page: String(inventoryPage), pageSize: String(inventoryPageSize), q: query.trim(), status: stockFilter, includeMeta: "true" });
        const response = await fetch(`/api/products?${params}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo cargar el inventario.");
        if (inventoryPage > result.totalPages) {
          setInventoryPage(result.totalPages);
          return;
        }
        setRemoteProducts(result.products as Product[]);
        setRemoteTotal(Number(result.total));
        setRemoteStats(result.stats);
      } catch (error) {
        if (!controller.signal.aborted) setPageError(error instanceof Error ? error.message : "No se pudo cargar el inventario.");
      } finally {
        if (!controller.signal.aborted) setLoadingPage(false);
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [serverMode, inventoryPage, inventoryPageSize, query, stockFilter, products]);

  const lowCount = serverMode ? remoteStats.lowStockCount : products.filter((p) => p.stock <= p.minimumStock).length;
  const filtered = serverMode ? [] : products.filter((product) => {
    const matchQuery = `${product.sku} ${product.name} ${product.category} ${product.brand ?? ""} ${product.supplier ?? ""}`
      .toLocaleLowerCase("es-PE")
      .includes(query.trim().toLocaleLowerCase("es-PE"));
    const todayKey = new Date().toISOString().slice(0, 10);
    const matchStock = stockFilter === "all" ||
      (stockFilter === "low" && product.stock <= product.minimumStock) ||
      (stockFilter === "ok" && product.stock > product.minimumStock) ||
      (stockFilter === "out" && product.stock === 0) ||
      (stockFilter === "expired" && Boolean(product.expiresOn && product.expiresOn < todayKey));
    return matchQuery && matchStock;
  });
  const filteredCount = serverMode ? remoteTotal : filtered.length;
  const pageCount = Math.max(1, Math.ceil(filteredCount / inventoryPageSize));
  const currentPage = Math.min(inventoryPage, pageCount);
  const pageProducts = serverMode ? remoteProducts : filtered.slice((currentPage - 1) * inventoryPageSize, currentPage * inventoryPageSize);
  const firstPageNumber = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
  const pageNumbers = Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstPageNumber + index);

  return (
    <>
      <PageHeading
        eyebrow="Catálogo y Stock"
        title="Productos e Inventario"
        description="Control de precios, stock actual y reposición de existencias en mostrador."
        action={
          <button className="button button-primary" onClick={onAddProduct}>
            <FaIcon name="fa-solid fa-plus" /> Nuevo producto
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 grid place-items-center text-xl">
            <FaIcon name="fa-solid fa-boxes-stacked" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold">Productos activos</span>
            <div className="text-2xl font-black text-slate-900">{serverMode ? remoteStats.activeCount : products.length}</div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 grid place-items-center text-xl">
            <FaIcon name="fa-solid fa-triangle-exclamation" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold">Stock crítico por reponer</span>
            <div className={`text-2xl font-black ${lowCount ? "text-rose-600" : "text-slate-900"}`}>
              {lowCount}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 grid place-items-center text-xl">
            <FaIcon name="fa-solid fa-warehouse" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold">Unidades totales en tienda</span>
            <div className="text-2xl font-black text-slate-900">
              {(serverMode ? remoteStats.stockTotal : products.reduce((sum, p) => sum + p.stock, 0)).toLocaleString("es-PE")}
            </div>
          </div>
        </div>
      </div>

      <section className="panel inventory-panel">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 mb-4">
          <div className="search-box max-w-md">
            <FaIcon name="fa-solid fa-magnifying-glass" className="text-slate-400" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setInventoryPage(1); }}
              placeholder="Buscar producto por nombre o categoría..."
            />
          </div>

          <div className="inventory-filter-actions flex items-center gap-2">
            <button
              className={`button button-quiet text-xs ${stockFilter === "all" ? "button-primary" : ""}`}
              onClick={() => { setStockFilter("all"); setInventoryPage(1); }}
            >
              <FaIcon name="fa-solid fa-layer-group" /> Todos ({serverMode ? remoteStats.activeCount : products.length})
            </button>
            <button
              className={`button button-quiet text-xs ${stockFilter === "low" ? "button-danger" : ""}`}
              onClick={() => { setStockFilter("low"); setInventoryPage(1); }}
            >
              <FaIcon name="fa-solid fa-triangle-exclamation" /> Stock bajo ({lowCount})
            </button>
            <button
              className={`button button-quiet text-xs ${stockFilter === "ok" ? "button-success" : ""}`}
              onClick={() => { setStockFilter("ok"); setInventoryPage(1); }}
            >
              <FaIcon name="fa-solid fa-circle-check" /> Disponibles
            </button>
            <button className={`button button-quiet text-xs ${stockFilter === "out" ? "button-danger" : ""}`} onClick={() => { setStockFilter("out"); setInventoryPage(1); }}>
              Agotados
            </button>
            <button className={`button button-quiet text-xs ${stockFilter === "expired" ? "button-danger" : ""}`} onClick={() => { setStockFilter("expired"); setInventoryPage(1); }}>
              Vencidos
            </button>
          </div>
        </div>

        {pageError && <div className="notice-error mb-3" role="alert">{pageError}</div>}
        {loadingPage && <div className="text-xs text-slate-500 mb-2" role="status">Actualizando inventario…</div>}

        <div className="table-scroll">
          <table className="data-table inventory-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Marca</th>
                <th>Proveedor</th>
                <th>Costo compra</th>
                <th>Precio venta</th>
                <th>Existencias</th>
                <th>Stock mínimo</th>
                <th>Vencimiento</th>
                <th>Estado</th>
                <th className="inventory-action-heading">Acción</th>
              </tr>
            </thead>
            <tbody>
              {pageProducts.map((product) => {
                const low = product.stock <= product.minimumStock;
                const today = new Date();
                const todayKey = today.toISOString().slice(0, 10);
                const soonKey = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
                const expired = Boolean(product.expiresOn && product.expiresOn < todayKey);
                const expiringSoon = Boolean(product.expiresOn && product.expiresOn >= todayKey && product.expiresOn <= soonKey);
                return (
                  <tr key={product.id}>
                    <td><code className="sku-code">{product.sku}</code></td>
                    <td>
                      <div className="flex items-center gap-3">
                        {product.imageUrl ? <img className="product-thumb" src={product.imageUrl} width={36} height={36} alt={`Imagen de ${product.name}`} loading="lazy" /> : null}
                        {!product.imageUrl && <span className="product-mini-icon"><FaIcon name={categoryIcons[product.category] ?? "fa-solid fa-box"} /></span>}
                        <div>
                          <b className="text-slate-900 text-sm">{product.name}</b>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="pos-cat-tag">{product.category}</span>
                    </td>
                    <td>{product.brand || "—"}</td>
                    <td>{product.supplier || "—"}</td>
                    <td>{money.format(product.purchaseCost)} / {product.unit}</td>
                    <td>
                      <b className="text-slate-900">{money.format(product.price)}</b>
                      <span className="text-slate-400 text-xs ml-1">/ {product.unit}</span>
                    </td>
                    <td>
                      <b className="text-slate-900 text-sm">{product.stock.toLocaleString("es-PE", { maximumFractionDigits: 3 })}</b>
                      <span className="text-slate-500 text-xs ml-1">{product.unit}</span>
                    </td>
                    <td>
                      <span className="text-slate-500">{product.minimumStock.toLocaleString("es-PE", { maximumFractionDigits: 3 })} {product.unit}</span>
                    </td>
                    <td>{product.expiresOn ? <span className={`status-chip ${expired ? "status-low" : expiringSoon ? "status-warning" : "status-good"}`}>{expired ? "Vencido" : expiringSoon ? "Próximo" : "En fecha"} · {product.expiresOn}</span> : "—"}</td>
                    <td>
                      <span className={`status-chip ${low ? "status-low" : "status-good"}`}>
                        <FaIcon name={low ? "fa-solid fa-triangle-exclamation" : "fa-solid fa-circle-check"} />
                        {low ? "Reponer" : "Disponible"}
                      </span>
                    </td>
                    <td className="inventory-action-cell">
                      <div className="inventory-row-actions">
                        <button className="button button-quiet text-xs inventory-row-action" onClick={() => onEditProduct(product)} aria-label={`Editar ${product.name}`} title="Editar producto">
                          <FaIcon name="fa-solid fa-pen-to-square" />
                        </button>
                        <button className="button button-quiet text-xs inventory-row-action" onClick={() => onAdjust(product)} aria-label={`Ajustar stock de ${product.name}`} title="Ajustar stock">
                          <FaIcon name="fa-solid fa-boxes-stacked" />
                        </button>
                        <button className="button button-quiet text-xs inventory-row-action" onClick={() => onArchiveProduct(product)} aria-label={`Archivar ${product.name}`} title="Archivar producto">
                          <FaIcon name="fa-solid fa-box-archive" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!filteredCount && !loadingPage && !pageError && (
          <div className="empty-inline">No se encontraron productos con el filtro aplicado.</div>
        )}
        {filteredCount > 0 && (
          <div className="inventory-pagination" aria-label="Paginación de productos">
            <span>Mostrando {(currentPage - 1) * inventoryPageSize + 1}–{Math.min(currentPage * inventoryPageSize, filteredCount)} de {filteredCount}</span>
            <div className="inventory-pagination-controls">
              <button className="button button-quiet text-xs" disabled={currentPage === 1} onClick={() => setInventoryPage((page) => Math.max(1, page - 1))}>Anterior</button>
              {pageNumbers.map((page) => (
                <button key={page} className={`button button-quiet text-xs ${currentPage === page ? "button-primary" : ""}`} aria-current={currentPage === page ? "page" : undefined} onClick={() => setInventoryPage(page)}>{page}</button>
              ))}
              <button className="button button-quiet text-xs" disabled={currentPage === pageCount} onClick={() => setInventoryPage((page) => Math.min(pageCount, page + 1))}>Siguiente</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/* ==========================================================================
   VIEW: CUSTOMERS (CLIENTES)
   ========================================================================== */
function CustomersView({
  customers,
  onAdd,
  onEdit,
  onArchive,
}: {
  customers: Customer[];
  onAdd: () => void;
  onEdit: (customer: Customer) => void;
  onArchive: (customer: Customer) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = customers.filter((c) =>
    `${c.name} ${c.phone ?? ""} ${c.dni ?? ""} ${c.email ?? ""} ${c.address ?? ""}`
      .toLocaleLowerCase("es-PE")
      .includes(query.trim().toLocaleLowerCase("es-PE"))
  );

  return (
    <>
      <PageHeading
        eyebrow="Directorio"
        title="Directorio de Clientes"
        description="Asocia las ventas a clientes frecuentes para llevar su historial de compra."
        action={
          <button className="button button-primary" onClick={onAdd}>
            <FaIcon name="fa-solid fa-user-plus" /> Nuevo cliente
          </button>
        }
      />

      <div className="customer-summary-card">
        <div className="customer-summary-icon">
          <FaIcon name="fa-solid fa-users" />
        </div>
        <div className="customer-summary-copy">
          <span>Total de clientes registrados</span>
          <strong>{customers.length}</strong>
        </div>
      </div>

      <section className="panel customer-panel">
        <div className="search-box max-w-md mb-4">
          <FaIcon name="fa-solid fa-magnifying-glass" className="text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, teléfono o correo..."
          />
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>DNI</th>
                <th>Teléfono</th>
                <th>Correo electrónico</th>
                <th>Dirección</th>
                <th>Ventas realizadas</th>
                <th className="align-right">Gasto acumulado</th>
                <th className="align-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((customer) => (
                <tr key={customer.id}>
                  <td>
                    <div className="customer-name-cell">
                      <div className="customer-avatar">
                        {customer.name
                          .split(/\s+/)
                          .map((p) => p[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase()}
                      </div>
                      <b className="text-slate-900 text-sm">{customer.name}</b>
                    </div>
                  </td>
                  <td className="muted-cell">{customer.dni || "—"}</td>
                  <td className="text-slate-600">
                    {customer.phone ? (
                      <span className="inline-flex items-center gap-1.5">
                        <FaIcon name="fa-solid fa-phone" className="text-xs text-slate-400" />
                        {customer.phone}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-slate-600">
                    {customer.email ? (
                      <span className="inline-flex items-center gap-1.5">
                        <FaIcon name="fa-solid fa-envelope" className="text-xs text-slate-400" />
                        {customer.email}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="muted-cell">{customer.address || "—"}</td>
                  <td className="font-semibold text-slate-700">{customer.saleCount} tickets</td>
                  <td className="align-right font-bold text-slate-900">
                    {money.format(customer.totalSpent)}
                  </td>
                  <td className="align-right">
                    <div className="flex justify-end gap-1">
                      <button className="button button-quiet text-xs py-1 px-2" onClick={() => onEdit(customer)} aria-label={`Editar ${customer.name}`} title="Editar cliente"><FaIcon name="fa-solid fa-pen-to-square" /></button>
                      <button className="button button-quiet text-xs py-1 px-2" onClick={() => onArchive(customer)} aria-label={`Archivar ${customer.name}`} title="Archivar cliente"><FaIcon name="fa-solid fa-box-archive" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!filtered.length && (
          <div className="empty-inline">No se encontraron clientes registrados.</div>
        )}
      </section>
    </>
  );
}

/* ==========================================================================
   VIEW: ANALYTICS (ANALÍTICA)
   ========================================================================== */
function AnalyticsView({
  dailySales,
  bestSellers,
  slowestSellers,
  todayRevenue,
  todaySaleCount,
}: {
  dailySales: DashboardSnapshot["dailySales"];
  bestSellers: DashboardSnapshot["bestSellers"];
  slowestSellers: DashboardSnapshot["slowestSellers"];
  todayRevenue: number;
  todaySaleCount: number;
}) {
  const maxDay = Math.max(1, ...dailySales.map((item) => item.total));
  const maxSeller = Math.max(1, ...bestSellers.map((item) => item.quantity));
  const maxSlowSeller = Math.max(1, ...slowestSellers.map((item) => item.quantity));

  return (
    <>
      <PageHeading
        eyebrow="Rendimiento y Métricas"
        title="Analítica de Negocio"
        description="Indicadores calculados a partir de las ventas registradas."
      />

      <section className="metric-grid metric-grid-three">
        <MetricCard
          icon="fa-solid fa-sack-dollar"
          label="Ventas de hoy"
          value={money.format(todayRevenue)}
          helper="Suma de tickets completados"
          tone="metric-orange"
        />
        <MetricCard
          icon="fa-solid fa-receipt"
          label="Tickets registrados"
          value={String(todaySaleCount)}
          helper="Operaciones de caja hoy"
          tone="metric-rose"
        />
        <MetricCard
          icon="fa-solid fa-arrow-trend-up"
          label="Ticket promedio"
          value={money.format(todaySaleCount ? todayRevenue / todaySaleCount : 0)}
          helper="Ventas ÷ número de tickets"
          tone="metric-sand"
        />
      </section>

      <section className="dashboard-grid analytics-grid">
        <article className="panel analytics-chart">
          <PanelTitle title="Ventas por día" caption="Importe acumulado diario de los últimos siete días" />
          <div className="bar-chart bar-chart-large" role="img" aria-label="Gráfico de ventas diarias">
            {dailySales.map((day, index) => (
              <div className={`bar-column ${day.isToday ? "bar-today" : ""}`} key={`${day.day}-${index}`}>
                <span className="bar-value">{day.total ? money.format(day.total) : ""}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ height: `${Math.max(day.total ? 8 : 0, (day.total / maxDay) * 100)}%` }}
                  />
                </div>
                <small>{day.day}</small>
              </div>
            ))}
          </div>
          <p className="chart-note">
            <FaIcon name="fa-solid fa-circle-check" className="text-emerald-500 mr-1.5" />
            Las ventas se contabilizan de forma inmediata al emitir el ticket.
          </p>
        </article>

        <article className="panel analytics-ranking">
          <PanelTitle title="Productos con mayor rotación" caption="Según unidades vendidas" />
          {bestSellers.length ? (
            <div className="ranking-list">
              {bestSellers.map((item, index) => (
                <div className="ranking-row" key={item.name}>
                  <span className="ranking-number">{String(index + 1).padStart(2, "0")}</span>
                  <div className="ranking-content">
                    <div>
                      <b>{item.name}</b>
                      <small>{item.quantity} uds.</small>
                    </div>
                    <div className="ranking-track">
                      <span style={{ width: `${Math.max(6, (item.quantity / maxSeller) * 100)}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-inline">Aún no hay transacciones para analizar.</div>
          )}
          <div className="ranking-divider" />
          <PanelTitle title="Productos con menor rotación" caption="Menos unidades vendidas en los últimos siete días" />
          {slowestSellers.length ? (
            <div className="ranking-list">
              {slowestSellers.map((item, index) => (
                <div className="ranking-row" key={`slow-${item.name}`}>
                  <span className="ranking-number">{String(index + 1).padStart(2, "0")}</span>
                  <div className="ranking-content">
                    <div><b>{item.name}</b><small>{item.quantity} uds.</small></div>
                    <div className="ranking-track"><span style={{ width: `${Math.max(item.quantity ? 6 : 0, (item.quantity / maxSlowSeller) * 100)}%` }} /></div>
                  </div>
                </div>
              ))}
            </div>
          ) : <div className="empty-inline">No hay productos en el catálogo para analizar.</div>}
        </article>
      </section>
    </>
  );
}

/* ==========================================================================
   MODAL COMPONENT
   ========================================================================== */
function ProvidersView({ suppliers, onAdd, onEdit, onArchive }: { suppliers: Supplier[]; onAdd: () => void; onEdit: (supplier: Supplier) => void; onArchive: (supplier: Supplier) => void }) {
  const [query, setQuery] = useState("");
  const filtered = suppliers.filter((supplier) =>
    `${supplier.name} ${supplier.contactName ?? ""} ${supplier.ruc ?? ""} ${supplier.phone ?? ""} ${supplier.email ?? ""}`
      .toLocaleLowerCase("es-PE").includes(query.trim().toLocaleLowerCase("es-PE"))
  );
  return (
    <>
      <PageHeading eyebrow="Abastecimiento" title="Proveedores" description="Directorio de empresas y contactos que abastecen la bodega."
        action={<button className="button button-primary" onClick={onAdd}><FaIcon name="fa-solid fa-plus" /> Nuevo proveedor</button>} />
      <div className="customer-summary-card"><div className="customer-summary-icon"><FaIcon name="fa-solid fa-truck" /></div><div className="customer-summary-copy"><span>Proveedores registrados</span><strong>{suppliers.length}</strong></div></div>
      <section className="panel supplier-panel">
        <div className="search-box max-w-md mb-4"><FaIcon name="fa-solid fa-magnifying-glass" className="text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar proveedor, RUC o contacto..." /></div>
        <div className="table-scroll">
          <table className="data-table supplier-table">
            <thead><tr><th>Proveedor</th><th>RUC</th><th>Contacto</th><th>Teléfono</th><th>Correo electrónico</th><th>Dirección</th><th>Productos asociados</th><th className="align-right">Acciones</th></tr></thead>
            <tbody>{filtered.map((supplier) => <tr key={supplier.id}>
              <td><b>{supplier.name}</b></td><td>{supplier.ruc || "—"}</td><td>{supplier.contactName || "—"}</td><td>{supplier.phone || "—"}</td><td>{supplier.email || "—"}</td><td>{supplier.address || "—"}</td><td>{supplier.productCount}</td>
              <td className="align-right"><div className="flex justify-end gap-1"><button className="button button-quiet text-xs py-1 px-2" onClick={() => onEdit(supplier)} aria-label={`Editar ${supplier.name}`} title="Editar proveedor"><FaIcon name="fa-solid fa-pen-to-square" /></button><button className="button button-quiet text-xs py-1 px-2" onClick={() => onArchive(supplier)} aria-label={`Archivar ${supplier.name}`} title="Archivar proveedor"><FaIcon name="fa-solid fa-box-archive" /></button></div></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!filtered.length && <div className="empty-inline">{suppliers.length ? "No se encontraron proveedores con esa búsqueda." : "Aún no hay proveedores registrados."}</div>}
      </section>
    </>
  );
}

function ProfileView({ initialSummary, recentSales, demoMode }: { initialSummary: SalesOverview; recentSales: Sale[]; demoMode: boolean }) {
  const [summary, setSummary] = useState(initialSummary);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (demoMode) return;
    const controller = new AbortController();
    void fetch("/api/analytics/summary", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo actualizar el resumen.");
        setSummary(result as SalesOverview);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "No se pudo actualizar el resumen.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [demoMode, refreshKey]);

  function refreshSummary() {
    setError("");
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }

  const periods = [
    { key: "today", title: "Hoy", caption: new Intl.DateTimeFormat("es-PE", { timeZone: LIMA_TIME_ZONE, weekday: "long", day: "numeric", month: "long" }).format(new Date()) },
    { key: "week", title: "Esta semana", caption: "Desde el lunes, hora de Lima" },
    { key: "month", title: "Este mes", caption: "Desde el primer día del mes" },
  ] as const;
  const numberFormat = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 3 });

  return (
    <>
      <PageHeading eyebrow="Cuenta y actividad" title="Perfil" description="Estado del acceso y resumen de ventas registradas en Bodega Sofía." action={<button className="button button-quiet" type="button" onClick={refreshSummary} disabled={loading || demoMode}><FaIcon name="fa-solid fa-rotate" /> {loading ? "Actualizando…" : "Actualizar resumen"}</button>} />
      <section className="panel module-status-card profile-access-card" aria-labelledby="profile-status-title">
        <span className="module-status-icon"><FaIcon name="fa-solid fa-user-shield" /></span>
        <div>
          <h2 id="profile-status-title">Acceso interno compartido</h2>
          <p>El sistema usa una clave común para el personal autorizado. No se almacenan perfiles individuales ni información personal asociada a esta sesión.</p>
        </div>
        <span className={`profile-data-status ${demoMode ? "is-offline" : "is-online"}`}><FaIcon name={demoMode ? "fa-solid fa-triangle-exclamation" : "fa-solid fa-circle-check"} /> {demoMode ? "Sin datos en vivo" : "Datos conectados"}</span>
      </section>

      <section className="profile-sales-section" aria-labelledby="profile-sales-title">
        <div className="profile-sales-heading"><div><span className="section-eyebrow">Actividad comercial</span><h2 id="profile-sales-title">Resumen de ventas</h2><p>Montos cobrados, tickets, cantidades vendidas y clientes identificados.</p></div></div>
        {error && <div className="notice-error mb-3" role="alert">{error}</div>}
        <div className="profile-period-grid">
          {periods.map((period) => {
            const data = summary[period.key];
            return (
              <article className="panel profile-period-card" key={period.key}>
                <div className="profile-period-heading"><div><h3>{period.title}</h3><span>{period.caption}</span></div><span className="profile-period-icon"><FaIcon name={period.key === "today" ? "fa-solid fa-sun" : period.key === "week" ? "fa-solid fa-calendar-week" : "fa-solid fa-calendar-days"} /></span></div>
                <strong className="profile-period-revenue">{money.format(data.revenue)}</strong>
                <span className="profile-revenue-caption">Monto vendido</span>
                <div className="profile-period-stats">
                  <div><span>Tickets</span><b>{numberFormat.format(data.tickets)}</b></div>
                  <div><span>Productos vendidos</span><b>{numberFormat.format(data.productsSold)}</b></div>
                  <div><span>Clientes atendidos</span><b>{numberFormat.format(data.customersAttended)}</b></div>
                </div>
              </article>
            );
          })}
        </div>
        <article className="panel profile-lifetime-card">
          <div className="profile-lifetime-heading"><div><h3>Acumulado histórico</h3><p>Desde el inicio de los registros en el sistema.</p></div><span><FaIcon name="fa-solid fa-chart-line" /></span></div>
          <div className="profile-lifetime-stats">
            <div><span>Ventas totales</span><b>{money.format(summary.allTime.revenue)}</b></div>
            <div><span>Tickets completados</span><b>{numberFormat.format(summary.allTime.tickets)}</b></div>
            <div><span>Productos vendidos</span><b>{numberFormat.format(summary.allTime.productsSold)}</b></div>
            <div><span>Clientes atendidos</span><b>{numberFormat.format(summary.allTime.customersAttended)}</b></div>
          </div>
        </article>
        <article className="panel profile-history-card">
          <div className="profile-lifetime-heading"><div><h3>Ventas recientes</h3><p>Últimos tickets registrados en el punto de venta.</p></div><span><FaIcon name="fa-solid fa-receipt" /></span></div>
          {recentSales.length ? (
            <div className="table-scroll profile-history-scroll">
              <table className="data-table profile-history-table">
                <thead><tr><th>Ticket</th><th>Cliente</th><th>Detalle</th><th>Hora</th><th className="align-right">Total</th></tr></thead>
                <tbody>{recentSales.slice(0, 8).map((sale) => <tr key={sale.id}>
                  <td><code className="sku-code">{sale.id}</code></td>
                  <td>{sale.customerName}</td>
                  <td>{sale.detail}</td>
                  <td>{sale.timeLabel}</td>
                  <td className="align-right"><b>{money.format(sale.total)}</b></td>
                </tr>)}</tbody>
              </table>
            </div>
          ) : <div className="empty-inline">Aún no hay ventas registradas.</div>}
        </article>
        <p className="profile-sales-footnote"><FaIcon name="fa-solid fa-circle-info" /> Los clientes atendidos cuentan clientes registrados con al menos una venta; las ventas de mostrador se reflejan en los tickets.</p>
      </section>
    </>
  );
}

function HelpView() {
  return (
    <>
      <PageHeading eyebrow="Guía de uso" title="Ayuda" description="Instrucciones para atender una venta y mantener ordenados los datos de Bodega Sofía." />
      <section className="help-guide-grid" aria-label="Instrucciones del sistema">
        <article className="panel help-guide-card help-guide-card-sale">
          <div className="help-guide-heading">
            <span className="help-guide-icon"><FaIcon name="fa-solid fa-cash-register" /></span>
            <div><span className="help-guide-kicker">CAJA · PUNTO DE VENTA</span><h2>Registrar una venta</h2><p>Completa estos pasos antes de cobrar.</p></div>
          </div>
          <ol className="help-step-list">
            <li><b>Busca los productos</b><p>Escribe el nombre o filtra por categoría y selecciona cada artículo para añadirlo al ticket. La búsqueda es manual; no se necesita un escáner. También puedes enfocar el buscador con <kbd>F2</kbd> o <kbd>/</kbd>.</p></li>
            <li><b>Revisa el ticket</b><p>Ajusta cantidades con los botones + y −, escribe la cantidad o quita un artículo con ×. “Vaciar” elimina toda la venta después de confirmar.</p></li>
            <li><b>Registra al cliente si corresponde</b><p>Los datos son opcionales. Si completas alguno, ingresa nombres y apellidos; el DNI debe tener 8 dígitos y el correo debe ser válido.</p></li>
            <li><b>Aplica el descuento y elige cómo paga</b><p>El descuento se ingresa en soles y no puede superar el subtotal. El IGV del 18 % está incluido en el total. Selecciona efectivo, pago digital o tarjeta / otro.</p></li>
            <li><b>Confirma el cobro</b><p>En efectivo, escribe cuánto recibiste o usa Exacto, S/ 10, S/ 20, S/ 50 o S/ 100; el sistema calcula el vuelto. Pulsa “Cobrar”, imprime el ticket si lo necesitas y elige “Aceptar” para continuar.</p></li>
          </ol>
          <p className="help-note"><FaIcon name="fa-solid fa-circle-info" /> El ticket generado es un comprobante interno de la venta, no un comprobante tributario.</p>
        </article>

        <article className="panel help-guide-card">
          <div className="help-guide-heading">
            <span className="help-guide-icon"><FaIcon name="fa-solid fa-boxes-stacked" /></span>
            <div><span className="help-guide-kicker">CATÁLOGO Y STOCK</span><h2>Productos e inventario</h2><p>Registra artículos y controla su disponibilidad.</p></div>
          </div>
          <ol className="help-step-list">
            <li><b>Agrega un producto</b><p>En “Productos e inventario”, pulsa “Nuevo producto”. Completa SKU, nombre, categoría, unidad, costo, precio y existencia inicial.</p></li>
            <li><b>Completa los datos de control</b><p>Define el stock mínimo para recibir alertas y, si aplica, el vencimiento del lote inicial. Puedes añadir una imagen mediante URL o subir un archivo.</p></li>
            <li><b>Busca y revisa el stock</b><p>Usa el buscador y los filtros para ubicar productos con stock bajo, agotados o vencidos. La tabla muestra 20 registros por página; navega con Anterior, los números y Siguiente.</p></li>
          </ol>
          <p className="help-note"><FaIcon name="fa-solid fa-triangle-exclamation" /> Registra costo, precio y existencias en la unidad de venta elegida para mantener coherentes el ticket y el inventario.</p>
        </article>

        <article className="panel help-guide-card">
          <div className="help-guide-heading">
            <span className="help-guide-icon"><FaIcon name="fa-solid fa-address-book" /></span>
            <div><span className="help-guide-kicker">DIRECTORIOS</span><h2>Clientes y proveedores</h2><p>Guarda los datos de contacto que necesitas consultar.</p></div>
          </div>
          <ol className="help-step-list">
            <li><b>Clientes</b><p>En “Clientes”, pulsa “Nuevo cliente”. Nombres y apellidos son obligatorios; DNI, teléfono, correo y dirección ayudan a identificarlo y contactarlo.</p></li>
            <li><b>Proveedores</b><p>En “Proveedores”, pulsa “Nuevo proveedor”. Registra la razón social y, si los tienes, RUC, contacto, teléfono, correo y dirección.</p></li>
            <li><b>Distingue marca y proveedor</b><p>Al registrar un producto, la marca identifica quién lo fabrica o comercializa; el proveedor es quien abastece la bodega.</p></li>
          </ol>
        </article>

        <article className="panel help-guide-card">
          <div className="help-guide-heading">
            <span className="help-guide-icon"><FaIcon name="fa-solid fa-chart-column" /></span>
            <div><span className="help-guide-kicker">CONSULTAS</span><h2>Historial y analíticas</h2><p>Revisa ventas registradas y el movimiento de productos.</p></div>
          </div>
          <ol className="help-step-list">
            <li><b>Encuentra una venta</b><p>En “Historial de venta”, busca por código de ticket, cliente o producto. Las operaciones aparecen de la más reciente a la más antigua; revisa fecha, hora, pago y total.</p></li>
            <li><b>Consulta el desempeño</b><p>En “Analíticas”, revisa los totales y compara los productos con mayor y menor rotación para orientar la reposición.</p></li>
          </ol>
          <p className="help-note"><FaIcon name="fa-solid fa-shield-halved" /> El acceso es compartido. Cierra sesión al terminar de usar la caja.</p>
        </article>
      </section>
    </>
  );
}

function Modal({
  title,
  eyebrow,
  onClose,
  children,
}: {
  title: string;
  eyebrow: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-topline">
          <span>Bodega Sofía · {eyebrow}</span>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Cerrar">
            <FaIcon name="fa-solid fa-xmark" className="text-lg" />
          </button>
        </div>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}

/* ==========================================================================
   THERMAL RECEIPT MODAL
   ========================================================================== */
function ReceiptModal({
  receipt,
  onClose,
  onNewSale,
}: {
  receipt: CompletedSaleReceipt;
  onClose: () => void;
  onNewSale: () => void;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="thermal-receipt-card" role="dialog" aria-modal="true">
        <div className="receipt-header">
          <h3>BODEGA SOFÍA</h3>
          <p>Detalle interno de venta · No es comprobante tributario</p>
        </div>

        <div className="receipt-meta">
          <div><b>Ticket:</b> {receipt.id}</div>
          <div><b>Fecha/Hora:</b> {receipt.dateLabel} · {receipt.timeLabel}</div>
          <div><b>Cliente:</b> {receipt.customerName}</div>
          <div><b>Medio de pago:</b> {paymentConfig[receipt.paymentMethod]?.label}</div>
        </div>

        <table className="receipt-items-table">
          <thead>
            <tr>
              <th>Cant.</th>
              <th>Descripción</th>
              <th className="align-right">P. Unit</th>
              <th className="align-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {receipt.items.map((it, idx) => (
              <tr key={idx}>
                <td>{it.quantity}</td>
                <td>{it.name}</td>
                <td className="align-right">{it.price.toFixed(2)}</td>
                <td className="align-right">{it.lineTotal.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="receipt-totals">
          <div className="receipt-summary-row"><span>Subtotal</span><span>{money.format(receipt.subtotal)}</span></div>
          {receipt.discountAmount > 0 && <div className="receipt-summary-row"><span>Descuento</span><span>− {money.format(receipt.discountAmount)}</span></div>}
          <div className="receipt-summary-row"><span>Base imponible</span><span>{money.format(receipt.taxableBase)}</span></div>
          <div className="receipt-summary-row"><span>IGV incluido (18%)</span><span>{money.format(receipt.igvAmount)}</span></div>
          <div className="receipt-grand-total">
            <span>TOTAL:</span>
            <span>{money.format(receipt.total)}</span>
          </div>
          {receipt.paymentMethod === "CASH" && (
            <>
              <div className="flex justify-between mt-2 pt-2 border-t border-dashed border-slate-300">
                <span>Efectivo recibido:</span>
                <span>{money.format(receipt.amountReceived)}</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-800">
                <span>VUELTO:</span>
                <span>{money.format(receipt.change)}</span>
              </div>
            </>
          )}
        </div>

        <div className="receipt-footer">
          <p>¡Gracias por su compra en Bodega Sofía!</p>
          <p>Ticket interno para consulta</p>
        </div>

        <div className="receipt-actions">
          <button
            type="button"
            className="button button-quiet flex-1"
            onClick={() => window.print()}
          >
            <FaIcon name="fa-solid fa-print" /> Imprimir
          </button>
          <button
            type="button"
            className="button button-accent flex-1"
            onClick={onNewSale}
          >
            <FaIcon name="fa-solid fa-check" /> Aceptar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   MAIN DASHBOARD COMPONENT
   ========================================================================== */
export default function Dashboard({ initialData }: { initialData: DashboardSnapshot }) {
  const [activeSection, setActiveSection] = useState<Section>("new-sale"); // Default to new-sale for POS speed!
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuCloseRef = useRef<HTMLButtonElement>(null);
  const [products, setProducts] = useState(initialData.products);
  const [productTotalCount, setProductTotalCount] = useState(initialData.productTotalCount);
  const [lowStockCount, setLowStockCount] = useState(initialData.lowStockProductCount);
  const [totalStockQuantity, setTotalStockQuantity] = useState(initialData.totalStockQuantity);
  const [criticalProducts, setCriticalProducts] = useState(initialData.criticalProducts);
  const [customers, setCustomers] = useState(initialData.customers);
  const [sales, setSales] = useState(initialData.recentSales);
  const [dailySales, setDailySales] = useState(initialData.dailySales);
  const [bestSellers, setBestSellers] = useState(initialData.bestSellers);
  const [slowestSellers] = useState(initialData.slowestSellers);
  const [suppliers, setSuppliers] = useState(initialData.suppliers);
  const [todayRevenue, setTodayRevenue] = useState(initialData.todayRevenue);
  const [todaySaleCount, setTodaySaleCount] = useState(initialData.todaySaleCount);
  const [totalCustomerCount, setTotalCustomerCount] = useState(initialData.totalCustomerCount);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState<CompletedSaleReceipt | null>(null);

  const [modal, setModal] = useState<"product" | "customer" | "supplier" | "adjustment" | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [productForm, setProductForm] = useState<ProductForm>(emptyProductForm);
  const [customerForm, setCustomerForm] = useState<CustomerForm>(emptyCustomerForm);
  const [supplierForm, setSupplierForm] = useState<SupplierForm>(emptySupplierForm);
  const [adjustmentForm, setAdjustmentForm] = useState({ delta: "", note: "", purchaseCost: "", expiresOn: "" });

  async function refreshInventoryStats() {
    if (initialData.demoMode) return;
    try {
      const response = await fetch("/api/products?page=1&pageSize=4&status=low&includeMeta=true", { cache: "no-store" });
      if (!response.ok) return;
      const result = await response.json();
      setProductTotalCount(Number(result.stats.activeCount));
      setLowStockCount(Number(result.stats.lowStockCount));
      setTotalStockQuantity(Number(result.stats.stockTotal));
      setCriticalProducts((result.products ?? []) as Product[]);
    } catch {
      // Keep the latest known summary if a background refresh fails.
    }
  }

  function openProductEditor(product: Product) {
    setEditingProduct(product);
    setProductForm({
      sku: product.sku, name: product.name, category: product.category, brand: product.brand ?? "", supplier: product.supplier ?? "",
      unit: product.unit, purchaseCost: String(product.purchaseCost), price: String(product.price), stock: String(product.stock),
      minimumStock: String(product.minimumStock), expiresOn: product.expiresOn ?? "", imageUrl: product.imageUrl ?? "",
    });
    setModal("product");
  }

  function openCustomerEditor(customer: Customer) {
    setEditingCustomer(customer);
    setCustomerForm({ firstName: customer.firstName, lastName: customer.lastName, phone: customer.phone ?? "", dni: customer.dni ?? "", email: customer.email ?? "", address: customer.address ?? "" });
    setModal("customer");
  }

  function openSupplierEditor(supplier: Supplier) {
    setEditingSupplier(supplier);
    setSupplierForm({ name: supplier.name, contactName: supplier.contactName ?? "", ruc: supplier.ruc ?? "", phone: supplier.phone ?? "", email: supplier.email ?? "", address: supplier.address ?? "" });
    setModal("supplier");
  }

  async function archiveRecord(kind: "products" | "customers" | "suppliers", item: Product | Customer | Supplier) {
    const name = kind === "products" ? (item as Product).name : item.name;
    const noun = kind === "products" ? "producto" : kind === "customers" ? "cliente" : "proveedor";
    if (!window.confirm(`¿Archivar ${noun} “${name}”? Se conservará en el historial y dejará de aparecer en las operaciones nuevas.`)) return;
    try {
      if (!initialData.demoMode) {
        if (!initialData.writesEnabled) throw new Error("El archivo de registros está desactivado en este entorno.");
        const response = await fetch(`/api/${kind}/${item.id}`, { method: "DELETE" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? `No se pudo archivar el ${noun}.`);
      }
      if (kind === "products") {
        setProducts((current) => current.filter((product) => product.id !== item.id));
        void refreshInventoryStats();
      }
      if (kind === "customers") {
        setCustomers((current) => current.filter((customer) => customer.id !== item.id));
        setTotalCustomerCount((current) => Math.max(0, current - 1));
      }
      if (kind === "suppliers") setSuppliers((current) => current.filter((supplier) => supplier.id !== item.id));
      setNotice({ kind: "success", message: `${noun[0].toUpperCase()}${noun.slice(1)} archivado. Se conservaron sus registros históricos.` });
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : `No se pudo archivar el ${noun}.` });
    }
  }

  const sectionTitle = sections.find((item) => item.id === activeSection)?.label ?? "Resumen";

  function navigate(section: Section) {
    setActiveSection(section);
    setSidebarOpen(false);
    setNotice(null);
  }

  useEffect(() => {
    if (!sidebarOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    menuCloseRef.current?.focus();
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [sidebarOpen]);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/");
  }

  async function completeSale(
    customer: SaleCustomer | null,
    discountAmount: number,
    paymentMethod: PaymentMethod,
    receivedAmount: number,
    onSuccess: () => void,
  ) {
    if (!cart.length || saving) return;

    const lines = cart.map((line) => ({ productId: line.productId, quantity: line.quantity }));
    const saleItems = cart.flatMap((line) => {
      const prod = products.find((p) => p.id === line.productId);
      if (!prod) return [];
      return [
        {
          name: prod.name,
          quantity: line.quantity,
          unit: prod.unit,
          price: saleUnitPrice(prod),
          lineTotal: Math.round(saleUnitPrice(prod) * line.quantity * 100) / 100,
        },
      ];
    });

    const subtotal = saleItems.reduce((sum, item) => sum + item.lineTotal, 0);
    let saleTotal = Number((subtotal - discountAmount).toFixed(2));
    let saleSubtotal = subtotal;
    let saleTaxableBase = Math.round((saleTotal / (1 + IGV_RATE) + Number.EPSILON) * 100) / 100;
    let saleIgvAmount = Number((saleTotal - saleTaxableBase).toFixed(2));
    const detail = saleItems.map((item) => `${item.quantity} × ${item.name}`).join(" · ");
    const customerName = customer ? `${customer.firstName} ${customer.lastName}`.trim() : "Venta de mostrador";
    let saleCustomerId: number | null = null;

    setSaving(true);
    try {
      let saleId = `BS-T${String(Date.now()).slice(-5)}`;

      if (!initialData.demoMode) {
        if (!initialData.writesEnabled) {
          throw new Error("El modo de escritura en base de datos está desactivado en este entorno.");
        }
        const response = await fetch("/api/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ customer, discountAmount, paymentMethod, items: lines }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo registrar la venta.");
        saleId = result.saleId;
        saleCustomerId = result.customerId ?? null;
        saleTotal = Number(result.total);
        saleSubtotal = Number(result.subtotal);
        saleTaxableBase = Number(result.taxableBase);
        saleIgvAmount = Number(result.igvAmount);
      }

      const now = new Date();
      const timeLabel = now.toLocaleTimeString("es-PE", { timeZone: LIMA_TIME_ZONE, hour: "2-digit", minute: "2-digit" });
      const dateLabel = now.toLocaleDateString("es-PE", { timeZone: LIMA_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });

      const newSale: Sale = {
        id: saleId,
        customerName,
        detail,
        total: saleTotal,
        discountAmount,
        igvAmount: saleIgvAmount,
        paymentMethod,
        timeLabel,
      };

      setSales((current) => [newSale, ...current].slice(0, 100));
      setProducts((current) =>
        current.map((product) => {
          const sold = lines.find((line) => line.productId === product.id)?.quantity ?? 0;
          return sold ? { ...product, stock: product.stock - sold } : product;
        })
      );
      void refreshInventoryStats();
      setTodayRevenue((current) => current + saleTotal);
      setTodaySaleCount((current) => current + 1);
      setDailySales((current) =>
        current.map((day) => (day.isToday ? { ...day, total: day.total + saleTotal } : day))
      );

      // Create Receipt Modal
      setCompletedReceipt({
        id: saleId,
        customerName,
        items: saleItems,
        subtotal: saleSubtotal,
        discountAmount,
        taxableBase: saleTaxableBase,
        igvAmount: saleIgvAmount,
        total: saleTotal,
        paymentMethod,
        amountReceived: receivedAmount,
        change: Math.max(0, receivedAmount - saleTotal),
        timeLabel,
        dateLabel,
      });
      if (customer) {
        const existing = saleCustomerId ? customers.find((item) => item.id === saleCustomerId) : undefined;
        const updatedCustomer: Customer = {
          id: saleCustomerId ?? Math.max(0, ...customers.map((item) => item.id)) + 1,
          name: customerName, ...customer, saleCount: (existing?.saleCount ?? 0) + 1,
          totalSpent: (existing?.totalSpent ?? 0) + saleTotal,
        };
        setCustomers((current) => existing
          ? current.map((item) => item.id === existing.id ? updatedCustomer : item)
          : [...current, updatedCustomer]);
        if (!existing) setTotalCustomerCount((current) => current + 1);
      }

      setNotice({
        kind: "success",
        message: `¡Venta ${saleId} cobrada con éxito por ${money.format(saleTotal)}!`,
      });
      setCart([]);
      onSuccess();
    } catch (error) {
      setNotice({
        kind: "error",
        message: error instanceof Error ? error.message : "Error al procesar la venta.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const firstName = customerForm.firstName.trim();
    const lastName = customerForm.lastName.trim();
    const name = `${firstName} ${lastName}`.trim();
    if (firstName.length < 2 || lastName.length < 2) return;
    const payload = {
      name,
      firstName,
      lastName,
      phone: customerForm.phone.trim() || null,
      dni: customerForm.dni.trim() || null,
      email: customerForm.email.trim() || null,
      address: customerForm.address.trim() || null,
    };
    try {
      let customer: Customer;
      if (editingCustomer) {
        if (initialData.demoMode) customer = { ...editingCustomer, ...payload };
        else {
          if (!initialData.writesEnabled) throw new Error("La edición de datos reales está apagada.");
          const response = await fetch(`/api/customers/${editingCustomer.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "No se pudo editar el cliente.");
          customer = { ...editingCustomer, ...result } as Customer;
        }
        setCustomers((current) => current.map((item) => item.id === customer.id ? customer : item));
      } else if (initialData.demoMode) {
        customer = {
          id: Math.max(0, ...customers.map((item) => item.id)) + 1,
          ...payload,
          saleCount: 0,
          totalSpent: 0,
        };
      } else {
        if (!initialData.writesEnabled) throw new Error("El registro de datos reales está apagado.");
        const response = await fetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo registrar el cliente.");
        customer = result as Customer;
      }
      if (!editingCustomer) {
        setCustomers((current) => [...current, customer]);
        setTotalCustomerCount((current) => current + 1);
      }
      setEditingCustomer(null);
      setCustomerForm(emptyCustomerForm);
      setModal(null);
      setNotice({ kind: "success", message: editingCustomer ? `Cliente ${name} actualizado.` : `Cliente ${name} agregado con éxito.` });
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "No se pudo guardar el cliente." });
    }
  }

  async function saveSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      name: supplierForm.name.trim(),
      contactName: supplierForm.contactName.trim() || null,
      ruc: supplierForm.ruc.trim() || null,
      phone: supplierForm.phone.trim() || null,
      email: supplierForm.email.trim() || null,
      address: supplierForm.address.trim() || null,
    };
    if (payload.name.length < 2) return;
    try {
      let supplier: Supplier;
      if (editingSupplier) {
        if (initialData.demoMode) supplier = { ...editingSupplier, ...payload };
        else {
          if (!initialData.writesEnabled) throw new Error("La edición de datos reales está apagada.");
          const response = await fetch(`/api/suppliers/${editingSupplier.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "No se pudo editar el proveedor.");
          supplier = { ...editingSupplier, ...result } as Supplier;
        }
        setSuppliers((current) => current.map((item) => item.id === supplier.id ? supplier : item));
      } else if (initialData.demoMode) {
        supplier = { id: Math.max(0, ...suppliers.map((item) => item.id)) + 1, ...payload, productCount: 0 };
      } else {
        if (!initialData.writesEnabled) throw new Error("El registro de datos reales está apagado.");
        const response = await fetch("/api/suppliers", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo registrar el proveedor.");
        supplier = result as Supplier;
      }
      if (!editingSupplier) setSuppliers((current) => [...current, supplier]);
      setEditingSupplier(null);
      setSupplierForm(emptySupplierForm);
      setModal(null);
      setNotice({ kind: "success", message: editingSupplier ? `Proveedor ${supplier.name} actualizado.` : `Proveedor ${supplier.name} agregado con éxito.` });
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "No se pudo guardar el proveedor." });
    }
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const productPayload = {
      sku: productForm.sku.trim().toUpperCase(),
      name: productForm.name.trim(),
      category: productForm.category.trim(),
      brand: productForm.brand.trim(),
      supplier: productForm.supplier.trim(),
      unit: productForm.unit.trim(),
      purchaseCost: Number(productForm.purchaseCost),
      price: Number(productForm.price),
      minimumStock: Number(productForm.minimumStock),
      imageUrl: productForm.imageUrl || null,
    };
    const stock = Number(productForm.stock);
    if (
      productPayload.sku.length < 3 ||
      productPayload.name.length < 2 ||
      !productPayload.category ||
      !productPayload.unit ||
      productPayload.purchaseCost < 0 ||
      productPayload.price <= 0 ||
      (!editingProduct && stock < 0) ||
      productPayload.minimumStock < 0
    )
      return;

    try {
      let product: Product;
      if (editingProduct) {
        if (initialData.demoMode) product = { ...editingProduct, ...productPayload, stock: editingProduct.stock, expiresOn: editingProduct.expiresOn, unitType: editingProduct.unitType };
        else {
          if (!initialData.writesEnabled) throw new Error("La edición de datos reales está apagada.");
          const response = await fetch(`/api/products/${editingProduct.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(productPayload) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "No se pudo editar el producto.");
          product = { ...editingProduct, ...result } as Product;
        }
        setProducts((current) => current.map((item) => item.id === product.id ? product : item));
      } else if (initialData.demoMode) {
        product = {
          id: Math.max(0, ...products.map((item) => item.id)) + 1,
          ...productPayload,
          brand: productPayload.brand || null,
          supplier: productPayload.supplier || null,
          expiresOn: productForm.expiresOn || null,
          imageUrl: productPayload.imageUrl,
          unitType: isWeightUnit(productPayload.unit) ? "WEIGHT" : "UNIT",
          stock,
        };
      } else {
        if (!initialData.writesEnabled) throw new Error("El registro de datos reales está apagado.");
        const response = await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...productPayload, stock, expiresOn: productForm.expiresOn || null }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo registrar el producto.");
        product = result as Product;
      }
      if (!editingProduct) setProducts((current) => [...current, product]);
      void refreshInventoryStats();
      setEditingProduct(null);
      setProductForm(emptyProductForm);
      setModal(null);
      setNotice({ kind: "success", message: editingProduct ? `Producto “${product.name}” actualizado.` : `Producto "${product.name}" agregado al catálogo.` });
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "No se pudo guardar el producto." });
    }
  }

  async function saveAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) return;
    const delta = Number(adjustmentForm.delta);
    const actualDelta = delta;
    const nextStock = Number((selectedProduct.stock + actualDelta).toFixed(3));
    if (!Number.isFinite(delta) || delta === 0 || nextStock < 0 || adjustmentForm.note.trim().length < 3) return;

    try {
      if (!initialData.demoMode) {
        if (!initialData.writesEnabled) throw new Error("Ajustes reales desactivados en este entorno.");
        const response = await fetch("/api/inventory", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: selectedProduct.id,
            delta,
            note: adjustmentForm.note.trim(),
            purchaseCost: adjustmentForm.purchaseCost || undefined,
            expiresOn: adjustmentForm.expiresOn || undefined,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo ajustar el inventario.");
      }
      setProducts((current) =>
        current.map((product) => (product.id === selectedProduct.id ? { ...product, stock: nextStock } : product))
      );
      void refreshInventoryStats();
      setModal(null);
      setSelectedProduct(null);
      setAdjustmentForm({ delta: "", note: "", purchaseCost: "", expiresOn: "" });
      setNotice({ kind: "success", message: `Stock de ${selectedProduct.name} actualizado a ${nextStock}.` });
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "Error al guardar el ajuste." });
    }
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          type="button"
          aria-label="Cerrar menú lateral"
          onClick={() => {
            setSidebarOpen(false);
            menuButtonRef.current?.focus();
          }}
        />
      )}

      <aside id="main-navigation" className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`} aria-label="Menú principal" aria-hidden={!sidebarOpen}>
        <div className="sidebar-header">
          <a className="sidebar-brand" href="#inicio" onClick={(event) => { event.preventDefault(); navigate("overview"); }}>
            <Image src="/logo-bodega-sofia.png" alt="" width={46} height={46} priority />
            <span><b>Bodega Sofía</b></span>
          </a>
          <button ref={menuCloseRef} className="sidebar-close" type="button" aria-label="Cerrar menú" onClick={() => { setSidebarOpen(false); menuButtonRef.current?.focus(); }}>
            <FaIcon name="fa-solid fa-xmark" />
          </button>
        </div>
        <nav className="side-nav" aria-label="Menú principal">
          {sections.map((section) => {
            const isActive = activeSection === section.id;
            return (
              <button
                type="button"
                key={section.id}
                className={`side-link ${isActive ? "side-link-active" : ""}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => navigate(section.id)}
              >
                <FaIcon name={section.icon} />
                <span>{section.label}</span>
                {section.id === "inventory" && lowStockCount > 0 && (
                  <b className="nav-badge">{lowStockCount}</b>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <button className="logout-button" type="button" onClick={signOut}>
            <FaIcon name="fa-solid fa-arrow-right-from-bracket" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="workspace">
        <header className="topbar">
          <button className="topbar-brand" type="button" onClick={() => navigate("overview")}>
            <Image src="/logo-bodega-sofia.png" alt="" width={42} height={42} priority />
            <span><b>Bodega Sofía</b><small>Terminal de ventas</small></span>
          </button>

          <div className="topbar-actions">
            <button
              ref={menuButtonRef}
              className="mobile-menu-button"
              type="button"
              aria-label={sidebarOpen ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={sidebarOpen}
              aria-controls="main-navigation"
              onClick={() => setSidebarOpen((open) => !open)}
            >
              <FaIcon name={sidebarOpen ? "fa-solid fa-xmark" : "fa-solid fa-bars"} />
            </button>
          </div>
        </header>

        <a className="skip-link" href="#main-content">Saltar al contenido</a>
        <main className="main-content" id="main-content" tabIndex={-1}>
          {initialData.demoMode && (
            <div className="demo-alert">
              <FaIcon name="fa-solid fa-circle-info" />
              <span>
                <b>Modo Demostración Activo.</b> Puedes registrar ventas, agregar productos y clientes para probar la interfaz; los datos no persisten al reiniciar el servidor.
              </span>
            </div>
          )}

          {!initialData.dataAvailable && (
            <div className="demo-alert alert-error">
              <FaIcon name="fa-solid fa-triangle-exclamation" />
              <span>
                <b>Base de datos no disponible.</b> Se están utilizando datos de demostración; las ventas no se guardarán.
              </span>
            </div>
          )}

          {notice && activeSection !== "new-sale" && (
            <div className={`global-notice notice-${notice.kind}`} role="status">
              <span>
                <FaIcon
                  name={notice.kind === "success" ? "fa-solid fa-circle-check" : "fa-solid fa-triangle-exclamation"}
                />
                {notice.message}
              </span>
              <button className="icon-button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
                <FaIcon name="fa-solid fa-xmark" />
              </button>
            </div>
          )}

          {activeSection === "overview" && (
            <DashboardView
              lowStockProductCount={lowStockCount}
              criticalProducts={criticalProducts}
              sales={sales}
              dailySales={dailySales}
              bestSellers={bestSellers}
              todayRevenue={todayRevenue}
              todaySaleCount={todaySaleCount}
              totalCustomerCount={totalCustomerCount}
              onNavigate={navigate}
            />
          )}

          {activeSection === "new-sale" && (
            <NewSaleView
              products={products}
              setProducts={setProducts}
              serverMode={!initialData.demoMode}
              cart={cart}
              setCart={setCart}
              onComplete={completeSale}
              saving={saving}
              notice={notice}
              onDismissNotice={() => setNotice(null)}
            />
          )}

          {activeSection === "sales" && <SalesView sales={sales} serverMode={!initialData.demoMode} onNavigate={navigate} />}

          {activeSection === "inventory" && (
            <InventoryView
              products={products}
              serverMode={!initialData.demoMode}
              initialStats={{ activeCount: productTotalCount, lowStockCount, stockTotal: totalStockQuantity }}
              onAddProduct={() => { setEditingProduct(null); setProductForm(emptyProductForm); setModal("product"); }}
              onEditProduct={openProductEditor}
              onArchiveProduct={(product) => void archiveRecord("products", product)}
              onAdjust={(prod) => {
                setSelectedProduct(prod);
                setAdjustmentForm({ delta: "", note: "", purchaseCost: "", expiresOn: "" });
                setModal("adjustment");
              }}
            />
          )}

          {activeSection === "customers" && (
            <CustomersView customers={customers} onAdd={() => { setEditingCustomer(null); setCustomerForm(emptyCustomerForm); setModal("customer"); }} onEdit={openCustomerEditor} onArchive={(customer) => void archiveRecord("customers", customer)} />
          )}

          {activeSection === "analytics" && (
            <AnalyticsView
              dailySales={dailySales}
              bestSellers={bestSellers}
              slowestSellers={slowestSellers}
              todayRevenue={todayRevenue}
              todaySaleCount={todaySaleCount}
            />
          )}

          {activeSection === "providers" && <ProvidersView suppliers={suppliers} onAdd={() => { setEditingSupplier(null); setSupplierForm(emptySupplierForm); setModal("supplier"); }} onEdit={openSupplierEditor} onArchive={(supplier) => void archiveRecord("suppliers", supplier)} />}
          {activeSection === "profile" && <ProfileView initialSummary={initialData.salesOverview} recentSales={sales} demoMode={initialData.demoMode} />}
          {activeSection === "help" && <HelpView />}

          <footer className="app-footer">
            <span>© 2026 Bodega Sofía</span>
          </footer>
        </main>
      </div>

      {/* Completed Sale Thermal Receipt Modal */}
      {completedReceipt && (
        <ReceiptModal
          receipt={completedReceipt}
          onClose={() => setCompletedReceipt(null)}
          onNewSale={() => {
            setCompletedReceipt(null);
            navigate("new-sale");
          }}
        />
      )}

      {/* Product create/edit modal */}
      {modal === "product" && (
        <Modal title={editingProduct ? "Editar producto" : "Registrar nuevo producto"} eyebrow="INVENTARIO" onClose={() => { setModal(null); setEditingProduct(null); }}>
          <form className="modal-form" onSubmit={saveProduct}>
            <div className="form-grid">
              <label>
                SKU / código interno
                <input required minLength={3} maxLength={40} value={productForm.sku} onChange={(e) => setProductForm({ ...productForm, sku: e.target.value.toUpperCase() })} placeholder="Ej. LEC-GLORIA-400" />
              </label>
              <label>
                Categoría
                <select value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}>
                  {STORE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </label>
            </div>
            <label>
              Nombre del producto
              <input
                required
                minLength={2}
                maxLength={120}
                value={productForm.name}
                onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                placeholder="Ej. Leche Gloria Azul Tarro 400 g"
              />
            </label>
            <div className="form-grid">
              <label>
                Marca
                <input list="product-brands" value={productForm.brand} onChange={(e) => setProductForm({ ...productForm, brand: e.target.value })} placeholder="Ej. Gloria" />
                <datalist id="product-brands">{[...new Set(products.map((product) => product.brand).filter(Boolean))].map((brand) => <option key={brand} value={brand ?? ""} />)}</datalist>
              </label>
              <label>
                Proveedor
                <input list="product-suppliers" value={productForm.supplier} onChange={(e) => setProductForm({ ...productForm, supplier: e.target.value })} placeholder="Proveedor (opcional)" />
                <datalist id="product-suppliers">{[...new Set([...suppliers.map((supplier) => supplier.name), ...products.map((product) => product.supplier ?? "")].filter(Boolean))].map((supplier) => <option key={supplier} value={supplier} />)}</datalist>
              </label>
              <label>
                Unidad
                <select required disabled={Boolean(editingProduct)} value={productForm.unit} onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}>
                  {PRODUCT_UNITS.map((unit) => <option value={unit} key={unit}>{unit}</option>)}
                </select>
              </label>
              <label>
                Costo de compra por unidad de venta (S/)
                <input required type="number" min="0" step="0.01" value={productForm.purchaseCost} onChange={(e) => setProductForm({ ...productForm, purchaseCost: e.target.value })} placeholder="0.00" />
              </label>
              <label>
                Precio de venta (S/)
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={productForm.price}
                  onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                  placeholder="0.00"
                />
              </label>
              {!editingProduct && <label>
                Existencia inicial
                <input
                  type="number"
                  min="0"
                  step={quantityStep(productForm.unit)}
                  value={productForm.stock}
                  onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })}
                />
                <small className="field-hint">Se registra directamente en {productForm.unit}.</small>
              </label>}
              <label>
                Stock mínimo de alerta (unidades de venta)
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={productForm.minimumStock}
                  onChange={(e) => setProductForm({ ...productForm, minimumStock: e.target.value })}
                />
              </label>
              {!editingProduct && <label>
                Vencimiento del lote inicial (opcional)
                <input type="date" value={productForm.expiresOn} onChange={(e) => setProductForm({ ...productForm, expiresOn: e.target.value })} />
              </label>}
              <label>
                Imagen por URL (opcional)
                <input type="url" value={productForm.imageUrl.startsWith("data:") ? "" : productForm.imageUrl} onChange={(e) => setProductForm({ ...productForm, imageUrl: e.target.value })} placeholder="https://…" />
              </label>
              <label>
                O subir una imagen (máx. 1 MB)
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1_000_000) { setNotice({ kind: "error", message: "La imagen debe pesar como máximo 1 MB." }); e.currentTarget.value = ""; return; }
                  const reader = new FileReader();
                  reader.onload = () => setProductForm((current) => ({ ...current, imageUrl: typeof reader.result === "string" ? reader.result : "" }));
                  reader.readAsDataURL(file);
                }} />
              </label>
            </div>
            <div className="modal-actions">
              <button className="button button-quiet" type="button" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button className="button button-primary" type="submit">
                <FaIcon name="fa-solid fa-floppy-disk" /> {editingProduct ? "Guardar cambios" : "Guardar producto"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Customer create/edit modal */}
      {modal === "customer" && (
        <Modal title={editingCustomer ? "Editar cliente" : "Registrar nuevo cliente"} eyebrow="CLIENTES" onClose={() => { setModal(null); setEditingCustomer(null); }}>
          <form className="modal-form" onSubmit={saveCustomer}>
            <div className="customer-form-grid">
              <label>Nombres<input required minLength={2} maxLength={60} autoComplete="given-name" value={customerForm.firstName} onChange={(e) => setCustomerForm({ ...customerForm, firstName: e.target.value })} placeholder="Nombres" /></label>
              <label>Apellidos<input required minLength={2} maxLength={60} autoComplete="family-name" value={customerForm.lastName} onChange={(e) => setCustomerForm({ ...customerForm, lastName: e.target.value })} placeholder="Apellidos" /></label>
              <label>Teléfono<input type="tel" autoComplete="tel" maxLength={20} value={customerForm.phone} onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })} placeholder="999 000 111" /></label>
              <label>DNI<input inputMode="numeric" maxLength={8} value={customerForm.dni} onChange={(e) => setCustomerForm({ ...customerForm, dni: e.target.value.replace(/\D/g, "").slice(0, 8) })} placeholder="8 dígitos" /></label>
              <label>Correo electrónico<input type="email" autoComplete="email" maxLength={120} value={customerForm.email} onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })} placeholder="cliente@correo.com" /></label>
              <label>Dirección<input autoComplete="street-address" maxLength={240} value={customerForm.address} onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })} placeholder="Dirección" /></label>
            </div>
            <div className="modal-actions">
              <button className="button button-quiet" type="button" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button className="button button-primary" type="submit">
                <FaIcon name="fa-solid fa-user-plus" /> {editingCustomer ? "Guardar cambios" : "Guardar cliente"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === "supplier" && (
        <Modal title={editingSupplier ? "Editar proveedor" : "Registrar nuevo proveedor"} eyebrow="ABASTECIMIENTO" onClose={() => { setModal(null); setEditingSupplier(null); }}>
          <form className="modal-form" onSubmit={saveSupplier}>
            <div className="customer-form-grid">
              <label>Razón social<input required minLength={2} maxLength={120} autoComplete="organization" value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} placeholder="Nombre del proveedor" /></label>
              <label>RUC<input inputMode="numeric" maxLength={11} value={supplierForm.ruc} onChange={(event) => setSupplierForm({ ...supplierForm, ruc: event.target.value.replace(/\D/g, "").slice(0, 11) })} placeholder="11 dígitos" /></label>
              <label>Nombre de contacto<input maxLength={120} autoComplete="name" value={supplierForm.contactName} onChange={(event) => setSupplierForm({ ...supplierForm, contactName: event.target.value })} placeholder="Persona de contacto" /></label>
              <label>Teléfono<input type="tel" autoComplete="tel" maxLength={30} value={supplierForm.phone} onChange={(event) => setSupplierForm({ ...supplierForm, phone: event.target.value })} placeholder="999 000 111" /></label>
              <label>Correo electrónico<input type="email" autoComplete="email" maxLength={160} value={supplierForm.email} onChange={(event) => setSupplierForm({ ...supplierForm, email: event.target.value })} placeholder="proveedor@correo.com" /></label>
              <label>Dirección<input autoComplete="street-address" maxLength={240} value={supplierForm.address} onChange={(event) => setSupplierForm({ ...supplierForm, address: event.target.value })} placeholder="Dirección fiscal o comercial" /></label>
            </div>
            <div className="modal-actions">
              <button className="button button-quiet" type="button" onClick={() => setModal(null)}>Cancelar</button>
              <button className="button button-primary" type="submit"><FaIcon name="fa-solid fa-truck" /> {editingSupplier ? "Guardar cambios" : "Guardar proveedor"}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Adjustment Modal */}
      {modal === "adjustment" && selectedProduct && (
        <Modal title="Ajuste manual de existencias" eyebrow="INVENTARIO" onClose={() => setModal(null)}>
          <form className="modal-form" onSubmit={saveAdjustment}>
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 flex items-center gap-3">
              <span className="product-mini-icon">
                <FaIcon name="fa-solid fa-box" />
              </span>
              <div>
                <b className="text-slate-900">{selectedProduct.name}</b>
                <div className="text-xs text-slate-500">
                  Stock actual: {selectedProduct.stock} {selectedProduct.unit}
                </div>
              </div>
            </div>
            <label>
              Cantidad a ingresar (+) o retirar (−), en {selectedProduct.unit}
              <input
                required
                type="number"
                step={quantityStep(selectedProduct.unit)}
                value={adjustmentForm.delta}
                onChange={(e) => setAdjustmentForm({ ...adjustmentForm, delta: e.target.value })}
                placeholder={`Ej. 2 o -1 ${selectedProduct.unit}`}
              />
            </label>
            <div className="form-grid">
              <label>
                Costo de compra por unidad (S/) (opcional)
                <input type="number" min="0" step="0.01" value={adjustmentForm.purchaseCost} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, purchaseCost: e.target.value })} placeholder={selectedProduct.purchaseCost.toFixed(2)} />
              </label>
              <label>
                Vencimiento del lote (opcional)
                <input type="date" value={adjustmentForm.expiresOn} onChange={(e) => setAdjustmentForm({ ...adjustmentForm, expiresOn: e.target.value })} />
              </label>
            </div>
            <label>
              Motivo del ajuste
              <input
                required
                minLength={3}
                maxLength={180}
                value={adjustmentForm.note}
                onChange={(e) => setAdjustmentForm({ ...adjustmentForm, note: e.target.value })}
                placeholder="Ej. Reposición de mercadería de proveedor"
              />
            </label>
            <div className="modal-actions">
              <button className="button button-quiet" type="button" onClick={() => setModal(null)}>
                Cancelar
              </button>
              <button className="button button-primary" type="submit">
                <FaIcon name="fa-solid fa-check" /> Aplicar ajuste
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
