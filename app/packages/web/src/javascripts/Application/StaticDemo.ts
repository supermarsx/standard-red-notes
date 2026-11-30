export const isStaticDemo = process.env.SRN_DEMO_MODE === 'true'

/** SNJS requires a nonempty host, even for a guest whose data never leaves this device. */
export const staticDemoHost = 'https://local-demo.invalid'
