import { NO_PAINT } from "board-model";

type SwatchesProps = { label: string; colours: readonly [string, string][]; value: unknown; none?: boolean; onPick: (colour: string) => void };

/** Colours to pick from, each with its name. */
export function Swatches({ label, colours, value, none, onPick }: SwatchesProps) {
  const all: readonly [string, string][] = none ? [[NO_PAINT, "None"], ...colours] : colours;
  return (
    <div className="swatches" role="group" aria-label={label}>
      {all.map(([colour, name]) => (
        <button key={colour} type="button" className={colour === NO_PAINT ? "swatch swatch-none" : "swatch"} style={colour === NO_PAINT ? undefined : { background: colour }} aria-label={name} title={name} aria-pressed={value === colour} onClick={() => onPick(colour)} />
      ))}
    </div>
  );
}
