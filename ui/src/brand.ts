/** The brand, from src/xnloom/brand.json (put here by vite.config.ts): every name, line and address of the product shown in the
 * interface comes from here, so that a component never writes the product's name itself. */
export interface Brand {
  name: string; company: string; byline: string; tagline: string; description: string; command: string
  parts: Record<'desktop' | 'core' | 'harness' | 'skills' | 'cli' | 'tui' | 'server' | 'model_profiles', string>
  colors: { background: string; ink_on_dark: string; ink_on_light: string; mark: string[]; accent: string }
  website: string | null
  github: { name: string; organisation: string; repositories: Record<'app' | 'skills' | 'model_profiles', string> }
}
declare const __BRAND__: Brand
export const BRAND: Brand = __BRAND__
export const NAME = BRAND.name
/** "desktop" of "goolux desktop": the word after the name. */
export const partWord = (part: keyof Brand['parts']) => BRAND.parts[part].slice(NAME.length).trim()
export const repository = (which: keyof Brand['github']['repositories'] = 'app') =>
  `https://github.com/${BRAND.github.organisation}/${BRAND.github.repositories[which]}`

/** Preserve v1 wire identifiers even when an older server reports its original name. */
export const serverName = (server: string) => server === 'xnloom' ? NAME : server
