import test from 'node:test';
import assert from 'node:assert/strict';
import { createShopUseCases } from '../src/application/shop-use-cases.js';
const product = { id: 'p1', nombre: 'Playera', variantes: [{ nombre: 'M', precioCentavos: 1000, disponible: true }] };
function setup({ create = async (d) => ({ id: d.pedidoId, ...d }), existing = null } = {}) { const reserved = []; const released = []; const repository = { product: async () => product, order: async () => existing, reserve: async (x) => { reserved.push(x); return true; }, release: async (x) => released.push(x), createOrder: create }; return { cases: createShopUseCases({ repository }), reserved, released }; }
const input = { id: 'o1', items: [{ productoId: 'p1', variante: 'M', cantidad: 1 }] };
test('solo ESTUDIANTE puede crear pedidos', async () => { const { cases } = setup(); await cases.createOrder({ id: 's1', rol: 'ESTUDIANTE' }, input); for (const rol of ['ADMIN', 'ENTRENADOR', 'COORDINADOR', 'BECARIO']) await assert.rejects(cases.createOrder({ id: 'x', rol }, input), /Solo estudiantes/); });
test('pedido duplicado no reserva inventario', async () => { const { cases, reserved } = setup({ existing: { id: 'o1' } }); await assert.rejects(cases.createOrder({ id: 's1', rol: 'ESTUDIANTE' }, input), /ya existe/); assert.equal(reserved.length, 0); });
test('fallo de persistencia compensa la reserva', async () => { const { cases, reserved, released } = setup({ create: async () => { throw new Error('persistencia'); } }); await assert.rejects(cases.createOrder({ id: 's1', rol: 'ESTUDIANTE' }, input), /persistencia/); assert.equal(reserved.length, 1); assert.equal(released.length, 1); });
test('guardar producto crea o actualiza usando el ID exigido por GraphQL', async () => {
  let existing = null;
  const repository = { updateProduct: async (id, data) => existing ? (existing = { id, ...data }) : null, createProduct: async (data) => (existing = { id: data.productoId, ...data }) };
  const cases = createShopUseCases({ repository });
  const productInput = { id: 'p1', nombre: 'Playera', categoria: 'Ropa', variantes: [{ nombre: 'M', precioCentavos: 1000, inventario: 3 }] };
  const created = await cases.saveProduct({ id: 'admin', rol: 'ADMIN' }, productInput);
  assert.equal(created.id, 'p1'); assert.equal(created.variantes[0].inventario, 3);
  const updated = await cases.saveProduct({ id: 'admin', rol: 'ADMIN' }, { ...productInput, nombre: 'Playera nueva' });
  assert.equal(updated.nombre, 'Playera nueva');
  await assert.rejects(cases.saveProduct({ rol: 'ESTUDIANTE' }, productInput));
});
