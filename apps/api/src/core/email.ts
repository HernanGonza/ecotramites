/**
 * Direcciones de correo de los contribuyentes. La dirección decide quién es la persona, así que se acepta
 * una sola casilla con caracteres comunes: nada de listas, nombres ni `, ; < > ( ) :`.
 */
export const normalizarEmail = (email: string) => email.trim().toLowerCase();

const FORMATO = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export const emailValido = (email: string) => email.length <= 254 && FORMATO.test(email);

const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/**
 * Identidad de la persona. Solo en Gmail varias formas son la misma casilla (puntos y `+etiqueta`);
 * en cualquier otro dominio vale la dirección exacta.
 */
export function emailCanonico(email: string): string {
  const exacto = normalizarEmail(email);
  const [local = '', dominio = ''] = exacto.split('@');
  return GMAIL.has(dominio) ? `${local.split('+')[0].replace(/\./g, '')}@gmail.com` : exacto;
}

/** Solo para contar pedidos de códigos: las variantes con `+etiqueta` comparten el tope. Nunca para autorizar. */
export function casillaParaTopes(email: string): string {
  const [local = '', dominio = ''] = emailCanonico(email).split('@');
  return `${local.split('+')[0]}@${dominio}`;
}
