# Luxury Fade Studio — landing

Next.js (App Router) + TypeScript + Tailwind CSS 4. El diseño de referencia está en `referencia/` (`Mono.dc.html` y `BookingMono.dc.html`): un solo tema monocromático con la tipografía Archivo.

## Correr en local

Necesitás Node 20 o más nuevo.

```bash
npm install
npm run dev
```

Abrí http://localhost:3000. Para probar la versión de producción: `npm run build` y después `npm start`.

## Dónde se edita cada cosa

Todo el contenido está en `config/site.ts`: servicios y precios, horarios, cobertura, WhatsApp, email, Instagram, textos de los 5 momentos y fotos. Los colores están en `app/globals.css`.

- **Beneficios** (Martes de Studio, Ritual mensual): bloque `promos`, con `active: true/false` para prender o apagar cada uno.
- **Botón flotante de WhatsApp**: `whatsappFloat: true`.

## Fotos

Las fotos de la galería son propias (la portada todavía es de stock) y están en `public/images/`. Se muestran en blanco y negro (`filter: grayscale(1) contrast(1.05)`, clase `.bw`), así que podés subirlas en color. El logo es la excepción: va en color.

| Lugar | Archivo | Nota |
|---|---|---|
| Portada (también es la imagen al compartir en redes) | `hero.jpg` | Foto de stock de [Unsplash](https://unsplash.com/photos/IvQeAVeJULw) (uso libre). Reemplazala por una propia horizontal de unos 2400 px guardándola con el mismo nombre. |
| Galería | `corte-1.jpg` … `corte-4.jpg` | Verticales 3:4. Para sumar una, guardala en `public/images/` y agregala a `images.gallery`. |
| Contacto | `logo.webp` | Logo de la marca, en color. |

## Reservas

La web solo agenda: no cobra nada. Los pagos los coordina el barbero por WhatsApp.

Cómo funciona una reserva:

1. La ventana de agenda manda los datos a `POST /api/bookings`. El servidor valida todo y calcula el precio desde `config/site.ts` (incluido "Martes de Studio"), nunca desde el navegador.
2. Guarda la reserva con estado `pending_whatsapp` y bloquea esa hora sin vencimiento.
3. Manda `booking.requested` al webhook de automatización.
4. Abre WhatsApp con el mensaje armado (plantilla `whatsappMessage` en `config/site.ts`). La persona termina de confirmar enviándolo.

### 1. Base de datos: Upstash Redis

1. En Vercel: tu proyecto → **Storage** → **Create Database** → **Upstash (Redis)** → plan gratuito → conectalo al proyecto. Vercel carga `KV_REST_API_URL` y `KV_REST_API_TOKEN` solo.
2. Para usar esa misma base en tu compu, copiá esas dos variables desde Vercel a `.env.local` como `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`.

Si en local no configurás Upstash, las reservas se guardan en memoria y se borran al reiniciar `npm run dev`. En producción, Upstash es obligatorio.

### 2. Webhook de automatización (n8n o Make)

Creá un flujo que empiece con un nodo **Webhook** (método POST) y poné su URL en `AUTOMATION_WEBHOOK_URL`. Cada reserva llega así:

```json
{
  "event": "booking.requested",
  "booking_id": "uuid",
  "brand": "Luxury Fade Studio",
  "client_type": "nuevo",
  "service": { "name": "Corte", "price": 8000, "promo": "martes_studio" },
  "datetime": "2026-12-01T10:00:00-03:00",
  "duration_min": 60,
  "customer": { "first_name": "Martín", "last_name": "Gómez", "whatsapp": "+5493795550123", "email": null },
  "location": { "city": "corrientes", "address": "Junín 1234, 3° B" },
  "note": "Timbre del 3.º B"
}
```

El flujo tiene que responder con un código 2xx. Si falla, la reserva igual queda guardada y el error se ve en los logs de Vercel.

### 3. Liberar un horario

Si una reserva no se confirma por WhatsApp, liberala con tu `ADMIN_KEY` (cargala en Vercel → Settings → Environment Variables):

```bash
curl -X PATCH https://TU-DOMINIO/api/bookings/<booking_id> \
  -H "Authorization: Bearer TU_ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"status":"cancelled"}'
```

El `booking_id` llega en el webhook de automatización. Se puede llamar igual desde un nodo HTTP de n8n o Make.

### Disponibilidad

`lib/availability.ts` arma los turnos de 1 hora según `hours.opens` y `hours.closes` de `config/site.ts` (por defecto 10:00 a 19:00). Un turno se muestra ocupado si ya pasó, si hay una reserva hecha desde la web o si en Google Calendar hay un evento **Ocupado** que lo pisa.

### 4. Google Calendar

La web consulta tu calendario cada vez que alguien abre la agenda, así que lo que marques ahí se ve al instante. Solo lee libre/ocupado: no ve los títulos ni los detalles de tus eventos.

1. En [console.cloud.google.com](https://console.cloud.google.com): creá un proyecto y activá **Google Calendar API** (APIs y servicios → Biblioteca).
2. APIs y servicios → Credenciales → **Crear credenciales → Cuenta de servicio**. Entrá a la cuenta creada → Claves → **Agregar clave → JSON**, y guardá el archivo.
3. En Google Calendar: configuración del calendario → **Compartir con personas específicas** → agregá el `client_email` del JSON con el permiso **Ver solo libre/ocupado**.
4. En Vercel → Settings → Environment Variables: `GOOGLE_CALENDAR_ID` con el ID del calendario y `GOOGLE_SERVICE_ACCOUNT_JSON` con el contenido completo del JSON. Después hacé Redeploy.

Para bloquear un día entero, creá un evento de todo el día y cambiá **Disponible** por **Ocupado** (Google los crea como disponibles). Si Google no responde, la agenda sigue funcionando con las reservas de la web y el error queda en los logs de Vercel.

## Pruebas

`npm test` corre las pruebas de validación, precios con beneficio, turnos y fechas. Necesita Node 23.6 o más nuevo.
