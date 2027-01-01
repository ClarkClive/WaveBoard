import manifest from '../package.json' with { type: 'json' }

// Share a single release label across the app and the self-contained viewer.
export const release = manifest.version.replace(/\.0$/, '')
export const portableBuild = () => !!document.querySelector('meta[name="waveboard-portable"]')
