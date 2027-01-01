# Vertique UI guides

Two routes through the same packages. Pick by what you are doing today.

| You want to… | Start here | You finish with |
| --- | --- | --- |
| **Use** the packages in an application | [Use 1 · Your first application](use/1-first-application.md) | A running page with a themed console, a table, a form and your own view |
| **Build** a view or a component module of your own | [Build 1 · Your first view](build/1-first-view.md) | A view that mounts beside the packaged ones, disposes cleanly and is tested |

Every code sample is a file you can read and run. The [standalone example](../examples/standalone/README.md) is the
application these guides build, and the [catalogue](../catalogue/README.md) shows every element in every state. Both import
the packages by their public names, exactly as your application does.

## Use the packages

1. [Your first application](use/1-first-application.md): install, theme, context, console, one view.
2. [Forms and tables](use/2-forms-and-tables.md): generated forms, server problems, a table whose rows the server orders.
3. [Session, access and language](use/3-session-access-language.md): credentials, expiry, capabilities, revocation, locale.
4. [Serve the assets from Java](use/4-serve-from-java.md): Maven jars, `UiAssets`, a strict content security policy.
5. [Theme and brand](use/5-theme-and-brand.md): the default look, a scoped theme in light, dark and system mode, fonts, contrast.

## Build your own

1. [Your first view](build/1-first-view.md): `defineView`, `withUiContext` in plain DOM or Lit, registration and cleanup.
2. [A component module](build/2-component-module.md): package layout, a register function, exports, a classpath pack.
3. [Test, document and ship](build/3-test-document-ship.md): tests that need no browser, stories, accessibility, packing.

## Conventions used throughout

- **Context.** Everything an element needs from the host arrives as one `UiContext`, assigned to a JavaScript property named
  `context`. Never put it in markup, and never put a token in it.
- **Capabilities.** An *action* is an exact string your application defines, for example `shop.returns.read`. You pass only the
  actions this person holds *and* your server offers. An element hides what it was not granted; the server decides again on
  every request.
- **No hidden I/O.** Elements read when they are shown or when the person asks. They do not poll, and they never repeat a write.
- **No auto-registration.** Importing a package defines nothing. Call its `register…()` function once; calling it again is harmless.
- **Events mean intent.** Elements raise bubbling, composed events after a person acts. Setting a property from your router
  raises no event.
- **Toolchain.** Node 24.15 or later and pnpm 10.34.10 to build from source. The Java route needs neither.

## Releases

Install the [npm packages](use/1-first-application.md) or serve [prebuilt assets from Maven Central](use/4-serve-from-java.md).
Keep all UI packages on the same [release](https://github.com/vertiquehq/vertique-ui/releases).
