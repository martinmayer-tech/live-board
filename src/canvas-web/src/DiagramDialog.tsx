import { MAX_DIAGRAM_TEXT, type BoardItem } from "board-model";
import { useEffect, useRef, useState } from "react";
import { diagramItems } from "./diagram-items.ts";
import { unionOf } from "./geometry.ts";
import { Icon } from "./Icon.tsx";
import { FONT } from "./item-text.ts";
import { SvgItems } from "./SvgItems.tsx";

/** One example of each kind, which a person writes over. */
const EXAMPLES = {
  Flowchart: `flowchart TD
  idea([New idea]) --> check{Worth a try?}
  check -->|Yes| build[Build a small version]
  check -->|No| park[(Ideas for later)]
  build --> learn[Ask five people]
  learn --> check`,
  Sequence: `sequenceDiagram
  actor Ada
  participant Shop
  participant Bank
  Ada->>Shop: Order a book
  Shop->>Bank: Take the money
  alt The bank agrees
    Bank-->>Shop: Done
    Shop-->>Ada: The book is on its way
  else It does not
    Bank-->>Shop: No
    Shop-->>Ada: Try another card
  end`,
  Classes: `classDiagram
  Vehicle <|-- Car
  Vehicle <|-- Bike
  Car "1" *-- "4" Wheel : has
  class Vehicle {
    <<abstract>>
    +speed: number
    +move()
  }`,
  States: `stateDiagram-v2
  [*] --> Draft
  Draft --> Review : send
  Review --> Draft : change
  Review --> Done : approve
  Done --> [*]`,
  Entities: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE : holds
  CUSTOMER {
    int id PK
    string name
  }`,
  "Mind map": `mindmap
  root((Launch))
    Product
      Scope
      Quality
    People
      Training
    Press`,
  PlantUML: `@startuml
left to right direction
actor Guest
rectangle Hotel {
  (Book a room) as Book
  (Pay) as Pay
}
Guest --> Book
Book ..> Pay : needs
@enduml`,
};
type Example = keyof typeof EXAMPLES;
const MARGIN = 24;

/** Writes a diagram as text, with a drawing of it beside the words. */
export function DiagramDialog({ onAdd, onClose }: { onAdd: (items: BoardItem[]) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState<string>(EXAMPLES.Flowchart);
  useEffect(() => dialog.current?.showModal(), []);
  const diagram = diagramItems(text);
  const items = "items" in diagram ? diagram.items : [];
  const box = unionOf(items);
  return (
    <dialog ref={dialog} className="gallery diagram" aria-label="Diagram from text" data-testid="diagram-dialog" onClose={onClose}>
      <div className="gallery-body">
        <header>
          <h2>Diagram from text</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="panel-row" role="group" aria-label="Start from an example" data-testid="diagram-examples">
          {(Object.keys(EXAMPLES) as Example[]).map((name) => (
            <button key={name} type="button" className="text-button" aria-pressed={text === EXAMPLES[name]} onClick={() => setText(EXAMPLES[name])}>{name}</button>
          ))}
        </div>
        <div className="diagram-halves">
          <textarea autoFocus spellCheck={false} maxLength={MAX_DIAGRAM_TEXT} aria-label="Diagram as text" data-testid="diagram-text" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="diagram-preview" data-testid="diagram-preview">
            {box && (
              <svg viewBox={`${box.x - MARGIN} ${box.y - MARGIN} ${box.w + 2 * MARGIN} ${box.h + 2 * MARGIN}`} fontFamily={FONT} role="img" aria-label={`A diagram with ${items.filter((item) => item.kind === "shape").length} boxes`}>
                <SvgItems items={items} />
              </svg>
            )}
          </div>
        </div>
        <footer>
          <p role="status" data-testid="diagram-problem">
            {"problem" in diagram ? `Not a diagram yet: ${diagram.problem}.` : "Write Mermaid or PlantUML text. A box is name[Words], and a link is a --> b."}
          </p>
          <button
            type="button" className="text-button strong" data-testid="diagram-add" disabled={items.length === 0} onClick={() => {
              onClose();
              onAdd(items);
            }}
          >
            Add to the board
          </button>
        </footer>
      </div>
    </dialog>
  );
}
