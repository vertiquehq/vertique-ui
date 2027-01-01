# Contributing to Vertique UI

Start with the [shop returns application](examples/standalone/README.md) to see how an application
uses the components. The [authoring guides](docs/README.md) explain how to build a view or package.

For a bug, include the affected component, browser, framework version, a minimal reproduction with
sample data, and the behavior you expected. For security issues, follow the [private reporting instructions](SECURITY.md).
For a proposed API change, describe the application use case in an issue before investing in a large change.

## Set up the workspace

Use Node.js 24.24.0 and pnpm 10.34.10 to match CI. The Java build targets Java 21 and CI uses JDK 25.
Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @vertique/example dev
```

For interactive component development run `pnpm storybook`. See the [catalogue](catalogue/README.md)
for the theme, language and direction controls.

## Check a change

Add a regression test that fails before the fix. Run the relevant tests while editing, then use the
[CI workflow](.github/workflows/ci.yml) for the full check. The order matters because consumer tests
build the browser fixtures and Maven packages the JavaScript assets.

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm test:consumer
pnpm build ui-core
./mvnw -B -ntp clean verify
pnpm test:examples
pnpm build:storybook
pnpm build:example
node tooling/check-distribution.mjs
pnpm exec playwright install chromium firefox webkit
VERTIQUE_BROWSERS=chromium,firefox,webkit pnpm test:browser
```

For a UI change, check keyboard use, focus, narrow layouts and both color schemes.
For changes to properties or events, check the [standalone hosts](tests/frameworks/src).
Keep authentication, requests and business rules in the host. Include the relevant guide, story and
package reference in the same change when the public behavior changes.

## Submit a pull request

Use a topic branch and target `main`. Explain the problem, what changed, how you verified it and any
checks you could not run. Include a small example for a new API. Leave generated builds and local
credentials out of Git. Submit only code you have the right to contribute under the [MIT License](LICENSE)
and retain the notices for third-party material.

## Maintainer releases

Follow the [release checklist](RELEASING.md) to rehearse both distribution channels.
