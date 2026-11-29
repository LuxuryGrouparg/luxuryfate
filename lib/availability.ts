import { site } from '../config/site.ts';
import { arNow, isSunday } from './dates.ts';
import { googleBusy, overlapsBusy } from './server/gcal.ts';
import { store } from './server/store.ts';

export type Slot = { time: string; available: boolean };

const hour = (t: string) => Number(t.slice(0, 2));

// Turnos de 1 hora desde la apertura hasta una hora antes del cierre (config/site.ts → hours).
export const SLOTS = Array.from(
  { length: hour(site.hours.closes) - hour(site.hours.opens) },
  (_, i) => `${String(hour(site.hours.opens) + i).padStart(2, '0')}:00`,
);

/** Cada reserva bloquea su hora completa. */
export const lockKey = (date: string, time: string) => `lock:${date}:${time}`;

/** Horarios de un día: libres salvo que ya pasaron, hay una reserva de la web o un evento "Ocupado" en Google Calendar. */
export async function getAvailability(date: string): Promise<Slot[]> {
  if (isSunday(date)) return [];

  const now = arNow();
  const db = store();
  const busy = await googleBusy(date);
  return Promise.all(
    SLOTS.map(async (time) => {
      const past = date < now.date || (date === now.date && time <= now.time);
      const taken = overlapsBusy(date, time, busy) || (await db.anyLocked([lockKey(date, time)]));
      return { time, available: !past && !taken };
    }),
  );
}
