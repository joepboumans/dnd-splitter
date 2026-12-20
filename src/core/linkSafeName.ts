/** `name` with what breaks a `[[…]]` link fixed (#333): Obsidian forbids `[ ] # ^ |` in a linked name, so `[`/`]` become `(`/`)` and the rest go. */
export const linkSafeName = (name: string): string => name.replaceAll('[', '(').replaceAll(']', ')').replace(/[#^|]/g, '')
