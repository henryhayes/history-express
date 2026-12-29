# INTAVERGE History Express 1.0.0 · Release Candidate

See the [operator and settings guide](README.md) for the report workflow and the [packaging guide](scripts/package.md) for build and test commands. This standalone application is the full reporting tool. Future Dispatch Express work may reuse selected calculations and components while keeping the two deployments independent.

Standalone static SMC Gateway WebApp. The original bundled viewer is preserved in Git. No Dispatch Express runtime, database, CDN or background polling is required. Bootstrap 5.3.9 and Chart.js 4 are packaged locally. Keep the licence with the vendor assets.

## Installation and verification

Run `npm ci`, `npm test`, `npm run package` and the three browser suites in the packaging guide. Testing uses the packaged ZIP and a synthetic Gateway. Upload `release/history-express-v1.0.0.zip` directly as a WebApp. The archive root contains index.html, package.json, _settings.default and assets/. No site settings or test data are packaged.

## Navigation Contrast

After both settings files load, `assets/js/ui/common.js` checks the secondary colour against white. Below 4.5 to 1 contrast, navigation uses 16% accent mixed with 84% white. The default cyan becomes `#d6f2f7`. Chart colours stay unchanged. The white header and final tab fill are evaluated independently using sRGB relative luminance. Each keeps the primary foreground at 4.5 to 1 or better, otherwise choosing the higher contrast of white and black. Keyboard focus adds an inset outline.

`tests/branding.test.mjs` covers contrasting and clashing pairs. `scripts/smoke.mjs` checks the computed active foreground in the packaged app with a red secondary at 1280 and 390 pixels and the default cyan at the remaining widths. Check hover, keyboard focus and both themes manually when changing the header. Other branded controls still require sensible primary and body colours.

Use an optional `_settings` beside `_settings.default` for overrides. Landing routes are dashboard, report and radios. Theme is light or dark. Kiosk hides account controls and collapses filters. Use the fullscreen button to leave kiosk mode. Browsers require a gesture for actual fullscreen. Signing out ends the shared Gateway session and clears view preferences and table positions from session storage.

## Local Report History

- `[cache] enabled=on` and `retention.days=365` enable IndexedDB. Complete event windows survive logout and reload. Cached events can include text, coordinates and recording references. Audio, credentials and raw Gateway pages are never cached. IndexedDB is origin-wide browser data. Account checks in this app do not encrypt the data or prevent access by other same-origin scripts or people with browser storage access. Use separate profiles or disable caching on shared computers. Disabling bypasses existing data. Clear it first if removal is required.
- Use **Clear History Cache** beside the theme switch in the application header for the signed-in login on this browser. Apply to rebuild. Clear after importing, correcting or deleting old Gateway history. Other browsers, logins and the Gateway are unaffected. Storage failures fall back to Gateway reads.
- `services/history-cache.js` partitions by browser origin and login. It checks Gateway identity, schema, roles, groups and the visible device ID/URI/group mapping. A changed binding invalidates the old partition. Both endpoints must resolve in the visible directory on read. Revalidate the directory on navigation, Apply and Refresh. Aliases are resolved from the current registry.
- `services/reports.js` loads disjoint half-open intervals newest first. The first missing slice covers up to one day. Later slices adapt to activity volume. Empty successful windows are cached. Failed or cancelled slices are retried, with earlier complete slices preserved. The dashboard preview is provisional and exports require a complete result. The newest 10–20 minutes are rechecked to pick up late arrivals. Adjacent small updates are consolidated. Housekeeping drops windows starting before the retention cutoff. Reports outside retention still query the Gateway.
- Radio Summary shares the current period and stores a separate compact all-time snapshot of last timestamps by event type, radio and destination. These last-use dates can predate the detailed retention window. Unused summaries expire after the configured retention period. A cold summary can still require an older history scan. A warm summary checks changes since its last snapshot with an overlap.
- The Dispatch Express snapshot cache suits bounded live data. For arbitrary report ranges this app uses independent time windows. PTT usage alone lacks recording-only calls, so retain the same normalisation for dashboard, drill-down and CSV. Future report modules should consume the shared period and accumulator. Change the schema version when persisted event semantics change.
- Run `npm run stress` after packaging to exercise 266,000 synthetic recording records, range extension, browser reload, local filter changes, permission reduction and manual clearing. Request counts from that test are not Gateway latency measurements.

## Gateway Sign-In

History Express checks `/api/me` at startup, after `POST /api/login` and before reading reports on navigation, Apply or Refresh. Returning to an idle tab also checks the account, roles and groups. A heartbeat cannot supply these details. No additional socket or background timer is needed. An idle visible page detects expiry on the next authenticated request.

The branded sign-in form uses the shared Gateway session and preserves the requested route. Session expiry clears displayed results and session preferences. Retry checks the session again after an outage without resubmitting credentials. Keep form control IDs distinct from native form methods such as `reset`. Run `npm run test:session` after packaging for signed-out, restricted-user, expiry, Retry and logout tests.

## Activity Report Playback and Registrations

Click or tap a recorded row to play it and repeat to stop. Enter and Space work on focused rows. The Radio link opens event details and Save downloads the recording independently. Row playback remains available when the Recording column is hidden.

Play Next follows the filtered call history towards newer recordings, moving up the default newest-first table and crossing pages when needed. It skips entries without a valid recording reference and stops at the newest recording. Sorting the table does not change playback chronology.

**Accepted limitation.** Device History distinguishes registration (`reg`) from de-registration (`dereg`). It does not reliably distinguish initial registration from renewal. The first registration seen per radio in the period or after a de-registration displays as Registration. Later registrations display as Still Online. Classification runs across merged cached and fetched windows before filtering or pagination. Both count towards Last Registration and Last Seen.

The labels, filters and CSV are inferred. Changing the period can change a label. A missing de-registration can hide a genuine initial registration. Do not use Registration counts as confirmed power-on counts. Leave this behaviour in place pending the [Dispatch Express investigation and resolution proposal](../Intaverge%20Express/.intaverge-express/docs/REGISTRATION_HISTORY.md). In a separate checkout, see `.intaverge-express/docs/REGISTRATION_HISTORY.md` in the Dispatch Express repository.

## Dashboard and Auto Refresh

Calls by Day defaults to Average Calls per Day. Total Calls and Peak Daily Calls use the same scoped events. The accumulator keys daily totals by local reporting date at noon. The chart counts each calendar date between the covered start and the exclusive end minus one millisecond. This includes zero-call dates and partial days without assuming that local days last 24 hours. Previews use only the loaded interval. Peak ties use the earliest date. The session stores the measure alongside the hourly talkgroup. Switching measures requires no Gateway query or IndexedDB schema change.

- Reports lists the cards available for the current scope. Close a card to remove it from the grid and tick it in Reports to restore it. Customise allows drag or arrow reordering, preferred widths, report heights and supported chart types. Cards expand into unused row space and stack on narrow screens. Reset Layout restores the configured defaults. Changes last until sign out.
- [dashboard] preference.layout specifies card order. [dashboard.cards], [dashboard.layout] and [dashboard.charts] set visibility, size and chart defaults. Set customise=off to lock the configured dashboard. The hourly talkgroup selector uses scoped counters. Layout changes do not read history.
- During a long load the progress panel shows the time range covered, cached and fetched event counts and elapsed time. The percentage measures time coverage, not the proportion of records fetched. All three pages reuse the same selected period and scoped statistics after access checks. Radio Summary shows provisional results while checking older activity. CSV and print actions wait for complete results.

The shared header switch starts enabled. Set `[app] refresh.seconds=600` for ten minutes or 0 to hide and disable it. Refresh runs only for the active visible view, skips closed periods, unfinished edits, open details, playback and signal analysis, and waits for ongoing requests to finish. The switch, card settings and hourly talkgroup are session preferences cleared on sign out.

`[app] week.start=Monday` accepts English weekday names. `day.start=05:00` is the local time boundary for reporting days. At `05:00`, Friday includes Saturday through 04:59. Preset dates follow this cutoff across all pages. Custom dates and times stay literal. Calls by Day combines matching weekdays, and Calls by Hour groups by clock hour. Its optional talkgroup filter only narrows that chart. The radio ranking spans the available width if either grouping has at most one choice. Single-category comparison charts are omitted.

At viewport heights of 720 CSS pixels or less the document scrolls and tables show the full current page. Taller screens use the fixed kiosk shell. The browser suite checks six viewport sizes and simulates the ten-minute timer.

## Reporting contract

All three pages share a header card. The report title, snapshot and page actions remain available when the date, group and page-specific filters are folded. Audio controls remain outside the folding section.

- Selecting a Device Group restricts the radio, any known destination and the talkgroup selector to that current group, even for administrators. All device groups allows cross-group traffic within the operator's access. Talkgroup further restricts events by actual destination. Registrations, locations and other untargeted events remain in group-only reports.
- The kiosk shell stays fixed. Activity and summary rows scroll between the table tools and pager. Filters scroll separately when space is tight. Dashboard and signal panels scroll within the results area. Print still includes all filtered pages.
- Use current accessible DMR aliases and groups. Historical group changes, deleted radios, identifier reuse and expired history cannot be reconstructed. The directory applies group restrictions to both endpoints, including exports and counts. Unknown endpoints are excluded. The Gateway remains responsible for access control. Reopen or refresh after permission changes.
- Dashboard statistics are period totals. Airtime sums measured durations only. Radio Summary includes registered radios without history unless scoped to a talkgroup, where it includes only observed participants across retained history. The dashboard shortcut downloads this full scoped summary. Table CSV exports include all filtered pages and columns, even hidden ones. Times display locally and export in UTC. Print uses all filtered pages with the visible columns.
- Last seen combines valid registry heard_at, qualifying device activity and PTT starts. With a talkgroup selected it requires activity addressed to that talkgroup. De-registration, command requests, inferred timeouts and outgoing messages do not prove presence. Unknown is not offline. Days since means elapsed whole 24-hour intervals at the snapshot.
- Refresh reloads the directory and checks missing and recent history. Apply changes the selected scope and reuses a matching period snapshot. Data requests use the signed-in session. No device commands, configuration changes, history migrations or Gateway data writes are used.

## Services and limitations

| Source | Contract and safeguards |
| --- | --- |
| `/api/me`, `/api/device`, `/api/groups` | Current account, radio and talkgroup directory and access groups. Resolve bare numbers as radio IDs and `G103` as talkgroup 103. The internal numeric device row ID used by Device History is separate from the DMR ID. |
| `/api/devicehistory` | Use a validated date predicate with `julianday(dt)`. Page 1,000 IDs at a time through an ordered subquery, sort the returned rows and advance past the greatest ID. An empty successful response can coexist with voice calls. |
| `/api/module/entityhistory/log` | Request `events=voice,ptt-enter,ptt-exit` with numeric millisecond bounds. Hold the report end fixed and move the upper cursor backwards. Use the offset for the oldest tied timestamp. Retain the browser-side time and directory checks. |
| `/api/module/entityhistory/usage` | Last-use supplement for Radio Summary. Read PTT starts with `at`, `dur`, `limit` and `offset`. Supplement with retained recordings even after successful Usage responses. |
| `/api/module/entityhistory/state?at=…` | Explicit signal report only. The log projection can omit the underlying PTT payload. Match the original state ID and timestamp and check both endpoints. Cache at most 500 measured closed states in memory. Preserve zero and leave absent measurements blank. |
| `/api/recordings/…` | Resolve retained references on demand for playback or saving. A reference may outlive the file. |

Entity History has returned out-of-group rows to a restricted login. Treat every response as unscoped until matched against the current visible directory. Do not trust a search filter as an access check. Local filtering protects the application's views and exports. It cannot correct permissions on the Gateway API itself. Never replace unavailable history with zero-duration transmissions, synthetic registrations or coordinates from a different event.

`assets/js/services` owns Gateway access, history paging, optional signal lookup and CSV. `core` contains the directory, dates, event matching and aggregation. `ui` owns page and table rendering. `app.js` coordinates the session, routing, cancellation and snapshots.

Device History uses a numeric ID cursor and local calendar boundaries converted to UTC. Entity History Log uses numeric millisecond bounds and offsets for timestamp ties. One PTT start/end pair uses matching e:/x: IDs. A recording matches the closest start for the same source and destination within one second. Equal matches remain separate. Prefer recording duration and only derive duration for an explicit normal end. Recording references do not guarantee the audio is still retained or accessible.

Radio Summary reads grouped Device History on first use. For missing call ranges it checks paged PTT usage and retained voice records, even when Usage succeeds. If Usage fails the scan also requests PTT starts. Entity History may include other groups, so apply the visible directory to both endpoints before keeping the latest timestamp per radio and destination. This scan runs on demand and can take time. Cancel stops outstanding reads. Empty sources are normal. Failed or incomplete reads trigger a warning. CSV totals only cover available data.

The explicit Call signal report uses four workers to check historical snapshots by exact PTT state, radio, destination and start time. It distinguishes unlinked recordings, missing measurements and failed lookups. A verified 190-call sample had recording metadata only, no RSSI and no PTT usage for the period. Do not substitute location signal readings. Ordinary activity does not request RSSI.

Read-only testbench checks found 391 radios and six talkgroups. Device History returned no rows during verification. Entity History returned 44 calls with 42 recording references in the seven-day sample. All 48 group/destination combinations were checked. These are observations from one snapshot.

## On-Gateway acceptance checks

1. Verify login, restricted-group visibility and logout with a dedicated session.
2. Select a source group and destination, then compare dashboard, drill-downs, radio summary and CSV. Try an empty combination and Ungrouped.
3. Check a retained recording, optional call signal, print preview and cancellation. Verify registration and location data on a Gateway with populated Device History.
4. Check narrow-screen tables, theme and kiosk exit on the intended browsers.
