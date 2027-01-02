import { useEffect, useRef } from "react";
import { NO_PAINT } from "board-model";

type SwatchesProps = { label: string; colours: readonly [string, string][]; value: unknown; none?: boolean; onPick: (colour: string) => void };

/** Colours to pick from, each with its name, and a way to any other colour. */
export function Swatches({ label, colours, value, none, onPick }: SwatchesProps) {
  const all: readonly [string, string][] = none ? [[NO_PAINT, "None"], ...colours] : colours;
  const own = typeof value === "string" && value !== NO_PAINT && !colours.some(([colour]) => colour === value) ? value : undefined;
  return (
    <div className="swatches" role="group" aria-label={label}>
      {all.map(([colour, name]) => (
        <button key={colour} type="button" className={colour === NO_PAINT ? "swatch swatch-none" : "swatch"} style={colour === NO_PAINT ? undefined : { background: colour }} aria-label={name} title={name} aria-pressed={value === colour} onClick={() => onPick(colour)} />
      ))}
      <AnyColour label={label} own={own} onPick={onPick} />
    </div>
  );
}

/** Opens the colour picker of the browser. The board takes the colour once the person has chosen, and not each one on the way. */
function AnyColour({ label, own, onPick }: { label: string; own: string | undefined; onPick: (colour: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef(onPick);
  useEffect(() => void (pick.current = onPick));
  useEffect(() => {
    const element = input.current;
    const chosen = () => element && pick.current(element.value.toLowerCase());
    element?.addEventListener("change", chosen);
    return () => element?.removeEventListener("change", chosen);
  }, []);
  return (
    <label className={own ? "swatch swatch-any chosen" : "swatch swatch-any"} style={own ? { background: own } : undefined} title="Any colour">
      <input key={own} ref={input} type="color" aria-label={`${label}: any colour`} defaultValue={own ?? "#2f5bd3"} />
    </label>
  );
}
