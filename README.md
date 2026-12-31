# Cinder

Running plans for 5K, 10K, half marathon and marathon, plus a run and walk plan for a first 5K. It installs on your phone, works offline, and keeps its data on the device.

Plans come from fixed rules, not AI: paces from a recent result, long runs that grow by at most 10% (or half a km, for short ones), hard running at 20% or less of
the week, lighter weeks and a taper. The app suggests changes and never makes them on its own.

This is not medical advice. If you're injured, ill or new to running, check with a professional first.

## Run it

```
npm install
npm run dev      # development
npm run lint
npm test
npm run build    # type check and build into dist/
npm run preview  # serve dist/
```

Every push to `main` is tested and published to GitHub Pages.

## Put it on a phone

- iPhone: open the address in Safari, tap Share, then Add to Home Screen
- Android: open it in Chrome, open the menu, then tap Install app

Data belongs to the browser it was entered in, so save a backup from Settings before changing phones.

## Where things are

| Path | What it does |
|---|---|
| `src/lib/plan.ts` | Builds the plan and checks its limits |
| `src/lib/change.ts` | Moving, resizing and easing off, and the suggestions |
| `src/lib/starter.ts` | The run and walk plan |
| `src/lib/calendar.ts` | Calendar files |
| `src/lib/pace.ts` | Paces and race predictions |
| `src/lib/files.ts` | Reads runs from FIT, TCX, GPX and zip files |
| `src/lib/coros.ts`, `src/coros.ts` | COROS sign-in |
| `src/storage.ts` | The only code that touches stored plans and runs |
| `src/views/`, `src/components/` | Screens |

Not affiliated with COROS or Garmin.
