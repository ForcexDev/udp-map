# Decisiones de infraestructura Cloudflare

Decisión registrada en diciembre de 2026 para escalar UDP Map a toda la
comunidad universitaria (~18.000–22.000 personas) sin reescribir el núcleo
Postgres/RLS/Auth ni frenar el mapeo en terreno. Reúne el veredicto, la
topología de Workers, los escenarios y costos 2026, las alternativas evaluadas,
las restricciones técnicas verificadas y el plan de ejecución por fases.

El estado vigente del código sigue documentado en las
[referencias](../README.md#que-leer), los procedimientos actuales en
[despliegue](../guias/despliegue.md), las decisiones de push en
[notificaciones push](notificaciones-push.md) y los pendientes generales en
[ROADMAP](../ROADMAP.md). Que una pieza figure aquí registra la decisión y el
plan acordado; no acredita despliegue ni ejecución operativa.

## Veredicto: arquitectura híbrida de dos plataformas

La arquitectura acordada combina **Cloudflare** (hosting Edge, previews
OpenGraph, Read-BFF público con caché, proxy ORS, almacenamiento de fotos en R2,
colas y crons de push/limpieza, y seguridad perimetral) con **Supabase**
(PostgreSQL, RLS, Auth `@mail.udp.cl`, PostgREST y `pg_cron` para mantenimiento
SQL interno).

- **Motivo principal:** el despliegue original (`Vercel Hobby $0 + Supabase Free $0`)
  supera la cuota gratuita ya en piloto por egreso de fotos y API (30–45 GB/mes
  frente a 10 GB), colapsa sobre 200 conexiones Realtime por el *thundering
  herd* de `usePins.ts` (`event: '*'`) y tarda 12–35 minutos en drenar un
  broadcast push por el tope de 300 entregas/min de `send-push`; además carece
  de respaldos diarios y pausa el proyecto tras 7 días de inactividad.
  Cloudflare ejecuta cómputo en V8 Isolates y CDN en el PoP de Santiago (`SCL`,
  ~10–15 ms RTT) con Workers Static Assets ilimitados ($0) y R2 a $0 egress.
- **Regla de dos plataformas (no tres):** al ejecutar el cutover al dominio
  definitivo en Cloudflare, se retira **Vercel** como origen activo (dejando
  únicamente una redirección `301` temporal preservando ruta y query en
  `udp-map.vercel.app` para enlaces históricos de WhatsApp) y la operación queda
  solo en **Cloudflare + Supabase**.
- **Invariantes del repositorio preservados:** todo cambio SQL conserva la
  tríada migración manual en SQL Editor + `supabase/schema/baseline.sql` +
  [base de datos](../referencia/base-de-datos.md); toda capa nueva mantiene el
  modo demo (`supabase === null`) operativo sin exigir `wrangler dev` ni red.

## Topología exacta: dos Workers y CLI Wrangler

Se descartó tanto un único Worker (que expondría `SUPABASE_SERVICE_ROLE_KEY` —con
bypass total de RLS— y `VAPID_PRIVATE_KEY` al despliegue frecuente del frontend y
sus previews) como repartir la operación en 4–5 Workers independientes (carga de
mantenimiento desproporcionada para un equipo estudiantil). La topología fija
**exactamente dos Workers** administrados con **`wrangler`** fijado en
`devDependencies` y `wrangler.toml` (sin usar `cf dev`/`cf deploy` ni Cloudflare
Pages).

| Componente | Responsabilidad | Secretos y bindings | Reglas de aislamiento y operación |
| --- | --- | --- | --- |
| **`udp-map-web`** *(público + JWT usuario; deploy automático con el frontend)* | • **Workers Static Assets** (`dist/`, `not_found_handling = "single-page-application"`, `run_worker_first = ["/mapa", "/eventos", "/foro", "/sala/*", "/api/*"]`).<br>• **Previews OpenGraph** (`HTMLRewriter`) en `/mapa?pin=`, `/mapa?faculty=`, `/eventos?event=`, `/foro?thread=`.<br>• **Rutas cortas** `/sala/:code` (`?ir=1`) → `302` a `/mapa?pin=<id>` (o `/mapa?q=<código>` tras añadir soporte `?q=` en `MapPage.tsx`).<br>• **Read-BFF público `/api/public/*`** (pines vivos, eventos, catálogos, mapeo, grafos y pines permanentes) vía PostgREST + `ANON_KEY` + **Workers Cache**.<br>• **Proxy ORS `GET /api/route`** (geofence Santiago/UDP, cuantización ~15–20 m, Workers Cache 24 h).<br>• **Subida atómica `POST /api/media/upload`** (lote completo de pin o galería → R2 → `INSERT` PostgREST con JWT del usuario → rollback `R2.delete` si falla).<br>• **Proxy admin `/api/admin/push`** hacia `udp-map-ops` mediante **Service Binding** `OPS`. | `SUPABASE_ANON_KEY`, `ORS_API_KEY`, `TURNSTILE_SECRET_KEY`, R2 `MEDIA_BUCKET`, `ASSETS`, Workers Rate Limiting binding, Service Binding `OPS`.<br>**Prohibido:** `SUPABASE_SERVICE_ROLE_KEY` y `VAPID_PRIVATE_KEY`. | • Usa **Workers Cache** (`cache: { enabled: true }`, RFC 9111 con *request coalescing* en `SCL`). Nunca cachea requests con `Authorization`/`Cookie`, `/admin/*` ni `/perfil`.<br>• Inyecta manualmente `Cache-Control` y headers de seguridad en respuestas del Worker (`public/_headers` no aplica bajo `run_worker_first`).<br>• Nunca usa `service_role` ni `SELECT *` sobre `profiles` (allowlist estricta de campos públicos). |
| **`udp-map-ops`** *(privilegiado y privado; sin URL pública)* | • **Cron Trigger `* * * * *`** *(techo fijo 30 s CPU)*: dispatcher `send-push` vía HTTPS PostgREST (`claim_push_deliveries(200, 300)`) → `PUSH_QUEUE.sendBatch` con chunking por bytes (≤ 100 msgs y ≤ 220 KB).<br>• **Queue Consumer `push-queue` (+ `push-dlq`)**: `max_batch_size = 50`, `max_concurrency = 20`, `max_retries = 3`, `SEND_CONCURRENCY = 6` (`workerd`). Estimación: 5.000 disp. en ~10–15 s; 15.000 disp. en ~30–45 s.<br>• **Cron Trigger `*/10 * * * *`**: `storage-gc` dual (`env.MEDIA_BUCKET.delete(keys)` hasta 1.000 keys/llamada a $0 + Supabase legacy en transición, sin N+1 ante error).<br>• **Endpoint interno admin** (invocado solo vía Service Binding `/api/admin/push`): mantiene `selfPushTest` síncrono (`200`) y cambia broadcast a `202 { queued }`. | **Único dueño** de `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `APP_ORIGIN` (y `ALLOWED_ORIGINS` solo si hubiera invocación HTTP previa al Service Binding), R2 `MEDIA_BUCKET`, Queue `PUSH_QUEUE`. | • Fijar explícitamente **`workers_dev = false`** y **`preview_urls = false`** para garantizar ausencia de URL pública.<br>• Exige **Workers Paid ($5/mes)** al portar `send-push`/Queues (supera 50 subrequests y 10 ms CPU del plan Free).<br>• Mantiene `expire-pins`, `udp-map-event-reminders` y `udp-map-prune-push-history` en `pg_cron`.<br>• Configura `head_sampling_rate` en Workers Logs/Traces y redacta `endpoint` completo, `p256dh`, `auth` y cabecera VAPID. |

Configuración de build y compatibilidad compartida:

- Actualizar `wrangler.toml` desde `compatibility_date = "2026-07-10"` a
  `>= 2026-08-04` (que habilita `nodejs_compat` / `nodejs_compat_v2` por
  defecto) o declarar `compatibility_flags = ["nodejs_compat"]` si se incorporan
  dependencias Node.
- En `vite.config.ts`, resolver la identidad de build con
  `BUILD_ID = WORKERS_CI_COMMIT_SHA ?? VERCEL_GIT_COMMIT_SHA ?? GITHUB_SHA ?? null`
  para preservar la detección de actualizaciones descrita en
  [PWA](../referencia/pwa.md).
- En `vite-plugin-pwa`, añadir `navigateFallbackDenylist: [/^\/api\//, /^\/sala\//]`.
- En `public/_headers`, definir `Cache-Control: public, max-age=31536000, immutable`
  para `/assets/*`, `no-store` para `/update-info.json` y `no-cache, must-revalidate`
  para `/sw.js`, `/push-sw.js`, `/registerSW.js` y `/manifest.webmanifest`.

## Escenarios UDP y comparativa de costos (tarifas 2026)

Se evaluaron tres escenarios de carga representativos para la comunidad UDP
(tarifas públicas verificadas en diciembre de 2026; valores en USD/mes):

- **Escenario A — Piloto:** ~1.500 MAU, ~300 DAU, 40–80 concurrentes, ~1 GB en Postgres.
- **Escenario B — Toda la UDP:** ~10.000 MAU, ~3.000 DAU, 350–650 concurrentes, ~3–5 GB en Postgres.
- **Escenario C — Pico extremo:** ~18.000–22.000 MAU, ~8.000 diarios, 1.500–2.500 concurrentes, ~6–10 GB en Postgres.

| Arquitectura | Escenario A: Piloto | Escenario B: Toda la UDP | Escenario C: Pico extremo | Veredicto operativo |
| --- | :---: | :---: | :---: | --- |
| **Actual: Vercel Hobby + Supabase Free** | **$0** *(excede egress: 30–45 GB > 10 GB)* | **Inviable** | **Inviable** *(corte >100 GB Vercel + 200 Realtime)* | Sin respaldos diarios, pausa en 7 días, bloqueo duro en campus. |
| **Opción 0: Vercel Pro + Supabase Pro** *(+ overages)* | **$45** | **$69 – $85** *(+$15 transforms → $84–$100)* | **$165 – $260** *(+$30 transforms → $195–$290)* | Alto costo variable con Spend Cap desactivado; push sigue en 12–35 min. |
| **Opción 1 (acordada): Cloudflare + Supabase** *(Workers Paid $5 + R2 + Queues + Turnstile/WAF + Cache + Supabase)* | **$5** *(arranque piloto con Supabase Free $0)*<br>**$30** *(con Supabase Pro $25 y backups)* | **$30 – $31** *(Supabase Pro $25 + CF $5)* | **$35 – $45** *(Supabase Pro $25 + Small +$5 + CF $5–$15)* | **Ahorro del 60–85% frente a Opción 0.** Elimina egress, *thundering herd* y cuello push. Auth (50k Free / 100k Pro MAU) sobra. |
| **Opción 2: Full Cloudflare** *(D1 + DO + Auth propio)* | **$5** | **$5 – $8** | **$8 – $18** | **Descartada.** 3–5 meses reescribiendo SQL/RLS/Auth y alto riesgo de regresiones. |
| **Alternativa evaluada: Neon Launch + Cloudflare** *(compute 24/7 con autoscaling)* | **~$25** *(o ~$15 sin crons 24/7 aceptando cold starts)* | **~$34 – $42** | **~$47 – $72** | **Descartada en Fases 0–2; Plan B en Fase 4.** Crons/polling 24/7 anulan `scale-to-zero`. |

Notas de costo y activación:

- **Arranque piloto a $5/mes:** durante el piloto inicial se puede operar con
  **Workers Paid ($5/mes)** + **R2 ($0 dentro de 10 GB / 1M Class A / 10M Class B / $0 egress)** + **Supabase Free ($0)**.
  El salto a **Supabase Pro ($25/mes → $30–$45/mes totales)** se activa antes
  del lanzamiento a toda la UDP para asegurar respaldos diarios, 8 GB de base de
  datos y eliminar la pausa por inactividad.
- Si Fase 1 (`run_worker_first` en `/mapa`, `/eventos`, `/foro` más `/api/public/*`)
  recibe tráfico de varias facultades antes de completar Fase 2, conviene
  activar Workers Paid ($5/mes) ya en Fase 1 para evitar errores `429` sobre los
  100.000 requests/día de Workers Free.
- El costo del dominio es ~$1/mes para un `.cl` propio (o $0 si `mapa.udp.cl`
  se sirve desde una zona existente de DTI).

## Alternativas descartadas y diferidas

### Cloudflare D1 (SQLite) — descartado definitivamente

En el corte de diciembre de 2026, `supabase/schema/baseline.sql` contiene
**5.224 líneas** con **34 tablas bajo RLS**, **70 políticas**, ACL por columna,
**80 funciones** (77 `SECURITY DEFINER`), **42 triggers** con orden alfabético
crítico, 4 bloqueos `pg_advisory_xact_lock`, **`FOR UPDATE SKIP LOCKED`** en la
cola push, arreglos `text[]`/`uuid[]`, `jsonb`, FK PostgreSQL 15+
`ON DELETE SET NULL (parent_comment_id)` y trabajos `pg_cron`.

D1 es SQLite: carece de RLS, ACL por columna, `SKIP LOCKED` y transacciones
interactivas con JavaScript, limita el almacenamiento (500 MB Free / 10 GB Paid)
y serializa escrituras en un modelo **single-writer**. Reescribir toda esa capa
costaría 3–5 meses y alto riesgo de regresiones de seguridad para ahorrar
~$25/mes.

### Neon Postgres (`aws-sa-east-1`) — descartado en Fases 0–2, Plan B oficial en Fase 4

A diferencia de D1, Neon ofrece **PostgreSQL real** en **AWS São Paulo
(`aws-sa-east-1`)**, en empate técnico de latencia (~45–65 ms RTT desde `SCL`)
con Supabase (`sa-east-1`). Preserva ~80–85% del núcleo SQL de `baseline.sql`
(tablas, índices, `SKIP LOCKED`, `pg_advisory_xact_lock`, funciones PL/pgSQL,
triggers y políticas RLS de `public.*`) y suma **database branching** (10 ramas
incluidas en Free y Launch), **autoscaling vertical automático** (hasta 16 CU en
Launch / 56 CU en Scale) y PITR económico ($0,20/GB-mes de WAL).

No conviene reemplazar Supabase en Fases 0–2 por dos razones verificadas:

1. **Los crons y el polling 24/7 anulan `scale-to-zero` y eliminan el ahorro:**
   Neon factura por uso (`$0,106/CU-h` en Launch, `$0,222/CU-h` en Scale;
   `0,25 CU ≈ 1 GB RAM`, `0,5 CU ≈ 2 GB RAM`). En Neon, `pg_cron` solo corre con
   el compute encendido (obliga a apagar `scale-to-zero`) e incluso delegando
   los trabajos a Cloudflare Cron Triggers, las consultas cada 1 min
   (`send-push`) y 10 min (`storage-gc`) —por debajo del timeout de 5 min—
   mantienen el compute activo 24/7 (`730 h/mes`). Solo `0,25 CU` 24/7 consume
   `182,5 CU-h/mes` (agota Neon Free de 100 CU-h cerca del día 16 y cuesta
   `$19,35/mes` solo compute en Launch), llevando el total con Cloudflare a
   **`$25–$72/mes`** frente a **`$30–$45/mes`** con Supabase Pro (`$25–$30/mes`
   fijos para Micro/Small una vez que Workers Cache absorbe >90% de lecturas).
2. **Acoplamiento actual con cinco capas de Supabase (2–6 semanas de reescritura sin beneficio visible):**
   - **`neon_auth` sin triggers / rompe `handle_new_user()`:** Neon Auth
     (Managed Better Auth, 60k MAU Free / 1M Launch) prohíbe alterar tablas o
     crear triggers en el esquema `neon_auth`. Se rompe `on_auth_user_created` /
     `handle_new_user()`, obligando a mover el filtro `@mail.udp.cl`, el alta de
     `profiles` y la promoción de `admin_emails` a webhooks HTTP firmados con
     Ed25519 (`user.before_create` / `user.created`) y a migrar UUIDs existentes
     para no perder pines, karma, votos ni suscripciones push.
   - **Google One Tap:** `signInWithIdToken` de `LoginModal.tsx` no viene
     envuelto de fábrica en Managed Better Auth (exige Better Auth autogestionado
     o retirar One Tap).
   - **Roles y Data API (`anonymous` vs `anon`, sin `service_role`):**
     `baseline.sql` tiene 99 referencias a `auth.uid()`, 9 a `auth.role()`, 1 a
     `auth.jwt()`, **65 al rol `anon`**, 103 a `authenticated` y **53 a
     `service_role`** (además de los roles internos comprobados por
     `protect_profile_privileged_fields`). Neon Data API expone el rol público
     **`anonymous`** (no `anon`), rechaza con `401` toda petición sin cabecera
     `Authorization` (exigiendo solicitar/cachear un JWT anónimo vía
     `GET /token/anonymous` en lugar de `apikey`), no cuenta con `service_role`
     PostgREST y requiere refrescar manualmente el *schema cache* tras cada
     migración SQL.
   - **SDK `supabase-js`:** 23 archivos no-test en `src/` concentran 100 llamadas
     `.from()` sobre 25 tablas/vistas (con 10 joins embebidos), 30 `.rpc()` a
     27 RPCs, manejo de errores `PGRST*` y 119 guardas demo `if (!supabase)`.
   - **Realtime y extensiones:** Neon no soporta `pg_net` ni Vault. Aunque
     incorporó Neon Realtime (beta, protocolo Live SQL sobre Lakebase) y Neon
     Object Storage, su protocolo WebSocket es incompatible con
     `supabase.channel().on('postgres_changes')` usado por los canales
     remanentes (`content_reports`, `pin_comments`, `forum_comments`), y R2
     sigue ganando en distribución de fotos por $0 egress.

**Rol registrado para Neon:** se adopta como **opción de branching efímero en
desarrollo/CI** (ensayar migraciones SQL sin pagar un segundo proyecto Supabase
Pro) y como **Plan B oficial en Fase 4** junto con **Cloudflare Hyperdrive**
(conexión directa puerto `5432`, sin connection pooling doble en Neon, TLS SNI y
drivers TCP `pg`/`postgres.js`), junto a la alternativa de un **Postgres propio
de la UDP** o Cloud SQL Santiago si algún día cambia el costo o el volumen de
Supabase.

### Otras piezas descartadas y recortes diferidos

| Pieza | Estado | Motivo |
| --- | --- | --- |
| **Cloudflare Workflows** | **Descartado** | Innecesario para los trabajos actuales; Cron + Queues + outbox SQL resuelven push y limpieza con menos complejidad y rollback inmediato. |
| **Proxy de `router.project-osrm.org`** | **Descartado** | OSRM público es solo respaldo sin garantía `wheelchair`; proxiarlo añade latencia y mantenimiento sin beneficio. |
| **Proxy de `tiles.openfreemap.org`** | **Descartado** | Contraviene el uso esperado del proveedor de teselas y es redundante con la caché `CacheFirst` del Service Worker. |
| **Durable Objects (WebSocket Hibernation)** | **Diferido (Fase 4)** | Quitar `postgres_changes` de `usePins.ts`/`useForum.ts` y pasar `NotificationBanner` a polling 60 s + `visibilitychange` + Web Push ya elimina el *thundering herd*. Solo entra si la métrica exige tiempo real sobre el mapa (tarifa favorable: `ws.send()` y pings $0; entrantes 20:1 a $0,15/M sobre 1M incluidos; 0 GB-s en reposo). |
| **Cloudflare Hyperdrive + KV snapshots** | **Diferido (Fase 3+ / Fase 4)** | En Fases 1–2 el Read-BFF HTTPS con `ANON_KEY` + Workers Cache ya absorbe >90% de lecturas en `SCL` sin reservar el mínimo de 5 conexiones por binding Hyperdrive (sobre ~60 directas en Supabase Micro), sin `SET LOCAL` dentro de `BEGIN...COMMIT`, sin el problema de `prepare: false` en `postgres.js` y sin consistencia eventual de KV. |
| **Workers AI + AI Gateway (BYOK) + `moderation-queue`** | **Diferido (Fase 3)** | Se pospone hasta después del lanzamiento estable para no meter inferencia antes de cerrar seguridad SQL y salas. Cuando entre, correrá en *shadow mode* desde un **outbox SQL + cron** hacia `/admin/moderacion`, usando BYOK (evita el 5% de Unified Billing) y nunca borrado automático ciego. |

## Dominio `mapa.udp.cl` y la trampa de Subdomain Setup

### Por qué no puede agregarse `mapa.udp.cl` como zona independiente en Free/Pro

Cloudflare Free y Pro **no permiten** añadir un subdominio (`mapa.udp.cl`) como
zona DNS independiente: la función *Subdomain Setup* (delegar los NS de un
subdominio a una zona Cloudflare aparte) es exclusiva de **Cloudflare
Enterprise**. Intentar registrar `mapa.udp.cl` como zona estándar exige delegar
el dominio raíz `udp.cl`.

### Los dos caminos reales para operar bajo `mapa.udp.cl`

1. **Camino A — Cloudflare for SaaS (sin delegar DNS de `udp.cl`):** operar un
   dominio técnico `.cl` propio (~$1/mes) como zona en Cloudflare Free/Pro,
   habilitar **Cloudflare for SaaS** (**gratis hasta 100 Custom Hostnames**),
   configurar `mapa.udp.cl` como Custom Hostname con origen fallback en el
   dominio técnico y pedir a DTI de la UDP **un único registro `CNAME`** (más
   los registros TXT temporales de validación DCV para el certificado TLS). No
   toca ni delega la zona `udp.cl`. Para media en R2, publicar bajo un subdominio
   de la zona técnica (`media.<dominio>.cl`) o un Custom Hostname compatible.
2. **Camino B — Zona `udp.cl` ya administrada en Cloudflare:** si DTI ya opera
   `udp.cl` sobre Cloudflare, apuntar `mapa.udp.cl` (y `media.mapa.udp.cl`)
   directamente desde su zona.

Si no se coordina `mapa.udp.cl` con DTI antes de masificar, la alternativa limpia
es fijar desde el arranque un dominio `.cl` definitivo propio en Cloudflare.

### Regla de un único cutover de origen

La transición desde `udp-map.vercel.app` hacia el dominio definitivo debe
hacerse **una sola vez** antes del lanzamiento masivo (evitando un salto
intermedio `.cl` → `mapa.udp.cl` después de tener usuarios instalados). Cada
cambio de origen:

- Rompe los WebClips y PWA instalados en iOS y Android (aislados por origen).
- Invalida la sesión de Supabase Auth guardada en `localStorage`.
- Invalida las suscripciones Web Push activas (atadas criptográficamente al origen).
- Obliga a actualizar orígenes autorizados en Google Cloud Console (OAuth y One
  Tap), Supabase Auth, `APP_ORIGIN` y `ALLOWED_ORIGINS`.

## Trampas técnicas y guardas obligatorias

### Seguridad en NAT compartido de campus (Wi-Fi UDP y CGNAT móvil)

- **Nunca aplicar `Block` duro por IP en WAF:** cientos de estudiantes salen por
  la misma IP pública desde el Wi-Fi UDP. La única Rate Limit Rule de WAF Free
  (ventana fija de 10 s, solo `ip.src`) se configura únicamente como fusible
  anti-DDoS muy alto (`>800–1.000 req/10 s` en `/api/*`) con acción **`Managed
  Challenge`**.
- **No crear regla WAF por cookie en `/admin*`:** `supabase-js` guarda la sesión
  en **`localStorage`**, no en cookies HTTP, y `/admin*` es una ruta SPA. Esa
  regla desafiaría siempre a todos los administradores legítimos. Si se busca
  perímetro adicional sobre `/admin`, usar **Cloudflare Access** (gratis hasta
  50 usuarios) o verificación JWT en Worker, además de `AdminLayout` + RPCs
  admin en servidor.
- **No controlar caché desde WAF Custom Rules:** las reglas WAF no desactivan el
  caché de `/update-info.json`; eso corresponde a `public/_headers`
  (`Cache-Control: no-store`) o a **Cache Rules** (10 reglas gratis), sin gastar
  cuota WAF.

### Frontera real de Turnstile y Rate Limiting

- Mientras el cliente siga llamando directo a `https://<ref>.supabase.co/rest/v1/*`
  con su JWT `@mail.udp.cl`, cualquier script puede saltarse los Workers.
- **Turnstile** ($0, verificación `siteverify` *fail-closed*) y **Workers Rate
  Limiting binding** ($0, por `user_id`, ventana 10 s o 60 s en PoP `SCL`) solo
  son frontera real en endpoints obligatoriamente mediados por `udp-map-web`:
  **`POST /api/media/upload`** y **`GET /api/route`**.
- Todo control anti-spam de pines, foro, comentarios, votos y denuncias debe
  vivir en **Postgres** (RPCs, restricciones `CHECK` y cuotas SQL). La futura
  moderación IA de texto debe leer desde un **outbox SQL + cron**, no suponer
  que toda escritura pasa por Workers.

### Hosting, `run_worker_first` y Workers Cache

- **`BUILD_ID` en Cloudflare CI:** `vite.config.ts` debe leer
  `WORKERS_CI_COMMIT_SHA ?? VERCEL_GIT_COMMIT_SHA ?? GITHUB_SHA ?? null` para no
  romper la detección de actualizaciones de `UpdatePrompt`.
- **`run_worker_first` ignora `public/_headers`:** las reglas de `_headers` no
  se aplican a respuestas devueltas por el Worker (ni vía `env.ASSETS.fetch()`).
  `udp-map-web` debe adjuntar manualmente `Cache-Control` y headers de seguridad:
  `Cross-Origin-Opener-Policy: same-origin-allow-popups` (para Google OAuth /
  One Tap), `Content-Security-Policy` con `worker-src 'self' blob:` y
  `Permissions-Policy` con `geolocation=(self)` y `camera=(self)`.
- **Bots y SPA fallback:** `not_found_handling = "single-page-application"` solo
  entrega `index.html` ante `Sec-Fetch-Mode: navigate` (bots de WhatsApp o redes
  recibirían `404` sin `run_worker_first`). Nunca devolver `Vary: *` ni
  `Vary: User-Agent` crudo (normalizar detección de bot o usar clave interna
  canónica para no fragmentar caché).
- **Workers Cache, NO `caches.default`:** usar `cache: { enabled: true }` con
  `Cache-Control` RFC 9111 (sirve HITs sin ejecutar código Worker y hace
  **request coalescing** automático en `SCL`). **`caches.default` no hace
  request coalescing** (un estallido en MISS dispara cientos de Workers y
  consultas en paralelo a Supabase), no soporta Tiered Cache ni cachea en
  `workers.dev`.
- **Privacidad y consistencia en `/api/public/*`:** Workers Cache hace BYPASS
  automático ante cabecera `Authorization` (salvo directivas públicas
  explícitas). Separar estrictamente `/api/public/*` (sin `Authorization` ni
  `Cookie`, allowlist sin `profiles.email`) de `/api/me/*`
  (`Cache-Control: private, no-store`). En el cliente, aplicar actualización
  optimista / de caché en TanStack Query tras crear o editar un pin para que el
  autor no lo vea desaparecer durante el TTL de 15–30 s. Fijar TTL ≤ 5 min en
  previews OG para que contenido borrado o moderado caduque rápido.

### Almacenamiento de fotos en R2 e imágenes

- **Tarjeta requerida y tarifa 2027:** activar R2 exige **tarjeta/método de
  pago** en la cuenta incluso dentro de los 10 GB gratis (1M Class A, 10M Class B,
  `$0` egress; `DeleteObject` `$0` hasta 1.000 keys/llamada). El excedente
  Standard pasa de **`$0,015` a `$0,0185/GB-mes`** en 2027 (nuevas suscripciones
  desde el 1 de enero de 2027; existentes hasta el 15 de marzo de 2027). Servir
  siempre desde Custom Domain (`media.<dominio>`), nunca `r2.dev` en producción.
- **Atomicidad de lote:** `uploadPinPhotos` sube hasta 5 fotos como todo-o-nada
  para evitar duplicados en reintentos. `POST /api/media/upload` debe aceptar el
  lote completo de un pin en un único multipart (~1–1,5 MB), hacer `R2.put` →
  1 `INSERT` PostgREST con el JWT del usuario → rollback `R2.delete` si falla.
- **`enqueue_*_photo_cleanup` y revocación del bucket legacy:** actualizar
  `enqueue_pin_photo_cleanup()` y `enqueue_place_photo_cleanup()` para distinguir
  Supabase legacy vs R2 **sin hardcodear el dominio literal** en el trigger.
  Fijar `file_size_limit` y `allowed_mime_types` en `storage.buckets` durante la
  transición y **revocar `pin_photos_upload` y `place_photos_upload`** en
  `storage.objects` tras migrar las fotos en batch; sin esa revocación, el
  bucket anterior sigue aceptando subidas directas de 50 MB.
- **Sin R2 Lifecycle sobre `pins/`:** un reporte efímero puede promoverse a
  lugar permanente; una regla Lifecycle por antigüedad borraría fotos vigentes.
  Usar Lifecycle solo para uploads multipart incompletos (1 día) y `tmp/` (24 h).
- **Evitar doble transformación y error `9422`:** no combinar `env.IMAGES` al
  subir con `/cdn-cgi/image` al servir, pues multiplica 2–3× el consumo de las
  5.000 transformaciones gratis/mes de Images Free y devuelve **error `9422`**
  (hard stop que detiene las subidas nuevas). Elegir una sola vía: generar
  `full.webp` (1200 px) + `thumb.webp` (480 px) una sola vez en cliente al subir
  ($0 recurrente en Images), o presupuestar Images Paid ($0,50/1k extra) e
  implementar fallback seguro ante `9422` persistiendo el binario validado por
  magic bytes.

### Push, `udp-map-ops` y mantenimiento `pg_cron`

- **Techo de `30 s` CPU en Cron `< 1 h`:** en Workers Paid, HTTP y Queue
  consumers admiten hasta 5 min de CPU (`[limits] cpu_ms = 300_000`), pero los
  **Cron Triggers con frecuencia inferior a 1 hora** (`* * * * *`, `*/10 * * * *`)
  tienen techo fijo de **30 s de CPU** (solo crons `≥ 1 h` llegan a 15 min).
- **`sendBatch` con chunking por bytes (`≤ 100 msgs` y `≤ 220 KB`):** el límite
  de `PUSH_QUEUE.sendBatch` es 100 mensajes **o 256 KB totales** (lo primero que
  se cumpla, más ~100 B/msg de metadatos). Cada `ClaimedDelivery` pesa
  ~2,6–3,5 KB, por lo que bloques fijos de 100 lanzan excepción; particionar por
  tamaño serializado (≤ 100 msgs y ≤ 220 KB) o deduplicar el cuerpo común de un
  broadcast.
- **`SEND_CONCURRENCY = 6` obligatorio:** `workerd` limita a **6 conexiones
  salientes simultáneas esperando headers** por invocación (compartidas entre
  `fetch`, R2, Queues y Service Bindings).
- **Contratos de cliente a actualizar:**
  - Cambiar el broadcast administrativo a `202 { queued }` exige ajustar
    `admin/api.ts`, `BroadcastPanel.tsx` y `pushAdmin.test.ts` (hoy esperan
    `{ processed, sent, failed }`), manteniendo sin cambios el `200` síncrono de
    `selfPushTest`.
  - Redirigir `/sala/:code` sin match único a `/mapa?q=<código>` exige añadir
    soporte de lectura de `?q=` en `MapPage.tsx`.
- **Preservación de `_shared/webpush.ts` y `golden.test.ts`:** el cifrado Web
  Crypto y el payload híbrido se portan byte por byte sin cambios (100%
  compatibles con `workerd`). Al portar, `supabase/functions/send-push/golden.test.ts`
  (líneas 124–129) referencia literalmente `Deno.env.get('VAPID_SUBJECT')`: esa
  única línea del test debe adaptarse junto con la prueba física en iPhone.
- **Rollback `< 2 min` sin `.down.sql`:** conservar el outbox Postgres, el
  fencing `(id, attempts)` y `DELETE .in('id', deadIds)` en respuestas 404/410
  permite pausar con `wrangler queues pause-delivery push-queue` y reactivar el
  cron en `pg_cron` en menos de 2 minutos sin deshacer esquema.
- **Guarda SQL de `prune_activity_log` y broadcast en bloque:** programar
  `prune_activity_log` en `pg_cron` requiere ajustar antes su guarda SQL (hoy
  exige `user_role() = 'admin'`) para admitir
  `auth.role() is null or auth.role() = 'service_role'`. Además,
  `admin_broadcast_push_notification` y `notify_faculty_official_event` deben
  reescribirse de `FOR LOOP` a `INSERT ... SELECT` para evitar timeouts de 8 s
  en difusiones a 5.000–15.000 usuarios.

<a id="fases"></a>

## Plan detallado por fases (Fases 0 a 4)

### Fase 0 — Prerrequisitos bloqueantes (antes de abrir a toda la UDP)

- [ ] **Definir dominio propio definitivo en DNS Cloudflare** (`mapa.udp.cl` vía
      Cloudflare for SaaS + `CNAME` en DTI o zona `udp.cl` en Cloudflare, o bien
      un `.cl` definitivo propio) para ejecutar **un único cutover de origen**
      (`udp-map.vercel.app` → dominio definitivo) sin romper dos veces
      PWA/WebClips iOS, sesiones `localStorage`, Web Push ni Google OAuth / One
      Tap.
- [ ] **Cerrar brechas SQL/RLS y rendimiento previas al tráfico masivo:**
      cerrar exposición de `profiles.email` (migrando antes los 3 joins
      embebidos de `forum/api.ts` y `moderation/api.ts`), revocar `GRANT ALL` en
      `pin_votes`/`forum_votes`, añadir los 5 índices FK faltantes, agregar
      `CHECK` de longitud y cuotas anti-spam en foro/comentarios/denuncias,
      fijar `file_size_limit`/`allowed_mime_types` en el bucket `pin-photos` y
      programar `prune_activity_log` en `pg_cron` (ajustando antes su guarda SQL
      para admitir `auth.role() is null or auth.role() = 'service_role'`).
- [ ] **Desactivar el *thundering herd* de Realtime y el tope de 300 pines:**
      quitar `postgres_changes` de `usePins.ts` y `useForum.ts`, pasar
      `NotificationBanner` a polling cada 60 s + `visibilitychange` + Web Push,
      desacoplar `EventsPage` de `usePins()` y separar infraestructura
      permanente de pines efímeros (con paginación en `forum_threads`).
- [ ] **Validar Web Push real en iPhone/Android/escritorio y preparar SQL de
      broadcast:** completar la prueba de dispositivo pendiente y reescribir
      `admin_broadcast_push_notification` y `notify_faculty_official_event` de
      `FOR LOOP` a `INSERT ... SELECT` (evita timeout de 8 s a 5k–15k usuarios).
      Configurar `VAPID_SUBJECT` propio en paso separado con prueba en iPhone.

### Fase 1 — Hosting Edge, Previews, Proxy ORS y Read-BFF (`udp-map-web`)

- [ ] **Migrar hosting a Workers Static Assets con Wrangler** (`wrangler.toml`,
      `compatibility_date >= 2026-08-04` o `nodejs_compat`, `wrangler` fijado en
      `devDependencies`): adaptar `BUILD_ID` en `vite.config.ts`
      (`WORKERS_CI_COMMIT_SHA ?? VERCEL_GIT_COMMIT_SHA ?? GITHUB_SHA`), añadir
      `navigateFallbackDenylist: [/^\/api\//, /^\/sala\//]` y `public/_headers`
      (`immutable` en `/assets/*`, `no-store` en `/update-info.json`,
      `no-cache, must-revalidate` en `sw.js`/`push-sw.js`/`registerSW.js`/`manifest.webmanifest`).
      Registrar el nuevo origen en Google Cloud Console, Supabase Auth y
      `APP_ORIGIN`/`ALLOWED_ORIGINS`, validar `UpdatePrompt` y PWA en
      iOS/Android y dejar `udp-map.vercel.app` solo como redirección `301`
      (quedar en 2 plataformas).
- [ ] **Previews OpenGraph y rutas cortas `/sala/:code`:** habilitar
      `run_worker_first = ["/mapa", "/eventos", "/foro", "/sala/*", "/api/*"]`
      en `udp-map-web` (adjuntando manualmente `Cache-Control` y headers de
      seguridad, incluido `COOP: same-origin-allow-popups`, `CSP` con
      `worker-src 'self' blob:` y `Permissions-Policy`) para inyectar OG tags vía
      `HTMLRewriter` con `ANON_KEY` (TTL ≤ 5 min, sin `Vary: User-Agent` crudo)
      y resolver `/sala/:code` (`?ir=1`) con soporte `?q=` en `MapPage.tsx`.
      Activar Workers Paid ($5/mes) desde esta fase si el tráfico multicampus
      arriesga superar los 100k req/día de Workers Free.
- [ ] **Proxy cacheado `GET /api/route` (ORS):** mover `ORS_API_KEY` a Workers
      Secrets con geofence Santiago/UDP, cuantización ~15–20 m, Workers Cache
      24 h, rate limit por `user_id` y Turnstile para invitados (sin proxear
      `router.project-osrm.org` ni `tiles.openfreemap.org`).
- [ ] **Read-BFF público `/api/public/*` con Workers Cache (`cache: { enabled: true }`):**
      servir lecturas públicas sin `Authorization` (15–30 s feed vivo, 5–15 min
      catálogos/mapping/grafos/pines permanentes) aprovechando *request
      coalescing* en `SCL`, con actualización optimista en TanStack Query para
      el autor tras crear/editar.
- [ ] **WAF base segura para NAT campus:** configurar 1 Rate Limit Rule solo
      como fusible anti-DDoS alto (`>800–1.000 req/10 s` en `/api/*`, `Managed
      Challenge`, nunca `Block` duro); no usar reglas WAF de cookie en `/admin*`
      ni de caché sobre `/update-info.json`.

### Fase 2 — Media en R2 y Ops Push/GC (`udp-map-ops`, Workers Paid $5/mes)

- [ ] **Migrar fotos a Cloudflare R2 + `POST /api/media/upload`:** crear bucket
      R2 con Custom Domain `media.<dominio>` (requiere tarjeta en cuenta; tarifa
      Standard $0,015 → $0,0185/GB-mes en 2027), implementar subida atómica por
      lote en `udp-map-web` (JWT + rate limit `user_id` + Turnstile + magic
      bytes + `R2.put` + `INSERT` PostgREST con JWT usuario + rollback
      `R2.delete`), elegir una sola estrategia de miniaturas (`full.webp` +
      `thumb.webp` al subir, o fallback seguro ante error `9422` en Images Free)
      y actualizar `enqueue_*_photo_cleanup` sin hardcodear dominio literal.
      Migrar fotos existentes en batch, **revocar `pin_photos_upload` y
      `place_photos_upload` en Supabase** y no configurar R2 Lifecycle sobre
      `pins/` (solo multipart 1 d / `tmp/` 24 h).
- [ ] **Migrar `send-push` y `storage-gc` a `udp-map-ops` (Cron + Queues):**
      desplegar `udp-map-ops` con `workers_dev = false` y `preview_urls = false`,
      portar manteniendo byte por byte `_shared/webpush.ts` y el payload híbrido
      (adaptando `Deno.env.get('VAPID_SUBJECT')` en `golden.test.ts`), Cron
      `* * * * *` (techo 30 s CPU) enviando a `push-queue` (+ `push-dlq`) con
      chunking por bytes (≤ 100 msgs y ≤ 220 KB), consumidor con
      `SEND_CONCURRENCY = 6` y `DELETE .in(...)` en 404/410, endpoint admin vía
      Service Binding `/api/admin/push` (actualizando `BroadcastPanel`/`admin/api.ts`
      y pruebas a `202 { queued }` sin alterar el `200` de `selfPushTest`) y
      `storage-gc` dual cada 10 min. Conservar `expire-pins`,
      `udp-map-event-reminders` (ajustable a 5–15 min + índice parcial) y
      `udp-map-prune-push-history` en `pg_cron`, validar recepción y toque en
      iPhone antes de cortar el cron de Supabase y verificar rollback < 2 min
      sin `.down.sql`.
- [ ] **Activar Supabase Pro ($25/mes) antes del lanzamiento masivo** (respaldos
      diarios, sin pausa por inactividad y 8 GB DB) + `head_sampling_rate` en
      Workers Logs/Traces con redacción estricta de secretos y endpoints.

### Fase 3 — Moderación IA y endurecimiento (post-lanzamiento estable)

- [ ] **Moderación con Workers AI + AI Gateway (BYOK) en modo sombra:** leer
      nuevos textos y fotos desde un **outbox SQL + cron** en `udp-map-ops`
      hacia `moderation-queue`, evaluar falsos positivos con jerga UDP y
      alimentar la cola humana `/admin/moderacion` (nunca borrado automático
      ciego).
- [ ] **Evaluar Cloudflare Access (gratis ≤ 50 usuarios)** para perímetro
      adicional en `/admin` y retirar compatibilidad legacy de rollback push
      solo tras evidencia operativa en dispositivos.

### Fase 4 — Escala condicional y Plan B (solo si la métrica real lo pide)

- [ ] **Durable Objects (WebSocket Hibernation)** si se requiere colaboración en
      tiempo real sobre `/mapa` o avisos in-app por encima del polling y Web
      Push.
- [ ] **Hyperdrive + Postgres externo (Plan B: Neon `aws-sa-east-1`, Postgres
      propio de la UDP o Cloud SQL Santiago)** solo si Supabase Pro deja de
      convenir en costo/latencia o si el volumen de lectura dinámica exige SQL
      directo desde Workers.

### Carril paralelo (no bloquear con la migración)

Mapeo y carga en terreno (Vergara 432, Ejército 441, salas verificadas e
inventario de accesos), pulido UI (`DraggableBottomSheet`, abanico,
`/admin/mapeo`), formato guiado y pre-indexado de salas, soporte `@udp.cl` /
docentes y alcance de moderador por facultad avanzan en paralelo sin depender de
Cloudflare.
