// Shows a small picture at the resolution of the screen. A browser stretches a canvas with straight lines between its
// pixels, which leaves squares and stairs at five screen pixels and more. Here the filter follows the edges: along an edge
// it reaches further. The first pass finds the edges in the small picture, the second one draws the large picture.

const LONGEST_SIDE = 1920;

const corners = `#version 300 es
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  at = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// The slopes of 5 x 5 pixels as squares, so that the two sides of a line do not cancel. In text and noise they point in
// different directions, and the filter stays round there. The result is a direction with a strength, as a vector of twice
// the angle: it can be interpolated, and opposite directions are the same.
const findEdges = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 pixel; // width and height of a picture pixel on the screen, in units of its mean side
out vec4 edge;

float light(ivec2 at) {
  vec3 c = texelFetch(picture, clamp(at, ivec2(0), textureSize(picture, 0) - 1), 0).rgb;
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  float level[49];
  for (int k = 0; k < 49; k++) level[k] = light(here + ivec2(k % 7, k / 7) - 3);
  float xx = 0.0, yy = 0.0, xy = 0.0, shares = 0.0;
  for (int k = 0; k < 25; k++) {
    ivec2 cell = ivec2(k % 5, k / 5);
    vec2 away = vec2(cell - 2);
    int c = 8 + cell.x + 7 * cell.y;
    float share = exp(-0.4 * dot(away, away));
    vec2 slope = vec2(level[c + 1] - level[c - 1], level[c + 7] - level[c - 7]) / pixel;
    xx += share * slope.x * slope.x;
    yy += share * slope.y * slope.y;
    xy += share * slope.x * slope.y;
    shares += share;
  }
  vec2 twice = vec2(xx - yy, 2.0 * xy) / shares;
  float energy = (xx + yy) / shares, spread = length(twice);
  float strength = smoothstep(0.5, 0.9, spread / (energy + 0.001)) * smoothstep(0.002, 0.02, energy);
  edge = vec4(twice / max(spread, 1e-6) * strength * 0.5 + 0.5, 0.0, 1.0);
}`;

const enlarge = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform sampler2D edges;
uniform vec2 pixel;
in vec2 at;
out vec4 color;

void main() {
  vec2 place = vec2(at.x, 1.0 - at.y);
  ivec2 size = textureSize(picture, 0), last = size - 1;
  vec2 position = place * vec2(size) - 0.5, start = floor(position), part = position - start;
  vec2 twice = texture(edges, place).rg * 2.0 - 1.0;
  float strength = min(length(twice), 1.0);
  vec2 across = vec2(1.0, 0.0);
  if (strength > 0.01) {
    vec2 turn = twice / strength;
    across = vec2(sqrt(max(0.0, 0.5 + 0.5 * turn.x)), sqrt(max(0.0, 0.5 - 0.5 * turn.x)) * (turn.y < 0.0 ? -1.0 : 1.0));
  }

  vec3 sum = vec3(0.0), low = vec3(1.0), high = vec3(0.0);
  float total = 0.0;
  for (int k = 0; k < 16; k++) {
    ivec2 cell = ivec2(k & 3, k >> 2) - 1;
    vec3 near = texelFetch(picture, clamp(ivec2(start) + cell, ivec2(0), last), 0).rgb;
    // Round in picture pixels, and stretched along the edge as it lies on the screen.
    vec2 away = vec2(cell) - part, screen = away * pixel;
    vec2 bent = mix(away, vec2(dot(screen, across), dot(screen, vec2(-across.y, across.x)) / (1.0 + strength)), strength);
    // The cubic of Mitchell and Netravali, zero at a distance of two pixels.
    float d = min(length(bent), 2.0);
    float weight = d < 1.0 ? (7.0 * d * d * d - 12.0 * d * d + 16.0 / 3.0) / 6.0
                           : (-7.0 / 3.0 * d * d * d + 12.0 * d * d - 20.0 * d + 32.0 / 3.0) / 6.0;
    sum += weight * near;
    total += weight;
    if (cell.x >= 0 && cell.x < 2 && cell.y >= 0 && cell.y < 2) {
      low = min(low, near);
      high = max(high, near);
    }
  }
  // No brighter or darker than the four closest pixels: the filter cannot draw halos around the text.
  color = vec4(clamp(sum / total, low, high), 1.0);
}`;

function program(gl, fragment) {
  const made = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, corners], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) return null;
  gl.useProgram(made);
  gl.uniform1i(gl.getUniformLocation(made, 'picture'), 0);
  gl.uniform1i(gl.getUniformLocation(made, 'edges'), 1);
  return {made, pixel: gl.getUniformLocation(made, 'pixel')};
}

function texture(gl, unit, filter) {
  const made = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, made);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, filter);
  return made;
}

export class Enlarger {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false});
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.ready = false;
      this.hide();
    });
    canvas.addEventListener('webglcontextrestored', () => this.prepare());
    this.prepare();
  }

  prepare() {
    const {gl} = this;
    this.ready = false;
    if (!gl) return;
    this.finder = program(gl, findEdges);
    this.drawer = program(gl, enlarge);
    if (!this.finder || !this.drawer) return;
    texture(gl, 0, gl.NEAREST);
    this.edges = texture(gl, 1, gl.LINEAR);
    this.target = gl.createFramebuffer();
    this.width = this.height = 0;
    this.ready = true;
  }

  hide() { this.canvas.hidden = true; }

  // source: a canvas or an ImageData. Returns false when the browser has to stretch the picture itself.
  draw(source) {
    const {gl, canvas} = this;
    if (!this.ready || !source?.width) return false;
    canvas.hidden = false;
    this.fit();
    const {width, height} = source;
    if (width !== this.width || height !== this.height) this.resize(width, height);
    const across = canvas.width / width, down = canvas.height / height, side = Math.sqrt(across * down);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.pass(this.finder, this.target, width, height, across / side, down / side);
    this.pass(this.drawer, null, canvas.width, canvas.height, across / side, down / side);
    return true;
  }

  pass({made, pixel}, target, width, height, across, down) {
    const {gl} = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    gl.useProgram(made);
    gl.uniform2f(pixel, across, down);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  resize(width, height) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.edges, 0);
    Object.assign(this, {width, height});
  }

  // One canvas pixel for each pixel of the screen, up to a size that phones draw without effort.
  fit() {
    const {canvas} = this, ratio = globalThis.devicePixelRatio || 1;
    const wide = canvas.clientWidth * ratio, high = canvas.clientHeight * ratio;
    const scale = Math.min(1, LONGEST_SIDE / Math.max(wide, high, 1));
    const width = Math.max(1, Math.round(wide * scale)), height = Math.max(1, Math.round(high * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
}
