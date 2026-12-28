# INTAVERGE History Express 1.0.0 · first release candidate

Standalone static SMC Gateway WebApp. The original bundled viewer is preserved in Git. No Dispatch Express runtime, database, CDN or background polling is required. Bootstrap 5.3.9 is packaged locally. Keep the licence with the vendor assets.

## Installation and verification

Run `npm ci`, `npm test`, `npm run package` and `npm run smoke`. The last command uses Chrome (set CHROME to override the executable), the packaged ZIP and a local synthetic read-only Gateway at 1366 and 390 CSS pixels. Packaging checks original and minified JavaScript, verifies the archive contents and writes `release/history-express-v1.0.0.zip`. Upload the ZIP directly as a WebApp. The archive root contains index.html, package.json, _settings.default and assets/. No site settings or test data are packaged.

Use an optional `_settings` beside `_settings.default` for overrides. Landing routes are dashboard, report and radios. Theme is light or dark. Kiosk hides account controls and collapses filters. Use the fullscreen button to leave kiosk mode. Browsers require a gesture for actual fullscreen. Signing out ends the shared Gateway session and clears History Express view preferences. The app keeps view settings and table positions in session storage, with report rows held in memory only.

## Reporting contract

- Device Group means the current group of the source radio (recipient for outgoing Gateway texts). Talkgroup means the actual event destination. Both filters apply together. A group on a talkgroup is its own access group. There is no inferred radio membership of a talkgroup. Registrations, locations and other untargeted events cannot be attributed to one.
- Use current accessible DMR aliases and groups. Historical group changes, deleted radios, identifier reuse and expired history cannot be reconstructed. The directory applies group restrictions to both endpoints, including exports and counts. Unknown endpoints are excluded. The Gateway remains responsible for access control. Reopen or refresh after permission changes.
- Dashboard statistics are period totals. Airtime sums measured durations only. Radio Summary includes registered radios without history unless scoped to a talkgroup, where it includes only observed participants across retained history. The dashboard shortcut downloads this full scoped summary. Table CSV exports include all filtered pages and columns, even hidden ones. Times display locally and export in UTC. Print uses all filtered pages with the visible columns.
- Last seen combines valid registry heard_at, qualifying device activity and PTT starts. With a talkgroup selected it requires activity addressed to that talkgroup. De-registration, command requests, inferred timeouts and outgoing messages do not prove presence. Unknown is not offline. Days since means elapsed whole 24-hour intervals at the snapshot.
- Refresh reloads the directory and history. Apply changes the selected scope and reuses a matching period snapshot. Data requests use the signed-in session. Only login and logout affect session state. No device commands, configuration changes, history migrations or writes are used.

## Services and limitations

`assets/js/services` owns Gateway access, history paging, optional signal lookup and CSV. `core` contains the directory, dates, event matching and aggregation. `ui` owns page and table rendering. `app.js` coordinates the session, routing, cancellation and snapshots.

Device History uses a numeric ID cursor and local calendar boundaries converted to UTC. Entity History Log uses numeric millisecond bounds and offsets for timestamp ties. One PTT start/end pair uses matching e:/x: IDs. A recording matches the closest start for the same source and destination within one second. Equal matches remain separate. Prefer recording duration and only derive duration for an explicit normal end. Recording references do not guarantee the audio is still retained or accessible.

The summary loads retained activity on demand via grouped Device History and paged PTT usage, with a Log fallback for unsupported usage responses. Large ranges or gateways may take time. Cancel stops outstanding reads. Missing source data is called out on screen. CSV totals only cover available data. The explicit Call signal report requests historical state snapshots for filtered calls with four workers. It accepts only matching PTT identities and timestamps. Ordinary activity does not request RSSI.

Read-only testbench checks found 391 radios and six talkgroups. Device History returned no rows during verification. Entity History returned 44 calls with 42 recording references in the seven-day sample. All 48 group/destination combinations were checked. These are observations from one snapshot.

## On-Gateway acceptance checks

1. Verify login, restricted-group visibility and logout with a dedicated session.
2. Select a source group and destination, then compare dashboard, drill-downs, radio summary and CSV. Try an empty combination and Ungrouped.
3. Check a retained recording, optional call signal, print preview and cancellation. Verify registration and location data on a Gateway with populated Device History.
4. Check narrow-screen tables, theme and kiosk exit on the intended browsers.
