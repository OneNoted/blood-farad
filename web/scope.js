"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const lab = JSON.parse($("data").textContent);
  const {engineering: fmt, clamp, at, nearest, lowerBound, el} = Plot;
  const modeName = {tran:"Transient", ac:"Frequency response", dc:"DC sweep", vary:"AC variation", spectrum:"Spectrum", impedance:"Port impedance", noise:"Noise"};
  const palette = ["#55ebc7","#ffb65c","#c3a2ff","#71c9ff","#ff8c8f","#e7e787","#c4dbe6","#f596cb"];
  const seriesColors = index => palette[index] || `hsl(${(index * 137.5) % 360} 80% 75%)`;
  const readouts = ["cursors","stats","sources","limits"];
  const state = {
    index: 0, views: [], view: 0, hidden: new Set(), cursors: [], range: [], domain: [],
    active: 0, snap: false, readout: "cursors", gesture: null, graph: null,
  };
  const study = () => lab.studies[state.index];
  const base = () => study().runs[0];
  const view = () => state.views[state.view];
  const visible = () => view().traces.filter((_,i) => !state.hidden.has(i));
  const locked = () => study().kind === "spectrum" || Boolean(view().samples);
  const snapped = () => state.snap || locked();
  const xValues = () => view().samples || view().traces[0].x;
  const project = x => base().log ? Math.log(x) : x;
  const unproject = x => base().log ? Math.exp(x) : x;
  const axisValue = x => fmt(x,base().axis.unit,6);
  const status = text => { $("sr-status").textContent = text; };

  function node(tag, label, cls) {
    const n = document.createElement(tag);
    if (label !== undefined) n.textContent = label;
    if (cls) n.className = cls;
    return n;
  }

  function swatch(trace) {
    const mark = node("span", "", trace.points ? "swatch point" : "swatch");
    mark.style.setProperty("--swatch", trace.color);
    return mark;
  }

  function friendly(channel) {
    const {view, signal} = channel;
    const label = {V:"Voltage", A:"Current", W:"Power", S:"Conductance", ohm:"Resistance"}[signal.unit];
    if (view === "value") return label || "Gain";
    if (view === "magnitude") return signal.unit ? "Magnitude" : "Gain";
    return {
      db:"Decibels", delay:"Group delay", phase:"Phase", peak:"Peak amplitude",
      impedance:"Magnitude", resistance:"Resistance", reactance:"Reactance", gain:"Gain",
      output_density:"Output density", output_rms:"Output RMS", input_density:"Input density", input_rms:"Input RMS",
    }[view];
  }

  function summary(values, xs) {
    let lo = -1, hi = -1;
    values.forEach((v,i) => {
      if (!Number.isFinite(v)) return;
      if (lo === -1 || v < values[lo]) lo = i;
      if (hi === -1 || v > values[hi]) hi = i;
    });
    return {min:values[lo], max:values[hi], lowAt:xs[lo], highAt:xs[hi]};
  }

  function addMeasurements(views,item) {
    const record = item.measured;
    const channel = record.channel;
    const panel = views.find(v => v.columns.includes(channel));
    const reverse = record.x[0] > record.x.at(-1);
    const sorted = a => reverse ? a.slice().reverse() : a;
    const x = sorted(record.x), y = sorted(record.y), sigma = sorted(record.sigma);
    const signal = item.runs[0].channels[channel].signal.name;
    panel.samples = x;
    const errorView = {
      key:"residual", name:"Residuals", unit:panel.unit, samples:x, columns:[channel], traces:[],
      title:signal + " · Model − measured",
    };
    for (const [i,r] of record.residuals.entries()) {
      const errors = sorted(r.errors), predictions = sorted(r.predictions);
      const simulated = panel.traces.find(t => t.channel === channel && t.run === i);
      if (simulated) simulated.exact = new Map(x.map((v,k) => [v,predictions[k]]));
      errorView.traces.push({
        signal:"residual(" + signal + ")", label:item.runs[i].label, view:"residual", x, y:errors, sigma,
        points:true, stats:r.stats, color:simulated?.color || seriesColors(i),
      });
    }
    panel.traces.push({
      signal, label:record.label, view:"measurement", x, y, sigma, points:true, color:"#e0b0ff", summary:summary(y,x),
    });
    views.push(errorView);
  }

  function buildViews(item) {
    const groups = new Map();
    for (const [j,channel] of item.runs[0].channels.entries()) {
      const key = channel.view + "/" + channel.signal.unit;
      if (!groups.has(key)) groups.set(key, {key, name:friendly(channel), unit:channel.signal.unit, traces:[], columns:[]});
      groups.get(key).columns.push(j);
    }
    const views = Array.from(groups.values());
    if (item.kind === "impedance") views.unshift(views.splice(2,1)[0]);
    const names = views.map(v => v.name);
    const reverse = item.runs[0].x[0] > item.runs[0].x.at(-1);
    const sorted = a => reverse ? a.slice().reverse() : a;
    for (const panel of views) {
      if (names.filter(n => n === panel.name).length > 1) panel.name += " · " + (Plot.unitName(panel.unit) || "ratio");
      for (const j of panel.columns) {
        const first = item.runs[0].channels[j];
        const same = item.kind !== "noise" && item.runs.length > 1 && item.runs.every(r =>
          r.x.length === item.runs[0].x.length && r.x.every((x,k) =>
            x === item.runs[0].x[k] && r.channels[j].values[k] === first.values[k]));
        for (const [i,run] of item.runs.entries()) {
          if (same && i !== 0) continue;
          const channel = run.channels[j];
          const x = sorted(run.x), y = sorted(channel.values);
          const title = channel.signal.name;
          const label = same || item.runs.length === 1 ? title : panel.columns.length > 1 ? run.label + " · " + title : run.label;
          panel.traces.push({
            channel:j, run:i, signal:title, label, x, y, stats:channel.stats, view:channel.view, summary:summary(y,x),
            color:same ? "#acc6d8" : seriesColors(panel.traces.length), dash:same ? "5 4" : "",
          });
        }
      }
      panel.title = panel.columns.map(k => item.runs[0].channels[k].signal.name).join(" · ");
    }
    if (item.measured) addMeasurements(views,item);
    return views;
  }

  function initialize() {
    document.title = lab.title;
    $("lab-title").textContent = lab.title;
    $("lab-title").title = lab.title;
    $("lab-summary").textContent = lab.studies.length + (lab.studies.length === 1 ? " study" : " studies") + " / " + lab.runs + (lab.runs === 1 ? " run" : " runs");
    $("study-count").textContent = lab.studies.length;
    $("version").textContent = "Farad " + lab.version + " · Offline";
    for (const [i,item] of lab.studies.entries()) {
      const b = node("button", undefined, "study");
      const desc = node("span");
      const count = item.runs.length;
      const name = item.kind === "ac" ? "AC sweep" : modeName[item.kind];
      desc.append(node("strong", item.title), node("small", name + " · " + count + (count === 1 ? " case" : " cases")));
      const trace = buildViews(item)[0].traces[0];
      b.append(desc, Plot.spark(trace,item.runs[0].log,item.kind === "spectrum"));
      b.title = item.title;
      b.addEventListener("click", () => selectStudy(i));
      $("studies").append(b);
      $("picker").append(new Option((i+1) + ". " + item.title, i));
    }
    $("picker").addEventListener("change", () => selectStudy(Number($("picker").value)));
    $("circuit").addEventListener("click", showCircuit);
    $("help").addEventListener("click", () => $("help-dialog").showModal());
    document.querySelectorAll("dialog").forEach(d => {
      d.querySelector(".dismiss").addEventListener("click", () => d.close());
      d.addEventListener("click", e => {
        if (e.target !== d) return;
        const r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
      });
    });
    document.addEventListener("click", e => { if (!$("export").contains(e.target)) $("export").open = false; });
    $("copy").addEventListener("click", copyDeck);
    $("csv").addEventListener("click", saveCSV);
    $("svg").addEventListener("click", savePlot);
    $("raw").addEventListener("click", () => save(JSON.stringify(lab),"application/json","session.json"));
    for (const mode of readouts) {
      $("read-" + mode).addEventListener("click", () => {
        state.readout = mode;
        renderTable();
        remember();
      });
    }
    $("snap").addEventListener("change", () => {
      state.snap = $("snap").checked;
      setPositions(state.cursors);
    });
    $("fit").addEventListener("click", fit);
    $("zoom-in").addEventListener("click", () => zoom(.5));
    $("zoom-out").addEventListener("click", () => zoom(2));
    $("between").addEventListener("click", () => setRange(...state.cursors));
    $("reset").addEventListener("click", () => {
      state.active = 0;
      state.range = [...study().viewport];
      state.cursors = study().cursors.map(resolveX);
      redraw();
    });
    for (const [i,key] of ["a","b"].entries()) {
      const input = $("position-" + key);
      $("select-" + key).addEventListener("click", () => { state.active = i; markers(); });
      input.addEventListener("change", () => applyPosition(i,input));
      input.addEventListener("input", () => input.setCustomValidity(""));
      input.addEventListener("focus", () => { state.active = i; input.select(); markers(); });
      input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); if (applyPosition(i,input)) input.blur(); }
        if (e.key === "Escape") { input.setCustomValidity(""); input.value = axisValue(state.cursors[i]); input.blur(); }
      });
    }
    const stage = $("stage");
    stage.addEventListener("pointerdown", beginGesture);
    stage.addEventListener("pointermove", movePointer);
    stage.addEventListener("pointerup", endGesture);
    stage.addEventListener("pointercancel", cancelGesture);
    stage.addEventListener("pointerleave", clearHover);
    stage.addEventListener("dblclick", fit);
    document.addEventListener("keydown", shortcuts);
    window.addEventListener("hashchange", restoreHash);
    window.addEventListener("beforeprint", redraw);
    window.addEventListener("afterprint", redraw);
    restoreHash();
    new ResizeObserver(redraw).observe(stage);
  }

  function selectStudy(index, params = new URLSearchParams()) {
    if (index < 0 || index >= lab.studies.length) return;
    state.index = index;
    state.views = buildViews(study());
    state.view = clamp(parseInt(params.get("view"),10) || 0, 0, state.views.length-1);
    state.hidden = new Set();
    state.active = 0;
    const showSources = study().kind === "noise" && base().noise.length > 0;
    $("read-sources").hidden = !showSources;
    $("read-limits").hidden = !study().design;
    state.readout = readouts.find(name => params.has(name) && !$("read-" + name).hidden) || "cursors";
    state.snap = params.has("snap");
    const xs = base().x;
    state.domain = [Math.min(xs[0],xs.at(-1)),Math.max(xs[0],xs.at(-1))];
    state.range = [...study().viewport];
    state.cursors = [...study().cursors];
    for (const [i,key] of ["a","b"].entries()) {
      const n = Number(params.get(key));
      if (params.has(key) && Number.isFinite(n)) state.cursors[i] = resolveX(n);
    }
    if (params.has("lo") && params.has("hi")) {
      const lo = Number(params.get("lo")), hi = Number(params.get("hi"));
      if (validRange(lo,hi)) state.range = [lo,hi];
    }
    if (params.has("hide")) {
      const hidden = params.get("hide").split(",").map(Number);
      view().traces.forEach((_,i) => { if (hidden.includes(i)) state.hidden.add(i); });
      if (!visible().length) state.hidden.clear();
    }
    $("picker").value = String(index);
    const studies = $("studies");
    [...studies.children].forEach((b,i) => b.setAttribute("aria-current",String(i === index)));
    const region = studies.getBoundingClientRect();
    const active = studies.children[index].getBoundingClientRect();
    if (active.bottom > region.bottom) studies.scrollTop += active.bottom - region.bottom;
    if (active.top < region.top) studies.scrollTop -= region.top - active.top;
    $("study-title").textContent = study().title;
    $("kind").textContent = modeName[study().kind];
    $("note").textContent = study().note;
    $("note").hidden = !study().note;
    $("file").textContent = study().file;
    $("views").replaceChildren();
    for (const [i,panel] of state.views.entries()) {
      const button = node("button",panel.name);
      button.addEventListener("click", () => {
        state.view = i;
        state.hidden.clear();
        chooseView();
      });
      $("views").append(button);
    }
    chooseView();
    status(study().title);
  }

  function restoreHash() {
    const [key,search] = location.hash.slice(1).split("?");
    const index = lab.studies.findIndex(s => s.key === key);
    selectStudy(index < 0 ? 0 : index,new URLSearchParams(search));
  }

  let pendingLink;
  function remember() {
    clearTimeout(pendingLink);
    if (!state.gesture) pendingLink = setTimeout(saveViewLink,120);
  }

  function saveViewLink() {
    const p = new URLSearchParams();
    if (state.view) p.set("view", state.view);
    if (state.snap) p.set("snap","1");
    if (state.readout !== "cursors") p.set(state.readout,"1");
    if (state.hidden.size) p.set("hide", [...state.hidden].join(","));
    if (!study().viewport.every((v,i) => v === state.range[i])) {
      p.set("lo", state.range[0]); p.set("hi", state.range[1]);
    }
    state.cursors.forEach((v,i) => { if (v !== study().cursors[i]) p.set(i ? "b" : "a",v); });
    const hash = "#" + study().key + (p.size ? "?" + p.toString() : "");
    if (hash !== location.hash) {
      try { history.replaceState(null,"",hash); } catch { status("This browser does not support saved view links."); }
    }
  }

  function chooseView() {
    $("snap").checked = snapped();
    $("snap").disabled = locked();
    [...$("views").children].forEach((b,i) => b.setAttribute("aria-pressed",String(i === state.view)));
    $("legend").replaceChildren();
    view().traces.forEach((trace,i) => {
      const button = node("button");
      button.append(swatch(trace),document.createTextNode(trace.label));
      button.setAttribute("aria-label", trace.label);
      button.title = "Toggle " + trace.label + " · Double-click to isolate";
      button.addEventListener("click", e => {
        if (e.detail === 2 || e.shiftKey) {
          state.hidden = new Set(view().traces.map((_,k) => k).filter(k => k !== i));
        } else if (state.hidden.has(i)) state.hidden.delete(i);
        else if (visible().length > 1) state.hidden.add(i);
        else state.hidden.clear();
        drawSelection();
      });
      $("legend").append(button);
    });
    drawSelection();
  }

  function drawSelection() {
    [...$("legend").children].forEach((b,i) => b.setAttribute("aria-pressed",String(!state.hidden.has(i))));
    state.cursors = state.cursors.map(resolveX);
    redraw();
  }

  function redraw() {
    clearHover();
    state.graph = Plot.render($("plot"), {
      series:visible(), range:state.range, log:base().log, spectrum:study().kind === "spectrum",
      unit:view().unit, axis:base().axis, title:study().title + " · " + view().title,
    });
    const isFull = state.domain.every((v,i) => v === state.range[i]);
    const xs = xValues();
    const last = lowerBound(xs,state.range[1]);
    const n = last - lowerBound(xs,state.range[0]) + Number(xs[last] === state.range[1]);
    const count = (isFull ? "" : n + " of ") + xs.length;
    const suffix = view().samples ? " readings" : study().kind === "spectrum" ? " bins" : " samples";
    $("sample-count").textContent = view().title + " · " + count + suffix;
    $("zoom-out").disabled = isFull;
    $("fit").disabled = isFull;
    markers();
  }

  function resolveX(x) {
    const v = clamp(x,...state.domain);
    return snapped() ? xValues()[nearest(xValues(),v,base().log)] : v;
  }

  function applyPosition(index,input) {
    const value = Plot.parsePosition(input.value,base().axis.unit);
    const [lo,hi] = state.domain;
    if (!Number.isFinite(value) || value < lo - Math.abs(lo)*1e-12 || value > hi + Math.abs(hi)*1e-12) {
      input.setCustomValidity("Enter a position from " + axisValue(lo) + " to " + axisValue(hi));
      input.reportValidity();
      return false;
    }
    state.cursors[index] = resolveX(value);
    input.value = axisValue(state.cursors[index]);
    input.setCustomValidity("");
    if (value < state.range[0] || value > state.range[1]) fit();
    else markers();
    return true;
  }

  function setPositions(positions) {
    state.cursors = positions.map(resolveX);
    markers();
  }

  function markers() {
    const [a,b] = state.cursors;
    Plot.cursors(state.graph,state.cursors,state.active,snapped());
    for (const [i,key] of ["a","b"].entries()) {
      const input = $("position-" + key);
      if (document.activeElement !== input) {
        input.setCustomValidity("");
        input.value = axisValue(state.cursors[i]);
      }
      $("select-" + key).setAttribute("aria-pressed",String(i === state.active));
    }
    const label = base().axis.unit === "s" ? "Δt" : base().axis.unit === "Hz" ? "Δf" : "Δx";
    $("difference").replaceChildren(node("span", label),document.createTextNode(axisValue(b-a)));
    $("between").disabled = !validRange(Math.min(a,b),Math.max(a,b));
    renderTable();
    remember();
  }

  function renderSources() {
    $("measurement-note").textContent = "Output RMS · share of full-band variance";
    const header = node("tr"), body = node("tbody");
    header.append(node("th","Source"));
    const traces = visible();
    const entries = new Map();
    for (const trace of traces) {
      const run = study().runs[trace.run];
      const th = node("th");
      th.append(swatch(trace),document.createTextNode(run.label));
      header.append(th);
      for (const source of run.noise) {
        const key = source.name + "/" + source.mechanism;
        if (!entries.has(key)) entries.set(key,{name:source.name, type:source.mechanism, max:0, cases:[]});
        const entry = entries.get(key);
        entry.max = Math.max(entry.max,source.variance_share);
        entry.cases.push(source);
      }
    }
    for (const entry of [...entries.values()].sort((a,b) => b.max-a.max)) {
      const tr = node("tr"), name = node("th",entry.name,"noise-source");
      name.scope = "row";
      name.append(node("small",entry.type));
      tr.append(name);
      for (const source of entry.cases) {
        const td = node("td",undefined,"noise-share");
        const percent = 100 * source.variance_share;
        td.style.setProperty("--portion",percent + "%");
        td.title = fmt(source.amps_per_root_hz,"A/√Hz");
        const label = percent > 0 && percent < 0.001 ? "<0.001%" : fmt(percent,"",5) + "%";
        td.append(node("strong",fmt(source.output_rms,"V")),node("small",label));
        tr.append(td);
      }
      body.append(tr);
    }
    $("readings").tHead.replaceChildren(header);
    $("readings").tBodies[0].replaceWith(body);
  }

  function limitLabel(goal) {
    const name = node("th",undefined,"limit-name");
    name.scope = "row";
    if (goal.hz === null) {
      name.append(document.createTextNode(goal.signal.name),node("small","DC"));
      return name;
    }
    const label = fmt(goal.hz,"Hz");
    const index = base().channels.findIndex(c => c.view === "magnitude" && "mag(" + c.signal.name + ")" === goal.signal.name);
    const panel = state.views.findIndex(v => v.columns.includes(index));
    if (study().kind === "ac" && panel >= 0 && !state.views[panel].samples &&
        goal.hz >= state.domain[0] && goal.hz <= state.domain[1]) {
      const button = node("button",label);
      button.title = "Set cursor A at " + label;
      button.addEventListener("click", () => {
        state.readout = "cursors";
        state.view = panel;
        state.active = 0;
        state.snap = false;
        state.hidden.clear();
        if (goal.hz < state.range[0] || goal.hz > state.range[1]) state.range = [...state.domain];
        state.cursors[0] = goal.hz;
        chooseView();
        $("select-a").focus();
        status("Cursor A at " + label);
      });
      name.append(button);
    } else name.append(document.createTextNode(label));
    name.append(node("small",goal.signal.name));
    return name;
  }

  function renderLimits() {
    const {report,selected_run} = study().design;
    const item = report.results[0], run = study().runs[selected_run];
    const parts = report.stock.map((part,i) => part.name + " " + fmt(item.values[i],part.unit));
    $("measurement-note").textContent = report.passed + " of " + report.combinations + " combinations pass";
    $("choice").replaceChildren(node("strong",run.label + " · " + parts.join(" · ")),
      document.createTextNode("  /  Nominal + " + report.corners_per_combination + " corners"));
    const header = node("tr"), body = node("tbody");
    for (const text of ["Target","Nominal","Tested range","Required range","Result"]) header.append(node("th",text));
    report.goals.forEach((goal,i) => {
      const tr = node("tr");
      const format = n => fmt(n,goal.signal.unit,6);
      const pass = item.minimum[i] >= goal.low && item.maximum[i] <= goal.high;
      const result = node("td",pass ? "Pass" : "Miss","limit-status" + (pass ? "" : " miss"));
      if (item.limiting.goal === i) result.append(node("small","Limiting"));
      tr.append(limitLabel(goal),node("td",format(item.nominal[i])),
        node("td",format(item.minimum[i]) + " – " + format(item.maximum[i])),
        node("td",format(goal.low) + " – " + format(goal.high)),result);
      for (let column = 1; column < 4; column++) tr.cells[column].dataset.label = header.cells[column].textContent;
      body.append(tr);
    });
    $("readings").tHead.replaceChildren(header);
    $("readings").tBodies[0].replaceWith(body);
  }

  function renderTable() {
    for (const mode of readouts) {
      $("read-" + mode).setAttribute("aria-pressed",String(state.readout === mode));
    }
    $("readings").classList.toggle("limits",state.readout === "limits");
    $("choice").hidden = state.readout !== "limits";
    if (state.readout === "limits") { renderLimits(); return; }
    if (state.readout === "sources") { renderSources(); return; }
    const statistics = state.readout === "stats";
    const [a,b] = state.cursors;
    const unit = view().unit;
    const time = study().kind === "tran";
    const value = n => fmt(n,unit,5);
    const errors = view().key === "residual";
    const first = errors ? "Model − measured" : study().runs.length === 1 ? "Signal" : view().columns.length === 1 ? view().title : "Case";
    const statsHeads = errors ? [first,"Bias","RMS","Max |error|","Position","RMS / σ"]
      : time ? [first,"Low","High","Mean","RMS","AC RMS","Integral"] : [first,"Low","Position","High","Position"];
    const heads = statistics ? statsHeads : [first,"A","B","Δ (B − A)"];
    const measured = study().measured?.sigma.length ? "Recorded grid · ±1σ" : "Recorded grid";
    $("measurement-note").textContent = statistics ? "Full record" : view().samples ? measured : snapped() ? "Sampled values" : "Interpolated values";
    const header = node("tr");
    for (const name of heads) header.append(node("th",name));
    const body = node("tbody");
    for (const trace of visible()) {
      const tr = node("tr"), name = node("th");
      name.scope = "row";
      name.append(swatch(trace),document.createTextNode(trace.label));
      tr.append(name);
      const stats = trace.stats, s = trace.summary;
      let cells;
      if (statistics) {
        cells = errors ? [value(stats.bias),value(stats.rms),value(stats.max_abs),axisValue(stats.worst_at),fmt(stats.standardized_rms,"")]
          : time ? [value(stats.minimum),value(stats.maximum),value(stats.mean),value(stats.rms),value(stats.ac_rms),fmt(stats.integral,stats.integral_unit)]
          : [value(s.min),axisValue(s.lowAt),value(s.max),axisValue(s.highAt)];
      } else {
        const va = at(trace,a,base().log,snapped()), vb = at(trace,b,base().log,snapped());
        cells = [value(va),value(vb),value(va === null || vb === null ? null : vb-va)];
      }
      for (const cell of cells) tr.append(node("td",cell,cell === "—" ? "empty" : ""));
      body.append(tr);
    }
    const table = $("readings");
    table.tHead.replaceChildren(header);
    table.tBodies[0].replaceWith(body);
  }

  function validRange(lo,hi) {
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo < state.domain[0] || hi > state.domain[1]) return false;
    const minSpan = (project(state.domain[1]) - project(state.domain[0])) / (base().x.length * 2);
    return project(hi) - project(lo) > minSpan;
  }

  function setRange(a,b) {
    const lo = clamp(Math.min(a,b), ...state.domain), hi = clamp(Math.max(a,b), ...state.domain);
    if (!validRange(lo,hi)) return;
    if (snapped() && lowerBound(xValues(),lo) === lowerBound(xValues(),hi) && !xValues().includes(hi)) return;
    state.range = [lo,hi];
    redraw();
  }

  function fit() {
    state.range = [...state.domain];
    redraw();
  }

  function slideRange(start,end) {
    const low = project(state.domain[0]), high = project(state.domain[1]);
    if (end-start >= high-low) { fit(); return; }
    if (start < low) { end += low-start; start = low; }
    if (end > high) { start -= end-high; end = high; }
    setRange(start <= low ? state.domain[0] : unproject(start), end >= high ? state.domain[1] : unproject(end));
  }

  function zoom(factor) {
    const [a,b] = state.range.map(project);
    const center = (a+b)/2;
    slideRange(center - (b-a)*factor/2, center + (b-a)*factor/2);
  }

  function pointer(e) {
    const rect = $("plot").getBoundingClientRect();
    const g = state.graph;
    return {
      x:clamp((e.clientX-rect.left)*g.w/rect.width,g.left,g.right),
      y:clamp((e.clientY-rect.top)*g.h/rect.height,g.top,g.bottom),
    };
  }

  function beginGesture(e) {
    if (e.button !== 0 || !e.isPrimary || state.gesture) return;
    if (document.activeElement?.tagName === "INPUT") document.activeElement.blur();
    const {x} = pointer(e), g = state.graph;
    const distance = state.cursors.map(v => Math.abs(g.x(v)-x));
    const onMarker = Math.min(...distance) < (e.pointerType === "touch" ? 22 : 12);
    const action = e.shiftKey ? "pan" : onMarker ? "cursor" : "zoom";
    if (action === "cursor" && distance[0] !== distance[1]) state.active = distance[1] < distance[0] ? 1 : 0;
    state.gesture = {action,id:e.pointerId,x,range:state.range.map(project),moved:false};
    $("stage").dataset.action = action;
    $("stage").setPointerCapture(e.pointerId);
    clearHover();
  }

  function cancelGesture() {
    if (!state.gesture) return;
    const id = state.gesture.id;
    if ($("stage").hasPointerCapture(id)) $("stage").releasePointerCapture(id);
    state.gesture = null;
    delete $("stage").dataset.action;
    clearHover();
    remember();
  }

  function movePointer(e) {
    if (!e.isPrimary) return;
    const {x,y} = pointer(e), g = state.graph;
    const drag = state.gesture;
    if (!drag) {
      if (e.pointerType !== "touch") hover(x,y);
      return;
    }
    if (drag.id !== e.pointerId) return;
    if (Math.abs(x-drag.x) > 4) drag.moved = true;
    if (drag.action === "cursor") {
      state.cursors[state.active] = resolveX(g.x.inverse(x));
      markers();
    } else if (drag.action === "pan") {
      const [a,b] = drag.range;
      const delta = (drag.x-x) / (g.right-g.left) * (b-a);
      slideRange(a+delta,b+delta);
    } else if (drag.moved) {
      g.crosshair.replaceChildren(el("rect", {
        x:Math.min(x,drag.x),y:g.top,width:Math.abs(x-drag.x),height:g.bottom-g.top,
        fill:"#75e1ce", "fill-opacity":.12,stroke:"#75e1ce","stroke-dasharray":"4 4",
      }));
    }
  }

  function endGesture(e) {
    const drag = state.gesture;
    if (!drag || drag.id !== e.pointerId) return;
    const {x} = pointer(e), g = state.graph;
    if (drag.action === "zoom" && drag.moved) setRange(g.x.inverse(drag.x),g.x.inverse(x));
    else if (drag.action !== "pan") {
      state.cursors[state.active] = resolveX(g.x.inverse(x));
      markers();
    }
    cancelGesture();
  }

  function clearHover() {
    state.graph?.crosshair.replaceChildren();
    $("tooltip").hidden = true;
  }

  function hover(x,y) {
    const g = state.graph;
    const v = resolveX(g.x.inverse(x)), px = g.x(v);
    const tip = $("tooltip");
    tip.replaceChildren(node("strong",axisValue(v)));
    g.crosshair.replaceChildren(el("path",{
      d:`M${px} ${g.top}V${g.bottom}`,stroke:"#a1bbc7","stroke-width":1,"stroke-dasharray":"2 3",
    }));
    for (const trace of visible()) {
      const reading = at(trace,v,base().log,snapped());
      const row = node("div"), name = node("span",trace.label);
      name.style.color = trace.color;
      row.append(name, node("span",fmt(reading,view().unit)));
      tip.append(row);
      if (Number.isFinite(reading)) {
        const py = g.y(reading);
        if (py >= g.top && py <= g.bottom) g.crosshair.append(el("circle", {cx:px,cy:py,r:3.3,fill:trace.color,stroke:"#101f28"}));
      }
    }
    tip.hidden = false;
    const left = px + tip.offsetWidth + 26 > g.w ? px-tip.offsetWidth-15 : px+15;
    tip.style.left = clamp(left,3,g.w-tip.offsetWidth-3) + "px";
    tip.style.top = clamp(y-16,2,g.h-tip.offsetHeight-2) + "px";
  }

  function shortcuts(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
    if (e.key === "Escape") { $("export").open = false; cancelGesture(); return; }
    if (e.target.closest("input,select,textarea,[contenteditable]")) return;
    const key = e.key.toLowerCase();
    if (key === "a" || key === "b") { state.active = key === "b" ? 1 : 0; markers(); }
    else if (key === "+" || key === "=") zoom(.5);
    else if (key === "-") zoom(2);
    else if (key === "0") fit();
    else if (key === "[" || key === "]") {
      const index = (state.index + (key === "]" ? 1 : -1) + lab.studies.length) % lab.studies.length;
      selectStudy(index);
    } else if (key === "?") $("help-dialog").showModal();
    else if (key === "arrowleft" || key === "arrowright") {
      const xs = xValues(), active = state.active, old = state.cursors[active];
      const direction = key === "arrowright" ? 1 : -1;
      let i = lowerBound(xs,old);
      if (direction === -1) i--;
      else if (xs[i] === old) i++;
      if (e.shiftKey) i += direction*9;
      const x = xs[clamp(i,0,xs.length-1)];
      state.cursors[active] = x;
      if (x < state.range[0] || x > state.range[1]) fit();
      else markers();
      status((active ? "B " : "A ") + axisValue(x));
    } else return;
    e.preventDefault();
  }

  function showCircuit() {
    $("copy").lastChild.textContent = "Copy";
    $("sheet-name").textContent = study().file;
    $("deck").textContent = study().source.trimEnd();
    $("analysis").textContent = study().analysis;
    const design = study().design;
    $("brief").hidden = !design;
    $("brief-name").textContent = design?.file || "";
    $("brief-text").textContent = design?.source.trimEnd() || "";
    const settings = $("settings");
    settings.replaceChildren();
    for (const run of study().runs) {
      const changes = run.changes.map(c => {
        const col = design && study().runs.indexOf(run) >= design.selected_run &&
          [...design.report.stock,...design.report.varied].find(part => part.name === c.key);
        return c.key + "=" + (col ? fmt(Number(c.raw),col.unit,8) : c.raw);
      }).join("  ") || "As listed";
      settings.append(node("dt",run.label),node("dd",changes));
    }
    if (study().measured) {
      const input = study().measured;
      settings.append(node("dt",input.label),node("dd",input.file + " · " + input.x.length + " recorded points"));
    }
    $("source-dialog").showModal();
  }

  async function copyDeck() {
    try {
      await navigator.clipboard.writeText(study().source);
      $("copy").lastChild.textContent = "Copied";
    } catch {
      const range = document.createRange();
      range.selectNodeContents($("deck"));
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      $("copy").lastChild.textContent = "Selected";
    }
  }

  function save(content,type,name) {
    const link = node("a");
    const url = URL.createObjectURL(new Blob([content], {type:type + ";charset=utf-8"}));
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),2000);
    $("export").open = false;
    status("Exported " + name);
  }

  function saveCSV() {
    const quote = text => '"' + text.replaceAll('"','""') + '"';
    const series = visible(), unit = view().unit;
    const recorded = series.find(trace => trace.sigma?.length);
    if (recorded) series.push({signal:"sigma",label:study().measured.label,x:recorded.x,y:recorded.sigma});
    const label = (name,unit) => name + (unit ? " [" + unit + "]" : "");
    const header = [label(base().axis.name,base().axis.unit), ...series.map(trace =>
      label(trace.signal + " / " + trace.label,unit))];
    const rows = [header.map(quote).join(",")];
    const times = new Set();
    for (const trace of series) for (const x of trace.x) {
      if (x >= state.range[0] && x <= state.range[1]) times.add(x);
    }
    for (const trace of series) if (trace.exact) {
      for (const x of trace.exact.keys()) if (x >= state.range[0] && x <= state.range[1]) times.add(x);
    }
    for (const x of Array.from(times).sort((a,b) => a-b)) {
      rows.push([x,...series.map(trace => {
        if (trace.exact?.has(x)) return trace.exact.get(x);
        const k = lowerBound(trace.x,x);
        return trace.x[k] === x ? trace.y[k] : null;
      })].join(","));
    }
    save(rows.join("\r\n") + "\r\n","text/csv",study().key + ".csv");
  }

  function savePlot() {
    const figure = el("svg", {});
    const g = Plot.render(figure, state.graph.model, 1280, 480);
    Plot.cursors(g,state.cursors,state.active,snapped());
    const lines = [];
    let line = "";
    for (const column of view().columns) {
      const label = base().channels[column].signal.name;
      if (line && line.length + label.length > 150) { lines.push(line); line = ""; }
      line += (line ? " · " : "") + label;
    }
    lines.push(line);
    const top = 32 + 20*lines.length, padding = 22;
    const height = top + g.h + 54 + visible().length*20;
    const output = el("svg", {
      xmlns:"http://www.w3.org/2000/svg",width:g.w,height,viewBox:`0 0 ${g.w} ${height}`,
      "font-family":"ui-monospace,monospace","font-size":12,fill:"#f1f8fb",
    });
    output.append(el("rect",{width:g.w,height,fill:"#101f28"}));
    output.append(el("text",{x:padding,y:25,"font-size":14},study().title + " / " + view().name));
    lines.forEach((text,i) => output.append(el("text",{x:padding,y:45+i*20,fill:"#bacdd7"},text)));
    figure.setAttribute("y",top);
    output.append(figure);
    visible().forEach((trace,i) => {
      const va = fmt(at(trace,state.cursors[0],base().log,snapped()),view().unit);
      const vb = fmt(at(trace,state.cursors[1],base().log,snapped()),view().unit);
      output.append(el("text",{x:padding,y:top+g.h+19+i*20,fill:trace.color},trace.label + "   A " + va + "   B " + vb));
    });
    output.append(el("text",{x:padding,y:height-10,fill:"#bacdd7"},"A " + axisValue(state.cursors[0]) + "   B " + axisValue(state.cursors[1])));
    save(new XMLSerializer().serializeToString(output),"image/svg+xml",study().key + ".svg");
  }

  initialize();
})();
