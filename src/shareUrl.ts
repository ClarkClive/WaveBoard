type SharePage = { readonly URL: string; querySelector(selector: string): unknown }

// Only copied links leave the portable origin. A local development server or
// a self-hosted build should keep its own origin and deployment directory.
export function shareUrl(query: string, page: SharePage = document) {
  const portable = !!page.querySelector('meta[name="waveboard-portable"]')
  const base = portable ? 'https://clarkclive.github.io/WaveBoard/' : page.URL
  return { portable, href: new URL('./' + query, base).href }
}
