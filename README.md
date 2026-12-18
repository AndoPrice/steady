# Steady

A simple diabetes log for people with Type 1 who use a FreeStyle Libre and finger-pricks on an iPhone.

**Live app: https://andoprice.github.io/steady/**

## Install on an iPhone

1. Open the link above in **Safari** (not Chrome).
2. Tap the **Share** button (square with an arrow), then **Add to Home Screen**, then **Add**.
3. Open Steady from its new icon. It runs full screen, like a normal app.

Readings and settings are saved on that phone only. Nothing personal is uploaded anywhere.

## Updating the live app

Every push to the `main` branch on GitHub runs the tests and, if they pass, publishes the new
version automatically (see `.github/workflows/deploy.yml`). If any test fails, nothing is published.


## Run it on the Mac

```bash
npm install     # first time only
npm run dev     # then open http://localhost:5173
```

To try it on an iPhone on the same Wi-Fi, open `http://<the Mac's Wi-Fi address>:5173` in Safari.

## Check it

```bash
npm test        # the maths and safety tests
npm run lint
npm run build   # makes the finished app in dist/
```

## Where things live

| File | What it does |
|---|---|
| `src/lib/insulin.ts` | How long rapid-acting insulin keeps working (Loop's published exponential model) |
| `src/lib/carbs.ts` | How long carbs take to absorb (fast 2 h / normal 3 h / slow 4 h) |
| `src/lib/bolus.ts` | The dose calculator and its safety rules |
| `src/lib/maths.test.ts` | Tests for all of the above |
| `src/components/GlucoseChart.tsx` | The graph: glucose line, carbs and insulin in their own lanes |
| `src/components/QuickLog.tsx` | Logging food, insulin and finger-pricks, and showing the dose sum |
| `src/components/SettingsScreen.tsx` | Ratios, targets, insulin type, safety limits |

## Safety

Steady's dose calculator is a personal tool, not a certified medical device. Ratios must come from the
diabetes team, the Libre app's own alarms stay on, and every suggestion is checked by the person taking it.
