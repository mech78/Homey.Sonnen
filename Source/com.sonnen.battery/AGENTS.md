# Agent Configuration Guide

This document provides essential information for AI coding agents working with this Homey app for Sonnen Batterie integration.

## Project Overview

This is a Homey app built with TypeScript that integrates with Sonnen Batterie systems. It provides capabilities for monitoring and controlling battery systems, including Time-of-Use scheduling and prognosis charging features.

## Build/Lint/Test Commands

### Build Commands
```bash
# Compile TypeScript to JavaScript
npm run build

# Clean build artifacts
rm -rf .homeybuild/
```

### Linting Commands
```bash
# Run ESLint to check for code style issues
npm run lint

# Run ESLint and automatically fix issues where possible
npm run lint:fix
```

### Testing Commands
```bash
# Run the jest unit tests (tests/ directory)
npm test

# Run tests in watch mode
npx jest --watch

# Run a single test file
npx jest tests/BackupBuffer.test.ts
```

Running a single test:
Use `npx jest tests/SomeFile.test.ts` directly; `npm test` runs all suites. On-device verification is still done through Homey's app development framework:
1. Install the app on a Homey device or simulator
2. Find more Homey CLI documentation: https://apps.developer.homey.app/the-basics/getting-started
3. Use Homey CLI for development testing:
```bash
# Install Homey CLI if not already installed
npm install --global --no-optional homey

# Run the app in development mode in WSL/Linux & Docker
homey app run

# Run the app in development mode without Docker
homey app run --remote

# Validate app structure against the strictest (publish) rules,
# offline and without modifying tracked files
homey app validate --level publish

# Package the app offline into .homeybuild/ (no login, no deploy)
homey app build
```

## Code Style Guidelines

### Imports
1. Use ES6 import/export syntax consistently
2. Import ordering:
   - External libraries (e.g., 'homey', 'underscore', 'axios')
   - Internal modules (relative paths)
3. Group related imports with blank lines
4. Avoid default exports; prefer named exports
5. Use destructuring imports when importing specific functions/objects

Example:
```typescript
import Homey from 'homey';
import _ from 'underscore';

import { SonnenState } from '../../domain/SonnenState';
import { LocalizedError } from '../../domain/LocalizedError';
```

### Formatting
1. Use 2-space indentation (as per ESLint config)
2. Line width: 100 characters maximum
3. Always use semicolons
4. Trailing commas in multi-line object/array literals
5. Space after keywords: `if (condition)` not `if(condition)`
6. Spaces around operators: `a = b + c` not `a=b+c`
7. Opening braces on same line:
```typescript
if (condition) {
  // code
}
```

### Types
1. Use TypeScript strict mode (enabled in tsconfig.json)
2. Explicitly type all function parameters and return values
3. Prefer interfaces over types for object shapes
4. Use `readonly` for properties that shouldn't change
5. Use union types for constrained string/number values
6. Avoid `any` type unless absolutely necessary (ESLint warns on usage)
7. Use `unknown` instead of `any` for error handling

### Naming Conventions
1. Use PascalCase for classes, interfaces, and types
2. Use camelCase for variables, functions, and methods
3. Use UPPER_SNAKE_CASE for constants
4. Use descriptive names; avoid abbreviations unless widely understood
5. Boolean variables should start with `is`, `has`, `should`, etc.
6. Event handlers should start with `on` (e.g., `onInit`, `onSettings`)
7. Async functions should be prefixed with `async` or clearly indicate they're asynchronous

Examples:
```typescript
// Classes and interfaces
class BatteryDevice extends SonnenDevice {}
interface SonnenStateConfig {}

// Variables and functions
const batteryPullInterval = 30;
function loadLatestState(): Promise<SonnenState> {}

// Constants
const MODE_TIME_OF_USE = "10";

// Booleans
const isScheduleEmpty = schedule.trim() === '';
```

### Error Handling
1. Use the custom `LocalizedError` class for domain-specific errors that need localization
2. Throw errors with descriptive messages
3. Catch errors at appropriate levels
4. Log errors appropriately using `this.log()` or `this.error()` in device/driver classes
5. Use the `LocalizationService` to properly handle localized error messages
6. Don't swallow errors silently

Example:
```typescript
try {
  await this.createSonnenBatterieClient().setOperatingMode(newOperatingMode);
} catch (error) {
  LocalizationService.getInstance().throwLocalizedError(error);
}
```

### Device/Driver Structure
1. Extend appropriate Homey base classes (`Homey.Device`, `Homey.Driver`, `Homey.App`)
2. Implement lifecycle methods: `onInit()`, `onUninit()`, `onDeleted()`
3. Use `this.homey.setInterval()` and `this.homey.clearInterval()` for timers
4. Store state in `this.homey.settings` for persistence
5. Register capability listeners with `this.registerCapabilityListener()`
6. Use `this.setCapabilityValue()` to update device capabilities

### Domain Layer
1. Separate business logic into domain classes
2. Use value objects for complex data structures
3. Keep domain classes independent of Homey APIs
4. Use services for cross-cutting concerns like localization

### Async/Await
1. Prefer async/await over callbacks
2. Handle promise rejections appropriately
3. Use Promise.all() for concurrent async operations when possible

Example:
```typescript
const [latestDataJson, statusJson, configurationsJson] = await Promise.all([
  client.getLatestData(),
  client.getStatus(),
  client.getConfigurations()
]);
```

## Project-Specific Patterns

### Localization Pattern
The project uses a `LocalizationService` singleton pattern:
```typescript
LocalizationService.getInstance().throwLocalizedError(
  new LocalizedError("error.validation.invalid_ip_format")
);
```

The app is localized in **5 languages: en, nl, de, da, sv**. When adding any user-facing string, provide it in all 5 languages:
- Locale keys: add to every file in `/locales/` (all locale files must keep identical key sets).
- Compose sources: capability titles in `.homeycompose/capabilities/`, flow cards and driver names in `drivers/*/driver*.compose.json`, app name/description in `.homeycompose/app.json` — add the new language key wherever `en`/`da` blocks exist.
- Changelog: every new entry in `.homeychangelog.json` must include the note in all 5 languages, matching the style of existing entries (short, imperative; product names, technical terms and version references stay untranslated).
- `app.json` is a generated build artifact — regenerate it (see Development Workflow) after changing compose language strings; never hand-edit it.

### Wording consistency (capability titles vs. app texts)
The capability titles in `.homeycompose/capabilities/*.json` are the app's canonical
terminology (e.g. de/nl "Autarkie", en "Self-supply" for the autarky capability — the en
spelling "Selfsupply" was fixed in v3.1.2). When adding a new feature (widget, flow card,
settings page, insights label) that surfaces an existing concept:

- **Consider reusing the capability's exact wording first** — copy the title strings
  verbatim into the feature's locale keys, so the same concept never gets two different
  names in one app. When in doubt, check the existing titles with
  `jq -c '.title' .homeycompose/capabilities/*.json`.
- **A different term is acceptable when a concrete need overrules it** — e.g. widget
  dashboards need shorter labels ("Netz" instead of "Netzbezug") or size-adapted wording.
  Such deviations are fine, but they should be a deliberate choice per language, not
  accidental drift. Watch for small divergences (capitalization, hyphenation, one-word vs
  two-word forms) — those are drift, not adaptation, and should be fixed on either side.
  The flip side: the same quantity always gets the same term. The energy-flow widget's
  live autarky caption reuses the household device's autarky titles verbatim ("Autarkie",
  "Self-supply", …) — it is the same ratio (100 × (1 − grid import / consumption)),
  instantaneous instead of energy-integrated; the live view makes the time basis implicit,
  so no second term is invented for it.
- **For capability values (enum states), check the SDK first** — Homey already ships
  official localized titles for every system capability in
  `node_modules/homey-lib/assets/capability/capabilities/<id>.json` (`values[].title`,
  plus `title` for the capability itself). Copy those strings verbatim before writing
  your own — our own variants (de "Lädt" instead of the SDK's "Wird geladen") once caused
  device-tile and widget wording to diverge. Deviating is then only acceptable when the
  SDK has no entry for an app language, or when a concrete sizing need overrules it as
  above.

### State Management
Device state is managed through the `SonnenState` class and persisted using Homey settings:
```typescript
this.homey.settings.set('deviceState', this.state);
const storedState = this.homey.settings.get('deviceState');
```

### API Client Usage
API interactions are encapsulated in the `SonnenBatterieClient`:
```typescript
const client = this.createSonnenBatterieClient();
const latestDataJson = await client.getLatestData();
```

### REST API Reference (openapi.json)
If `openapi.json` is present in the app root (git-ignored, so it may not exist on fresh clones), use it as the authoritative reference when implementing or extending `SonnenBatterieClient` — it documents endpoint paths, request/response payload shapes and Auth-Token usage (e.g. `GET /api/v2/latestdata`). Prefer its field names when parsing API responses or deciding how to access a new endpoint.

Note that `openapi.json` is proprietary sonnen content and deliberately excluded via `.gitignore` (`/openapi.json`). If the file is missing, ask the user to provide it rather than guessing API details. Do not commit or push it.

### sb CLI for ad-hoc API queries
Use the `scripts/sb` CLI (app folder, next to this file) for ad-hoc queries against the local sonnenBatterie REST API: `sb endpoints [pattern]` lists documented endpoints, `sb show <path>` prints one endpoint's spec, and `sb curl <path> [METHOD] [JSON-BODY]` performs an authenticated request (pipe to `jq`). It resolves the battery hostname automatically (`sb host`) and injects the Auth-Token from `~/.config/sonnen/token` without ever printing it — never read, print, or echo that token; it is protected by deny rules in `.opencode/opencode.json`.

## Homey-Specific Considerations

1. Follow Homey app structure conventions
2. Use `.homeycompose/` for capability definitions
3. Place driver-specific assets in driver folders
4. Use Homey's built-in logging: `this.log()`, `this.error()`
5. Respect Homey's lifecycle methods and event system

## ESLint Rules Summary

Key enforced rules from eslint.config.js:
- No unused variables (variables prefixed with `_` are ignored)
- Prefer const over var
- Use arrow functions where appropriate
- No duplicate imports
- Console usage generates warnings
- Strict equality (===) enforcement
- Curly braces required for all blocks

## Development Workflow

1. Make changes to TypeScript files (and compose sources, see below)
2. Run `npm run lint` to check code style
3. Run `npm run build` to compile
4. Run `homey app validate --level publish` from `Source/com.sonnen.battery/` — it works offline (no Homey login), re-merges the compose layer in memory, compiles TypeScript and applies publish-level manifest validation (the same check the GitHub Actions CI in `.github/workflows/ci.js.yml` enforces) without modifying any tracked file. Skip this step when the immediate next action is `homey app run` or `homey app install` — both validate implicitly, so a separate run would only delay the deployment (the publish-level check then happens remotely via CI on push)
5. If compose sources were changed, verify `homey app build` produces no diff to the committed `app.json` — or commit the regenerated `app.json` together with the compose change (see below)
6. Test using Homey CLI or deploy to device
7. Commit changes with descriptive messages

### Lint gate (mandatory before every commit)

The workflow fails CI when `npm run lint` reports **any error**, so never commit with one. Verify the gate by reading the summary line of the lint output — the line starting with `✖`:

```text
✖ 28 problems (0 errors, 28 warnings)   ← 0 errors here = gate passed
```

Two traps to avoid:

- Do **not** judge the result by the line `0 errors and N warnings potentially fixable with the --fix option` — it only counts auto-fixable issues. Non-fixable errors (e.g. `no-duplicate-imports`) are invisible there while still failing CI.
- Warnings do not fail CI (the lint script has no `--max-warnings` flag), but keep them from growing: new `no-explicit-any` warnings in changed code should be fixed or explicitly justified.

The commit is only made once the summary line shows `0 errors`. If an error appears, fix it (or fold the changed imports into one statement etc.) and re-run — do not push expecting CI to tolerate it.

### Generated manifest (`app.json`)

`Source/com.sonnen.battery/app.json` is **generated**: `homey app install` and `homey app run` merge the compose layer (`.homeycompose/**`, `drivers/*/driver*.compose.json`) and write the result back into `app.json`. Consequences:

- Never hand-edit `app.json`; treat it as a build artifact. Fix compose sources instead.
- When `homey app install`/`run` produces a modified `app.json`, the regenerated file belongs in the same commit that changed the underlying compose sources.
- The `.homeybuild/` directory is a local build artifact and stays uncommitted.
- `homey app build` packages the app offline (no login) into `.homeybuild/` without touching tracked files — useful as a pre-commit sanity check.

## Troubleshooting Tips

1. If device state isn't persisting, check `saveDeviceState()` calls
2. For connection issues, verify IP settings and network connectivity
3. For capability errors, check `.homeycompose/` definitions
4. For localization issues, verify keys in `/locales/` JSON files