import { registerHooks } from 'node:module'

// Match the web bundle's @/ source alias and extensionless TypeScript imports
// when the contract scripts load the same application modules under Node.
const sourceRoot = new URL('../src/javascripts/', import.meta.url)
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('.ts')) {
      const withExtension = /\.[a-z]+$/.test(specifier) ? specifier : `${specifier}.ts`
      if (specifier.startsWith('@/')) {
        return nextResolve(new URL(withExtension.slice(2), sourceRoot).href, context)
      }
      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        return nextResolve(withExtension, context)
      }
    }
    return nextResolve(specifier, context)
  },
})
