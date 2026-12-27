/** Keep software GL shader compilation off the interactive preview. Unlicense. */
export function hardwareContext(canvas, options) {
  const gl = canvas.getContext('webgl2', {
    ...options,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) {
    return null;
  }
  // Some browsers still grant this context with a software rasterizer.
  // Test locally and discard the renderer name. A browser that hides the
  // extension can continue using the context it selected.
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (
    info &&
    /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver/iu.test(
      gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
    )
  ) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  return gl;
}
