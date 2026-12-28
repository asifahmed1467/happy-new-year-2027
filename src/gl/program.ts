export interface Program {
  readonly handle: WebGLProgram;
  use(): void;
  /** cached uniform location (no allocation after the first call for a name) */
  u(name: string): WebGLUniformLocation | null;
  dispose(): void;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string, label: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src.trimStart());
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const lines = src.trimStart().split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
    throw new Error(`${label} ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader:\n${gl.getShaderInfoLog(s)}\n${lines}`);
  }
  return s;
}

export function createProgram(gl: WebGL2RenderingContext, vert: string, frag: string, label: string): Program {
  const p = gl.createProgram();
  const v = compile(gl, gl.VERTEX_SHADER, vert, label);
  const f = compile(gl, gl.FRAGMENT_SHADER, frag, label);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`${label} link: ${gl.getProgramInfoLog(p)}`);
  }
  gl.deleteShader(v);
  gl.deleteShader(f);
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    handle: p,
    use: () => gl.useProgram(p),
    u(name) {
      let loc = cache.get(name);
      if (loc === undefined) { loc = gl.getUniformLocation(p, name); cache.set(name, loc); }
      return loc;
    },
    dispose: () => gl.deleteProgram(p),
  };
}

/** Full-screen triangle: draw with gl.drawArrays(gl.TRIANGLES, 0, 3) and any VAO bound (or null). */
export const FULLSCREEN_VERT = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
