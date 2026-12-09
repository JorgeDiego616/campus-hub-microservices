import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { actorFromGatewayRequest } from '../src/infrastructure/gateway-identity.js';
test('acepta Headers de Fetch reenviados por Apollo Gateway', () => { const secret='headers-test-secret'; const token=jwt.sign({ id:'admin-1', rol:'ADMIN', jti:'jti-1' }, secret, { algorithm:'HS256' }); const actor=actorFromGatewayRequest({ headers:new Headers({ authorization:`Bearer ${token}`, 'x-user-id':'admin-1', 'x-user-role':'ADMIN' }) }, secret); assert.equal(actor.id,'admin-1'); assert.equal(actor.rol,'ADMIN'); });
test('rechaza petición sin identidad reenviada', () => { assert.equal(actorFromGatewayRequest({ headers:new Headers() }, 'secret'), null); });
