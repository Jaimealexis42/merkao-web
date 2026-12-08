// Temporadas del año en hora de Lima (UTC-5, sin horario de verano).
// Se calcula desde Date.now(), así el servidor (UTC) y el navegador dan lo mismo.

const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000
const MS_POR_DIA = 24 * 60 * 60 * 1000

function fechaLima(ahora: number) {
  const d = new Date(ahora - LIMA_OFFSET_MS)
  return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() }
}

/** Navidad en Merkao: del 1 al 25 de diciembre (hora de Lima). */
export function esNavidadLima(ahora: number = Date.now()): boolean {
  const { mes, dia } = fechaLima(ahora)
  return mes === 12 && dia <= 25
}

/** Días que faltan para Nochebuena (24 de diciembre, hora de Lima): 0 el 24 y -1 el 25. */
export function diasParaNochebuena(ahora: number = Date.now()): number {
  const { anio, mes, dia } = fechaLima(ahora)
  return Math.round((Date.UTC(anio, 11, 24) - Date.UTC(anio, mes - 1, dia)) / MS_POR_DIA)
}
