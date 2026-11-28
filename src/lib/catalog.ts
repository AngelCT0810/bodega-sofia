export const STORE_CATEGORIES = [
  "Abarrotes",
  "Bebidas",
  "Desayuno",
  "Golosinas",
  "Lácteos",
  "Limpieza",
  "Panadería",
  "Cuidado personal",
] as const;

export const PRODUCT_UNITS = ["und", "gr", "kg", "ml", "lt", "gl", "mt", "cm", "par", "docena", "paq", "caja"] as const;

export function isStoreUnit(value: string): boolean {
  return PRODUCT_UNITS.includes(value as (typeof PRODUCT_UNITS)[number]);
}

export function isWeightUnit(value: string): boolean {
  return ["gr", "kg", "ml", "lt", "gl", "mt", "cm"].includes(value);
}

export function quantityStep(unit: string): number {
  if (["kg", "lt", "gl", "mt"].includes(unit)) return 0.001;
  if (unit === "cm") return 1;
  return 1;
}

export function cartIncrement(unit: string): number {
  if (["kg", "lt", "gl", "mt"].includes(unit)) return 0.25;
  if (["gr", "ml"].includes(unit)) return 100;
  return 1;
}

export function isStoreCategory(value: string): boolean {
  return STORE_CATEGORIES.includes(value as (typeof STORE_CATEGORIES)[number]);
}
