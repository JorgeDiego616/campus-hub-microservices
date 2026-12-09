import test from 'node:test';
import assert from 'node:assert/strict';
import { createOperationalCall } from './seed-local.mjs';
test('importación sin efectos secundarios', () => assert.equal(typeof createOperationalCall, 'function'));
test('adaptador GraphQL inyecta fetch simulado', async () => { let calls=0; const call=createOperationalCall({gateway:'http://localhost:4000/graphql',fetchImpl:async(_u,o)=>{calls++;assert.match(JSON.parse(o.body).query,/login/);return {json:async()=>({data:{login:{token:'t',usuario:{rol:'ADMIN'}}}})};}}); const result=await call('login',{email:'local',password:'local'}); assert.equal(result.usuario.rol,'ADMIN');assert.equal(calls,1); });
