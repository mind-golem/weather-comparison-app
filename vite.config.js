import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Vite plugin: Injects Content-Security-Policy meta tag into index.html
 * ONLY during production builds (`vite build`).
 *
 * Why not a static <meta> tag?
 *   - Vite dev server uses inline scripts and WebSocket for HMR,
 *     which are blocked by a strict CSP.
 *   - Production builds output bundled .js/.css files, so a strict CSP works.
 *
 * Policy breakdown:
 *   default-src 'self'          → Only load resources from the same origin
 *   script-src  'self'          → No inline scripts, no eval()
 *   style-src   'self' 'unsafe-inline' → Allow React style injections
 *   font-src    'self' data:    → Allow bundled fonts (base64 data URIs)
 *   img-src     'self' data: blob: → Allow bundled SVGs and dynamic images
 *   connect-src 'self' https://api.open-meteo.com → Only allow weather API
 *   object-src  'none'          → Block <object>, <embed>, <applet>
 *   base-uri    'self'          → Prevent base URL hijacking
 *   form-action 'self'          → Restrict form submissions
 *   frame-ancestors 'none'      → Prevent clickjacking (X-Frame-Options equiv.)
 */
function cspPlugin() {
  const cspContent = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://api.open-meteo.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')

  return {
    name: 'inject-csp',
    apply: 'build',           // ← only runs during `vite build`
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        `    <meta http-equiv="Content-Security-Policy" content="${cspContent}" />\n  </head>`
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cspPlugin()],
})

