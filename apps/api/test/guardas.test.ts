import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problemasDeConfiguracion as p } from '../src/core/guardas.js';

const real = 'https://ecotramites.ecologia.misiones.gob.ar/pagos/publico';

test('en servidor no se admite el ingreso ni el almacenamiento de desarrollo', () => {
  for (const NODE_ENV of ['production', 'staging']) {
    assert.equal(p({ NODE_ENV, AUTH_LOCAL: 'true' }).length, 1);
    assert.equal(p({ NODE_ENV, STORAGE_LOCAL_DIR: '/tmp/x' }).length, 1);
  }
});

test('la dirección real solo arranca en producción', () => {
  assert.equal(p({ NODE_ENV: 'staging', WEB_URL: real }).length, 1);
  assert.equal(p({ WEB_URL: real }).length, 1);
  assert.deepEqual(p({ NODE_ENV: 'production', WEB_URL: real }), []);
});

test('desarrollo local sigue funcionando', () => {
  assert.deepEqual(p({ AUTH_LOCAL: 'true', STORAGE_LOCAL_DIR: '.local/storage', WEB_URL: 'http://localhost:5173' }), []);
});

test('el ingreso por portal exige https en producción y no se puede dejar a todos afuera', () => {
  assert.equal(p({ NODE_ENV: 'production', PORTAL_URL: 'http://portal.test' }).length, 1);
  assert.equal(p({ LOGIN_ECODATOS: 'false' }).length, 1);
  assert.deepEqual(p({ NODE_ENV: 'production', PORTAL_URL: 'https://portal.test', LOGIN_ECODATOS: 'false' }), []);
});
