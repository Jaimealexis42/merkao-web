// Ejecutar: node --test lib/precio-final.test.mjs
// Fase 1 del IGV: un solo "precio final" en toda la web, sin cambiar montos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { precioFinal, calcularPrecios } from './precios.ts'
import { recibeVendedor } from './comisiones.ts'

// Alfombra de S/ 67: 79.06 con IGV + 2.37 de tarifa = 81.43
test('precio final = lo que muestran las tarjetas (precio + IGV + tarifa 3%)', () => {
  assert.equal(precioFinal(67), 81.43)
  assert.equal(precioFinal(67), calcularPrecios(67).total)
})

test('precio final desde otro país incluye el arancel, igual que las tarjetas', () => {
  assert.equal(precioFinal(67, 'CL'), calcularPrecios(67, 'CL').total)
  assert.ok(precioFinal(67, 'CL') > precioFinal(67))
})

test('ordenar por precio final da el mismo orden que por precio base', () => {
  const bases = [67, 12.5, 199, 12.49, 0.99, 1500]
  const porBase = [...bases].sort((a, b) => a - b)
  const porFinal = [...bases].sort((a, b) => precioFinal(a) - precioFinal(b))
  assert.deepEqual(porFinal, porBase)
})

test('vendedor en sus 12 meses gratis recibe el precio con IGV', () => {
  assert.equal(recibeVendedor(67, 0), 79.06)
})

test('vendedor con comisión recibe el precio con IGV menos la comisión', () => {
  // 7% de 79.06 = 5.53
  assert.equal(recibeVendedor(67, 0.07), 73.53)
})
