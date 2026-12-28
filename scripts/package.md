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