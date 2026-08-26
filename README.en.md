# Cohort Explorer

Cohort Explorer is a web application for researchers. It uses the output of the BioRAG biomarker pipeline. You build a cohort with biomarker criteria. You inspect the statistics of the cohort. You compare two or three cohorts side by side.

The application runs without a network connection. It does not need API keys.

> Spanish version: [README.md](./README.md)

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173   MSW serves GDC and GraphQL from fixtures
npm test             # vitest: domain logic and schema/resolver integration
npm run lint         # eslint: no console, no floating promises, hooks, jsx-a11y
```

## Static demo (GitHub Pages)

Besides MSW and the real GDC, the app has a third way to run, meant for static hosting: no server, no service worker, no network.

```bash
npm run build:static   # dist/ ready to publish on any static host
```

What changes compared to the normal build:

| | build normal (MSW) | build estática (`VITE_STATIC=true`) |
|---|---|---|
| Asset paths | absolute (`/assets/…`) | relative (`./assets/…`), serves under any subpath |
| Interception | MSW service worker | in-memory transport, same tab |
| GraphQL endpoint | `http://localhost:4000/graphql` | `/graphql`, resolved without network |
| GDC | `https://api.gdc.cancer.gov` | `/gdc`, resolved from the fixtures |

What does **not** change: the schema, the resolvers, the domain, the hooks and the components are the same. `src/api/transporte.ts` is the only switching point; `src/api/static/transporteLocal.ts` answers the same requests as the MSW handlers, running the SAME Yoga.

The static build also skips copying `mockServiceWorker.js` into `dist/`: nothing registers it.

The `.github/workflows/pages.yml` workflow runs lint, typecheck and tests on every push to `main`, then publishes `dist/`. It requires **Settings → Pages → Source: GitHub Actions**.

## Why this project exists

BioRAG ([`ragbiomarker`](https://doi.org/10.5281/zenodo.18989102)) answers one question for one patient. The input is a list of `{nombre_biomarcador, valor_biomarcador, nivel_biomarcador}`. The output is `{report, context_used}`.

After you run the pipeline on many cases, a new question appears. The pipeline cannot answer this question: *Which patients have the same biochemical profile? How are these groups different?*

A researcher wants to write a rule. Example: "high CRP **and** (low albumin **or** lactate > 2), only in TCGA-LUAD". Then the researcher wants to see this group next to a different group. This is a question about a population, not about one patient.

Cohort Explorer is the population layer. It reads the output of the pipeline without changes. It does not modify the Python code. It joins the pipeline output with public case metadata from the NCI Genomic Data Commons (GDC). It gives the researcher a criteria builder and a comparison view.

## Architecture

```
                 ┌──────────────────────────────────────────────────────┐
                 │                   React 18 + TypeScript               │
                 │                                                      │
                 │   CriteriaBuilder ── Zustand (draft, saved,          │
                 │         │            comparison)   ← client state    │
                 │         ▼                                            │
                 │   useCohortQuery ──┐                                 │
                 │   useCohortComparison  TanStack Query ← server state │
                 │         │          │                                 │
                 └─────────┼──────────┼─────────────────────────────────┘
                           │          │
              GraphQL      │          │      REST (POST /cases, /projects)
              (own layer)  ▼          ▼      (third party, open data)
          ┌────────────────────┐   ┌──────────────────────────┐
          │  graphql-yoga      │   │  api.gdc.cancer.gov      │
          │  schema.graphql    │   │  validated with zod      │
          │  resolvers.ts      │   └──────────────────────────┘
          │    │                                  ▲
          │    ▼ domain/criteria.ts               │ offline: MSW handler
          │      domain/stats.ts                  │ over gdc_cases.json
          └────────────────────┘
                   │
                   ▼
     src/fixtures/pipeline_output.json   ←  BioRAG  (data.json + generar_reporte)
     src/fixtures/biomarker_catalog.json ←  exact copy of data/vector_store/metadata.json
```

### The layers

**`src/domain/`**   Pure TypeScript. No React. No network calls.

- `types.ts` has the same field names as the pipeline JSON (`nombre_biomarcador`, `nivel_biomarcador`, `report`, `context_used`). A reader can map each type to `sistema_rag.py`.
- `criteria.ts` evaluates a criteria tree against one case. It makes a canonical cache key from a tree. It validates a tree. It edits a tree without mutation.
- `stats.ts` computes descriptive statistics. It uses R-7 quantiles. The numbers agree with pandas. It counts ICD-10 codes.

This module has the real tests. A defect here changes a research result without a visible error.

**`src/api/graphql/`**   The schema (`schema.graphql`, SDL) and the resolvers. The resolvers receive the catalog and the cases through the context. The same code runs in three places:

1. The Yoga development server (`mock-server/`).
2. The MSW browser handler. It sends the intercepted `Request` to `yoga.fetch`.
3. The integration tests. They call `yoga.fetch` without a network port.

There is one executable schema. The mock and the server cannot diverge.

**`src/api/rest/gdc.ts`**   A small GDC client. Zod validates each response. The GDC is a service that we do not control. A response with an unexpected shape must fail at the boundary, not in a component.

**`src/hooks/`**   `useBiomarkerCatalog`, `useCohortQuery`, `useCohortComparison`, `useCaseDetail`. The query options are exported as factories (`opcionesCohorte`, `opcionesGdcCasos`). `useCohortComparison` uses the same factories through `useQueries`. A cohort that is in the cache is not fetched again.

**`src/store/cohortStore.ts`**   Zustand. Persisted to `localStorage`. It holds the draft definition, the saved cohorts, and the comparison selection.

**`src/components/`**   Function components only. They have no business logic. They render the hook results and send actions to the store.

### Data flow for one cohort

1. The builder changes `borrador` in Zustand.
2. `useCohortQuery(borrador)` makes a canonical key (`claveDefinicion`). It sends `cohorte(definicion)` to GraphQL. It requests only the fields for the summary view: total, `caseIds`, statistics per biomarker, ICD-10 counts, and a sample of 25 cases.
3. When `caseIds` arrives, a second query sends the ids to the GDC REST API (`POST /cases` with an `in` filter). The cohort panel renders before the GDC answers. The demographics panel has its own loading state and error state.
4. The save action copies the definition into `guardadas` with new node ids. The comparison runs `useQueries` over the saved definitions and aligns them by biomarker.

## REST and GraphQL: why both, and why this split

The two data sources have different owners and different access patterns. This decides the protocol.

**GDC → REST.** The GDC is a third-party service. It has a stable, documented REST API with its own filter language. A GraphQL layer over it adds a hop, a schema to maintain, and a place for the two to disagree. The access pattern is flat: "give me these N cases with these fields". One endpoint, one filter, one field list. REST is the correct fit.

**Pipeline output → GraphQL.** This is our own data. The access pattern is nested and depends on the view. A cohort contains cases. Each case contains readings. Each reading points to a catalog entry with a reference range and two ICD-10 interpretations. The cohort also has aggregated statistics per biomarker and counts per code. Each screen needs a different part of this graph:

| View | Fields requested |
|---|---|
| Summary | `total`, `caseIds`, `resumen{...}`, `icd10{...}`, `casos(limit: 25){ lecturas, reporte{icd10Detectados} }` |
| Comparison | the same query, three times, deduplicated by cache key |
| Case dialog | `caso(caseId){ lecturas{ biomarcador{rango} }, reporte{ texto, contextoUsado } }`   the full report text, only here |
| Criteria builder | `biomarcadores{ nombre, unidad, rango, relacionados{nombre} }` |

With REST, the options are one large `/cohorts` endpoint that always returns the full report text for every case, or many endpoints and a chain of requests. With GraphQL, each view declares its part. The resolver computes statistics only for the requested fields. The typed schema (`schema.graphql`) is the contract for the frontend.

There is a second reason: **validation at the boundary**. The criteria tree is the most dangerous input in the application. `CriterioInput` is a union: exactly one of `nivel`, `operador`, or `presente` is permitted. The resolver rejects unclear or unknown input with `BAD_USER_INPUT`. The client does not retry these errors (see `opcionesCohorte.retry`). An SDL input type and a resolver check give one readable location for this rule.

We did **not** put the GDC behind GraphQL "for consistency". Consistency is not a reason to own the API of another organization.

## Two stores: TanStack Query and Zustand

The two stores hold different types of state. A mix of the two is a frequent cause of defects.

**Server state (TanStack Query).** Data with a remote source of truth: the catalog, the statistics of a cohort, the report of a case, GDC demographics. These facts are *derived* from a definition. They can be stale. They can be fetched again. Components share them by key. Two components that request the same cohort cause one request. You never `setState` a server fact. You invalidate it and fetch it again.

**Client state (Zustand).** Data that the user *decides*: the draft criteria tree, the saved cohorts, the cohorts selected for comparison, the open case dialog. This data has no remote source of truth. It does not expire. It is input, not data.

The boundary is `useCohortQuery(borrador)`. The store gives a definition. The query cache gives a result. This separation has these effects:

- A saved cohort and an identical draft share one cache entry. The key is the *normalized* definition, not the object identity. Reorder the criteria, regenerate the ids: it is the same cohort.
- The persisted store contains decisions only. It does not contain cached server data that can be stale tomorrow.
- The query drives the loading and error UI. We do not set boolean flags by hand.

If the draft were in TanStack Query, it would have no `queryFn`. If the cohort results were in Zustand, we would write dedup, retries, and abort on unmount again.

## Run against real services

```bash
cp .env.example .env            # set VITE_USE_MOCKS=false
npm run mock:graphql            # Yoga at :4000 serves the fixtures over HTTP
npm run dev:live                # the app calls api.gdc.cancer.gov and :4000
```

Two limitations:

- The seed `pipeline_output.json` is **synthetic**. The upstream pipeline generates one report at a time. It has no batch mode. The script `scripts/generate-fixtures.ts` generates the fixtures with a deterministic PRNG. Each project has a clinical bias, so the cohorts are different. The case ids have a UUID shape, but they are not real TCGA cases. In live mode, the GDC returns no metadata for them. The demographics panel shows this condition. It does not fail. Replace `pipeline_output.json` with real pipeline runs on real GDC cases, and the join works without changes.
- `biomarker_catalog.json` is an exact copy of `data/vector_store/metadata.json` from the pipeline. It is the contract. The GraphQL layer accepts only biomarkers that exist in this file.

## Accessibility

- Native controls: `<select>`, `<input>`, `<fieldset>`/`<legend>` for each criteria group. The legend announces *todos* or *alguno*. Color alone does not carry the AND/OR distinction. The case detail uses `<dialog>`: focus trap, Escape key, and inert background.
- The tabs follow the WAI-ARIA pattern: roving `tabIndex` and arrow-key navigation.
- Each interval strip and each level bar has `role="img"` and a text summary.
- `aria-live` regions announce cohort size changes and save confirmations.
- Focus is always visible: a double ring (ink and amber), with more than 3:1 contrast on light and dark surfaces. Motion follows `prefers-reduced-motion`.
- Measured WCAG contrast ratios: body text 16.8:1, secondary text 7.0:1, level badges ≥ 5.2:1 on their backgrounds, amber focus ring on primary buttons 5.2:1.

## Tests

```
src/domain/criteria.test.ts         evaluation, AND/OR nesting, neutral empty groups,
                                    canonical keys, validation, immutable edits
src/domain/stats.test.ts            R-7 quantiles vs numpy, null (not NaN) on empty input,
                                    level classification, ICD-10 aggregation, Jaccard
src/api/graphql/resolvers.test.ts   SDL + resolvers, executed through yoga.fetch
                                    against the real fixtures; bad input is rejected
```

The components have no unit tests. This is a decision. They have no logic that the domain tests do not cover. A snapshot of a table only tells you that the table changed.

## Project layout

```
mock-server/server.ts          Yoga HTTP server (development)
scripts/generate-fixtures.ts   deterministic seed generator
src/
  domain/                      pure logic and tests
  api/graphql/                 schema.graphql, resolvers, yoga app, client, typed queries
  api/rest/gdc.ts              GDC client with zod validation
  mocks/                       MSW handlers (GDC and GraphQL → yoga.fetch)
  fixtures/                    biomarker_catalog.json (upstream), pipeline_output.json, gdc_cases.json
  hooks/                       useBiomarkerCatalog, useCohortQuery, useCohortComparison, useCaseDetail
  store/cohortStore.ts         Zustand (persisted)
  components/                  CriteriaBuilder, CohortSummary, Comparison, SavedCohorts, ui
  styles/global.css            tokens and layout
public/fondo.jpg               background: micrographs recolored to hematoxylin / eosin
```

The code comments are in Spanish. This agrees with the upstream project.
