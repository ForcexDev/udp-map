# Portadas y galerías HD (`faculties.image` y `place_photos`)

## 1. De dónde sacar fotos (en orden de prioridad)

1. **API de medios de sitios oficiales `*.udp.cl` (`1400–2560 px`):**
   - Consultar `https://<host>/cms/wp-json/wp/v2/media?per_page=100&search=<término>` (`posgrados.udp.cl` usa `/wp/wp-json/...`).
   - Subdominios reales (no adivinar `salud.` ni `fae.`): `www`, `saludyodontologia`, `medicina`, `educacion`, `comunicacionyletras`, `psicologia`, `clinicapsicologica`, `derecho`, `faad`, `arquitectura`, `administracionyeconomia`, `dae`, `posgrados`.
2. **UDP Virtual (`https://udpvirtual.udp.cl/`) sin botones ni UI:**
   - Sus tours 360° (krpano) sirven caras cúbicas rectilíneas limpias de **`2048×2048`** en `.../panos/<ruta>/<escena>.tiles/pano_{f,r,l,b}.jpg`.
   - Se descargan directo y se recortan a `3:2` horizontal (útil para patios, gimnasios, auditorios y terrazas como la del 6° piso E233).
3. **Fotos limpias enviadas por el usuario** (sin interfaz, rayas ni marcas).
4. **Google Street View (solo último recurso)** para edificios secundarios sin foto oficial (ej. `Aulario 2`, `CDC`, `DTI`, fachada `Deportes`): encuadre perpendicular sin autos/árboles tapando y recorte limpio eliminando 100 % la UI y marcas de Google.

## 2. Procesar, validar y guardar

- **Validación visual obligatoria:** armar hojas de contacto y revisar **todas** las fotos antes de usarlas. En `udp.cl` hay archivos con nombres engañosos (p. ej. fotos de Psicología subidas bajo Educación o Filosofía), afiches con texto, capturas de Zoom o fotos borrosas.
- **Formato y ubicación:** convertir a **JPEG progresivo, máx. `1200 px` de ancho, calidad `80`**, en `public/places/<slug>.jpg` (reutilizando `/portada-*.jpg` si ya existen).
  - Evita links externos rotos o imágenes de 4 MB, funciona idéntico en producción y modo demo (`supabase === null`), y **no infla el precache PWA** porque `vite.config.ts` excluye `.jpg` de `globPatterns`.
- **No falsear sub-lugares:** asignar fotos a edificios (`building_id`) y áreas exteriores (`area_id`) **solo si realmente muestran ese espacio**. Si un patio o edificio no tiene foto real, dejarlo sin galería (en `PlaceGallery`, no heredar la fachada general evita mentir sobre lo que se está viendo).

## 3. Cargar en BD y mantener paridad

- Crear seed SQL **idempotente y reversible** (`supabase/seed/<nombre>.sql` y `.down.sql`):
  - Actualizar `faculties.image` (usado en `/admin`, modo demo y respaldo).
  - Poblar `place_photos` (`faculty_id`, `building_id` o `area_id`, **nunca más de uno**; `sort_order = 0` es portada; tope de 10 por dueño).
  - **Preservar fotos subidas en Supabase Storage** (`url like '%supabase.co/storage/%'`): borrar solo placeholders (`unsplash`) o filas previas del seed, y sumar las nuevas desde `coalesce(max(sort_order) + 1, 0)`.
  - Enlazar áreas por `(faculty_id, name)` con `building_id is null` (no por UUID fijo) para que el seed no se rompa si se regeneran áreas.
- Sincronizar `src/shared/data/campusData.ts` y `supabase/seed/seed.sql` (cero URLs de Unsplash) y comprobar en vivo en `/mapa` que carguen sin errores y que `npm run build` no aumente el precache PWA.
