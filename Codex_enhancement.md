# Codex Enhancement Report: `weather-comparison-app` (오늘어때)

This report is written to be directly actionable by another AI agent. It starts from the markdown docs (`README.md`, `release_strategy.md`) to confirm the product goal, then reviews the implementation in `src/`.

## 1) Goal And Concept (From Markdown Docs)

**Product goal**
- Ship a **zero-maintenance, serverless Android app** (Google Play) at **$0 cost**: no backend servers, no paid API keys. (`README.md`)
- Web stack (**Vite + React**) packaged as an Android app via **Capacitor**. (`README.md`, `release_strategy.md`)

**User value proposition**
- “Data-first” weather apps → “**feeling-first**” with **friendly Korean** copy.
- Comparative framing: “25°C” → “**2°C warmer than yesterday**”.
- Hyper-local: **GPS-based** coordinates.
- Cultural layer: **24절기 (24 solar terms)** with “days left/ago”.

**Stated current status**
- Core UI is mobile-first glassmorphism; includes current weather card, briefing, 30-minute interval list.
- Uses Open-Meteo API; has an “accuracy check” feature.
- Radar map removed; CSP + timeouts + ErrorBoundary added.

## 2) Repository Snapshot (What’s Actually Here)

**Tech**
- React 19 + Vite 7 + Capacitor 8 (`package.json`)
- ESLint flat config (`eslint.config.js`)
- Capacitor config already present (`capacitor.config.json`)
- Android project already exists in `android/` (so README “next steps” is partially outdated)

**Key runtime files**
- `src/App.jsx`: main screen, caching, location flow, modal, and a large amount of app CSS injected at runtime.
- `src/services/weatherService.js`: Open‑Meteo fetch, 30-minute derivation, solar terms logic, weather code mapping.
- UI components: `src/components/*.jsx` (CurrentWeather, SmartTimeline, ForecastVerification, WeatherGraph, ErrorBoundary).

**Repo hygiene concerns (integrity / release risk)**
- `android/local.properties` exists in the repo tree even though it must not be committed. This is a strong signal it may be tracked already. (`android/local.properties`)
- `node_modules/` and `dist/` directories exist in the project tree even though they’re in `.gitignore`. This often means they were committed previously (or created locally but still present). (`.gitignore`, filesystem)

## 3) Findings (Code Quality, UI/UX, Integrity)

### 3.1 Code Quality And Maintainability

**A. CSS strategy is the biggest maintainability problem**
- Multiple components inject CSS via `<style dangerouslySetInnerHTML={{__html: ...}} />`:
  - `src/App.jsx`
  - `src/components/CurrentWeather.jsx`
  - `src/components/ForecastVerification.jsx`
  - `src/components/WeatherComparison.jsx`
  - `src/components/WeatherGraph.jsx`
- Downsides:
  - Hard to diff/review; duplication across components; no static analysis/formatting.
  - Style tags are re-created during renders (performance + memory overhead).
  - Forces a relaxed CSP (`'unsafe-inline'`) which lowers security posture.
- Existing global CSS already exists (`src/styles/global.css`, `src/App.css`) but is not the single source of truth.

**B. `App.jsx` is monolithic**
- `src/App.jsx` mixes:
  - data fetching + caching + permission management
  - view composition
  - modal behavior
  - large CSS blob
- This makes it difficult to test, reason about edge cases, or replace individual UX pieces.

**C. Data model and naming are inconsistent**
- `weatherService` returns both `current.condition` and `current.description` with the same value. (`src/services/weatherService.js`)
- Component props sometimes use `data` (current), sometimes use `today`/`yesterday` arrays. Consider a single typed “WeatherModel”.

**D. Unused/legacy code exists**
- `src/components/WeatherComparison.jsx` is not referenced by `src/App.jsx` currently.
- `leaflet` and `react-leaflet` appear unused in `src/` (no references found), likely leftover from removed radar-map feature. (`package.json`)

### 3.2 UI/UX Review

**What’s already strong**
- Clear primary flow: current conditions + “briefing” + expandable detail.
- Location selection modal with quick city picks.
- Graph interaction supports touch.

**Key UX gaps**
- **No explicit “Last updated” / cache freshness indicator** even though SWR caching is central to the product story. The user can’t tell if data is stale.
- **Modal accessibility**:
  - No focus trapping, no `Escape` key close, no ARIA attributes.
  - Overlay click closes modal; good, but keyboard support matters (especially for web preview).
- **Loading and error states** exist, but error UI conflates “offline”, “permission denied”, and “API failure”.
- **Typography inconsistency**:
  - `src/styles/global.css` imports Inter from Google Fonts.
  - Inline CSS in `src/App.jsx` sets `font-family: 'Pretendard'` without bundling it, causing unpredictable fallback.
- **Touch vs scroll conflict risk**:
  - `WeatherGraph` uses `touch-action: none`, which can block vertical scroll in the graph area. (`src/components/WeatherGraph.jsx`)

### 3.3 Data Integrity (Correctness, Trust, Non-Deceptive UX)

**Most important integrity issue: “forecast verification” is currently simulated**
- `forecastedProb` and `forecastedTemp` are generated using `Math.random()` inside `processWeatherData`. (`src/services/weatherService.js`)
- Consequences:
  - Verification UI in `src/components/ForecastVerification.jsx` can display “accuracy” claims that are not based on real historical forecasts.
  - This can *reduce* user trust if discovered, and it is risky for store reviews.

**Solar terms accuracy**
- 24절기 are represented with fixed month/day. In reality they can vary slightly by year (astronomical calculation). Current approach is acceptable as “approximate cultural label”, but the UI copy should avoid implying strict astronomical accuracy.

**Cache integrity**
- Cache stores only the raw data and location label; no `updatedAt`, no schema version, no TTL/expiry. (`src/App.jsx`)
- This allows a multi-day stale cache without user awareness.

**Permission-denied integrity**
- When permissions are denied, the code falls back to Seoul. That is acceptable UX, but it should be disclosed in UI (“서울 기준 (위치 권한 없음)”) and the app should offer a clear path to re-enable permissions.

### 3.4 Security And Privacy

**CSP**
- `index.html` includes CSP with `'unsafe-inline'` and `'unsafe-eval'`. (`index.html`)
- Some of this may be required for dev, but production should remove `'unsafe-eval'` at minimum and ideally avoid `'unsafe-inline'` by removing runtime-injected style tags.
- CSP allows external image/connect sources for radar map providers that are no longer used (attack surface + privacy surface).

**`dangerouslySetInnerHTML` usage**
- It’s used only for CSS strings (not user input), so XSS risk is low, but it forces policy relaxation and complicates auditing.

**Location privacy**
- GPS is used; ensure the app has:
  - clear disclosure text (“정확한 위치는 기기 내에서만 사용, 서버 저장 없음”)
  - ability to use city presets without location permission

## 4) Prioritized Enhancement Backlog (AI-Agent Friendly)

### P0 (Release/Trust Blockers)

1. **Remove simulated forecast verification (integrity)**
   - Files: `src/services/weatherService.js`, `src/components/ForecastVerification.jsx`
   - Option A (recommended): Remove verification UI entirely until real forecast history is implemented.
   - Option B: Persist “forecast at time-of-fetch” locally per day, then compare next day against observed/historical.
   - Acceptance criteria:
     - No `Math.random()` in weather modeling.
     - App never claims “forecast was right/wrong” unless based on stored or sourced data.

2. **Fix repo hygiene: ensure local/derived artifacts aren’t tracked**
   - Files: `android/local.properties`, `node_modules/`, `dist/`, `android/.idea/`, `android/build/`
   - Actions:
     - Confirm what is tracked in git and remove with `git rm --cached` where needed.
     - Keep `.gitignore` as source of truth.
   - Acceptance criteria:
     - `android/local.properties` is not tracked.
     - `node_modules/` and `dist/` are not tracked.

3. **Stop runtime CSS injection; move styles to real CSS files**
   - Files: `src/App.jsx`, `src/components/*.jsx`, `src/styles/global.css`, `src/App.css`
   - Approach:
     - Create component CSS files or CSS modules.
     - Delete `<style dangerouslySetInnerHTML=...>` blocks.
   - Acceptance criteria:
     - No `dangerouslySetInnerHTML` used for CSS.
     - CSP can remove `'unsafe-inline'` (at least in production build).

### P1 (Quality And UX)

4. **Add cache metadata + freshness UI**
   - Files: `src/App.jsx`
   - Store `{ data, locationName, updatedAt, schemaVersion }` instead of separate keys.
   - Display: “마지막 업데이트: 13:20 (2시간 전)”
   - Add TTL (example: 3 hours) and auto-refresh when stale.
   - Acceptance criteria:
     - User can always see when data was last refreshed.
     - Cache corruption or version mismatch clears safely.

5. **Refactor `App.jsx` into hooks + presentational components**
   - Files: `src/App.jsx` (new files recommended)
   - Suggested split:
     - `src/hooks/useWeatherData.js` (fetch + cache + refresh)
     - `src/hooks/useLocation.js` (permission + coordinate retrieval + fallback)
     - `src/components/LocationModal.jsx`
   - Acceptance criteria:
     - `App.jsx` contains mostly composition, not logic blobs.

6. **Dependency cleanup**
   - Files: `package.json`
   - Remove unused `leaflet`, `react-leaflet` if radar map is permanently removed.
   - Acceptance criteria:
     - `npm ls` (or equivalent) shows no unused map libs.

7. **Accessibility improvements**
   - Files: `src/App.jsx`, modal component (if extracted)
   - Add:
     - `role="dialog"`, `aria-modal="true"`, `aria-labelledby`
     - focus trap, restore focus on close, `Escape` handling
   - Acceptance criteria:
     - Keyboard-only navigation can open/close modal and reach all buttons.

### P2 (Engineering Maturity)

8. **Add basic automated checks**
   - Add: unit tests for `getSolarTermInfo`, `formatRelativeDate`, and 30-min processing boundaries.
   - Add: type checks (optional) via TypeScript or JSDoc typedefs.
   - Acceptance criteria:
     - One test file covers solar-term edge cases (year boundary, “today is a term”).

9. **Tighten CSP for production**
   - Files: `index.html`
   - After removing runtime CSS injection:
     - remove `'unsafe-eval'`
     - remove unused `connect-src` and `img-src` domains
   - Acceptance criteria:
     - CSP still allows Open‑Meteo fetch; no console CSP violations in production build.

## 5) Concrete Integrity Fix Design (Suggested)

If “forecast verification” must remain, implement it without a backend:
- On each fetch, store the **forecast for the next 24 hours** (probability, temperature) keyed by:
  - date (`YYYY-MM-DD`) and location hash (rounded lat/lon)
  - `forecastCapturedAt`
- On the next day, fetch **historical actuals** (or Open‑Meteo archive/reanalysis) for yesterday and compare against the stored “yesterday forecast”.
- UI copy must say what it actually is:
  - “어제 예보 vs 실제 (앱이 어제 저장한 예보 기준)”

## 6) Notes About File Encoding (Important For Windows Dev)

Project source files are UTF‑8 and contain Korean. On some Windows setups, PowerShell’s default `Get-Content` decoding can display garbled text and can even make JSX look broken when printed.
- When inspecting files in PowerShell, prefer `Get-Content -Encoding UTF8 ...`
- Consider adding an `.editorconfig` (UTF‑8, LF) to standardize editor behavior across machines.

---

End of report.
