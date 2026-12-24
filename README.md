# react-native-utils

Used to store the common utilities for react native app

New to the API layer? Read [Why createAPI, useAPI, useQuery and generateAPI](docs/api-layer.md)
for the problems each piece solves compared with calling `fetch` directly.

## Installation

The package is private on GitHub Packages. You need read access to it and a **classic** GitHub personal
access token with the `read:packages` scope; fine-grained tokens don't work.

1. Add the token to `~/.npmrc` in your home folder. Never commit it:

   ```ini
   //npm.pkg.github.com/:_authToken=YOUR_TOKEN
   ```

2. Add this line to the `.npmrc` in your project and commit it:

   ```ini
   @gnanamoorthy-parameshwaran:registry=https://npm.pkg.github.com
   ```

3. Install it under the name your code imports, `@gnanamoorthy/react-native-utils`:

   ```sh
   npm install @gnanamoorthy/react-native-utils@npm:@gnanamoorthy-parameshwaran/react-native-utils@2
   ```

CI and cloud builds need a token too.

**Yarn 2 or later** doesn't read `.npmrc`. Set `GITHUB_PACKAGES_TOKEN` in your environment, add this to
the project's `.yarnrc.yml`, then run step 3 with `yarn add` in place of `npm install`:

```yaml
npmScopes:
  gnanamoorthy-parameshwaran:
    npmRegistryServer: "https://npm.pkg.github.com"
    npmAlwaysAuth: true
    npmAuthToken: "${GITHUB_PACKAGES_TOKEN:-}"
```

If the install fails:

- **401 or 403**: the token is missing, expired, fine-grained, or lacks `read:packages`.
- **404**: the registry line from step 2 is missing, or your account has no access to the package.

## Usage

### API client with cached queries

```ts
// src/hooks/useAPI.ts
import {createAPI} from '@gnanamoorthy/react-native-utils';

const {useAPI, useQuery, useInfiniteQuery, invalidateQueries} = createAPI({
    baseURL: 'https://api.example.com',
    staleTime: 60_000, // optional: how long data is fresh (ms); default 0 = revalidate on every mount
    cacheTime: 5 * 60_000, // optional: how long unused data stays in memory (ms); this is the default
});

export {useQuery, useInfiniteQuery, invalidateQueries};
export default useAPI;
```

```tsx
// Fresh for `staleTime`: a remount renders from cache with no request. After that, cached data is still
// shown instantly while it revalidates in the background (isFetching), until `cacheTime` drops it.
const {data, error, isLoading, refetch} = useQuery({
    queryKey: ['posts', {id}],
    queryFn: ({request}) => request<Post>({endpoint: `/posts/${id}`}),
    enabled: !!id, // optional: don't fetch until true
});

// Page-number pagination: each page caches separately; the previous page stays visible while the
// next loads. isLoading = nothing to show yet, isFetching = any request in flight.
const {data: posts, isFetching, isPlaceholderData} = useQuery({
    queryKey: ['posts', {page}],
    queryFn: ({request}) => request<Post[]>({endpoint: `/posts?page=${page}`}),
    keepPreviousData: true,
});

// Plain, uncached requests (mutations)
const {loading, request} = useAPI();
await request({method: 'PUT', endpoint: `/posts/${id}`, body: JSON.stringify(post)});

invalidateQueries(['posts', {id}]); // just this post
invalidateQueries(['posts']);       // every cached post; mounted ones refetch
```

Components on the same key share one in-flight request. The query cache is in memory only.

To fetch again when a screen regains focus, pass your navigation library's focus hook once. Screens
don't import it. A query revalidates on focus only if its data is stale, and `invalidateQueries`
refetches only the focused screen; background screens fetch when you return to them:

```ts
import {useFocusEffect} from '@react-navigation/native';

createAPI({baseURL: 'https://api.example.com', staleTime: 60_000, useFocusEffect});
```

Two more opt-in triggers revalidate the stale (or failed) queries on screen: the app returning to the
foreground, and the network coming back. The network listener is passed in too, so the package never
depends on a connectivity library:

```ts
import NetInfo from '@react-native-community/netinfo';

createAPI({
    baseURL: 'https://api.example.com',
    revalidateOnAppForeground: true,
    subscribeToNetwork: listener => NetInfo.addEventListener(state => listener(!!state.isConnected)),
});
```
Lists that load page by page as they scroll use `useInfiniteQuery`. The whole list is one cache
entry, and a refresh (pull to refresh, invalidation, stale revalidation) reloads only the first page:

```tsx
const {data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetching, refetch} = useInfiniteQuery({
    queryKey: ['posts', 'infinite'],
    queryFn: ({request, pageParam}) => request<Post[]>({endpoint: `/posts?page=${pageParam}`}),
    initialPageParam: 1,
    getNextPageParam: (lastPage, _allPages, lastPageParam) => (lastPage.length ? lastPageParam + 1 : undefined),
});

<FlatList
    data={data?.pages.flat()}
    onEndReached={() => fetchNextPage()} // safe to call repeatedly
    refreshing={isFetching && !isFetchingNextPage}
    onRefresh={refetch}
/>;
```

### Generating typed hooks from OpenAPI

```sh
npx @gnanamoorthy-parameshwaran/react-native-utils generate-client --config ./client-generator.config.json
```

See [docs/requirement.md](docs/requirement.md) for the config and the generated output.

### AI assistant skill

The package ships an [Agent Skill](https://agentskills.io) that teaches AI coding assistants how to
use `createAPI`, `useAPI`, `useQuery` and the generator. Install it into your project:

```sh
npx @gnanamoorthy-parameshwaran/react-native-utils add-skill                 # -> .claude/skills/react-native-utils
npx @gnanamoorthy-parameshwaran/react-native-utils add-skill --dir <path>    # another agent's skills directory
```

Commit the installed folder so everyone on the project gets it, and re-run the command after
upgrading the package to keep the instructions in step with the installed version.

### Project docs: decisions and test cases

Record project decisions and manual test cases from the terminal. Each is kept in one Markdown file
you can commit and serve with your docs:

| File | Holds | Commands |
|---|---|---|
| `docs/modules.md` | Modules and their screens, shared by both logs | `make:module`, `make:screen` |
| `docs/decisions.md` | Decisions, in the order they were added | `make:decision`, `find:decision` |
| `docs/test-cases.md` | A checklist for testers, then every test case in full | `make:test-case`, `find:test-case` |

```sh
npx @gnanamoorthy-parameshwaran/react-native-utils make:module Auth            # leave out the name to be asked
npx @gnanamoorthy-parameshwaran/react-native-utils make:screen Login           # asks which module it belongs to
npx @gnanamoorthy-parameshwaran/react-native-utils make:decision
npx @gnanamoorthy-parameshwaran/react-native-utils make:test-case
npx @gnanamoorthy-parameshwaran/react-native-utils find:decision auth token    # every word must match
npx @gnanamoorthy-parameshwaran/react-native-utils find:test-case not covered  # cases only tested by hand
npx @gnanamoorthy-parameshwaran/react-native-utils find:test-case '#3'         # by id
```

Choices are dropdowns: ↑/↓ to move, type to filter, Enter to select. Where several answers are
allowed, Space ticks each one. Add a module before recording anything for it, and add its screens
before writing test cases for it.

- **`make:decision`** asks for the module, title, description, status, who decided it, when it was
  decided and when it was approved.
- **`make:test-case`** asks for the module, the screens it tests, title, steps (one per line),
  expected result, which automated tests cover it (unit, integration, Maestro, or none), who wrote
  it and when.
- **`find:decision` / `find:test-case`** search every field. If one entry matches, it opens that
  entry. If several match, they are listed and you pick one. Leave the search blank to list all.

`docs/test-cases.md` opens with a `## Checklist` with one `- [ ]` item per test case. Testers tick
the cases they have run, and the ticks are kept when new cases are added. Each case below the
checklist has numbered steps and the expected result.

`--file <path>` points a command at another log, and `--modules <path>` at another modules file.
Each entry is a `## #<id> <title>` section with its fields as a list. You can edit the files by hand
as long as you keep those headings. `docs/modules.md` is rewritten when you add a module or screen,
so put notes elsewhere.

### Migrating from 1.x

- `createAPI()` now returns `{useAPI, useQuery, useInfiniteQuery, invalidateQueries}` instead of the `useAPI` hook
  itself.
- `useAPI()` returns `{loading, request}`. `cacheConfig`, `invalidateCache` and
  `invalidateCacheGroup` are gone:
    - `request({..., cacheConfig: {ttl}})` becomes `useQuery({queryKey, queryFn, staleTime})`.
    - `invalidateCache(key)` / `invalidateCacheGroup(tag)` become `invalidateQueries(queryKey)`,
      which clears every query whose key starts with it.
- `getCacheKey`, the `cache` option and the cache drivers (`MemoryCacheDriver`,
  `AsyncStorageCacheDriver`, `TaggedCacheDriver`) were removed. The query cache is in memory only.
- Regenerate clients. Generated clients are now plain API clients: their `invalidate…` helpers and
  `cacheConfig` are gone, and `x-cache-config` is ignored. Cache at page level by calling a
  generated method inside `useQuery`.

## Contributing

- [Development workflow](CONTRIBUTING.md#development-workflow)
- [Sending a pull request](CONTRIBUTING.md#sending-a-pull-request)
- [Code of conduct](CODE_OF_CONDUCT.md)

## License

MIT

---

Made with [create-react-native-library](https://github.com/callstack/react-native-builder-bob)
