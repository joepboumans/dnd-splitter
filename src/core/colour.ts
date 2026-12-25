/** Whether this is a colour as the app stores one: `#rrggbb`. */
export const isHexColour = (colour: unknown): colour is string => typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour)
