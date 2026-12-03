// Cantidad del checkout: llega en /checkout?id=...&cantidad=N desde "Comprar ahora".

/** Máximo que acepta /api/culqi-charge. */
export const CANTIDAD_MAX = 1000

/** Lee ?cantidad=N. Solo enteros positivos; cualquier otro valor vuelve a 1. */
export function cantidadDesdeUrl(valor: string | null): number {
  const limpio = (valor ?? '').trim()
  if (!/^\d+$/.test(limpio)) return 1
  const n = Number(limpio)
  if (n < 1) return 1
  return Math.min(n, CANTIDAD_MAX)
}

/** No deja pedir más que el stock. Con stock 0 devuelve 1: este helper no bloquea la compra. */
export function ajustarAlStock(cantidad: number, stock: number): number {
  if (stock < 1) return 1
  return Math.min(cantidad, stock)
}
