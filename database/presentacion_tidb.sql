-- Consultas de presentación para Bodega Sofía (TiDB Cloud)
-- Solo lectura: ejecutar un bloque a la vez desde SQL Editor.
USE bodega_sofia;
SET SESSION time_zone = '+00:00';

-- 1. Volumen actual: comprueba que las ventas y clientes están en las tablas operativas.
SELECT
  (SELECT COUNT(*) FROM product) AS productos,
  (SELECT COUNT(*) FROM product WHERE is_active = 1) AS productos_activos,
  (SELECT COUNT(*) FROM customer) AS clientes,
  (SELECT COUNT(*) FROM customer WHERE is_active = 1) AS clientes_activos,
  (SELECT COUNT(*) FROM sale) AS tickets,
  (SELECT COUNT(*) FROM sale WHERE status = 'COMPLETED') AS tickets_completados,
  (SELECT COUNT(*) FROM sale_item) AS lineas_de_venta,
  (SELECT COUNT(*) FROM inventory_movement) AS movimientos_inventario;

-- 2. Integridad referencial y consistencia entre existencias y lotes.
SELECT
  (SELECT COUNT(*) FROM sale s LEFT JOIN customer c ON c.id = s.customer_id
   WHERE s.customer_id IS NOT NULL AND c.id IS NULL) AS ventas_con_cliente_inexistente,
  (SELECT COUNT(*) FROM sale_item si LEFT JOIN sale s ON s.id = si.sale_id
   WHERE s.id IS NULL) AS detalles_sin_ticket,
  (SELECT COUNT(*) FROM sale_item si LEFT JOIN product p ON p.id = si.product_id
   WHERE p.id IS NULL) AS detalles_sin_producto,
  (SELECT COUNT(*) FROM (
     SELECT i.branch_id, i.product_id
     FROM inventory i
     LEFT JOIN inventory_lot l ON l.branch_id = i.branch_id AND l.product_id = i.product_id
     GROUP BY i.branch_id, i.product_id, i.stock
     HAVING ABS(i.stock - COALESCE(SUM(l.remaining_quantity), 0)) >= 0.001
   ) diferencias) AS productos_con_stock_no_reconciliado;

-- 3. Ventas por mes en los últimos doce meses, usando la hora local de Lima.
SELECT DATE_FORMAT(s.created_at - INTERVAL 5 HOUR, '%Y-%m') AS mes_lima,
       COUNT(*) AS tickets,
       ROUND(SUM(s.subtotal), 2) AS subtotal,
       ROUND(SUM(s.discount_amount), 2) AS descuentos,
       ROUND(SUM(s.igv_amount), 2) AS igv,
       ROUND(SUM(s.total), 2) AS ingresos
FROM sale s
WHERE s.status = 'COMPLETED'
  AND s.created_at >= UTC_TIMESTAMP() - INTERVAL 12 MONTH
GROUP BY DATE_FORMAT(s.created_at - INTERVAL 5 HOUR, '%Y-%m')
ORDER BY mes_lima;

-- 4. Top tres productos por unidades vendidas dentro de cada categoría.
WITH ventas_producto AS (
  SELECT c.name AS categoria, p.id AS product_id, p.name AS producto,
         p.brand AS marca, SUM(si.quantity) AS unidades,
         ROUND(SUM(si.line_total), 2) AS ingresos
  FROM sale s
  JOIN sale_item si ON si.sale_id = s.id
  JOIN product p ON p.id = si.product_id
  JOIN category c ON c.id = p.category_id
  WHERE s.status = 'COMPLETED'
    AND s.created_at >= UTC_TIMESTAMP() - INTERVAL 365 DAY
  GROUP BY c.name, p.id, p.name, p.brand
), ranking AS (
  SELECT ventas_producto.*,
         ROW_NUMBER() OVER (
           PARTITION BY categoria
           ORDER BY unidades DESC, ingresos DESC, product_id
         ) AS puesto
  FROM ventas_producto
)
SELECT categoria, puesto, producto, marca, unidades, ingresos
FROM ranking
WHERE puesto <= 3
ORDER BY categoria, puesto, producto;

-- 5. Clientes con mayor frecuencia y gasto acumulado.
SELECT c.id, c.name AS cliente,
       COUNT(s.id) AS tickets,
       ROUND(COALESCE(SUM(s.total), 0), 2) AS gasto_acumulado,
       MAX(s.created_at) - INTERVAL 5 HOUR AS ultima_compra_lima
FROM customer c
LEFT JOIN sale s ON s.customer_id = c.id AND s.status = 'COMPLETED'
WHERE c.is_active = 1
GROUP BY c.id, c.name
ORDER BY gasto_acumulado DESC, tickets DESC
LIMIT 10;

-- 6. Medios de pago: cantidad de tickets e ingresos.
SELECT payment_method AS medio_de_pago,
       COUNT(*) AS tickets,
       ROUND(SUM(total), 2) AS ingresos,
       ROUND(100 * SUM(total) / NULLIF((SELECT SUM(total) FROM sale WHERE status = 'COMPLETED'), 0), 2) AS porcentaje_ingresos
FROM sale
WHERE status = 'COMPLETED'
GROUP BY payment_method
ORDER BY ingresos DESC;

-- 7. Calidad del vínculo venta-cliente durante el período histórico.
SELECT COUNT(*) AS tickets_historicos,
       SUM(customer_id IS NOT NULL) AS tickets_con_cliente,
       SUM(customer_id IS NULL) AS ventas_de_mostrador,
       ROUND(100 * SUM(customer_id IS NOT NULL) / NULLIF(COUNT(*), 0), 2) AS porcentaje_identificado
FROM sale
WHERE status = 'COMPLETED'
  AND DATE(created_at - INTERVAL 5 HOUR) < DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR);

-- 8. Optimización: revisar índice y plan de una agregación semanal por sucursal.
SHOW INDEX FROM sale;
EXPLAIN ANALYZE
SELECT DATE(s.created_at - INTERVAL 5 HOUR) AS dia_lima,
       COUNT(*) AS tickets,
       ROUND(SUM(s.total), 2) AS ingresos
FROM sale s
WHERE s.branch_id = 1
  AND s.status = 'COMPLETED'
  AND s.created_at >= (DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR) - INTERVAL 6 DAY) + INTERVAL 5 HOUR
  AND s.created_at < UTC_TIMESTAMP()
GROUP BY DATE(s.created_at - INTERVAL 5 HOUR)
ORDER BY dia_lima;
-- En el plan, observar el acceso al índice idx_sale_branch_created, filas reales y tiempo.
-- EXPLAIN ANALYZE ejecuta la consulta que recibe: usarlo aquí solo con este SELECT.
