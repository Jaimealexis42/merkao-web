/**
 * Comisiones por categoría en Merkao.
 * Los primeros 12 meses son siempre 0 %.
 */

import { calcularPrecios } from './precios.ts'

export const MESES_GRATIS = 12

/** Tasa de comisión por categoria_id (0–1). */
export const COMISIONES: Record<number, number> = {
  1: 0.05, // Ropa y Moda
  2: 0.07, // Electrónicos
  3: 0.03, // Alimentos
  4: 0.03, // Artesanías
  5: 0.05, // Hogar
  6: 0.07, // Autos y Motos
  7: 0.03, // Agrícola
  8: 0.05, // Otros
}

/** Porcentaje entero por categoria_id. Devuelve 5 si el id no está registrado. */
export function getPct(categoriaId: number): number {
  return Math.round((COMISIONES[categoriaId] ?? 0.05) * 100)
}

/**
 * Meses de calendario completos entre `desde` y `hasta` (UTC).
 * Un mes se cumple el mismo día y hora del mes siguiente. Si ese día no existe
 * (31 ene → febrero; 29 feb → año no bisiesto), se cumple al empezar el mes
 * posterior (1 de marzo). Nunca devuelve negativos.
 */
export function mesesCalendario(desde: Date, hasta: Date): number {
  if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) return 0
  let meses = (hasta.getUTCFullYear() - desde.getUTCFullYear()) * 12
            + (hasta.getUTCMonth() - desde.getUTCMonth())
  // Aniversario del mes `meses`: Date.UTC desborda al mes siguiente si el día no existe.
  const aniversario = Date.UTC(
    desde.getUTCFullYear(), desde.getUTCMonth() + meses, desde.getUTCDate(),
    desde.getUTCHours(), desde.getUTCMinutes(), desde.getUTCSeconds(), desde.getUTCMilliseconds(),
  )
  if (hasta.getTime() < aniversario) meses -= 1
  return Math.max(0, meses)
}

/**
 * Comisión efectiva según meses de calendario desde que el vendedor creó su tienda.
 * Devuelve 0 durante los primeros MESES_GRATIS meses.
 */
export function comisionEfectiva(categoriaId: number, mesesActivo: number): number {
  if (mesesActivo < MESES_GRATIS) return 0
  return COMISIONES[categoriaId] ?? 0.05
}

/**
 * Reparto de un cobro. La tarifa de servicio que paga el comprador es de Merkao;
 * la comisión del vendedor se calcula solo sobre el precio del producto con IGV
 * (ni la tarifa, ni el envío, ni el arancel).
 */
export function repartirPago({ montoTotal, subtotalProducto, tarifaServicio, tasa }: {
  montoTotal: number
  subtotalProducto: number
  tarifaServicio: number
  tasa: number
}): { montoMerkao: number; montoVendedor: number } {
  const comision      = +(subtotalProducto * tasa).toFixed(2)
  const montoMerkao   = +(tarifaServicio + comision).toFixed(2)
  const montoVendedor = +(montoTotal - montoMerkao).toFixed(2)
  return { montoMerkao, montoVendedor }
}

/** Resumen legible: "3 %" o "Gratis (primeros 12 meses)". */
export function labelComision(pct: number, esGratis = false): string {
  if (esGratis) return `0 % (primeros ${MESES_GRATIS} meses gratis)`
  return `${pct} %`
}

/** Tabla pública de comisiones para mostrar en UI. */
export const TABLA_COMISIONES: { nombre: string; pct: number; icono: string }[] = [
  { nombre: 'Alimentos',      pct: 3, icono: '🥗' },
  { nombre: 'Artesanías',     pct: 3, icono: '🎨' },
  { nombre: 'Agrícola',       pct: 3, icono: '🌾' },
  { nombre: 'Ropa y Moda',    pct: 5, icono: '👗' },
  { nombre: 'Hogar',          pct: 5, icono: '🛋️' },
  { nombre: 'Otros',          pct: 5, icono: '📦' },
  { nombre: 'Electrónicos',   pct: 7, icono: '📱' },
  { nombre: 'Autos y Motos',  pct: 7, icono: '🚗' },
]

/**
 * Lo que recibe el vendedor por una unidad vendida en Perú, sin contar el envío
 * (que va completo al vendedor). Usa el mismo reparto que /api/culqi-charge.
 * La tasa es la comisión vigente (0 durante los 12 meses gratis).
 */
export function recibeVendedor(precioBase: number, tasa: number): number {
  const p = calcularPrecios(precioBase)
  return repartirPago({ montoTotal: p.total, subtotalProducto: p.subtotal, tarifaServicio: p.tarifaServicio, tasa }).montoVendedor
}
