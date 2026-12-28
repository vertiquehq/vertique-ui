import { defineConfig } from 'vite'

// The example is a plain static site: `vite build` writes `dist/` and any web server can serve it.
export default defineConfig({
  build: {
    target: 'es2022',
    // Keep light-dark() as written. A lower CSS target rewrites each pair to the mode of the place the
    // theme was declared, and a region that sets its own color-scheme then stops following it.
    cssTarget: ['chrome123', 'firefox120', 'safari17.5']
  }
})
