export interface GlInfo {
  gl: WebGL2RenderingContext;
  /** RGBA16F render targets are available */
  hdr: boolean;
}

export function createContext(canvas: HTMLCanvasElement, preserve: boolean): GlInfo | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: preserve,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;
  return { gl, hdr: detectHdr(gl) };
}

export function detectHdr(gl: WebGL2RenderingContext): boolean {
  return !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
}
