// CCI (Código de Cuenta Interbancario): Merkao paga al vendedor solo por
// transferencia a una cuenta a su nombre con CCI (Términos §7). La base exige
// el mismo formato (constraint perfiles_cci_20_digitos).

/** Deja solo dígitos: la app del banco suele mostrar el CCI con espacios o guiones. */
export function normalizarCci(valor: string): string {
  return valor.replace(/[\s-]/g, '')
}

/** Mensaje para el vendedor, o null si el CCI (ya normalizado) es válido. */
export function errorCci(cci: string): string | null {
  if (cci === '') return 'Ingresa tu CCI: Merkao te paga solo por transferencia.'
  if (!/^[0-9]{20}$/.test(cci)) return 'El CCI debe tener exactamente 20 dígitos.'
  return null
}
