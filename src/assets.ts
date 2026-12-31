// The single-file build embeds the same demo files as data URLs.
const embedded = document.getElementById('waveboard-assets')?.textContent
const resources: Record<string, string> = embedded ? JSON.parse(embedded) : {}
export const offline = !!embedded
export function asset(name: string) {
  return resources[name] ?? './' + name
}
