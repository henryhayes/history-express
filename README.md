# INTAVERGE History Express 1.0.0

History Express is a standalone reporting WebApp for SMC Gateway. It summarises the activity the Gateway still holds. It can run without Dispatch Express. Reports use a snapshot and optional timed refresh. The application sends no radio commands.

## Start a Report

1. Open the installed WebApp and sign in with your Gateway account. An existing Gateway session is reused. Signing out also ends that shared session.
2. Choose a page, open **Report Filters**, set the period and optionally select a Device Group and Talkgroup. Choose **Apply**. The same selection follows you between pages.
3. Check the snapshot time and scope before exporting. During a long load the percentage describes the time range covered. A busy hour can contain more records than several quiet days. Cancel preserves completed cache windows where enabled.

| Page | What it answers |
| --- | --- |
| **Dashboard** · `#dashboard` | Who transmitted, on which talkgroups and when? Inspect overview totals, calls by radio, talkgroup, device group, weekday and hour, and the two detail tables. Use Reports to restore closed cards and Customise to rearrange, resize or change charts. The hourly talkgroup selection affects that chart alone. |
| **Activity Report** · `#report` | Which events occurred? Search by radio, ID, target or details. Narrow by event or recordings. Click a recorded row to play or stop it. Use the radio link for details, Save for the audio and Call Signal Report for optional RSSI analysis. |
| **Radio Summary** · `#radios` | Which registered radios have been active? Compare period counts with the latest retained evidence of use. Filter by inactivity and download the complete scoped summary directly from Dashboard. |

Turn on **Play Next** in the recording player to continue towards newer calls. With the default sort, playback moves up the table, automatically crossing to the previous page. It stays within your filtered results and stops at the newest recording.

## Compare Weekdays

Use the dropdown on **Calls by Day**. It follows the current Device Group and Talkgroup filters. Switching measures redraws only that chart. Your choice lasts until sign-out.

| Measure | How to read a Friday bar |
| --- | --- |
| **Average Calls per Day** (default) | Friday calls divided by the number of Fridays covered. Two calls, zero calls and three calls across three Fridays give 1.67. Hover for the total and number of days. |
| **Total Calls** | The sum for all Fridays. A period with more Fridays than Mondays can favour Fridays. |
| **Peak Daily Calls** | The most calls on any single Friday. Hover for the earliest date reaching that peak. |

Quiet dates count as zero. A weekday outside the range has no value. Each included reporting day counts once, even today or a partial date in a custom range. For like-for-like comparisons choose complete days with available history. A gap in Gateway history can make a day appear quiet.

## Understand the Figures

- A **Device Group** controls access to assigned radios and talkgroups. A **Talkgroup** is a radio call destination. A group selection narrows both the source radio and any destination. Selecting a talkgroup drops events without that destination. Clear the talkgroup to include untargeted registrations again.
- For example, choosing a site's device group shows only its assigned talkgroups, even for administrators. An incompatible earlier selection clears. Ungrouped means no assigned group. Accounts restricted to one or more groups see only the matching directory. Administrators and users without group restrictions can select across the available directory.
- Names and memberships come from the current directory. Historical moves, renamed or deleted radios, reused IDs and expired records can change the interpretation of old reports.
- **Active Radios** counts observed participants in the period. **Registered Radios** describes inventory. Neither number represents the current online population. **Measured Airtime** sums known durations. Unmeasured calls can increase the call count without increasing airtime.
- Radio Summary uses retained history through the snapshot for last-use fields. With a talkgroup selected, only radios observed participating in that talkgroup appear. An unknown date cannot establish inactivity. Days since counts complete 24-hour intervals.
- Registration and Still Online are inferred within the selected period. A de-registration resets the sequence. Use these labels cautiously when counting power-ups. A missing recording or blank signal measurement is not evidence that no call occurred.
- CSV includes all filtered pages and hidden columns. Timestamps export in UTC. Printed reports use the visible columns and local display times. Review sensitive columns before sharing. CSV cells are quoted and strings that could be read as spreadsheet formulas are prefixed with an apostrophe.

## Configure a Site

Keep site changes in an optional `_settings` beside `_settings.default`. The browser reads defaults first and overlays the keys supplied by the site. Reload to pick up changes. Keep this file free of credentials. Use same-origin paths for logos and icons and six-digit hex colours.

```ini
[app]
landing=dashboard
kiosk=off
refresh.seconds=600
week.start=Monday
day.start=05:00

[brand]
name=History Express
subtitle=Reporting Platform
logo=assets/images/intaverge-logo-small.png
icon=assets/images/intaverge-logo-icon.png
color.accent.main=#092841
color.accent.secondary=#00adcd
color.text=#000000
```

The primary colour supplies navigation text and the underline. Active, hovered and keyboard-focused tabs use a pale tint of bright secondary colours, such as cyan. Darker accents such as deep red keep their full colour. The app chooses readable text automatically. Charts keep the original accent.

| Section | Settings |
| --- | --- |
| `[app]` | Landing accepts `dashboard`, `report` or `radios`. Kiosk hides theme, cache and sign-out controls. Use the fullscreen control to exit. Set `refresh.seconds=0` to disable Auto Refresh. |
| `[dashboard]` and `[report]` | Initial `preference.period` accepts `1`, `yesterday`, `7`, `30`, `90`, `week`, `lastweek`, `month` or `lastmonth`. Once selected, the period is shared. |
| `[dashboard]` | `preference.top` controls the radio ranking. `preference.layout` orders card keys. `customise=off` locks the configured dashboard. See [the defaults](_settings.default) for the eight keys, sizes and chart types. |
| `[report]` and `[radios]` | `preference.rows` accepts 25, 50, 100 or 250. Report playback continuation defaults to off. Radio Summary defaults to a 30-day inactivity threshold. |
| `[display]` and `[export]` | Set `theme` to `light` or `dark` and `csv` to `on` or `off`. |
| `[cache]` | `enabled=on` and `retention.days=365` are the defaults. Choose a positive whole number of days. On shared computers clear existing history before disabling the cache. |

With a 05:00 day start, a call at 04:59 on Saturday belongs to Friday in Calls by Day. At 05:00 it belongs to Saturday. Custom date and time inputs are literal browser-local times, including the selected final minute, capped at the snapshot. Check the workstation time zone before comparing sites.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| A long first load | Start with seven days, then widen the period. All pages can reuse completed windows. Radio Summary may need an additional older scan. Auto Refresh rechecks recent history while the view is active. |
| Missing historical changes | Use Clear History Cache beside the theme button and Apply again. This clears the current browser and login's report cache. It does not delete Gateway records. |
| Blank or partial results | Check the date boundary, both group filters, permissions and any source warnings. Device History and call history are separate. Retry failed requests before relying on totals. |
| Zero RSSI coverage | Check whether PTT states exist for those recordings. Audio references alone cannot provide the measurement. Missing values stay blank. |
| Layout resets | Card choices, table positions and filters are session preferences. Sign-out clears them. IndexedDB report data can persist separately after sign-out. |

See [development notes](DEVELOPMENT_NOTES.md) for API behaviour, cache privacy, test evidence and limitations. See [packaging](scripts/package.md) for ZIP creation and verification.
