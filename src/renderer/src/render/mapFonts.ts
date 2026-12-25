// The fonts of what is written on the Map (#425), the same on both screens and in every Theme. A `Text` on the Map takes
// one of these as its `fontFamily`. Each window waits for `mapFontsReady` before it draws anything: pixi keeps the
// letters and widths it first drew, so text drawn too early would stay in another font.
import '../assets/fonts/fonts.css'

/** Names, labels and distances. Weights 300 to 700. */
export const MAP_FONT = "'Space Grotesk', system-ui, sans-serif"
/** Numbers that stand by themselves, as the turns left on a Condition Icon. Weights 400 and 700. */
export const MAP_NUMBER_FONT = "'Space Mono', ui-monospace, monospace"

/** Settles once both fonts are loaded from the app's own files. One that cannot be read never keeps the Map away: its text is then in the computer's font. */
export async function mapFontsReady(): Promise<void> {
  await Promise.allSettled([MAP_FONT, MAP_NUMBER_FONT].flatMap((font) => [400, 700].map((weight) => document.fonts.load(`${weight} 16px ${font}`))))
}
