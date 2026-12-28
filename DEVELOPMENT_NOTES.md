# SMC History — Development Notes

## Purpose

An SMC Gateway history viewer, deployed as a static web application.

## Delivered functionality

- Enriched log records using the Devices API so radio and group aliases can be shown alongside numeric IDs.
- Refined log columns to Date, ID, Name, Destination, Event and Actions. Voice calls show a destination, use the concise event label “Voice Call”, and expose playback in Actions.
- CSV exports use ISO 8601 dates, numeric IDs, friendly names, event information and a gateway recording-file location when present.
- Added radio-specific history at `#/device`: date range, known-radio selection from Devices, manual ID entry, report generation and CSV export.
- Added last activity at `#/lastactive`: known radios with ID, Name and the latest non-inactive activity, plus CSV export.
- Radio history uses Devices history with the internal device-row ID, date-range filtering and explicit ID paging beyond the 1,000-row response cap. Retained calls supplement the report, including destinations and playback.
- Call activity is combined into one row with Event such as `Voice Call (Duration: 44 seconds)`, preserving the call's RSSI, destination and recording controls. PTT start/end rows are paired by state ID; recordings are matched one-to-one so nearby short calls stay separate. Unrecorded calls remain visible, and unknown/timeout-derived duration is not invented. CSV exports use the same combined event description.
- Last activity now queries the latest observed activity per known radio from Devices history, supplemented by retained call events. De-registration, active-state timeouts and unrelated state transitions are excluded; radios without qualifying evidence show Unknown.
- Added a numeric-sortable RSSI column and CSV field to Radio history. Readings come from the individual history row or call payload; missing readings stay blank, without carrying an earlier signal measurement forward. Existing column IDs and saved layouts are preserved when adding the column.
- Navigation switches between pages cleanly rather than leaving prior report content mounted.
- Tables support drag-to-reorder columns and click-to-sort columns. Radio history defaults to Date descending and Last activity defaults to Last Active descending; report date sorting uses exact timestamps and keeps unknown values last. Saved user column/sort preferences remain available.

## Important implementation details

- The shipped application is a production bundle without its original source project. The bundled `assets/index-CL6BPIv9.js` mounts the two report pages from readable `assets/history-reports.js`; syntax-check both files after changes.
- Device aliases come from `GET /api/device`, matching `dmr-unit:<id>` and `dmr-group:<id>`.
- Long-term report events come from `GET /api/devicehistory`; recent call details and the original Log page use `GET /api/module/entityhistory/log`. Voice recording paths come from `data.file` under `/api/recordings/`.
- Date ranges include both selected local calendar dates, including daylight-saving changes. Requests are cancelled on navigation or input changes; primary-source failures prevent CSV export, while missing optional call details are reported explicitly.
- `../scripts/verify-history-reports.mjs` checks activity semantics and browser behavior; `--live` additionally exercises read-only Gateway APIs using the development account from shared guidance.

## Operational note

Devices provides the registry and long-term history through separate endpoints backed by `devices.db` and `history.db`. The development gateway retains about a year of device events. Last activity selects the latest qualifying timestamp per device in the database instead of transferring the full year to the browser; this query can take tens of seconds on the gateway. Radio-history date filtering uses SQLite date conversion so stored timezone offsets are respected.

`reg` is definitive radio-registration activity; `dereg` is a de-registration signal but is not reliable proof that a radio stayed on when absent. Last activity uses the newest observed radio activity from Devices history, excluding `dereg`, supplemented by retained calls. The Devices history store does not contain voice-call rows or group-call targets, so Entity History remains necessary for call destinations and recording playback.

Live verification corrected earlier retention/filter assumptions: Entity History contains over a million records reaching into 2025, and numeric millisecond `from`/`to` filters work. Radio-history call requests filter `events=voice,ptt-enter` and move a fixed snapshot's time cursor backward, handling equal-millisecond boundaries. A default 1,000-row response must not be interpreted as the full retained history.

Last activity supplements Devices history using paged PTT transmission intervals from `/api/module/entityhistory/usage`, covering all retained transmissions and keeping only each radio's latest start time. This is faster than downloading every call-log row, covers radios that may never register, and ignores state end/timeout times. A filtered call-log fallback handles gateways without the observed interval response; loading progress remains visible during the lookup.

Full PTT state payloads retain MOTOTRBO `rssi`, while `/log` omits that payload and recording metadata has no RSSI. Radio history now retrieves `/state?at=<call-start-ms>`, selects the exact state ID from `e:<id>` and keeps its RSSI when combining the call with its recording. Lookups use four workers and a bounded cache of closed calls; failed lookups retain the recording with an explicit warning. Devices history remains the registration/location source.

The module labelled History is a State Log as well as an event log. Its `mark_inactive_after_secs` default of 1800 controls inferred active-state expiry, independently of retention. `act-enter` can be the start of an active period; timeout-driven `act-exit` is not new radio activity. Registry `heard_at` alone is insufficient on this gateway because populated history can coexist with an empty/zero last-heard value. Missing historical evidence remains Unknown; it does not establish that a radio is off.

The History module documents a destructive `Migrate device history (!!OVERWRITE ALL!!)` action. It may relate to importing the older history store, but has not been run; do not use it without backup and vendor guidance.
