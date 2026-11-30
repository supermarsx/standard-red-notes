/** Only the standalone Pages build mounts bundled assets below the origin root. */
export const staticAssetBase = process.env.SRN_DEMO_MODE === 'true' ? process.env.SRN_DEMO_BASE_PATH! : '/'
