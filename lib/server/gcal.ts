// Lee los horarios ocupados de Google Calendar (solo libre/ocupado) con una cuenta de servicio.
// Variables: GOOGLE_CALENDAR_ID y GOOGLE_SERVICE_ACCOUNT_JSON (la clave JSON completa de la cuenta de servicio).
import { createSign } from 'node:crypto';

export type Busy = { start: string; end: string };

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

/** JWT RS256 firmado con la clave de la cuenta de servicio. */
export function signJwt(claims: object, privateKey: string) {
  const body = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(privateKey, 'base64url')}`;
}

const g = globalThis as unknown as { __gcalToken?: { value: string; exp: number } };

async function accessToken(sa: { client_email: string; private_key: string }) {
  const now = Math.floor(Date.now() / 1000);
  if (g.__gcalToken && g.__gcalToken.exp > now + 60) return g.__gcalToken.value;
  const assertion = signJwt(
    {
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/calendar.freebusy',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    },
    sa.private_key,
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`Google token respondió ${res.status}: ${await res.text()}`);
  const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };
  g.__gcalToken = { value: access_token, exp: now + expires_in };
  return access_token;
}

/**
 * Intervalos ocupados del día (hora de Argentina). Si Google no está configurado o falla,
 * devuelve [] y la agenda sigue funcionando solo con las reservas de la web.
 */
export async function googleBusy(date: string): Promise<Busy[]> {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!calendarId || !json) return [];
  try {
    const token = await accessToken(JSON.parse(json));
    const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timeMin: `${date}T00:00:00-03:00`,
        timeMax: `${date}T23:59:59-03:00`,
        items: [{ id: calendarId }],
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`Google freeBusy respondió ${res.status}: ${await res.text()}`);
    const cal = ((await res.json()) as { calendars: Record<string, { busy?: Busy[]; errors?: unknown[] }> }).calendars[calendarId];
    // notFound = el calendario no está compartido con la cuenta de servicio.
    if (cal?.errors?.length) throw new Error(`Google Calendar: ${JSON.stringify(cal.errors)}`);
    return cal?.busy ?? [];
  } catch (e) {
    console.error('[gcal] no se pudo leer Google Calendar', e);
    return [];
  }
}

/** ¿El turno de 1 hora que empieza a `time` se pisa con algún intervalo ocupado? */
export function overlapsBusy(date: string, time: string, busy: Busy[]) {
  const start = Date.parse(`${date}T${time}:00-03:00`);
  const end = start + 60 * 60 * 1000;
  return busy.some((b) => start < Date.parse(b.end) && end > Date.parse(b.start));
}
