# learnstack-api

A multi-tenant learning platform API in **NestJS, GraphQL and MongoDB**, with an AI tutor that streams its answers over SSE and calls tools to read the lesson.

![CI](https://github.com/linpost/learnstack-api/actions/workflows/ci.yml/badge.svg)

- Organizations, users with roles (admin, instructor, learner), courses, lessons, enrollments and progress
- Tenant isolation enforced in one place and tested on every query, mutation and tutor tool
- AI tutor over SSE with a capped tool loop, plus quiz generation with validated structured output
- Runs with no API keys: a deterministic mock LLM is the default; Ollama or any OpenAI-compatible API is one env var away

## Quick start

Needs Node 22, pnpm and Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # set JWT_SECRET to 32+ random characters
pnpm db:up && pnpm seed && pnpm dev
```

- GraphQL sandbox: http://localhost:3000/graphql
- Tutor demo page: http://localhost:3000/

The seed prints its accounts. Log in with org `acme`, `learner@acme.test` and password `learnstack-demo` (all seed data is fictional).

| Command                                     | What it does                                           |
| ------------------------------------------- | ------------------------------------------------------ |
| `pnpm test`                                 | Unit tests (Vitest, in-memory MongoDB)                 |
| `pnpm test:e2e`                             | End-to-end tests through the GraphQL and SSE endpoints |
| `pnpm test:cov`                             | Both suites merged into one coverage report            |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | What CI runs, with `test:cov`                          |
| `pnpm llm:up && pnpm llm:pull`              | Local Ollama, then set `LLM_PROVIDER=ollama`           |

## Architecture

```mermaid
flowchart LR
  client[Client] -->|GraphQL /graphql| auth
  client -->|SSE /lessons/:id/tutor| auth
  auth[AuthGuard: JWT → tenant context] --> resolvers[Resolvers]
  auth --> tutor[Tutor: tool loop]
  resolvers --> services[Tenant-scoped services]
  tutor -->|tools| services
  tutor --> llm[LlmProvider: mock, Ollama, OpenAI-compatible]
  services --> db[(MongoDB: tenant plugin adds orgId)]
```

One NestJS app serves both entry points. The tutor's tools call the same services as GraphQL, so the model can only read what the caller could read.

```
apps/api/src/
  features/   auth, organizations, users, courses, lessons, enrollments, quizzes, tutor
  platform/   config, database, errors, graphql, health, llm, logging, tenancy
  seed/       pnpm seed
packages/infra/   Docker Compose: MongoDB 8 replica set, optional Ollama
```

## Example queries

The full schema is in [`apps/api/schema.graphql`](apps/api/schema.graphql).

```graphql
mutation {
  login(
    input: {
      orgSlug: "acme"
      email: "learner@acme.test"
      password: "learnstack-demo"
    }
  ) {
    accessToken
  }
}
```

With `Authorization: Bearer <accessToken>`:

```graphql
query {
  courses(first: 10) {
    edges {
      node {
        title
        author {
          name
        }
        myEnrollment {
          completedLessonIds
        }
        lessons {
          id
          title
          myProgress {
            completed
          }
          quiz {
            questions {
              prompt
              options
            }
          }
        }
      }
    }
  }
}
```

```graphql
mutation {
  generateQuiz(lessonId: "<lesson id>") {
    lessonVersion
    promptVersion
    questions {
      prompt
      options
      answerIndex
    }
  }
}
```

Only the course author or an admin can generate, so log in as `instructor@acme.test`.

The tutor stream:

```bash
curl -N -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3000/lessons/<lesson id>/tutor?q=What%20is%20a%20closure%3F"
```

It emits `token`, `tool_call`, `tool_result`, then `done` (with the session id and token usage) or `error`.

## Design decisions

**Tenant isolation in one place.** The verified JWT sets the tenant in an `AsyncLocalStorage` context, and a Mongoose plugin adds `orgId` to every query, update and insert. Resolvers never write an `orgId` filter, and data access with no tenant context throws. `orgId` is never read from arguments, bodies or model output. Another org's resource is `NOT_FOUND`, never `FORBIDDEN`, so ids don't leak.

**`AsyncLocalStorage` over request-scoped providers.** Request scope in Nest makes every provider that depends on it per-request too, and it doesn't reach Mongoose hooks. The async context costs nothing per request and works in the plugin.

**GraphQL for data, SSE for the stream.** Reads and writes fit request/response. A one-way token stream fits SSE better than subscriptions over WebSockets: plain HTTP that works through proxies, and the model request is aborted when the client disconnects.

**Embed or reference.**

| Collection      | Choice                                                               | Why                                                          |
| --------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| `lessons`       | Referenced from the course, which keeps `lessonOrder` as an id array | Bodies are large and edited alone; reordering is one write   |
| `enrollments`   | Progress embedded (`completedLessonIds`)                             | Always read with the enrollment, bounded by the lesson count |
| `quizzes`       | Questions embedded, one quiz per lesson                              | Read and replaced as a whole                                 |
| `tutorSessions` | Messages embedded, capped at the last 40                             | History for follow-ups; past that, a messages collection     |

**Mock-first LLM layer.** All model calls go through an `LlmProvider` interface. The mock is deterministic, so every test runs offline. Structured output is validated with zod, retried once with the validation errors, then fails with `LLM_INVALID_OUTPUT`. Prompts are versioned files (`tutor.v1`, `quiz.v1`) and the version is stored with each session and quiz. A quiz is reused until the lesson version or prompt version changes, so regenerating an unchanged lesson makes no model call.

**Typed errors.** Services throw domain errors; GraphQL returns them as `extensions.code` and REST as the matching status: `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `BAD_USER_INPUT` 400, `RATE_LIMITED` 429, `LLM_UNAVAILABLE` 503, `LLM_INVALID_OUTPUT` 502. No stack traces in production responses.

## Measured results

Nested fields load through per-request DataLoaders. Database queries for this catalog query (5 courses × 3 lessons), counted by a MongoDB command monitor and asserted in [`query-count.e2e-spec.ts`](apps/api/test/query-count.e2e-spec.ts):

```graphql
courses(first: 5) { edges { node {
  title author { name } myEnrollment { id }
  lessons { title myProgress { completed } quiz { id } }
} } }
```

| DataLoader | Queries, 5 courses | Queries, 1 course |
| ---------- | ------------------ | ----------------- |
| Off        | 56                 | 12                |
| On         | **5**              | **5**             |

With DataLoaders the count is one query per collection, whatever the page size. Outside production, every GraphQL response reports its count in `extensions.dbQueries`.

Test coverage, unit and e2e merged: 99% of lines. CI fails if tenancy, auth, tutor, LLM or quiz code drops below 95%.

## Security

- **Cross-tenant tests** for every query, mutation and tutor tool: another org's data comes back `NOT_FOUND`.
- **Tutor tools are tenant-scoped:** they take no `orgId` and call the same services as GraphQL, so a prompt injection can't reach another org.
- **GraphQL limits:** depth 7, complexity 1000, page size 50.
- **Tutor limits:** 10 questions per user per minute (configurable), 1000 characters per question, 3 tool-loop iterations.
- **Auth:** JWT pinned to HS256, argon2 password hashes, every endpoint authenticated unless marked `@Public()`.

## What I'd do at scale

- **Rate limits in Redis:** the counters are in memory per instance today.
- **LLM work on a queue:** quiz generation as a background job with a "quiz ready" event, and resumable tutor streams.
- **Per-org token budgets:** a usage ledger from the token counts already stored, enforced before each model call.
- **Search and grading:** Atlas Search instead of regex for lesson search, and grade quizzes server-side so learners never receive `answerIndex`.
- **Persisted queries** for public clients.

## License

[MIT](LICENSE)
