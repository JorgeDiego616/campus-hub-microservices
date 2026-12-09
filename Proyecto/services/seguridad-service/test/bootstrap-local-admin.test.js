import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIRMATION, validateInput, validateLocalMongoUri } from '../scripts/bootstrap-local-admin.js';

const base = { MONGODB_URI: 'mongodb://admin:password123@localhost:27018/seguridad?authSource=admin', LOCAL_BOOTSTRAP_CONFIRM: CONFIRMATION, BOOTSTRAP_ADMIN_EMAIL: 'admin.local@campus.test', BOOTSTRAP_ADMIN_PASSWORD: 'LocalAdmin123!', BOOTSTRAP_ADMIN_MATRICULA: '260001', BOOTSTRAP_ADMIN_NOMBRE: 'Admin', BOOTSTRAP_ADMIN_APELLIDO: 'Local' };
test('acepta únicamente Mongo local seguridad en 27018', () => { assert.equal(validateLocalMongoUri(base.MONGODB_URI).pathname, '/seguridad'); assert.throws(() => validateLocalMongoUri('mongodb://host-azure:27017/seguridad'), /localhost/); assert.throws(() => validateLocalMongoUri('mongodb://localhost:27018/produccion'), /seguridad/); assert.throws(() => validateLocalMongoUri('mongodb://localhost:27017/seguridad'), /27018/); });
test('exige confirmación y valida credenciales sin escribir', () => { assert.equal(validateInput(base).email, 'admin.local@campus.test'); assert.throws(() => validateInput({ ...base, LOCAL_BOOTSTRAP_CONFIRM: '' }), /LOCAL_BOOTSTRAP_CONFIRM/); assert.throws(() => validateInput({ ...base, BOOTSTRAP_ADMIN_PASSWORD: 'short' }), /Password/); });
