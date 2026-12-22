"use strict";

const Plot = (() => {
  const svgNS = "http://www.w3.org/2000/svg";
  const prefixes = new Map([[-15,"f"],[-12,"p"],[-9,"n"],[-6,"µ"],[-3,"m"],[0,""],[3,"k"],[6,"Meg"],[9,"G"],[12,"T"]]);
  const unitName = unit => ({ohm:"Ω", deg:"°", dBohm:"dBΩ"})[unit] || unit;
  const finite = Number.isFinite;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const digits = (x, n) => Number(x.toPrecision(n)).toString().replace("e+", "e");
  const engineering = (v, unit, n = 5) => {
    if (!finite(v)) return "—";
    const text = unitName(unit);
    if (!unit || unit === "deg" || unit.startsWith("dB")) {
      return digits(v, n) + (unit === "deg" ? text : text ? " " + text : "");
    }
    const magnitude = Math.abs(Number(v.toPrecision(n)));
    const e = magnitude === 0 ? 0 : clamp(3 * Math.floor(Math.log10(magnitude) / 3), -15, 12);
    if (magnitude > 1e17 || (magnitude > 0 && magnitude < 1e-17)) return digits(v, n) + " " + text;
    return digits(v / 10 ** e, n) + " " + prefixes.get(e) + text;
  };

  function parsePosition(raw, unit) {
    const input = raw.replace(/\s+/g, "").replace("μ", "µ");
    const number = input.match(/^[+\-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+\-]?\d+)?/);
    if (!number) return NaN;
    let suffix = input.slice(number[0].length);
    const names = unit ? [...new Set([unitName(unit), unit])] : [];
    for (const name of names) {
      if (suffix.endsWith(name)) {
        suffix = suffix.slice(0, -name.length);
        break;
      }
    }
    const powers = {"":0, f:-15, p:-12, n:-9, u:-6, "µ":-6, m:-3, k:3, K:3, M:-3, Meg:6, G:9, T:12};
    if (!Object.hasOwn(powers, suffix)) return NaN;
    return Number(number[0]) * 10 ** powers[suffix];
  }

  function el(tag, attrs, value) {
    const node = document.createElementNS(svgNS, tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function lowerBound(xs, x) {
    let a = 0, b = xs.length;
    while (a < b) {
      const m = (a + b) >>> 1;
      if (xs[m] < x) a = m + 1;
      else b = m;
    }
    return a;
  }

  function nearest(xs, x, log) {
    const i = lowerBound(xs, x);
    if (i === 0) return 0;
    if (i === xs.length) return i - 1;
    const midpoint = log ? Math.sqrt(xs[i-1]) * Math.sqrt(xs[i]) : xs[i-1] / 2 + xs[i] / 2;
    return x < midpoint ? i - 1 : i;
  }

  function at(trace, x, log, snap) {
    const xs = trace.x, ys = trace.y;
    if (trace.exact?.has(x)) return trace.exact.get(x);
    if (trace.points) {
      const i = lowerBound(xs,x);
      return xs[i] === x ? ys[i] : null;
    }
    if (x < xs[0] || x > xs.at(-1)) return null;
    if (snap) return ys[nearest(xs, x, log)];
    const i = lowerBound(xs, x);
    if (xs[i] === x || i === 0) return ys[i];
    if (!finite(ys[i]) || !finite(ys[i-1])) return null;
    const project = log ? Math.log : v => v;
    const t = (project(x) - project(xs[i-1])) / (project(xs[i]) - project(xs[i-1]));
    return (1-t) * ys[i-1] + t * ys[i];
  }

  function ticks(start, stop, count) {
    const raw = (stop - start) / count;
    if (!finite(raw) || raw <= 0) return [start, stop];
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = ([1, 2, 2.5, 5, 10].find(v => v >= raw / power - 1e-10) || 10) * power;
    if (step === 0 || !finite(step)) return [start, stop];
    const first = Math.ceil(start / step - 1e-9);
    const result = [];
    for (let i = 0; i < 80; i++) {
      const v = (first + i) * step;
      if (v > stop + 1e-8 * step) break;
      if (result.at(-1) !== v) result.push(v);
    }
    return result;
  }

  function logTicks(lo, hi, count) {
    const decades = Math.log10(hi) - Math.log10(lo);
    if (decades < .6) return ticks(lo, hi, count);
    const stride = Math.max(1, Math.ceil(decades / count));
    const mult = decades * 3 <= count ? [1,2,5] : decades * 2 <= count ? [1,3] : [1];
    const result = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e += stride) {
      for (const m of mult) {
        const value = m * 10 ** e;
        if (value >= lo * (1-1e-12) && value <= hi * (1+1e-12)) result.push(value);
      }
    }
    return result.length > 1 ? result : ticks(lo, hi, count);
  }

  function extent(series, range, log, spectrum) {
    let lo = Infinity, hi = -Infinity;
    function add(v) {
      if (finite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    for (const trace of series) {
      const a = lowerBound(trace.x, range[0]), b = lowerBound(trace.x, range[1]);
      for (let i = a; i < trace.x.length && i <= b && trace.x[i] <= range[1]; i++) {
        add(trace.y[i]);
        if (trace.sigma?.length) { add(trace.y[i] - trace.sigma[i]); add(trace.y[i] + trace.sigma[i]); }
      }
      if (trace.view === "residual" && finite(lo)) add(0);
      if (!spectrum) for (const x of range) add(at(trace, x, log, false));
    }
    if (!finite(lo)) return null;
    if (spectrum && series[0].view === "peak") lo = 0;
    const span = hi === lo ? Math.abs(hi) || 1 : hi-lo;
    if (lo === hi) return [lo - span * .1, hi + span * .1];
    return [lo - span * .055, hi + span * .075];
  }

  function scale(range, px0, px1, log) {
    const project = log ? Math.log : x => x;
    const inverse = log ? Math.exp : x => x;
    const a = project(range[0]), b = project(range[1]);
    const convert = value => px0 + ((project(value) - a) / (b - a)) * (px1 - px0);
    convert.inverse = px => inverse(a + (px-px0) / (px1-px0) * (b-a));
    return convert;
  }

  function tracePath(trace, x, y, range, stem, zeroAt) {
    const a = Math.max(0, lowerBound(trace.x, range[0]) - 1);
    const b = Math.min(trace.x.length - 1, lowerBound(trace.x, range[1]));
    let line = "", lift = true;
    for (let i = a; i <= b; i++) {
      const value = trace.y[i];
      if (!finite(value)) { lift = true; continue; }
      const xx = clamp(x(trace.x[i]), -1e6, 1e6).toFixed(2);
      const yy = clamp(y(value), -1e6, 1e6).toFixed(2);
      if (stem && Math.abs(Number(yy)-Number(zeroAt)) > .2) line += "M" + xx + "," + zeroAt + "V" + yy;
      else if (stem) continue;
      else {
        line += (lift ? "M" : "L") + xx + "," + yy;
        lift = false;
      }
    }
    return line;
  }

  function plotPoints(traces, trace, x, y, range) {
    let markers = "", bars = "";
    for (let i = lowerBound(trace.x,range[0]); i < trace.x.length && trace.x[i] <= range[1]; i++) {
      const px = x(trace.x[i]).toFixed(2), py = y(trace.y[i]).toFixed(2);
      markers += "M" + px + "," + py + "m0,-4l4,4l-4,4l-4,-4Z";
      if (!trace.sigma?.length) continue;
      const lo = y(trace.y[i]-trace.sigma[i]).toFixed(2), hi = y(trace.y[i]+trace.sigma[i]).toFixed(2);
      bars += "M" + px + "," + lo + "m-4,0h8m-4,0V" + hi + "m-4,0h8";
    }
    if (bars) traces.append(el("path", {d:bars, stroke:trace.color,"stroke-width":1.3,"data-uncertainty":"1"}));
    if (markers) traces.append(el("path", {d:markers, fill:trace.color,stroke:"#101f28","stroke-width":1.1,"data-points":"1"}));
  }

  function spark(trace, log, stem) {
    const svg = el("svg", {viewBox:"0 0 49 25", "aria-hidden":"true"});
    const range = [trace.x[0], trace.x.at(-1)];
    const span = extent([trace], range, log, stem);
    if (!span) return svg;
    const x = scale(range, 1, 48, log), y = scale(span, 23, 2, false);
    const d = tracePath(trace, x, y, range, stem, "23");
    svg.append(el("path", {d, fill:"none", stroke:"currentColor", "stroke-linecap":"round", "stroke-linejoin":"round"}));
    return svg;
  }

  function render(svg, model, width = svg.clientWidth, height = svg.clientHeight) {
    const w = Math.max(240, width), h = Math.max(180, height);
    const {series, range, log, spectrum, unit, axis, title} = model;
    const compact = w < 580;
    const right = w - (compact ? 17 : 30);
    const top = 33, bottom = h - (compact ? 35 : 40);
    const domain = extent(series, range, log, spectrum);
    const span = domain || [-1, 1];
    const font = compact ? 10 : 11.5;
    const yticks = ticks(...span, Math.max(4, Math.floor((bottom-top) / 44)));
    const longest = Math.max(0,...yticks.map(v => engineering(v,unit,4).length));
    const left = clamp(Math.ceil(longest * font * .63) + 15, compact ? 56 : 76, w * .46);
    const x = scale(range, left, right, log), y = scale(span, bottom, top, false);
    const spacing = compact ? 88 : 105;
    const count = Math.max(2, Math.floor((right-left) / spacing));
    const xticks = log ? logTicks(...range, count) : ticks(...range, count);
    const background = "#101f28", grid = "#344952", minor = "#233943";
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", w);
    svg.setAttribute("height", h);
    svg.setAttribute("font-family", "'SFMono-Regular','Adwaita Mono',Consolas,monospace");
    svg.setAttribute("font-size", font);
    svg.replaceChildren(
      el("title", {id:"plot-title"}, title),
      el("desc", {id:"plot-desc"}, `${series.map(t => t.label).join(", ")} across ${axis.name}. Use the cursor table for exact values.`),
      el("rect", {width:w, height:h, fill:background})
    );
    const defs = el("defs", {});
    const clip = el("clipPath", {id:"trace-clip"});
    clip.append(el("rect", {x:left, y:top, width:right-left, height:bottom-top}));
    defs.append(clip);
    svg.append(defs);
    const graticule = el("g", {"shape-rendering":"crispEdges", "aria-hidden":"true"});
    const labels = el("g", {fill:"#a9bec9", "aria-hidden":"true"});
    const line = (x1,y1,x2,y2,stroke) => graticule.append(el("line", {x1,y1,x2,y2,stroke,"stroke-width":1}));
    const text = (xx,yy,label,anchor) => labels.append(el("text", {x:xx,y:yy,"text-anchor":anchor},label));
    for (let i = 1; i < yticks.length; i++) {
      for (const f of [.25, .5, .75]) {
        const py = y(yticks[i-1] * (1-f) + yticks[i] * f);
        line(left, py, right, py, minor);
      }
    }
    for (let i = 1; i < xticks.length; i++) {
      for (const f of [.25, .5, .75]) {
        const px = x(xticks[i-1]) * (1-f) + x(xticks[i]) * f;
        line(px, top, px, bottom, minor);
      }
    }
    for (const v of yticks) {
      const py = y(v);
      line(left,py,right,py,v === 0 ? "#57727c" : grid);
      text(left-10,py+4,engineering(v, unit, 4),"end");
    }
    let previous = -Infinity;
    for (const v of xticks) {
      const px = x(v);
      line(px,top,px,bottom,grid);
      const label = engineering(v, axis.unit, 5);
      const width = label.length * font * .61;
      const center = clamp(px, width/2+6, w-width/2-6);
      if (center - width/2 > previous + 8) {
        text(center,bottom+22,label,"middle");
        previous = center + width/2;
      }
    }
    line(left,bottom,right,bottom,"#57717c");
    line(left,top,left,bottom,"#57717c");
    svg.append(graticule,labels);
    const traces = el("g", {"clip-path":"url(#trace-clip)", fill:"none", "stroke-linejoin":"round"});
    const stems = spectrum;
    const zero = clamp(y(0), top, bottom).toFixed(2);
    for (let i = series.length - 1; i >= 0; i--) {
      const trace = series[i];
      if (trace.points) continue;
      const width = Math.min(5, Math.max(1.2, (right-left) / (Math.max(1, lowerBound(trace.x,range[1])-lowerBound(trace.x,range[0])) * (series.length+1))));
      const position = stems ? v => x(v) + (i-(series.length-1)/2)*width : x;
      const d = tracePath(trace,position,y,range,stems,zero);
      if (!d) continue;
      const attrs = {d, stroke:trace.color,"stroke-width":stems ? width * .85 : i === 0 ? 2.2 : 1.85, "stroke-linecap":"round"};
      if (trace.dash && !stems) attrs["stroke-dasharray"] = trace.dash;
      traces.append(el("path", attrs));
    }
    for (const trace of series) if (trace.points) plotPoints(traces,trace,x,y,range);
    svg.append(traces);
    if (!domain) svg.append(el("text", {x:(left+right)/2, y:(top+bottom)/2, "text-anchor":"middle", fill:"#cddee4"}, "No finite readings in range"));
    const overlay = el("g", {"pointer-events":"none", id:"overlay"});
    const crosshair = el("g", {"pointer-events":"none", id:"hover"});
    svg.append(overlay, crosshair);
    return {svg, model, left, right, top, bottom, x, y, overlay, crosshair, w, h};
  }

  function cursors(g, positions, active, snap) {
    const {model, overlay, left, right, top, bottom, x, y} = g;
    overlay.replaceChildren();
    const markers = ["#b9dffc","#f7c3d7"];
    const px = positions.map(v => x(v));
    for (const i of [1-active,active]) {
      const v = positions[i], color = markers[i];
      if (px[i] < left-.01 || px[i] > right+.01) continue;
      const flag = clamp(px[i] + (Math.abs(px[0]-px[1]) < 26 ? (i ? 12 : -12) : 0), left-2, right+2);
      overlay.append(
        el("path", {d:`M${flag} 24L${px[i]} ${top}V${bottom}`,fill:"none",stroke:color,"stroke-width":1.2,"stroke-dasharray":"5 4"}),
        el("rect", {x:flag-11,y:3,width:22,height:21,rx:4,fill:i===active ? color : "#172b36",stroke:color}),
        el("text", {x:flag,y:17,"font-size":12,"font-weight":700,"text-anchor":"middle",fill:i===active ? "#101f28" : color},i ? "B" : "A")
      );
      for (const trace of model.series) {
        const value = at(trace,v,model.log,snap);
        if (!finite(value)) continue;
        const py = y(value);
        if (py < top || py > bottom) continue;
        overlay.append(el("circle", {cx:px[i],cy:py,r:3.7,fill:trace.color,stroke:"#0b1c25","stroke-width":1.6}));
      }
    }
  }

  return {at, clamp, digits, el, engineering, lowerBound, nearest, parsePosition, render, cursors, scale, spark, unitName};
})();
