// Devices history supplies observed activity; Entity History supplements retained calls.
const PAGE_SIZE = 1000;
const ACTIVITY_EVENTS = ["reg", "loc", "emg", "emgexit", "text"];
const LABELS = { reg: "Radio registration", dereg: "Radio de-registration", loc: "Location", emg: "EMERGENCY", emgexit: "Emergency clear", text: "Text message", voice: "Voice Call", "ptt-enter": "Start call" };
const entityKey = value => {
  const text = String(value ?? "");
  return !text || text.includes(":") ? text : /^G/i.test(text) ? "dmr-group:" + text.slice(1) : "dmr-unit:" + text;
};
const numericId = value => entityKey(value).split(":").pop();
const timestamp = value => {
  if (value == null || value === "" || /^0001-/.test(String(value))) return null;
  const parsed = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};
const localDate = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
const parseData = row => {
  if (typeof row.data === "string") {
    try { return { ...row, data: JSON.parse(row.data) }; } catch { return { ...row, data: {} }; }
  }
  return { ...row, data: row.data || {} };
};
function recordedRssi(row) {
  const value = row.rssi ?? row.data?.rssi;
  if (value == null || typeof value === "boolean" || typeof value === "object" || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
async function json(path, signal) {
  const response = await fetch(path, { signal, credentials: "same-origin" });
  if (!response.ok) throw new Error("Request failed (" + response.status + ")");
  const result = await response.json();
  if (result && !Array.isArray(result) && result.error) throw new Error(result.error);
  return result;
}
function requireList(value) {
  if (!Array.isArray(value)) throw new Error("Unexpected history response");
  return value;
}
const activitySql = "event IN (" + ACTIVITY_EVENTS.map(event => "'" + event + "'").join(",") + ")";

// Select the next IDs explicitly: the endpoint's outer 1000-row limit has no ORDER BY.
export async function loadDeviceHistory(where, signal, progress = () => {}) {
  const rows = [];
  let cursor = 0;
  for (;;) {
    const predicate = "id IN (SELECT id FROM history WHERE (" + where + ") AND id > " + cursor + " ORDER BY id ASC LIMIT " + PAGE_SIZE + ")";
    const page = requireList(await json("/api/devicehistory?where=" + encodeURIComponent(predicate), signal)).sort((a, b) => Number(a.id) - Number(b.id));
    if (!page.length) return rows;
    const next = Number(page[page.length - 1].id);
    if (!Number.isSafeInteger(next) || next <= cursor || page.some(row => Number(row.id) <= cursor)) throw new Error("History paging did not advance");
    rows.push(...page);
    cursor = next;
    progress(rows.length);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export function latestActivityWhere() {
  // SQLite's single MAX aggregate returns the ID from the row with that maximum.
  // NOT INDEXED avoids a slow random scan of the full store via its device index.
  return "id IN (SELECT last_id FROM (SELECT id AS last_id, MAX(julianday(dt)) AS last_seen FROM history NOT INDEXED WHERE " + activitySql + " GROUP BY device_id))";
}

export async function loadRecentActivity(signal, start = null, end = Date.now() + 1, onlyEntity = null, latestOnly = false, progress = () => {}) {
  const rows = [], seen = new Set(), latest = new Map(), pageSize = 20000;
  let upper = end - 1, offset = 0, count = 0;
  for (;;) {
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset), events: "voice,ptt-enter,ptt-exit", to: String(upper) });
    if (start != null) params.set("from", String(start));
    const page = requireList(await json("/api/module/entityhistory/log?" + params, signal));
    let fresh = 0;
    for (const original of page) {
      const row = parseData(original), key = row.uid || JSON.stringify(original);
      if (seen.has(key)) continue;
      seen.add(key);
      fresh++;
      if (onlyEntity && entityKey(row.entity) !== onlyEntity) continue;
      if (latestOnly) {
        const entity = entityKey(row.entity);
        if (observedRecent(row) && (!latest.has(entity) || Number(row.timestamp) > Number(latest.get(entity).timestamp))) latest.set(entity, row);
      } else rows.push(row);
    }
    const oldest = Math.min(...page.map(row => Number(row.timestamp)).filter(Number.isFinite));
    count += fresh;
    progress(count);
    if (page.length < pageSize || (start != null && oldest < start)) return latestOnly ? [...latest.values()] : rows;
    if (!fresh) throw new Error("Recent history paging did not advance");
    if (!Number.isFinite(oldest) || oldest > upper) throw new Error("Call-history timestamp filter was not honoured");
    // Move the time bound backward; use offset only for rows sharing the boundary millisecond.
    if (oldest === upper) offset += page.length;
    else { upper = oldest; offset = page.filter(row => Number(row.timestamp) === oldest).length; }
  }
}

export async function loadLastCallActivity(signal, progress = () => {}) {
  // This Gateway's usage route returns compact PTT intervals, newest start first.
  // Only the transmission start is activity evidence; a state end may be derived.
  const at = Date.now(), pageSize = 20000, latest = new Map(), seen = new Set();
  for (let offset = 0; ; offset += pageSize) {
    const params = new URLSearchParams({ state: "ptt", at: String(at), dur: (Math.ceil(at / 3600000) + 1) + "h", limit: String(pageSize), offset: String(offset) });
    const page = requireList(await json("/api/module/entityhistory/usage?" + params, signal));
    let fresh = 0;
    for (const interval of page) {
      const time = timestamp(interval.start_ts);
      if (time == null || !interval.entity) throw new Error("Unexpected transmission-history response");
      const entity = entityKey(interval.entity), key = entity + ":" + time + ":" + (interval.ref || "");
      if (seen.has(key)) continue;
      seen.add(key); fresh++;
      if (!latest.has(entity) || time > latest.get(entity).timestamp) latest.set(entity, { entity, timestamp: time, event: "ptt-enter", ref: interval.ref, source: "transmission", data: {} });
    }
    progress(seen.size);
    if (page.length < pageSize) return [...latest.values()];
    if (!fresh) throw new Error("Transmission-history paging did not advance");
  }
}

function observedRecent(row) {
  const data = row.data || {};
  if (row.exit_reason || data.exit_reason || /^(manual|timeout)$/i.test(data.reason || "")) return false;
  if (["voice", "reg", "loc", "text", "emg"].includes(row.event)) return true;
  return row.event === "ptt-enter" && (row.source === "transmission" || Boolean(row.ref || row.null || data.to));
}

function normaliseDeviceRow(row, device, devices) {
  const source = devices.find(item => Number(item.id) === Number(row.device_id)) || device;
  const target = devices.find(item => Number(item.id) === Number(row.target_device_id));
  return {
    ...row, timestamp: timestamp(row.dt), entity: source?.ident_uri || "", source: "devices", rssi: recordedRssi(row),
    name: source?.name || row.device_name || "",
    destination: target?.name || row.target_device_name || "", data: {}
  };
}

const callTarget = row => entityKey(row.data?.to || row.ref || row.null || row.data?.target_ident_uri);
const stateId = row => /^([ex]):(\d+)$/.exec(row.uid || "")?.[2] || null;
const finiteSeconds = value => {
  if (value == null || typeof value === "boolean" || typeof value === "object" || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};

export async function enrichCallStates(input, signal, progress = () => {}, cache = new Map()) {
  const rows = input.map(parseData), states = new Map(), jobs = new Map();
  const starts = rows.filter(row => row.event === "ptt-enter" && stateId(row) && timestamp(Number(row.timestamp)) != null);
  for (const row of starts) {
    const id = stateId(row), cached = cache.get(id);
    if (cached && cached.entity === entityKey(row.entity) && Number(cached.timestamp) === Number(row.timestamp)) states.set(id, cached);
    else {
      const time = Number(row.timestamp);
      if (!jobs.has(time)) jobs.set(time, []);
      jobs.get(time).push(row);
    }
  }
  const pending = [...jobs], total = pending.length;
  let index = 0, complete = 0;
  await Promise.all(Array.from({ length: Math.min(4, total) }, async () => {
    while (index < total) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const [time, wanted] = pending[index++];
      try {
        const snapshot = requireList(await json("/api/module/entityhistory/state?at=" + time, signal)).map(parseData);
        for (const row of wanted) {
          const id = stateId(row), target = callTarget(row);
          const state = snapshot.find(item => item.state === "ptt" && String(item.state_id) === id && entityKey(item.entity) === entityKey(row.entity) && Number(item.timestamp) === time && (!target || !callTarget(item) || target === callTarget(item)));
          if (!state) continue;
          states.set(id, state);
          if (state.exit_timestamp != null) {
            cache.set(id, state);
            if (cache.size > 500) cache.delete(cache.keys().next().value);
          }
        }
      } catch (error) { if (error?.name === "AbortError") throw error; }
      progress(++complete, total);
    }
  }));
  return {
    rows: rows.map(row => {
      const state = row.event === "ptt-enter" && states.get(stateId(row));
      return state ? { ...row, data: { ...state.data, ...row.data }, callState: state } : row;
    }),
    missing: starts.filter(row => !states.has(stateId(row))).length
  };
}

function groupedCalls(input) {
  const seen = new Set(), recent = input.map(parseData).filter(row => {
    const key = row.event === "voice" && row.data.file ? "file:" + row.data.file : row.uid || row.event + ":" + row.entity + ":" + row.timestamp + ":" + callTarget(row);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const starts = recent.filter(row => row.event === "ptt-enter" && observedRecent(row));
  const recordings = recent.filter(row => row.event === "voice" && observedRecent(row));
  const ends = new Map(recent.filter(row => row.event === "ptt-exit" && stateId(row)).map(row => [stateId(row), row]));
  const edges = [];
  recordings.forEach((recording, recordingIndex) => starts.forEach((start, startIndex) => {
    const distance = Math.abs(Number(recording.timestamp) - Number(start.timestamp));
    const left = callTarget(recording), right = callTarget(start);
    if (entityKey(recording.entity) === entityKey(start.entity) && distance < 1000 && (left && right ? left === right : distance <= 1)) edges.push({ recordingIndex, startIndex, distance });
  }));
  edges.sort((a, b) => a.distance - b.distance);
  const paired = new Map(), usedStarts = new Set();
  for (const edge of edges) {
    if (paired.has(edge.recordingIndex) || usedStarts.has(edge.startIndex)) continue;
    // Equal-time ambiguity is left separate rather than assigning a recording to the wrong call.
    if (edges.some(other => other !== edge && other.distance === edge.distance && (other.recordingIndex === edge.recordingIndex || other.startIndex === edge.startIndex))) continue;
    paired.set(edge.recordingIndex, edge.startIndex); usedStarts.add(edge.startIndex);
  }
  const combine = (start, recording) => {
    const base = start || recording, state = start?.callState;
    let duration = finiteSeconds(recording?.data.duration);
    if (duration == null && start) {
      const end = state || ends.get(stateId(start));
      const reason = end?.exit_reason || end?.data?.reason || "";
      const endTime = timestamp(Number(state ? state.exit_timestamp : end?.timestamp));
      if (endTime != null && endTime >= Number(start.timestamp) && reason === "end") duration = (endTime - Number(start.timestamp)) / 1000;
    }
    const data = { ...(start?.data || {}), ...(recording?.data || {}) };
    data.to = callTarget(recording || {}) || callTarget(start || {});
    return { ...base, event: "voice", data, timestamp: Number(base.timestamp), durationSeconds: duration, rssi: (start ? recordedRssi(start) : null) ?? (recording ? recordedRssi(recording) : null), callStateId: start ? stateId(start) : null };
  };
  const calls = recordings.map((recording, index) => combine(paired.has(index) ? starts[paired.get(index)] : null, recording));
  starts.forEach((start, index) => { if (!usedStarts.has(index)) calls.push(combine(start, null)); });
  return calls;
}

export function mergeRadioHistory(deviceRows, recentRows, device, devices, start, end) {
  const byIdent = new Map(devices.map(item => [item.ident_uri, item]));
  const recent = recentRows.filter(row => entityKey(row.entity) === device.ident_uri);
  const calls = groupedCalls(recent);
  const rows = deviceRows.map(row => normaliseDeviceRow(row, device, devices));
  for (const row of calls) {
    const destination = entityKey(row.data.to || row.ref || row.null);
    rows.push({ ...row, timestamp: timestamp(Number(row.timestamp)), entity: device.ident_uri, name: device.name || "", destination: byIdent.get(destination)?.name || "", source: "entityhistory", rssi: recordedRssi(row) });
  }
  return rows.filter(row => row.timestamp != null && row.timestamp >= start && row.timestamp < end).sort((a, b) => b.timestamp - a.timestamp);
}

export function lastActivityRows(devices, historic, recent) {
  const byId = new Map(devices.map(device => [Number(device.id), device.ident_uri]));
  const latest = new Map();
  const record = (key, time) => { if (key && time != null && time > (latest.get(key) || 0)) latest.set(key, time); };
  for (const row of historic) if (ACTIVITY_EVENTS.includes(row.event)) record(byId.get(Number(row.device_id)), timestamp(row.dt));
  for (const original of recent) {
    const row = parseData(original);
    if (observedRecent(row)) record(entityKey(row.entity), timestamp(Number(row.timestamp)));
  }
  return devices.filter(device => device.ident_uri?.startsWith("dmr-unit:")).map(device => ({ ...device, lastActive: latest.get(device.ident_uri) || null })).sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function tableWith(headers, id) {
  const table = element("table", null, "table table-striped"), head = element("thead"), header = element("tr"), body = element("tbody");
  table.id = id;
  headers.forEach(label => header.append(element("th", label)));
  head.append(header);
  table.append(head, body);
  return { table, body };
}
function downloadCsv(name, headers, rows) {
  const quote = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';
  const blob = new Blob([[headers, ...rows].map(row => row.map(quote).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const link = element("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export const labelFor = row => {
  if (row.event === "voice" && row.durationSeconds != null) {
    const duration = Number(row.durationSeconds.toFixed(2));
    return "Voice Call (Duration: " + duration + (duration === 1 ? " second)" : " seconds)");
  }
  return LABELS[row.event] || row.event || "";
};
const abortError = error => error?.name === "AbortError";
const callWarning = " Call details are unavailable; the report contains Devices history only.";

export function createDeviceReport({ enableColumns, play, stop }) {
  const root = element("div", null, "container"), title = element("h2", "Radio history"), controls = element("div", null, "row g-2 align-items-end mb-3");
  const from = element("input", null, "form-control"), to = element("input", null, "form-control"), radio = element("select", null, "form-select"), manual = element("input", null, "form-control col-auto");
  const run = element("button", "Generate report", "btn btn-primary col-auto"), exportCsv = element("button", "Export CSV", "btn btn-secondary col-auto"), status = element("p", "Loading known radios…", "text-muted");
  const { table, body } = tableWith(["Date", "ID", "Name", "Destination", "Event", "Actions", "RSSI"], "history-device-report");
  const lifecycle = new AbortController();
  let request, devices = [], rows = [], disposed = false;
  const callStateCache = new Map();
  from.type = to.type = "date";
  from.value = to.value = localDate(new Date());
  from.setAttribute("aria-label", "Date from"); to.setAttribute("aria-label", "Date to"); radio.setAttribute("aria-label", "Radio");
  for (const [text, control] of [["Date from", from], ["Date to", to], ["Radio", radio]]) { const label = element("label", text, "col-auto"); label.append(control); controls.append(label); }
  manual.placeholder = "Enter radio ID";
  manual.setAttribute("aria-label", "Manual radio ID");
  manual.inputMode = "numeric";
  manual.hidden = true;
  manual.style.display = "none";
  run.disabled = true; exportCsv.disabled = true;
  controls.append(manual, run, exportCsv);
  root.append(title, controls, status, table);
  // Keep the six existing column IDs/layouts and append the new RSSI column.
  try {
    const key = "history:column-order:device-report", saved = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(saved) && saved.length === 6 && new Set(saved).size === 6 && saved.every(id => Number.isInteger(id) && id >= 0 && id < 6)) localStorage.setItem(key, JSON.stringify([...saved, 6]));
  } catch {}
  enableColumns(table, "device-report", { id: 0, direction: -1 });

  function render() {
    body.replaceChildren();
    for (const row of rows) {
      const tr = element("tr");
      for (const value of [new Date(row.timestamp).toLocaleString(), numericId(row.entity), row.name, row.destination, labelFor(row)]) tr.append(element("td", value));
      tr.children[0].dataset.historySortValue = String(row.timestamp);
      const actions = element("td");
      if (row.event === "voice" && row.data.file) {
        const start = element("button", "Play", "btn btn-sm btn-primary me-2"), end = element("button", "Stop", "btn btn-sm btn-danger");
        start.addEventListener("click", () => play(row.data.file)); end.addEventListener("click", stop);
        actions.append(start, end);
      }
      if (row.event === "emg") tr.classList.add("table-danger");
      const rssi = element("td", row.rssi == null ? "" : String(row.rssi));
      rssi.dataset.historySortValue = row.rssi == null ? "" : String(row.rssi);
      tr.append(actions, rssi); body.append(tr);
    }
  }
  function reset() { rows = []; exportCsv.disabled = true; render(); }
  async function loadReport() {
    request?.abort();
    request = new AbortController();
    const signal = request.signal;
    reset();
    const selected = radio.value === "__other__" ? manual.value.trim() : radio.value;
    if (!selected || (radio.value === "__other__" && !/^\d+$/.test(selected))) { status.textContent = "Select a known radio or enter a numeric radio ID."; return; }
    const start = new Date(from.value + "T00:00:00"), finish = new Date(to.value + "T00:00:00");
    finish.setDate(finish.getDate() + 1);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(finish.getTime()) || start >= finish) { status.textContent = "Enter a valid date range with Date from on or before Date to."; return; }
    run.disabled = true;
    status.textContent = "Loading radio history…";
    try {
      const key = entityKey(selected);
      let device = devices.find(item => item.ident_uri === key), unknown = false;
      if (!device) {
        try {
          device = await json("/api/device/" + encodeURIComponent(key), signal);
          if (!Number.isSafeInteger(Number(device?.id)) || Number(device.id) <= 0) throw new Error("No Device found");
          device = { ...device, ident_uri: key };
          devices.push(device);
        } catch (error) {
          if (abortError(error)) throw error;
          if (!/No Device found|\(404\)/i.test(error.message)) throw error;
          device = { ident_uri: key, name: "" }; unknown = true;
        }
      }
      const where = "device_id=" + Number(device.id) + " AND julianday(dt) >= julianday('" + start.toISOString() + "') AND julianday(dt) < julianday('" + finish.toISOString() + "')";
      let warning = "";
      const [historic, recent] = await Promise.all([
        unknown ? [] : loadDeviceHistory(where, signal, count => { if (!signal.aborted) status.textContent = "Loading radio history… " + count + " records read."; }),
        loadRecentActivity(signal, start.getTime(), finish.getTime(), key).catch(error => { if (abortError(error)) throw error; warning = callWarning; return []; })
      ]);
      if (signal.aborted || disposed) return;
      const enriched = await enrichCallStates(recent, signal, (done, total) => { if (!signal.aborted && !disposed) status.textContent = "Loading call details… " + done + " of " + total + "."; }, callStateCache);
      if (signal.aborted || disposed) return;
      rows = mergeRadioHistory(historic, enriched.rows, device, devices, start.getTime(), finish.getTime());
      if (enriched.missing) warning += " Some call details could not be retrieved; their RSSI or duration may be unavailable.";
      status.textContent = rows.length + " event" + (rows.length === 1 ? "" : "s") + " found. Registration and other retained activity are included; call details are limited to retained recordings and call events. RSSI is shown where recorded; blank means unavailable." + (unknown ? " This radio is not in the Devices registry, so its device history is unavailable." : "") + warning;
      exportCsv.disabled = !rows.length;
      render();
    } catch (error) {
      if (!abortError(error) && !disposed) { reset(); status.textContent = "Could not load report: " + error.message; }
    } finally { if (!signal.aborted && !disposed) run.disabled = false; }
  }
  const other = () => { const option = element("option", "Other (enter radio ID)"); option.value = "__other__"; radio.append(option); };
  json("/api/device", lifecycle.signal).then(list => {
    if (disposed) return;
    devices = requireList(list);
    const choose = element("option", "Select known radio"); choose.value = ""; radio.append(choose);
    devices.filter(device => device.ident_uri?.startsWith("dmr-unit:")).sort((a, b) => (a.name || "").localeCompare(b.name || "")).forEach(device => { const option = element("option", (device.name || "Unnamed") + " (" + numericId(device.ident_uri) + ")"); option.value = device.ident_uri; radio.append(option); });
    other(); run.disabled = false; status.textContent = "Select a radio and date range.";
  }).catch(error => { if (!abortError(error) && !disposed) { other(); run.disabled = false; status.textContent = "Could not load known radios: " + error.message + ". Use Other to enter a radio ID."; } });
  radio.addEventListener("change", () => { request?.abort(); run.disabled = false; manual.hidden = radio.value !== "__other__"; manual.style.display = manual.hidden ? "none" : ""; reset(); status.textContent = "Select a date range and generate the report."; });
  for (const input of [from, to, manual]) input.addEventListener("change", () => { request?.abort(); run.disabled = false; reset(); status.textContent = "Generate the report for the updated selection."; });
  run.addEventListener("click", loadReport);
  exportCsv.addEventListener("click", () => downloadCsv("Radio-History_" + new Date().toISOString() + ".csv", ["Date", "ID", "Name", "Event", "Voice Call File Location", "RSSI"], rows.map(row => [new Date(row.timestamp).toISOString(), numericId(row.entity), row.name, labelFor(row), row.event === "voice" && row.data.file ? "//" + location.host + "/api/recordings/" + row.data.file : "", row.rssi ?? ""])));
  return { root, destroy() { disposed = true; lifecycle.abort(); request?.abort(); root.remove(); } };
}

export function createLastActivity({ enableColumns }) {
  const root = element("div", null, "container"), title = element("h2", "Last activity"), exportCsv = element("button", "Export CSV", "btn btn-secondary mb-3"), status = element("p", "Loading known radios and last recorded activity…", "text-muted");
  const { table, body } = tableWith(["ID", "Name", "Last Active"], "history-last-active");
  const lifecycle = new AbortController();
  let rows = [], disposed = false;
  exportCsv.disabled = true;
  root.append(title, exportCsv, status, table);
  enableColumns(table, "last-active", { id: 2, direction: -1 });
  async function load() {
    try {
      const devices = requireList(await json("/api/device", lifecycle.signal));
      const radios = devices.filter(device => device.ident_uri?.startsWith("dmr-unit:"));
      if (!radios.length) { status.textContent = "No known radios found."; return; }
      status.textContent = "Finding last recorded activity for " + radios.length + " known radios…";
      let warning = "";
      const [historic, recent] = await Promise.all([
        loadDeviceHistory(latestActivityWhere(), lifecycle.signal),
        loadLastCallActivity(lifecycle.signal, count => { if (!disposed) status.textContent = "Finding last activity… " + count + " retained calls checked."; }).catch(async error => {
          if (abortError(error)) throw error;
          try { return await loadRecentActivity(lifecycle.signal, null, Date.now() + 1, null, true); }
          catch (fallbackError) { if (abortError(fallbackError)) throw fallbackError; warning = callWarning; return []; }
        })
      ]);
      if (disposed) return;
      rows = lastActivityRows(radios, historic, recent);
      for (const device of rows) {
        const tr = element("tr"), last = element("td", device.lastActive == null ? "Unknown" : new Date(device.lastActive).toLocaleString());
        last.dataset.historySortValue = device.lastActive == null ? "" : String(device.lastActive);
        tr.append(element("td", numericId(device.ident_uri)), element("td", device.name || ""), last); body.append(tr);
      }
      status.textContent = rows.length + " known radios. Latest recorded activity, including registration and calls; de-registrations and inferred state changes are excluded. Unknown means no qualifying activity is available." + warning;
      exportCsv.disabled = false;
    } catch (error) { if (!abortError(error) && !disposed) status.textContent = "Could not load last activity: " + error.message; }
  }
  load();
  exportCsv.addEventListener("click", () => downloadCsv("Last-Activity_" + new Date().toISOString() + ".csv", ["ID", "Name", "Last Active"], rows.map(device => [numericId(device.ident_uri), device.name || "", device.lastActive == null ? "" : new Date(device.lastActive).toISOString()])));
  return { root, destroy() { disposed = true; lifecycle.abort(); root.remove(); } };
}
