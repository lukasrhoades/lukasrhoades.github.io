// Fullscreen triangle. Three vertices, no attributes beyond a clip-space
// position, no matrices. The whole scene is the fragment shader.
attribute vec2 aPos;

void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
