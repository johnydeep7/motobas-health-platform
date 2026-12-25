/**
 * Metro turns a font file into an asset module: a value the font loader resolves at runtime. TypeScript does not know
 * that by itself, so the app tells it here rather than casting every import.
 */
declare module '*.ttf' {
  const asset: number;
  export default asset;
}

/** The login head's gradient is a stretched PNG: Metro hands back the asset's id, which <Image source> takes. */
declare module '*.png' {
  const asset: number;
  export default asset;
}
