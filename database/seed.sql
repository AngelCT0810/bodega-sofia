USE bodega_sofia;

-- La aplicación trabaja con la sede id=1; cargar solo como inicialización.
INSERT INTO branch (id, name, area, is_active) VALUES
  (1, 'Bodega Sofía', 'Lima, Perú', TRUE)
ON DUPLICATE KEY UPDATE id = id;

INSERT INTO category (name) VALUES
  ('Abarrotes'), ('Lácteos'), ('Desayuno'), ('Bebidas'),
  ('Golosinas'), ('Limpieza'), ('Panadería'), ('Cuidado personal')
ON DUPLICATE KEY UPDATE id = id;

-- Este archivo inicializa únicamente la sede y las categorías; no altera productos,
-- inventario, clientes ni ventas existentes.
