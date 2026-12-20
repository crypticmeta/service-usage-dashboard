# Relay · Service health

Relay helps an operations lead decide which service to investigate first. It compares error rate and P95 latency across eight services, highlights the largest increase in error rate, and lets you inspect the daily counts behind each reading.

## Run

From the project directory with Node.js 24.2 or later in the 24.x series, run

```sh
node server.js
```

Open [the dashboard](http://127.0.0.1:4173/). No package installation, build step or network connection is needed. The server listens on loopback. Use Ctrl+C to stop it or set `PORT` to change the port.

**A fresh checkout runs on synthetic data.** The [demo generator](demo.js) creates a repeatable September snapshot with fictional services, traffic and data issues. The original input is private and is excluded from Git and deployment.

## Morning review

1. Start with the highlighted service. In the demo, `catalog-api` rises from 0.88% errors on September 23 to 2.45% on September 30. P95 rises from 352 ms to 839 ms. I would check recent changes and dependency timings for that service first. The data alone cannot identify a cause.
2. Search by service name or region, for example `api` or `eu-central`. Select a service or click its row for daily requests, errors, error rate and P95. Sorting the comparison table leaves the charts on the highlighted service.
3. Choose a date range. Both endpoints are included. **7D** and **14D** keep your end date and are disabled when there are too few days. **All** restores the full 30 days. Dates, service and search survive refresh.
4. Hover, tap, drag or use the arrow keys on a chart to inspect the same date on both plots. **Data quality** shows issues for the whole snapshot. Record numbers start at 1.

## Reading the numbers

| Measure | Daily value for one service | Seven-day change |
| --- | --- | --- |
| Error rate | 100 × errors ÷ requests | Difference in percentage points (pp) |
| P95 latency | Reported 95th percentile in milliseconds | Difference in milliseconds |

The headline values are for the end date. Changes use unrounded readings from exactly seven calendar days apart, even when the earlier day falls outside the chart range. A missing reading gives an unavailable change. During the first week, the overview ranks by the end date’s error rate. Combining percentiles across days or services would require the underlying latency distributions.

## Using a local snapshot

If you have the source file, put it at `data/service-usage.json` before starting the server, or point `USAGE_FILE` to a file outside the checkout. Restart to switch sources. The local API exposes the processed snapshot to local clients, so keep the server on loopback. The [hosted API](api/usage.js) always generates demo data and has no local file input.

The input is a JSON array of daily records with `date` (YYYY-MM-DD), `service`, `region`, `requests`, `errors`, `p95_ms` and `cost_usd`. Dates are calendar labels. This dashboard expects the first 30 days of a single month and eight services with one region each. A service and region must appear together on more than 15 distinct days. This keeps a single misspelling from creating a ninth service. An ambiguous roster, malformed file or unreadable selected input produces HTTP 503. Repair it and select **Try again**.

## Handling imperfect data

| Issue | Decision |
| --- | --- |
| Exact repeat | Count it once. Withhold conflicting versions of the same service-day. |
| Unexpected spelling, region or date | Quarantine the record. Never merge case variants or reassign traffic to a missing service. |
| Missing day | Leave a gap in both charts and show N/A in the table. |
| Missing or invalid P95 | Keep valid traffic counts and error rate. Leave latency unavailable. |
| Negative or missing cost | Exclude that amount while keeping other valid fields. |
| Zero requests or impossible counts | Leave the error rate unavailable. Preserve independent latency readings. |

The [data preparation code](usage.js) keeps the input unchanged. [GET /api/usage](http://127.0.0.1:4173/api/usage) returns the calendar, ranked services with aligned daily records, counts, source mode and issue log. [Filtering and comparisons](public/filters.js) are shared by the API and browser. The UI uses plain JavaScript and SVG.

## Verification

```sh
node --test
```

The tests use generated records and temporary files. They check data handling, ranking, date and search filters, chart coordinates, API responses, error recovery and separation of the hosted demo from local files.

For an optional browser check, run `node checks/touch.js` with Playwright and its Chromium browser installed. It starts a temporary demo server and checks both visible tooltips after every tap across four viewport widths. The app and standard tests have no package dependencies.

## What I would change with more time

I’d spend the next pass on UI cleanup, especially the spacing of the mobile comparison table and how the filters and chart labels fit together on smaller screens.
