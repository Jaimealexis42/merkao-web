import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coincideBusqueda } from './busqueda.ts'

test('ignora tildes en el nombre y en lo que se escribe', () => {
  assert.ok(coincideBusqueda('Panetón artesanal', 'paneton'))
  assert.ok(coincideBusqueda('PANETON & PANETON', 'panetón'))
  assert.ok(coincideBusqueda('Colágeno Renova', 'colageno'))
})

test('ignora mayúsculas y espacios sobrantes', () => {
  assert.ok(coincideBusqueda('  Billetera Tommy Blanca', '  TOMMY blanca '))
})

test('una búsqueda vacía muestra todo', () => {
  assert.ok(coincideBusqueda('Alfombra de yute', ''))
  assert.ok(coincideBusqueda('Alfombra de yute', '   '))
})

test('no inventa coincidencias', () => {
  assert.equal(coincideBusqueda('Panetón artesanal', 'alfombra'), false)
})
