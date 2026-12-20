// Only change references to the host app in bundled editor prompts.
export const brandComponentMessages = (source) =>
  source.replace(/(communicate with|editor to|outside of|within) Standard Notes\b/g, '$1 Standard Red Notes')
