import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import neo4j from 'neo4j-driver';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import { UsuarioModel, RolModel } from '../src/infrastructure/mongoose-models.js';
import { Usuario, normalizarEmail } from '../src/domain/entities.js';
import { upsertUserGraph } from '../src/infrastructure/neo4j-users.js';

export const CONFIRMATION = 'CREATE_LOCAL_ADMIN';

export function validateLocalMongoUri(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('MONGODB_URI es obligatorio.');
  let uri;
  try { uri = new URL(raw); } catch { throw new Error('MONGODB_URI no es una URI válida.'); }
  if (uri.protocol !== 'mongodb:' && uri.protocol !== 'mongodb+srv:') throw new Error('MONGODB_URI debe usar mongodb.');
  if (uri.protocol === 'mongodb+srv:') throw new Error('No se permiten URI mongodb+srv en el bootstrap local.');
  if (!['localhost', '127.0.0.1'].includes(uri.hostname)) throw new Error('La base debe estar en localhost o 127.0.0.1.');
  if (uri.port !== '27018') throw new Error('El bootstrap solo admite el puerto local 27018.');
  if (uri.pathname !== '/seguridad') throw new Error('La base destino debe llamarse seguridad.');
  return uri;
}

export function validateInput(env) {
  const uri = validateLocalMongoUri(env.MONGODB_URI);
  if (env.LOCAL_BOOTSTRAP_CONFIRM !== CONFIRMATION) throw new Error(`Se requiere LOCAL_BOOTSTRAP_CONFIRM=${CONFIRMATION}.`);
  const email = normalizarEmail(env.BOOTSTRAP_ADMIN_EMAIL);
  const password = env.BOOTSTRAP_ADMIN_PASSWORD;
  const matricula = String(env.BOOTSTRAP_ADMIN_MATRICULA || '').trim();
  const nombre = env.BOOTSTRAP_ADMIN_NOMBRE || '';
  const apellido = env.BOOTSTRAP_ADMIN_APELLIDO || '';
  const usuario = new Usuario(null, matricula, nombre, email, 'ADMIN', apellido);
  usuario.validarMatricula(); usuario.validarNombre(); usuario.validarApellido(); usuario.validarEmail(); Usuario.validarPassword(password);
  return { uri, email, password, matricula, nombre: usuario.nombre, apellido: usuario.apellido };
}

async function askConfirmation(data) {
  console.log(`Bootstrap LOCAL: base=${data.uri.pathname.slice(1)} host=${data.uri.hostname}:${data.uri.port}`);
  console.log(`Se intentará crear ADMIN email=${data.email} matrícula=${data.matricula}.`);
  if (process.env.LOCAL_BOOTSTRAP_DRY_RUN === 'true') return false;
  if (process.env.LOCAL_BOOTSTRAP_NON_INTERACTIVE === 'true') return true;
  const rl = readline.createInterface({ input, output });
  const answer = await rl.question(`Escribe ${CONFIRMATION} para confirmar: `);
  rl.close();
  if (answer.trim() !== CONFIRMATION) throw new Error('Confirmación no recibida. No se escribió nada.');
  return true;
}

export async function bootstrap(env = process.env) {
  const data = validateInput(env);
  const shouldWrite = await askConfirmation(data);
  if (!shouldWrite) return { dryRun: true, created: false, email: data.email, database: data.uri.pathname.slice(1) };
  await mongoose.connect(data.uri.toString());
  try {
    const role = await RolModel.findOne({ nombre: 'ADMIN' }).lean();
    if (!role) throw new Error('El rol ADMIN no existe; inicia Seguridad local para crear los roles base.');
    const existing = await UsuarioModel.findOne({ $or: [{ email: data.email }, { matricula: data.matricula }] }).lean();
    if (existing) return { dryRun: false, created: false, existing: true, id: String(existing._id), email: existing.email };
    const passwordHash = await bcrypt.hash(data.password, 10);
    const doc = await UsuarioModel.create({ matricula: data.matricula, nombre: data.nombre, apellido: data.apellido, email: data.email, passwordHash, rol: 'ADMIN', activo: true });
    const driver = neo4j.driver(env.NEO4J_URI || 'bolt://localhost:7688', neo4j.auth.basic(env.NEO4J_USER || 'neo4j', env.NEO4J_PASSWORD || 'password123'));
    try {
      await driver.verifyConnectivity();
      await upsertUserGraph(driver, doc);
      const session = driver.session();
      try {
        const result = await session.run('MATCH (u:User {id: $id})-[:HAS_ROLE]->(r:Role {name: "ADMIN"}) RETURN u.id AS id, r.name AS role', { id: String(doc._id) });
        if (result.records.length !== 1) throw new Error('No se verificó la relación ADMIN en Neo4j.');
      } finally { await session.close(); }
    } finally { await driver.close(); }
    return { dryRun: false, created: true, id: String(doc._id), email: doc.email, role: doc.rol };
  } finally { await mongoose.disconnect(); }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  bootstrap().then((result) => { console.log(JSON.stringify(result)); }).catch((error) => { console.error(`Bootstrap rechazado: ${error.message}`); process.exitCode = 1; });
}
