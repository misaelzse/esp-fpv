// Draws a PackedPicture with WebGL 2. The canvas has the size of the picture, so the shader runs once for each
// received pixel; the browser enlarges the canvas while it puts the page together, which it does in any case.
import {COLOR_BYTES, NO_ROW, SAME_ROW} from './packed-picture.mjs';

const CORNERS = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

const PIXEL = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D luma, color, rows;
uniform int height;
uniform bool four;
out vec4 result;

vec2 difference(int column, int row) {
  uint pair = texelFetch(color, ivec2(column, row), 0).r;
  return vec2(float(pair >> 4), float(pair & 15u)) - 8.0;
}

void main() {
  ivec2 place = ivec2(int(gl_FragCoord.x), height - 1 - int(gl_FragCoord.y));
  uvec4 row = texelFetch(rows, ivec2(0, place.y), 0);
  uint value = texelFetch(luma, ivec2(four ? place.x >> 1 : place.x, place.y), 0).r;
  float level = four ? float((place.x & 1) == 0 ? value >> 4 : value & 15u) / 15.0 : float(value) / 255.0;
  vec3 light = vec3(level) * float(row.r);
  if (row.r != 0u && row.g != ${NO_ROW}u) {
    int width = textureSize(luma, 0).x * (four ? 2 : 1), last = ${COLOR_BYTES - 1};
    float across = clamp((float(place.x) + 0.5) * ${COLOR_BYTES}.0 / float(width) - 0.5, 0.0, float(last));
    int left = int(across), right = min(left + 1, last);
    int upper = place.y + int(row.g) - ${SAME_ROW}, lower = place.y + int(row.b) - ${SAME_ROW};
    vec2 above = mix(difference(left, upper), difference(right, upper), fract(across));
    vec2 below = mix(difference(left, lower), difference(right, lower), fract(across));
    vec2 c = mix(above, below, float(row.a) / 255.0) / 16.0;
    light += vec3(1.402 * c.y, -0.344136 * c.x - 0.714136 * c.y, 1.772 * c.x);
  }
  result = vec4(light, 1.0);
}`;

const SAMPLERS = ['luma', 'color', 'rows'];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

export class PictureShader {
  // Null where WebGL 2 is missing.
  static open(canvas) {
    const gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, powerPreference: 'low-power'});
    return gl && new PictureShader(gl);
  }

  constructor(gl) {
    this.gl = gl;
    this.canvas = gl.canvas;
    this.canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => this.build());
    this.build();
  }

  build() {
    const {gl} = this, program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, CORNERS));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, PIXEL));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) || 'shader');
    gl.useProgram(program);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.places = Object.fromEntries(['height', 'four'].map(name => [name, gl.getUniformLocation(program, name)]));
    SAMPLERS.forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(program, name), unit));
    this.revision = -1;
    this.lost = false;
  }

  texture(unit, format, width, height) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.deleteTexture(gl.getParameter(gl.TEXTURE_BINDING_2D));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  resize(picture) {
    const {gl, canvas} = this, {width, height, rowBytes} = picture;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    this.texture(0, gl.R8UI, rowBytes, height);
    this.texture(1, gl.R8UI, COLOR_BYTES, height);
    this.texture(2, gl.RGBA8UI, 1, height);
    gl.uniform1i(this.places.height, height);
    gl.uniform1i(this.places.four, Number(picture.four));
    picture.first = picture.colorFirst = 0;
    picture.last = picture.colorLast = height - 1;
    this.revision = picture.revision;
  }

  upload(unit, data, width, first, last) {
    if (last < first) return;
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, first, width, last - first + 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, data, first * width);
  }

  // One drawing for all rows that arrived since the last one.
  draw(picture) {
    if (this.lost || !picture.width) return;
    const {gl} = this;
    if (this.revision !== picture.revision) this.resize(picture);
    picture.arrangeColor();
    this.upload(0, picture.luma, picture.rowBytes, picture.first, picture.last);
    this.upload(1, picture.color, COLOR_BYTES, picture.colorFirst, picture.colorLast);
    gl.activeTexture(gl.TEXTURE2);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, picture.height, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, picture.rows);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    picture.settle();
  }
}
