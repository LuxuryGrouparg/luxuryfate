import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS } from './availability.ts';
import { normalizeWhatsapp, priceFor, validateBooking } from './booking.ts';
import { addDays, longLabel, dowShort, isSunday } from './dates.ts';

test('normalizeWhatsapp', () => {
  assert.equal(normalizeWhatsapp('379 555-0123'), '+5493795550123');
  assert.equal(normalizeWhatsapp('0379 5550123'), '+5493795550123');
  assert.equal(normalizeWhatsapp('+54 9 362 444 1122'), '+5493624441122');
  assert.equal(normalizeWhatsapp('5550123'), null);
  assert.equal(normalizeWhatsapp(''), null);
});

test('validateBooking', () => {
  const ok = { firstName: 'Martín', lastName: 'Gómez', whatsapp: '379 555 0123', city: 'corrientes' as const, address: 'Junín 1234, 3° B', note: '' };
  assert.deepEqual(validateBooking(ok), {});
  assert.deepEqual(Object.keys(validateBooking({ ...ok, address: ' ', note: 'x'.repeat(301) })).sort(), ['address', 'note']);
  assert.deepEqual(validateBooking({ ...ok, firstName: 'María José', lastName: 'Ñandú' }), {});
  assert.deepEqual(Object.keys(validateBooking({ ...ok, firstName: 'J4ime', lastName: 'G' })).sort(), ['firstName', 'lastName']);
  assert.deepEqual(Object.keys(validateBooking({ ...ok, address: 'Calle Junín sin número' })), ['address']); // falta el número
});

test('priceFor aplica Martes de Studio solo al corte y solo los martes', () => {
  assert.deepEqual(priceFor('corte', '2026-12-01'), { price: 8000, promo: 'martes_studio' }); // martes
  assert.deepEqual(priceFor('corte', '2026-12-02'), { price: 12000, promo: null });
  assert.deepEqual(priceFor('corte-barba', '2026-12-01'), { price: 14000, promo: null });
  assert.deepEqual(priceFor('corte', null), { price: 12000, promo: null });
});

test('turnos de 1 hora de 10 a 19', () => {
  assert.deepEqual(SLOTS, ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00']);
});

test('fechas', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(longLabel('2026-11-27'), 'Viernes 27 de noviembre');
  assert.equal(dowShort('2026-11-25'), 'mié');
  assert.equal(isSunday('2026-11-29'), true);
});

test('Google Calendar: un evento ocupado bloquea los turnos que pisa', async () => {
  const { overlapsBusy } = await import('./server/gcal.ts');
  const busy = [{ start: '2026-12-01T13:30:00Z', end: '2026-12-01T15:00:00Z' }]; // 10:30 a 12:00 en Argentina
  assert.deepEqual(SLOTS.filter((t) => overlapsBusy('2026-12-01', t, busy)), ['10:00', '11:00']);
  const allDay = [{ start: '2026-12-01T03:00:00Z', end: '2026-12-02T03:00:00Z' }];
  assert.equal(SLOTS.filter((t) => overlapsBusy('2026-12-01', t, allDay)).length, 10);
});

test('Google Calendar: el JWT queda bien firmado', async () => {
  const { generateKeyPairSync, verify } = await import('node:crypto');
  const { signJwt } = await import('./server/gcal.ts');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const [h, c, s] = signJwt({ iss: 'x' }, privateKey.export({ type: 'pkcs8', format: 'pem' }) as string).split('.');
  assert.ok(verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')));
  assert.deepEqual(JSON.parse(Buffer.from(c, 'base64url').toString()), { iss: 'x' });
});
