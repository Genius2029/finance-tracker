// The balance drawn as a mountain profile: the line is exact, the rock under it is texture.
const ROCK = `#version 300 es
precision highp float;
uniform vec2 size; uniform float ratio, base, reach; uniform sampler2D heights;
out vec4 color;

vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453) * 2. - 1.;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(dot(hash(i), f), dot(hash(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
             mix(dot(hash(i + vec2(0, 1)), f - vec2(0, 1)), dot(hash(i + 1.), f - 1.), u.x), u.y);
}
float ridges(vec2 p) {
  float sum = 0., weight = .5, carry = 1.;
  p += .22 * vec2(noise(p * 2.1), noise(p * 2.1 + 7.));
  for (int i = 0; i < 7; i++) {
    float n = 1. - abs(noise(p)) * 2.1;
    n *= n * carry; carry = clamp(n * 1.9, .12, 1.);
    sum += n * weight; weight *= .6;
    p = mat2(1.64, 1.18, -1.18, 1.64) * p;
  }
  return sum;
}
float ground(float x) {
  float last = float(textureSize(heights, 0).x - 1), at = clamp(x / size.x, 0., 1.) * last;
  return mix(texelFetch(heights, ivec2(int(at), 0), 0).r, texelFetch(heights, ivec2(int(min(at + 1., last)), 0), 0).r, fract(at));
}
void main() {
  vec2 px = gl_FragCoord.xy / ratio; px.y = size.y - px.y;
  float top = ground(px.x), deep = px.y - top;
  if (deep < 0. || px.x > reach || px.y > base) { color = vec4(0.); return; }
  float left = base - px.y;

  vec2 r = vec2(px.x, px.y - top * .55) / vec2(150., 122.) + 4.; float e = .008;
  float h = ridges(r);
  vec2 slope = vec2(ridges(r + vec2(e, 0.)) - h, ridges(r + vec2(0., e)) - h) / e;
  float lit = pow(max(dot(normalize(vec3(-slope * .30, 1.)), normalize(vec3(-.62, -.55, .55))), 0.), 1.2);
  float grit = .8 + .4 * noise(px * .9) + .25 * noise(px * .37);
  float cap = 1. + .55 * exp(-deep / 26.);
  float fade = exp(-deep / 120.) * smoothstep(0., 46., left);
  float tone = lit * grit * cap * mix(.12, .92, smoothstep(.2, .95, h)) * fade;

  float steps = (deep + 20. * noise(vec2(px.x / 90., deep / 70.)) + 7. * noise(px / 26.)) / 13.;
  float off = abs(fract(steps) - .5) / fwidth(steps);
  float stroke = 1. - smoothstep(.1, .95, abs(off - .5 / fwidth(steps)));
  stroke *= smoothstep(20., 110., deep) * smoothstep(0., 40., left) * .5;

  vec3 c = vec3(.80, 1.02, 1.34) * tone + vec3(.30, .46, 1.) * stroke;
  float dark = .55 * fade;
  color = vec4(c, clamp(max(dark, max(c.r, c.b * .75)), 0., 1.));
}`;

const NS = "http://www.w3.org/2000/svg";
const SAMPLES = 640;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function rockLayer(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = gl.createProgram();
  const vertex = "#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, ROCK]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "p");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  const at = Object.fromEntries(["size", "ratio", "base", "reach"].map((n) => [n, gl.getUniformLocation(program, n)]));
  return (heights, width, height, base, reach) => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, heights.length, 1, 0, gl.RED, gl.FLOAT, heights);
    gl.uniform2f(at.size, width, height);
    gl.uniform1f(at.ratio, ratio);
    gl.uniform1f(at.base, base);
    gl.uniform1f(at.reach, reach);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

function ticks(low, high, count) {
  const rough = (high - low) / count || 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const out = [];
  for (let v = Math.ceil(low / step) * step; v <= high; v += step) out.push(v || 0); // never "-0"
  return out;
}

const el = (name, attrs = {}, text) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
};

// view = { opening, days: [{ date, balance, in, out }], last, bars: [{ from, to, out }], labels: [{ at, text }] }
// days covers the whole period; last is the index of the latest day that has already happened.
export function createRidge(box, { money, day, details }) {
  const plot = document.createElement("div");
  plot.className = "plot";
  const canvas = document.createElement("canvas");
  const svg = el("svg", { "aria-hidden": "true" });
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  plot.append(canvas, svg, tip);
  box.append(plot);
  const rock = rockLayer(canvas);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let view, marks = new Map(), shown = null, place = null, active = -1, timer = 0;

  const layout = () => {
    const width = plot.clientWidth, height = plot.clientHeight;
    const strip = width < 600 ? 44 : 60, base = height - strip - 34;
    return { width, height, strip, base, top: 66, step: width / view.days.length };
  };
  const middle = (i) => (i + 0.5) * place.step;

  function shape() {
    const past = view.days.slice(0, view.last + 1).map((d) => d.balance);
    const all = [view.opening, ...past];
    let low = Math.min(...all), high = Math.max(...all);
    if (high - low < 1) { low -= 50; high += 50; }
    const room = (high - low) * 0.34;
    place.low = low - room;
    place.high = high;
    place.y = (v) => place.base - ((v - place.low) / (place.high - place.low)) * (place.base - place.top);
    place.reach = view.last < 0 ? 0 : view.last === view.days.length - 1 ? place.width : middle(view.last);
    const xs = [0, ...past.map((_, i) => middle(i)), place.width], ys = [view.opening, ...past, past.at(-1) ?? view.opening].map(place.y);
    const heights = new Float32Array(SAMPLES);
    for (let s = 0, k = 0; s < SAMPLES; s++) {
      const x = (s / (SAMPLES - 1)) * place.width;
      while (k < xs.length - 2 && x > xs[k + 1]) k++;
      const t = clamp((x - xs[k]) / (xs[k + 1] - xs[k] || 1), 0, 1);
      heights[s] = ys[k] + (ys[k + 1] - ys[k]) * t;
    }
    return heights;
  }

  function line(heights, exact) {
    if (exact) {
      const points = [[0, place.y(view.opening)]];
      for (let i = 0; i <= view.last; i++) points.push([middle(i), place.y(view.days[i].balance)]);
      if (view.last === view.days.length - 1) points.push([place.width, points.at(-1)[1]]);
      return "M" + points.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L");
    }
    let d = "";
    for (let s = 0; s < SAMPLES; s += 2) {
      const x = (s / (SAMPLES - 1)) * place.width;
      if (x > place.reach) break;
      d += (d ? "L" : "M") + x.toFixed(1) + " " + heights[s].toFixed(1);
    }
    return d || "M0 0";
  }

  function paint(heights, exact, reach = place.reach) {
    rock?.(heights, place.width, place.height, place.base, reach);
    svg.querySelector(".profile").setAttribute("d", line(heights, exact));
  }

  function scene() {
    svg.setAttribute("viewBox", `0 0 ${place.width} ${place.height}`);
    svg.innerHTML = '<defs><pattern id="cut" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M1 0V5" stroke="#eef4ff" stroke-width="1.5"/></pattern></defs>';
    const { width, base, step, strip } = place;
    const grid = el("g", { class: "grid" });
    for (const v of ticks(place.low, place.high, 3)) {
      const y = place.y(v);
      if (y > base - 8 || y < place.top - 8) continue;
      grid.append(el("path", { d: `M0 ${y}H${width}` }), el("text", { x: -12, y: y + 5, "text-anchor": "end" }, money(v, 0)));
    }
    grid.append(el("text", { x: -12, y: 22, "text-anchor": "end" }, "Balance"));
    svg.append(grid);

    const ruler = el("g", { class: "ruler" });
    ruler.append(el("path", { d: `M0 ${base}H${width}`, class: "base" }));
    const every = view.days.length > 92 ? 0 : 1;
    let d = "";
    if (every) view.days.forEach((_, i) => { d += `M${middle(i)} ${base}v${view.labels.some((l) => l.at === i) ? 9 : 5}`; });
    else view.labels.forEach((l) => { d += `M${l.at * step} ${base}v9`; });
    ruler.append(el("path", { d }));
    const crowded = !every && place.width / view.labels.length < 38;
    for (const [n, l] of view.labels.entries()) {
      if (crowded && n % 2) continue;
      ruler.append(el("text", { x: every ? middle(l.at) : l.at * step + 4, y: base + 24, "text-anchor": every ? "middle" : "start" }, l.text));
    }
    svg.append(ruler);

    // Money that went out, cut into the ground. One giant bar gets a break mark instead of flattening the rest.
    const floor = place.height, tall = strip - 14, sorted = view.bars.map((b) => b.out).sort((a, b) => b - a);
    const broken = sorted[0] > 3 * sorted[1] && sorted[1] > 0;
    const scale = (broken ? sorted[1] * 1.45 : sorted[0]) || 1;
    const bars = el("g", { class: "bars" });
    for (const b of view.bars) {
      if (!b.out) continue;
      const w = Math.max(2, Math.min((b.to - b.from + 1) * step * 0.62, 46)), x = ((b.from + b.to + 1) / 2) * step - w / 2;
      const h = Math.max(2, Math.min(1, b.out / scale) * tall), y = floor - h;
      bars.append(el("rect", { x, y, width: w, height: h, class: "bar" }));
      if (b.picked) {
        const p = Math.max(2, Math.min(1, b.picked / scale) * tall);
        bars.append(el("rect", { x, y: floor - p, width: w, height: p, class: "picked" }));
      }
      if (broken && b.out === sorted[0]) {
        const m = y + h * 0.42;
        bars.append(el("path", { class: "gap", d: `M${x - 5} ${m + 4}L${x + w + 5} ${m - 4}` }));
        bars.append(el("text", { x: x + w + 7, y: y + 11 }, money(b.out, 0)));
      }
    }
    bars.append(el("text", { x: -12, y: floor - 21, "text-anchor": "end" }, "Spent"), el("text", { x: -12, y: floor - 3, "text-anchor": "end" }, view.days.length > 92 ? "by month" : "by day"));
    svg.append(bars);

    svg.append(el("path", { class: "profile" }));
    const notes = el("g", { class: "notes" });
    if (view.last >= 0) {
      const past = view.days.slice(0, view.last + 1);
      const end = past.length - 1;
      const cross = (x, y, r = 7) => el("path", { class: "cross", d: `M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}` });
      const found = [];
      if (past.length > 3) {
        const top = past.reduce((a, d, i) => (d.balance > past[a].balance ? i : a), 0);
        const low = past.reduce((a, d, i) => (d.balance < past[a].balance ? i : a), 0);
        for (const [i, name, dy] of [[top, "Highest", -16], [low, "Lowest", 26]]) {
          if (top === low) continue;
          if (Math.abs(middle(end) - middle(i)) < 150 && view.last < view.days.length) continue;
          found.push([i, name, dy]);
        }
      }
      for (const [i, name, dy] of found) {
        const x = middle(i), y = place.y(past[i].balance), right = x > width - 170, left = x < 90;
        notes.append(cross(x, y), el("text", { x: left ? x + 12 : right ? x - 12 : x, y: y + dy, "text-anchor": left ? "start" : right ? "end" : "middle" }, `${name} ${money(past[i].balance, 0)}`));
      }
      if (view.last < view.days.length - 1) {
        const x = middle(end), y = place.y(past[end].balance);
        notes.append(el("path", { class: "today", d: `M${x} ${y}V${base}` }), el("circle", { cx: x, cy: y, r: 5, class: "now" }));
        // Beside the cut when there is room for it, otherwise above the peak.
        const over = x > width - 130;
        notes.append(el("text", { x: over ? width : x + 14, y: over ? y - 36 : y + 1, class: "big", "text-anchor": over ? "end" : "start" }, money(past[end].balance, 0)));
        notes.append(el("text", { x: over ? width : x + 14, y: over ? y - 17 : y + 20, "text-anchor": over ? "end" : "start" }, "today"));
      }
    }
    svg.append(notes, el("g", { class: "marks" }), el("g", { class: "aim" }));
  }

  function mark() {
    const g = svg.querySelector(".marks");
    if (!g) return;
    g.replaceChildren();
    for (const [i] of marks) {
      if (i > view.last) continue;
      const x = middle(i), y = place.y(view.days[i].balance);
      g.append(el("path", { d: `M${x} ${y}V${place.base}` }), el("rect", { x: x - 4, y: y - 4, width: 8, height: 8 }));
    }
  }

  function aim(i) {
    active = i;
    const g = svg.querySelector(".aim");
    g?.replaceChildren();
    tip.hidden = i < 0;
    if (i < 0) return;
    const d = view.days[i], x = middle(i), y = place.y(d.balance);
    g.append(el("path", { d: `M${x} ${place.top - 26}V${place.height}` }), el("circle", { cx: x, cy: y, r: 6 }));
    tip.replaceChildren(...details(d));
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = clamp(x + 18 + w > place.width ? x - w - 18 : x + 18, 0, Math.max(0, place.width - w)) + "px";
    tip.style.top = clamp(y - h - 14, 0, Math.max(0, place.height - h)) + "px";
    box.setAttribute("aria-valuenow", i);
    box.setAttribute("aria-valuetext", `${day(d.date)}: balance ${money(d.balance)}, came in ${money(d.in)}, went out ${money(d.out)}`);
  }

  box.tabIndex = 0;
  box.setAttribute("role", "slider");
  box.setAttribute("aria-valuemin", 0);
  box.addEventListener("pointermove", (e) => {
    if (!view || view.last < 0) return;
    const i = clamp(Math.floor((e.clientX - plot.getBoundingClientRect().left) / place.step), 0, view.last);
    if (i !== active) aim(i);
  });
  box.addEventListener("pointerleave", () => aim(-1));
  box.addEventListener("blur", () => aim(-1));
  box.addEventListener("keydown", (e) => {
    if (!view || view.last < 0) return;
    const from = active < 0 ? view.last + (e.key === "ArrowLeft" ? 1 : 0) : active;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: view.last, PageDown: from - 7, PageUp: from + 7 }[e.key];
    if (e.key === "Escape") aim(-1);
    if (to === undefined) return;
    e.preventDefault();
    aim(clamp(to, 0, view.last));
  });

  function render(moving) {
    place = layout();
    if (!place.width) return;
    const target = shape();
    scene();
    mark();
    cancelAnimationFrame(timer);
    const from = shown?.length && moving ? shown : moving ? new Float32Array(SAMPLES).fill(place.base) : null;
    if (!from || calm.matches) {
      shown = target;
      paint(target, true);
      svg.classList.remove("moving");
      return;
    }
    svg.classList.add("moving");
    const start = performance.now(), long = shown ? 900 : 1300;
    const frame = (now) => {
      const t = clamp((now - start) / long, 0, 1), k = 1 - (1 - t) ** 4;
      const heights = target.map((v, s) => {
        const late = clamp(k * 1.25 - (s / SAMPLES) * 0.25, 0, 1);
        return from[s] + (v - from[s]) * late;
      });
      shown = heights;
      paint(heights, false);
      if (t < 1) timer = requestAnimationFrame(frame);
      else {
        shown = target;
        paint(target, true);
        svg.classList.remove("moving");
      }
    };
    timer = requestAnimationFrame(frame);
  }

  new ResizeObserver(() => { if (view) render(false); }).observe(box);
  return {
    show(next, picked = new Map()) {
      view = next;
      marks = picked;
      active = -1;
      tip.hidden = true;
      box.setAttribute("aria-valuemax", Math.max(0, view.last));
      box.setAttribute("aria-valuenow", Math.max(0, view.last));
      const d = view.days[Math.max(0, view.last)];
      box.setAttribute("aria-valuetext", `${day(d.date)}: balance ${money(d.balance)}`);
      render(true);
    },
    pick(picked, bars) {
      marks = picked;
      view.bars = bars;
      cancelAnimationFrame(timer);
      svg.classList.remove("moving");
      place = layout();
      shown = shape();
      scene();
      paint(shown, true);
      mark();
    },
  };
}
