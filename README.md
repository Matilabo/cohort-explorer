# Cohort Explorer

Cohort Explorer es una aplicación web para investigadores. Usa la salida del pipeline de biomarcadores BioRAG. Usted construye una cohorte con criterios de biomarcadores. Inspecciona las estadísticas de la cohorte. Compara dos o tres cohortes lado a lado.

La aplicación funciona sin conexión de red. No necesita claves de API.

> Versión en inglés: [README.en.md](./README.en.md)

## Inicio rápido

```bash
npm install
npm run dev          # http://localhost:5173   MSW sirve GDC y GraphQL desde fixtures
npm test             # vitest: lógica de dominio e integración esquema/resolvers
npm run lint         # eslint: sin console, sin promesas sueltas, hooks, jsx-a11y
```

## Demo estática (GitHub Pages)

Además de MSW y del GDC real, la app tiene una tercera forma de correr, pensada para hosting estático: sin servidor, sin service worker y sin salir a la red.

```bash
npm run build:static   # dist/ listo para publicar en cualquier host estático
```

Qué cambia respecto del build normal:

| | build normal (MSW) | build estática (`VITE_STATIC=true`) |
|---|---|---|
| Rutas de assets | absolutas (`/assets/…`) | relativas (`./assets/…`), sirve en cualquier subruta |
| Intercepción | service worker de MSW | transporte en memoria, en la misma pestaña |
| Endpoint GraphQL | `http://localhost:4000/graphql` | `/graphql`, resuelto sin red |
| GDC | `https://api.gdc.cancer.gov` | `/gdc`, resuelto desde los fixtures |

Lo que **no** cambia: el esquema, los resolvers, el dominio, los hooks y los componentes son los mismos. `src/api/transporte.ts` es el único punto de conmutación; `src/api/static/transporteLocal.ts` responde las mismas peticiones que los handlers de MSW, ejecutando el MISMO Yoga.

El build estático tampoco copia `mockServiceWorker.js` a `dist/`: no lo registra nadie.

El workflow `.github/workflows/pages.yml` corre lint, typecheck y tests en cada push a `main`, y publica `dist/`. Requiere **Settings → Pages → Source: GitHub Actions**.

## Por qué existe este proyecto

BioRAG ([`ragbiomarker`](https://doi.org/10.5281/zenodo.18989102)) responde una pregunta para un paciente. La entrada es una lista de `{nombre_biomarcador, valor_biomarcador, nivel_biomarcador}`. La salida es `{report, context_used}`.

Después de ejecutar el pipeline sobre muchos casos, aparece una pregunta nueva. El pipeline no puede responder esta pregunta: *¿Qué pacientes tienen el mismo perfil bioquímico? ¿En qué se diferencian esos grupos?*

Un investigador quiere escribir una regla. Ejemplo: "PCR alta **y** (albúmina baja **o** lactato > 2), solo en TCGA-LUAD". Después quiere ver ese grupo junto a otro grupo. Esta es una pregunta sobre una población, no sobre un paciente.

Cohort Explorer es la capa de población. Lee la salida del pipeline sin cambios. No modifica el código Python. Une la salida del pipeline con metadatos públicos de casos del NCI Genomic Data Commons (GDC). Le da al investigador un constructor de criterios y una vista de comparación.

## Arquitectura

```
                 ┌──────────────────────────────────────────────────────┐
                 │                   React 18 + TypeScript               │
                 │                                                      │
                 │   CriteriaBuilder ── Zustand (borrador, guardadas,   │
                 │         │            comparación) ← estado cliente   │
                 │         ▼                                            │
                 │   useCohortQuery ──┐                                 │
                 │   useCohortComparison  TanStack Query ← est. servidor│
                 │         │          │                                 │
                 └─────────┼──────────┼─────────────────────────────────┘
                           │          │
              GraphQL      │          │      REST (POST /cases, /projects)
              (capa propia)▼          ▼      (tercero, datos abiertos)
          ┌────────────────────┐   ┌──────────────────────────┐
          │  graphql-yoga      │   │  api.gdc.cancer.gov      │
          │  schema.graphql    │   │  validado con zod        │
          │  resolvers.ts      │   └──────────────────────────┘
          │    │                                  ▲
          │    ▼ domain/criteria.ts               │ sin red: handler MSW
          │      domain/stats.ts                  │ sobre gdc_cases.json
          └────────────────────┘
                   │
                   ▼
     src/fixtures/pipeline_output.json   ←  BioRAG  (data.json + generar_reporte)
     src/fixtures/biomarker_catalog.json ←  copia exacta de data/vector_store/metadata.json
```

### Las capas

**`src/domain/`**   TypeScript puro. Sin React. Sin llamadas de red.

- `types.ts` tiene los mismos nombres de campo que el JSON del pipeline (`nombre_biomarcador`, `nivel_biomarcador`, `report`, `context_used`). Un lector puede mapear cada tipo a `sistema_rag.py`.
- `criteria.ts` evalúa un árbol de criterios contra un caso. Genera una clave de caché canónica desde un árbol. Valida un árbol. Edita un árbol sin mutación.
- `stats.ts` calcula estadística descriptiva. Usa cuantiles R-7. Los números coinciden con pandas. Cuenta códigos ICD-10.

Este módulo tiene los tests reales. Un defecto aquí cambia un resultado de investigación sin un error visible.

**`src/api/graphql/`**   El esquema (`schema.graphql`, SDL) y los resolvers. Los resolvers reciben el catálogo y los casos por contexto. El mismo código corre en tres lugares:

1. El servidor de desarrollo Yoga (`mock-server/`).
2. El handler de MSW en el navegador. Reenvía la `Request` interceptada a `yoga.fetch`.
3. Los tests de integración. Llaman a `yoga.fetch` sin un puerto de red.

Hay un solo esquema ejecutable. El mock y el servidor no pueden divergir.

**`src/api/rest/gdc.ts`**   Un cliente pequeño del GDC. Zod valida cada respuesta. El GDC es un servicio que no controlamos. Una respuesta con forma inesperada debe fallar en el borde, no en un componente.

**`src/hooks/`**   `useBiomarkerCatalog`, `useCohortQuery`, `useCohortComparison`, `useCaseDetail`. Las opciones de query se exportan como fábricas (`opcionesCohorte`, `opcionesGdcCasos`). `useCohortComparison` usa las mismas fábricas a través de `useQueries`. Una cohorte que está en caché no se pide de nuevo.

**`src/store/cohortStore.ts`**   Zustand. Persistido en `localStorage`. Contiene la definición en borrador, las cohortes guardadas y la selección de comparación.

**`src/components/`**   Solo componentes de función. No tienen lógica de negocio. Renderizan los resultados de los hooks y envían acciones al store.

### Flujo de datos para una cohorte

1. El constructor cambia `borrador` en Zustand.
2. `useCohortQuery(borrador)` genera una clave canónica (`claveDefinicion`). Envía `cohorte(definicion)` a GraphQL. Pide solo los campos de la vista de resumen: total, `caseIds`, estadísticas por biomarcador, conteos ICD-10 y una muestra de 25 casos.
3. Cuando llega `caseIds`, una segunda query envía los ids a la API REST del GDC (`POST /cases` con un filtro `in`). El panel de la cohorte se renderiza antes de que el GDC responda. El panel demográfico tiene su propio estado de carga y de error.
4. La acción de guardar copia la definición en `guardadas` con ids de nodo nuevos. La comparación ejecuta `useQueries` sobre las definiciones guardadas y las alinea por biomarcador.

## REST y GraphQL: por qué ambos, y por qué esta división

Las dos fuentes de datos tienen dueños distintos y patrones de acceso distintos. Eso decide el protocolo.

**GDC → REST.** El GDC es un servicio de terceros. Tiene una API REST estable y documentada, con su propio lenguaje de filtros. Una capa GraphQL encima agrega un salto, un esquema que mantener y un lugar donde los dos pueden discrepar. El patrón de acceso es plano: "dame estos N casos con estos campos". Un endpoint, un filtro, una lista de campos. REST es el ajuste correcto.

**Salida del pipeline → GraphQL.** Son datos propios. El patrón de acceso es anidado y depende de la vista. Una cohorte contiene casos. Cada caso contiene lecturas. Cada lectura apunta a una entrada del catálogo con un rango de referencia y dos interpretaciones ICD-10. La cohorte también tiene estadísticas agregadas por biomarcador y conteos por código. Cada pantalla necesita una parte distinta de ese grafo:

| Vista | Campos pedidos |
|---|---|
| Resumen | `total`, `caseIds`, `resumen{...}`, `icd10{...}`, `casos(limit: 25){ lecturas, reporte{icd10Detectados} }` |
| Comparación | la misma query, tres veces, deduplicada por clave de caché |
| Diálogo de caso | `caso(caseId){ lecturas{ biomarcador{rango} }, reporte{ texto, contextoUsado } }`   el texto completo del reporte, solo aquí |
| Constructor de criterios | `biomarcadores{ nombre, unidad, rango, relacionados{nombre} }` |

Con REST, las opciones son un endpoint grande `/cohorts` que siempre devuelve el texto completo del reporte para cada caso, o muchos endpoints y una cadena de requests. Con GraphQL, cada vista declara su parte. El resolver calcula estadísticas solo para los campos pedidos. El esquema tipado (`schema.graphql`) es el contrato para el frontend.

Hay una segunda razón: **validación en el borde**. El árbol de criterios es la entrada más peligrosa de la aplicación. `CriterioInput` es una unión: se permite exactamente uno de `nivel`, `operador` o `presente`. El resolver rechaza la entrada ambigua o desconocida con `BAD_USER_INPUT`. El cliente no reintenta esos errores (ver `opcionesCohorte.retry`). Un tipo de entrada SDL y un chequeo en el resolver dan un solo lugar legible para esta regla.

**No** pusimos el GDC detrás de GraphQL "por consistencia". La consistencia no es una razón para adueñarse de la API de otra organización.

## Dos stores: TanStack Query y Zustand

Los dos stores guardan tipos de estado distintos. Mezclarlos es una causa frecuente de defectos.

**Estado de servidor (TanStack Query).** Datos con una fuente de verdad remota: el catálogo, las estadísticas de una cohorte, el reporte de un caso, la demografía del GDC. Estos hechos se *derivan* de una definición. Pueden estar viejos. Se pueden volver a pedir. Los componentes los comparten por clave. Dos componentes que piden la misma cohorte causan un solo request. Nunca se hace `setState` de un hecho de servidor. Se invalida y se vuelve a pedir.

**Estado de cliente (Zustand).** Datos que el usuario *decide*: el árbol de criterios en borrador, las cohortes guardadas, las cohortes seleccionadas para comparar, el diálogo de caso abierto. Estos datos no tienen fuente de verdad remota. No caducan. Son entrada, no datos.

El límite es `useCohortQuery(borrador)`. El store entrega una definición. La caché de queries entrega un resultado. Esta separación tiene estos efectos:

- Una cohorte guardada y un borrador idéntico comparten una entrada de caché. La clave es la definición *normalizada*, no la identidad del objeto. Reordene los criterios, regenere los ids: es la misma cohorte.
- El store persistido contiene solo decisiones. No contiene datos de servidor cacheados que mañana pueden estar viejos.
- La query controla la UI de carga y de error. No seteamos banderas booleanas a mano.

Si el borrador estuviera en TanStack Query, no tendría `queryFn`. Si los resultados de cohorte estuvieran en Zustand, escribiríamos de nuevo dedup, reintentos y abort al desmontar.

## Ejecutar contra servicios reales

```bash
cp .env.example .env            # poner VITE_USE_MOCKS=false
npm run mock:graphql            # Yoga en :4000 sirve los fixtures por HTTP
npm run dev:live                # la app llama a api.gdc.cancer.gov y a :4000
```

Dos limitaciones:

- El `pipeline_output.json` semilla es **sintético**. El pipeline original genera un reporte por vez. No tiene modo batch. El script `scripts/generate-fixtures.ts` genera los fixtures con un PRNG determinista. Cada proyecto tiene un sesgo clínico, así las cohortes son distintas. Los ids de caso tienen forma de UUID, pero no son casos reales del TCGA. En modo live, el GDC no devuelve metadatos para ellos. El panel demográfico muestra esa condición. No falla. Reemplace `pipeline_output.json` con corridas reales del pipeline sobre casos reales del GDC, y el join funciona sin cambios.
- `biomarker_catalog.json` es una copia exacta de `data/vector_store/metadata.json` del pipeline. Es el contrato. La capa GraphQL acepta solo biomarcadores que existen en ese archivo.

## Accesibilidad

- Controles nativos: `<select>`, `<input>`, `<fieldset>`/`<legend>` para cada grupo de criterios. El legend anuncia *todos* o *alguno*. El color solo no lleva la distinción AND/OR. El detalle de caso usa `<dialog>`: trampa de foco, tecla Escape y fondo inerte.
- Las pestañas siguen el patrón WAI-ARIA: `tabIndex` rotativo y navegación con flechas.
- Cada tira de intervalo y cada barra de niveles tiene `role="img"` y un resumen en texto.
- Regiones `aria-live` anuncian los cambios de tamaño de cohorte y las confirmaciones de guardado.
- El foco siempre es visible: anillo doble (tinta y ámbar), con más de 3:1 de contraste sobre superficies claras y oscuras. El movimiento respeta `prefers-reduced-motion`.
- Ratios de contraste WCAG medidos: texto principal 16,8:1, texto secundario 7,0:1, insignias de nivel ≥ 5,2:1 sobre su fondo, anillo de foco ámbar sobre botones primarios 5,2:1.

## Tests

```
src/domain/criteria.test.ts         evaluación, anidamiento AND/OR, grupos vacíos neutros,
                                    claves canónicas, validación, ediciones inmutables
src/domain/stats.test.ts            cuantiles R-7 vs numpy, null (no NaN) con entrada vacía,
                                    clasificación de nivel, agregación ICD-10, Jaccard
src/api/graphql/resolvers.test.ts   SDL + resolvers, ejecutados por yoga.fetch
                                    contra los fixtures reales; se rechaza la entrada inválida
```

Los componentes no tienen tests unitarios. Es una decisión. No tienen lógica que los tests de dominio no cubran. Un snapshot de una tabla solo dice que la tabla cambió.

## Estructura del proyecto

```
mock-server/server.ts          servidor HTTP Yoga (desarrollo)
scripts/generate-fixtures.ts   generador determinista de datos semilla
src/
  domain/                      lógica pura y tests
  api/graphql/                 schema.graphql, resolvers, app yoga, cliente, queries tipadas
  api/rest/gdc.ts              cliente GDC con validación zod
  mocks/                       handlers MSW (GDC y GraphQL → yoga.fetch)
  fixtures/                    biomarker_catalog.json (upstream), pipeline_output.json, gdc_cases.json
  hooks/                       useBiomarkerCatalog, useCohortQuery, useCohortComparison, useCaseDetail
  store/cohortStore.ts         Zustand (persistido)
  components/                  CriteriaBuilder, CohortSummary, Comparison, SavedCohorts, ui
  styles/global.css            tokens y layout
public/fondo.jpg               fondo: micrografías recoloreadas a hematoxilina / eosina
```

Los comentarios del código están en español. Esto coincide con el proyecto original.
