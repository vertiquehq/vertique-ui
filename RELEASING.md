# Releasing Vertique UI

A single Foundation run supplies both registries. The UI version is independent of the Java framework version.
Keep all workspace manifests private. Only the nine tarballs in the candidate have public package metadata.

## One-time npm setup

1. Sign in at [npm](https://www.npmjs.com/login), verify the email and enable two-factor authentication. Save recovery codes outside the repository.
2. Check the [Vertique organization](https://www.npmjs.com/settings/vertique/members). If unclaimed, [create it](https://www.npmjs.com/org/create) as `vertique` on the free public plan. If someone else owns the scope, stop and resolve ownership before releasing.
3. Use Node 24.24 and npm 11.19 as in CI. Run `npm login --auth-type=web --registry=https://registry.npmjs.org/`, then `npm whoami` and `npm org ls vertique`. Verify permission to create public packages. Never copy a login token into Actions.
4. Configure the GitHub environment `npm-production` for main only with required reviewer approval. Grant the release workflow no npm token.

## Rehearse without uploading

From a clean checkout run the checks in [Foundation](.github/workflows/ci.yml), including the consumer tests that produce the input archives. After the Java and browser checks, run:

```sh
node tooling/release.mjs
dir=target/release
sha=$(git rev-parse HEAD)
digest=$(shasum -a 256 "$dir/candidate.json" | cut -d' ' -f1)
node tooling/npm-release.mjs rehearse "$dir" "$sha" "$digest"
```

Only a successful main push produces the downloadable `ui-candidate` artifact. For release, copy the run ID, full commit and manifest digest from the successful run. Download that artifact into an empty directory with `gh run download "$run" -n ui-candidate -D candidate`. Run the rehearsal again with `candidate` and the recorded SHA and digest. Never substitute a local rebuild. Review the license, bundled notices and artifact inventory.

## First release

Wait for owner clearance, public repository visibility and successful Central validation of the same candidate. **Staging a previously unused name publishes a public placeholder immediately.** See [npm staged publishing](https://docs.npmjs.com/staged-publishing/).

As the authenticated maintainer, from the reviewed checkout run `node tooling/npm-release.mjs stage candidate "$sha" "$digest"`. This first interactive stage does not have GitHub provenance. Review the staged tarballs against the approved hashes before approving with 2FA on npm. Approve core first, then i18n and design, components, forms, table, console, testing and build. Confirm publication of each prerequisite before approving dependents.

For each of those nine packages open Settings → Trusted publishing → GitHub Actions. Set owner `vertiquehq`, repository `vertique-ui`, workflow `npm-stage.yml`, environment `npm-production`. Allow staging only. Disable direct publish and dist-tag management for the workflow. Require 2FA and disallow publishing tokens. See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).

## Subsequent releases and recovery

Before staging, sign in to npm as a maintainer and check each package separately.

```sh
for package in \
  @vertique/ui-core @vertique/ui-i18n @vertique/ui-design \
  @vertique/ui-components @vertique/ui-forms @vertique/ui-table \
  @vertique/ui-console @vertique/ui-testing @vertique/ui-build
do
  echo "$package"
  npm trust list "$package" || break
done
```

Each entry must name `vertiquehq/vertique-ui`, `npm-stage.yml` and `npm-production`.
The CLI prints `stage publish` for the single staging permission. Stop if any entry is missing,
has extra permissions or could not be read.

Run **Stage reviewed npm packages** on main with the Foundation run ID and digest. The GitHub-hosted job requests provenance. Approve each staged package separately. If a batch stops, inspect the staged and published versions first. Supply a single missing suffix such as `forms` to the workflow or as the last CLI argument. Never replace a published version. Stop on any digest mismatch.

After both registries publish, run `node tooling/npm-release.mjs verify candidate "$sha" "$digest"` to compare anonymous downloads to the approved hashes. Install all nine exact versions in a fresh project without credentials and repeat the import check from CI. Verify the Central files and a fresh Java consumer before creating the signed-off version tag at the approved commit and announcing availability.
