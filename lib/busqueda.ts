/** Texto comparable: sin tildes, en minúsculas y sin espacios en los extremos. */
function normalizar(texto: string): string {
  // NFD separa cada letra de su tilde; \p{Diacritic} quita la tilde suelta.
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/** ¿El nombre contiene lo buscado? Ignora tildes y mayúsculas; sin búsqueda, todo coincide. */
export function coincideBusqueda(nombre: string, consulta: string): boolean {
  return normalizar(nombre).includes(normalizar(consulta))
}
