// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`.

/** Every string the site's code uses, in the primary language. */
const primary = {
  toolDropTitle: "Drop a song here",
  toolDropHint: "MP3, WAV, M4A or FLAC — picked from your device, never uploaded",
  toolChooseFile: "Choose a song file",
  toolChooseOther: "Choose a different song",
  toolTrySample: "Try a sample song",
  toolDetect: "Detect chords",
  toolDetectWaiting: "Choose a song file first",
  toolDetectReplace: "Detect chords again",
  toolWorking: "Listening…",
  toolStageDecode: "Decoding the song on your device",
  toolStageListen: "Listening for chord changes",
  toolStageMatch: "Matching chords",
  toolStageKey: "Finding the key",
  toolStatusEmpty: "Nothing analysed yet. Your file stays on your device.",
  toolStatusSample: "Sample loaded — Scott Joplin’s “The Entertainer”, analysed on your device.",
  toolSampleCredit: "Sample: “The Entertainer” (1902 piano roll) by Scott Joplin",
  toolSampleCreditSource: "public-domain recording via Wikimedia Commons",
  toolStatusDone: "Chart ready. Play it back and follow the chords.",
  toolErrUnsupportedTitle: "That file is not an audio format this tool reads.",
  toolErrUnsupportedFix: "Use an MP3, WAV, M4A or FLAC file. Video files are not supported.",
  toolErrDecodeTitle: "The audio in this file would not decode.",
  toolErrDecodeFix: "The file may be damaged or in an unusual codec. Try exporting it as MP3 or WAV and upload again.",
  toolErrTooLarge: "This file is over 150 MB. Trim it or pick a smaller one.",
  resultKey: "Key",
  resultChords: "chords",
  resultConfidence: "confidence",
  resultPlay: "Play with chords",
  resultPause: "Pause",
  resultJump: "Jump to this chord",
  resultEditChord: "Edit this chord",
  resultTransposeLabel: "Transpose",
  resultTransposeUp: "Transpose up one semitone",
  resultTransposeDown: "Transpose down one semitone",
  resultCapo: "Capo",
  resultCapoHint: "semitones from the nut",
  resultLoopStart: "Loop start here",
  resultLoopEnd: "Loop end here",
  resultLoopClear: "Clear loop",
  resultSpeedLabel: "Speed",
  resultReset: "Start over with a new song",
  paywallLine: "Dense mix? Pro adds a stronger cloud analysis — 50 songs a month from $6.99.",
  paywallCta: "See Pro",
  headerSkip: "Skip to the chord tool",
  footerNote: "Audio Tools is an independent, owner-run site. Free chord detection runs on your own device.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
