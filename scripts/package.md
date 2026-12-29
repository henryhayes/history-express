# How to use `package.mjs`
For History Express, open PowerShell in the project directory.

```
Set-Location "C:\Development\SMC Gateway Apps\Intaverge History"
```

First time only

Install the dependencies.

```
npm ci
```

Create a release

```
npm run package
```

This runs scripts/package.mjs automatically using the configuration in package.json.

Recommended Workflow

```
npm test
npm run package
npm run smoke
npm run test:session
npm run stress
```

Run the commands from the History Express directory. The last three commands exercise the ZIP on disk. Rebuild after source changes or the browser tests will exercise the previous build. Set the `CHROME` environment variable if Chrome is installed elsewhere. These tests launch local headless Chrome against synthetic responses and require no customer login.

| Command | Coverage |
| --- | --- |
| `npm test` | Report logic, access filtering, registration inference, dates, cache reuse, dashboard layout and brand contrast. |
| `npm run package` | Uses the name, version, inclusion list and minification flag in `package.json`. Checks JavaScript syntax before and after minification, then verifies each archived entry against its packaged bytes. |
| `npm run smoke` | Exercises widths 1366, 1280, 1181, 768, 390 and 320, including short-screen scrolling, active navigation colours and scoped reports. |
| `npm run test:session` | Sign-in, restricted access, expired session, outage recovery and sign-out at desktop and phone sizes. |
| `npm run stress` | Exercises 266,000 synthetic recording records, cache reuse after reload, access changes and clearing. Timings describe the test machine only. |

For 1.0.0 the generated file is `release/history-express-v1.0.0.zip`. Rebuilding replaces that local file. Check the embedded version and confirm the top level contains `index.html`, `package.json`, `_settings.default` and `assets/` directly. Keep local settings, credentials, test fixtures and notes outside the archive. The packager includes the entire assets tree. Review its contents before packaging.

Upload the ZIP as an SMC Gateway WebApp and retain the site's `_settings` separately. Packaging does not install the WebApp. Use the [acceptance checklist](../DEVELOPMENT_NOTES.md#on-gateway-acceptance-checks) after installation.
