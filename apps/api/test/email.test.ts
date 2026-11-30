import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casillaParaTopes, emailCanonico, emailValido } from '../src/core/email.js';

test('rechaza direcciones que se entregarían a otra casilla', () => {
  for (const sep of [',', ';', '<', '>', '(x),', ':', ' ', '"']) assert.equal(emailValido(`victima+x${sep}atacante@gmail.com`), false, sep);
  for (const mala of ['a@b', 'a@@b.com', 'a@b.com,c@d.com', '@b.com', 'a@-b.com']) assert.equal(emailValido(mala), false, mala);
});

test('acepta direcciones comunes', () => {
  for (const buena of ['juan.perez@gmail.com', 'j_p+tramite@hotmail.com.ar', 'area-1@ecologia.misiones.gob.ar']) assert.equal(emailValido(buena), true, buena);
});

test('la identidad solo unifica variantes en Gmail', () => {
  assert.equal(emailCanonico('Juan.Perez+x@googlemail.com'), 'juanperez@gmail.com');
  assert.equal(emailCanonico('juan+x@empresa.com'), 'juan+x@empresa.com');
  assert.notEqual(emailCanonico('juan+x@empresa.com'), emailCanonico('juan@empresa.com'));
});

test('los topes de códigos agrupan las etiquetas en cualquier dominio', () => {
  assert.equal(casillaParaTopes('juan+1@empresa.com'), casillaParaTopes('juan+2@empresa.com'));
});
