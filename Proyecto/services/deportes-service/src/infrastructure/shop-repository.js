import { ProductoModel, PedidoModel } from './mongoose-models.js';
const dto = (d) => d ? ({ ...d.toObject(), id: d.productoId || d.pedidoId }) : null;
export function createShopRepository() { return {
  async products(active = false) { return (await ProductoModel.find(active ? { activo: true } : {}).sort({ nombre: 1 })).map(dto); },
  async product(id) { return dto(await ProductoModel.findOne({ productoId: id })); },
  async createProduct(data) { return dto(await ProductoModel.create(data)); },
  async updateProduct(id, data) { return dto(await ProductoModel.findOneAndUpdate({ productoId: id }, { $set: data }, { new: true, runValidators: true })); },
  async reserve(items) { const snapshots = []; for (const item of items) { const doc = await ProductoModel.findOneAndUpdate({ productoId: item.productoId, activo: true, variantes: { $elemMatch: { nombre: item.variante, disponible: true, inventario: { $gte: item.cantidad } } } }, { $inc: { 'variantes.$.inventario': -item.cantidad } }, { new: true }); if (!doc) { await this.release(snapshots); return null; } snapshots.push(item); } return snapshots; },
  async release(items) { for (const item of items) await ProductoModel.updateOne({ productoId: item.productoId, 'variantes.nombre': item.variante }, { $inc: { 'variantes.$.inventario': item.cantidad } }); },
  async createOrder(data) { try { return dto(await PedidoModel.create(data)); } catch (e) { if (e.code === 11000) return null; throw e; } },
  async ordersByStudent(id) { return (await PedidoModel.find({ alumnoId: id }).sort({ createdAt: -1 })).map(dto); },
  async orders() { return (await PedidoModel.find({}).sort({ createdAt: -1 })).map(dto); },
  async order(id) { return dto(await PedidoModel.findOne({ pedidoId: id })); },
  async updateOrder(id, data) { const { history, ...fields } = data; return dto(await PedidoModel.findOneAndUpdate({ pedidoId: id }, { $set: fields, $push: { historial: history } }, { new: true })); }
}; }
