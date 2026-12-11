const BARS: Array<{ c: string; w: number }> = [
  { c: "Am", w: 3 },
  { c: "D", w: 2 },
  { c: "G", w: 3 },
  { c: "C", w: 2 },
  { c: "F", w: 3 },
  { c: "E", w: 2 },
  { c: "Am", w: 3 },
  { c: "G", w: 2 },
];

/** The detector's own result, drawn in code: a chord strip that highlights
 *  the chord sounding now, exactly as the tool renders it after a search. */
export default function ChordStripFigure() {
  return (
    <figure className="ss-figure" aria-label="Example of the chord timeline the detector returns">
      <div className="ss-figure-strip">
        {BARS.map((b, i) => (
          <span
            key={i}
            className={"ss-figure-chord" + (i === 2 ? " is-active" : "") + (i === 4 ? " is-low" : "")}
            style={{ flexGrow: b.w }}
          >
            {b.c}
          </span>
        ))}
      </div>
      <figcaption>
        The chart a search returns: chord names on a strip that plays along with the song.
        The filled cell is the chord sounding now; the outlined one is a low-confidence
        chord worth auditioning by ear.
      </figcaption>
    </figure>
  );
}
