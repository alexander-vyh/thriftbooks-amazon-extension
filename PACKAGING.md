# Firefox AMO Packaging

This package updates the [public desktop Firefox listing](https://addons.mozilla.org/en-US/firefox/addon/thriftbooks-link-on-amazon/). The version and minimum Firefox version come from `manifest.json`. It does not include the separate Chrome manifest or constitute a Chrome release.

## Prepare the Upload

1. From the repository root, run:

   ```sh
   sh scripts/package-firefox.sh
   ```

   The script prints the path to `dist/firefox/thriftbooks-link-on-amazon-<version>.zip`. Use the ZIP as-is; do not rename it to `.xpi` or ZIP the whole checkout.
2. Run `unzip -l` on that ZIP. Check that `manifest.json` is at the ZIP root, the runtime files and license and privacy notices are present, and no Chrome manifest or development files are included.
3. Run the [fixture checks and Firefox smoke steps](TESTING.md) using the actual ZIP for the temporary installation. Temporary installation does not verify the normal installation prompt.

## Release to Firefox Add-ons

1. Bump `version` in `manifest.json` in the PR that should ship. PRs and pushes to `main` run the tests and lint the packaged ZIP.
2. Merge to `main`. If publishing is enabled, GitHub Actions submits the ZIP to the existing listing only when its version is newer than Mozilla's current and latest submitted versions. An unchanged version or a rerun for a version already awaiting review does not upload again.
3. Check the version in [AMO Developer Hub](https://addons.mozilla.org/en-US/developers/addon/thriftbooks-link-on-amazon/versions). A successful submission is not a public release; Mozilla still handles review and signing.

### Enable publishing once

In [Mozilla API Credentials](https://addons.mozilla.org/en-US/developers/addon/api/key/), get credentials for an account that can manage the listing. In the GitHub repository's **Settings → Secrets and variables → Actions**, add repository secrets `AMO_JWT_ISSUER` (JWT issuer) and `AMO_JWT_SECRET` (JWT secret). Then set the repository variable `AMO_PUBLISH_ENABLED` to `true`. Leave that variable unset to test and lint without uploading. To retry after setup or a failed upload, run **Firefox Add-ons** from the Actions tab on `main`.

To submit manually instead, open the existing listing in Developer Hub, upload a new version as desktop Firefox only, and submit it for review. See [Mozilla's submission guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/). For Chrome development, see the [separate unpacked setup](TESTING.md#chrome-development-only).
