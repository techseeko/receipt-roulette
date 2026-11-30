# Receipt Roulette

Split a restaurant bill with friends, then let a spin choose who covers the tip. Receipt Roulette is a React and TypeScript frontend with editable dishes, shared-item assignments, and a draft saved in your browser.

## Screenshots

| Tip roulette | Dishes and friends | Split breakdown |
| --- | --- | --- |
| ![Receipt Roulette mobile view with the bill total and tip-roulette modes](./receipt%20roulette.JPG) | ![Shared food items and a four-person table with individual bill shares](./Chill%20Bbq%20burgers.JPG) | ![Per-person food and tax breakdown with a 216.50-dollar bill total](./The%20split.JPG) |

## Features

- Enter a bill subtotal and tax rate.
- Add, rename, and remove friends and food or drink items.
- Assign each shared dish to the people who ordered it.
- Scale item shares to the entered subtotal and allocate tax proportionally, distributing leftover cents across the split.
- Choose participants and run a three-second roulette countdown to select one person for an 18% tip on the bill including tax.
- Save the bill, friends, items, and selected mode locally between visits.

The app starts with an editable sample bill. All calculations and the random selection happen in the browser. Drafts use `localStorage`; there are no accounts, shared sessions, receipt scanning, or payment processing. Roulette participants and results reset on reload.

## Run locally

Use Node.js 24 (the version configured in `.replit`) and pnpm. Run these commands from the repository root; the root install script requires pnpm.

```sh
pnpm install --frozen-lockfile
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/receipt-roulette dev
```

Open [localhost:5173](http://localhost:5173). Both `PORT` and `BASE_PATH` are required by the Vite configuration; `/` serves the app at the site root. The frontend does not require API credentials, a database, or the API server. Google Fonts are loaded separately from the internet.

## Build and checks

```sh
# Frontend build and preview
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/receipt-roulette build
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/receipt-roulette serve

# Frontend and workspace TypeScript checks
pnpm --filter @workspace/receipt-roulette typecheck
pnpm typecheck
```

The frontend build writes to `artifacts/receipt-roulette/dist/public`. The root `pnpm build` also checks and builds the other workspace packages.

**Current platform limitation:** `pnpm-workspace.yaml` excludes native build packages for platforms other than Linux x64 GNU. The frontend build currently fails on Apple Silicon macOS with `Cannot find module @rollup/rollup-darwin-arm64`. These are the existing project commands; a successful macOS Vite build is not currently established.

There is no automated test script. Useful manual checks include editing and assigning dishes, checking that individual shares add up to the total, reloading a saved draft, attempting a spin with no participants, and completing a tip round.

## Current limitations

- Prices are displayed in USD.
- A dish with no assigned owners is shared across all friends.
- The UI includes a **Round it up** mode, but its current calculation rounds to the next cent rather than the next dollar. It generally adds no extra amount to an already cent-rounded total.
- The random draw uses `Math.random()` and is intended as a casual table game.

## Repository layout

| Path | Purpose |
| --- | --- |
| `artifacts/receipt-roulette/src/App.tsx` | Bill calculations, draft storage, roulette, and main UI |
| `artifacts/receipt-roulette/src/main.tsx` | React entry point |
| `artifacts/receipt-roulette/src/index.css` | App styles |
| `artifacts/mockup-sandbox` | Separate mockup workspace |
| `artifacts/api-server` | Express scaffold with a health endpoint |
| `lib` | Shared API schema, client, and database scaffolding |

The bill-splitting frontend is self-contained. The API and database scaffolding do not provide a live receipt or payment backend for this app.
