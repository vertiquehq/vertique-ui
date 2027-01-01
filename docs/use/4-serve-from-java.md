# Use 4 · Serve the assets from Java

**Goal:** serve the console and its views from a Java application with **no Node installation and no frontend build** on the
application side. The Maven jars carry prebuilt, checksummed files. A small class validates them at start-up and hands your web
layer immutable bytes.

**You need:** Java 21 or later, a web layer that can answer a GET (any: a JDK `HttpServer` is enough) and an API with your
authentication.

## 1 · Add the jars

Give every UI artifact the **same version**. A mixed set is rejected at start-up.

```xml
<properties>
  <vertique.ui.version>0.1.0</vertique.ui.version>
</properties>

<dependencies>
  <dependency>
    <groupId>dev.vertique.ui</groupId>
    <artifactId>vertique-ui-console</artifactId>
    <version>${vertique.ui.version}</version>
  </dependency>
  <dependency>
    <groupId>dev.vertique.ui</groupId>
    <artifactId>vertique-ui-table</artifactId>
    <version>${vertique.ui.version}</version>
  </dependency>
  <dependency>
    <groupId>dev.vertique.ui</groupId>
    <artifactId>vertique-ui-forms</artifactId>
    <version>${vertique.ui.version}</version>
  </dependency>
</dependencies>
```

| Artifact | Pack slug | Adds |
| --- | --- | --- |
| `vertique-ui-core` | `ui-core` | Context, locale, transport and the `UiAssets` class. Always selected |
| `vertique-ui-i18n` | `ui-i18n` | Optional. Select this pack and import `createLocaleContext` from its `index.js` for translated messages. |
| `vertique-ui-design` | `ui-design` | Tokens, icons and `theme.css` |
| `vertique-ui-components` | `ui-components` | `withUiContext`, `sharedStyles()`, `icon` and the confirmation dialog |
| `vertique-ui-forms` | `ui-forms` | `<vertique-form>` |
| `vertique-ui-table` | `ui-table` | `<vertique-table>` |
| `vertique-ui-console` | `ui-console` | `<vertique-console>` |

A pack's slug is its npm name without `@vertique/`. Only `vertique-ui-core` contains Java; the other six are resource-only.
A pack lists the packs it requires, and `UiAssets` selects those for you. A pack holds its linked ES modules and a checksummed `manifest.properties`. A pack with built-in messages also holds `messages.en.json`, the English source catalogue (id to English text and translator description), served as `application/json; charset=utf-8`. Hand it to translators or check a translation pack against it with `formatjs verify`.

## 2 · Select the packs once, at start-up

```java
UiAssets assets = UiAssets.of("ui-console", "ui-forms", "ui-table");   // ui-core and required packs are included
UiAssets.Mount mount = assets.mount("/app/assets/");                    // your path prefix

mount.url("ui-console", "index.js");     // "/app/assets/<hash>/ui-console/index.js"
mount.url("ui-design", "theme.css");     // the optional host stylesheet
mount.base();                            // "/app/assets/<hash>/"
```

`UiAssets.of` reads every selected pack once and **throws `UiAssetsException` for anything wrong**: a pack that is not on the
classpath or is on it twice, a corrupt or hand-edited manifest, a checksum that differs, a version that differs from the others, a
pack built for another core major. A bad deployment fails when the process starts, never on a request.

`compositionHash()` is 32 hex characters and changes whenever any selected pack, version or byte changes. It is the first path
segment of every asset URL, so a new release has new URLs and each file can be cached as immutable.

## 3 · Serve the bytes

```java
Optional<UiAsset> asset = mount.find(rawRequestPath);   // exact allowlist lookup; no decoding, no file system
```

Pass the raw request path with the query string removed. `find` returns empty for anything that is not an allowlisted file of a
selected pack, so a path trick finds nothing. For a hit, `asset.headers()` gives `Content-Type`, `Content-Length`,
`Cache-Control: public, max-age=31536000, immutable`, a strong `ETag` and `X-Content-Type-Options: nosniff`. `content()` is a
read-only `ByteBuffer`; `bytes()` is a copy.

Your layer must accept **GET and HEAD** only, answer `304` when `If-None-Match` matches the `ETag`, answer `404` for an empty
result, and send nothing else. The library registers no route and never reads a session.

## 4 · Serve the entry page yourself

Three things are **yours**, never part of a pack, and must be `no-store` or `no-cache`: the HTML page, the bootstrap script and the
content security policy header.

```html
<script type="application/json" id="app-config">{"assets":"/app/assets/<hash>/"}</script>
<link rel="stylesheet" href="/app/assets/<hash>/ui-design/theme.css">
<script type="module" src="/app/bootstrap.js"></script>
```

The JSON block is data, so a policy with no inline script accepts it. The bootstrap module reads it, imports the packs by URL and
does what [Use 1](1-first-application.md) does: build the context, register, assign properties, mount.

```js
const { assets } = JSON.parse(document.getElementById('app-config').textContent)
const { createUiContext } = await import(`${assets}ui-core/index.js`)
const { registerConsole } = await import(`${assets}ui-console/index.js`)
```

A policy that works for the packs, with nothing inline and nothing remote:

```text
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'
```

## Build the jars from source

The packs are produced by the frontend build and then wrapped by Maven. Both steps are needed once per release:

```bash
pnpm install --frozen-lockfile
pnpm build                                    # writes dist/ and dist-java/ for every package
./mvnw -ntp clean verify                      # validates every pack and builds the seven jars
```

The Maven build fails in `validate` when a module's `dist-java/META-INF/vertique-ui/<slug>/manifest.properties` is missing, and
its pack test fails when the listing differs from the manifest, an import leaves its own pack or `ui-core`, or a file type is not
allowed (source maps and declaration files are rejected). The application that depends on the jars needs none of this.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `UiAssetsException` at start-up naming a pack | Jar missing, or the same pack on the classpath twice | Depend on each pack once. Check a fat jar did not duplicate it |
| `UiAssetsException` about versions or core major | Different `vertique.ui.version` values | Use one property for every artifact |
| 404 for a file that exists in a jar | Query string left on, path decoded, or no hash segment | Strip the query, pass the raw path, build URLs with `mount.url` |
| Stale UI after a release | Entry page or bootstrap cached | Serve both `no-store`: only `find` bytes are immutable |
| Blank page and policy violations | Inline script or style, or a remote URL | Keep scripts and styles external and same-origin |

## What this does not do

It adds no REST route, no session endpoint and no authentication. Your application's routes, tokens and permission model stay as
they are: see [Session, access and language](3-session-access-language.md).
