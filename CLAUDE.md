# CLAUDE.md

Decisions for working on `@gnanamoorthy-parameshwaran/react-native-utils`. Follow these unless the user says otherwise,
and update this file when a decision changes.

## Code style

- **Multiline doc comments, not per-line comments.** Write one short `/** ... */` block above a class,
  function or non-obvious section explaining the *why*. Don't add a `//` comment on every line; leave
  self-explanatory code uncommented.
- **Object parameters.** A function with two or more parameters takes one destructured object
  (`writeCache({hash, queryKey, data, staleTime, cacheTime})`), not positional arguments. One parameter can stay positional.
- **generateAPI follows a Laravel-style layout:** one small class per concern in `parsers/`,
  `resolvers/`, `generators/`, `support/`, `contracts/`, `types/`. A new output framework is one driver
  class plus one case in `GeneratorManager`.
- **The createAPI runtime stays in one file for now.** `src/packages/createAPI/client.ts` holds the
  request pipeline, `useAPI`, `useQuery` and `invalidateQueries` as plain closures, so it reads top to
  bottom. Don't split it into classes, observers or a hooks folder until the user asks to.

## Commits

- **Never commit right after making changes.** Stop, summarize the changes and ask the user to review
  them. Commit only when the user explicitly asks in a later message; an approved plan that mentions
  commits is not a request to commit.
- Conventional commits (enforced by commitlint), grouped by topic, one concern per commit.
- No `Co-Authored-By` trailer.
- Work on a feature branch, not `main`; push only when asked.
- The pre-commit hook runs `eslint` on staged files and `tsc` on the whole project. Gitignored leftovers
  under `example/src/generated/` can break `tsc`; check them before assuming the change is at fault.

## API layer: roles

- **`useAPI`** is the request layer and always exists: base URL, headers, auth, retry, typed errors and
  error reporting, configured once in `createAPI`. It returns `{loading, request}` and never caches.
- **`useQuery`** is a page-level composable. Each screen picks its own `queryKey`, `staleTime` and `cacheTime`.
- **`generateAPI`** emits typed API clients only (`use{Resource}()` hooks on top of `useAPI`). It never
  emits query hooks, cache options or invalidate helpers; an `x-cache-config` spec extension is ignored.
  Caching a generated method is done on the screen by calling it inside `useQuery`.
- `createAPI()` returns `{useAPI, useQuery, useInfiniteQuery, invalidateQueries}`. There is no `queryClient` object.

## useQuery: decisions

| Topic | Decision |
|---|---|
| Cache structure | Flat `Map<hashKey(queryKey), {queryKey, data, staleAt, expiresAt}>`, not a nested tree. |
| Freshness | Stale-while-revalidate: data is fresh for `staleTime` (default 0), then shown while it revalidates in the background until `cacheTime` (default 5 min) drops it. Replaced the earlier simple `ttl` (2026-10-11). |
| Invalidation | `invalidateQueries(queryKey)` matches by key prefix, with partial matching on object segments, and marks entries stale rather than deleting them. No tags. |
| Deduplication | Same-key fetches share one in-flight request. Invalidation drops matching in-flight requests so a refetch never reuses a request from before it. |
| Persistence | In memory only. Cache drivers (Memory, AsyncStorage, Tagged) were removed; a persistence driver may come later. |
| Screen focus | Navigation hooks are injected: `createAPI({useFocusEffect})`. The library never imports a navigation package. On focus a query revalidates only if stale; invalidation refetches only focused queries, and background screens fetch when they regain focus. |
| Shared engine | `useQuery` and `useInfiniteQuery` are thin wrappers over an internal `useCachedQuery` that takes a `fetcher(context: {request, mode, current})`; its fetch runs as `revalidate`, `refetch` or `next`. New query hooks should reuse it rather than copy it. |
| Infinite lists | `useInfiniteQuery` caches the whole list as one entry `{pages, pageParams}`. Any refresh reloads **only the first page** (user's choice, like pull-to-refresh). Forward only (`getNextPageParam`, `fetchNextPage`), no page limit. `fetchNextPage` is a no-op without a next page or while any request for the list runs. |
| App foreground / reconnect | Both opt-in. `revalidateOnAppForeground` uses React Native's own `AppState`; connectivity is injected with `subscribeToNetwork(listener => () => void)` so no network package is imported. On a background → active or offline → online transition, visible (mounted, enabled, focused) stale or failed queries revalidate. Listeners live while at least one query is mounted. |
| Pagination | `keepPreviousData` keeps the previous key's data as placeholder. `isLoading` = nothing to show yet, `isFetching` = any request in flight, `isPlaceholderData` = showing the previous key's data. |
| Memory | Every cache write first drops entries past `cacheTime`; with both times 0 nothing is stored. |
| Structural sharing | Each result is merged into the data on screen (and into the existing cache entry) with `replaceEqualDeep`; unchanged parts keep their references. |

## generateAPI output

- Generated React output must stay **byte-stable**: files a change isn't meant to touch must come out
  identical. Verify with the local spec (`node example/scripts/serve-openapi.js`), a rebuilt CLI
  (`npm run build:cli`) and before/after generation into scratch directories.
- Full requirements: `docs/requirement.md`. Keep its §3.7 "Known scope limits" in sync.

## CLI and project docs

- One CLI entry for every command, `src/scripts/cli.ts`, outside any single package. It is compiled
  with `rootDir: src` to `lib/cli/scripts/cli.js` (the `bin`). Node-only packages it uses are listed
  in `tsconfig.cli.json` and excluded from bob and `tsconfig.build.json`.
- `src/packages/projectDocs/` holds `make:module`, `make:screen`, `make:decision`, `find:decision`,
  `make:test-case`, `find:test-case` (same Laravel-style layout). Files, all Markdown:
  `docs/modules.md` (shared `## <module>` headings with screen bullets, sorted, rewritten on change;
  `--modules`), `docs/decisions.md` and `docs/test-cases.md` (`--file`). Entries in both logs are
  `## #<id> <title>` sections appended at the end; `LogRepository` + `MarkdownLog` hold the shared
  append/parse/search, each log subclasses it.
- Test cases are for manual testers: a `## Checklist` task list at the top (rebuilt on each add,
  ticks kept), then each case with module, screens (multi-select), covered by (Unit test /
  Integration test / Maestro (E2E), none = "Not covered"), created by/at, numbered steps and the
  expected result.
- Prompts mimic Artisan (`question [default]:`, ` > `) with plain `readline`, no prompt dependency.
  Choices are arrow-key dropdowns (Space ticks for multi-select) with type-to-filter in a TTY, and
  numbered lists (comma-separated for multi) when input is piped, which is what the tests use.

## Package name and publishing

- Published privately to GitHub Packages as `@gnanamoorthy-parameshwaran/react-native-utils`; the registry requires
  the scope to be the account that owns the package.
- Apps install it under the npm alias `@gnanamoorthy/react-native-utils`, so imports and `node_modules/...`
  paths in user docs, the shipped skill and its examples use the alias. `npx` commands use the published
  name: npx can't find the alias, and the unscoped bin name could fetch an unrelated public package.
- The example app imports the published name, because Metro and Babel resolve the library by the `name`
  in `package.json`. `tsconfig.json` maps both names.
- `SkillInstaller` finds the package root by that `name`; change them together.
- `npm run release:publish` is the whole release: `release:check` (token, types, tests), then `release-it`
  (version, tag, push, GitHub release), then `npm publish`. `release-it --dry-run` still writes the new
  version to `package.json`, so restore the file afterwards.

## Skills and docs

- `skills/react-native-utils/` is the AI skill shipped to package users and installed with
  `npx @gnanamoorthy-parameshwaran/react-native-utils add-skill`. It is the single source of truth for how the API
  layer is used. Update it in the same change as any API change; its paths must work inside a user's
  project (`node_modules/...` or the GitHub repo). Its examples are typechecked by the project's `tsc`.
- `.claude/skills/react-native-utils-api/` is the maintainer skill for this repository.
- `docs/api-layer.md` explains what each piece solves and has a server-state coverage table; keep the
  table's statuses accurate when features change.
- In user-facing docs, compare the package against plain `fetch` only. Don't name other HTTP libraries
  or explain why they aren't used, and don't attribute authorship.

## Planned, not done yet

- A persistence driver.
- A cache size cap (LRU) if many keys are created within one `cacheTime`.
- **Faster updates after mutations (postponed by the user, 2026-10-11), as one piece of work:**
    1. Share cache writes between components: a `subscribers` map per key hash, notified from
       `writeCache`, so one component's `refetch()` updates every component on that key.
    2. `setQueryData` / `getQueryData` returned from `createAPI`, writing through `writeCache`, so a
       mutation's response updates the cache without a second request.
    3. A `useMutation` hook on top of 1 and 2: snapshot with `getQueryData`, optimistic update with
       `setQueryData`, roll back on error, then `invalidateQueries` to reconcile.
