import { describe, expect, it } from "vitest";
import { MAX_DIAGRAM_TEXT, diagramFromText, isDiagramText, type ItemPatch } from "../src/index.ts";

/** One line for each object: its shape and words, or what a line joins and how it looks. */
function see(text: string): string {
  const diagram = diagramFromText(text);
  if ("problem" in diagram) return diagram.problem;
  const plain = (value: unknown): string => (typeof value === "string" ? value.replaceAll("\n", "/") : "");
  const name = (id: unknown) => plain(diagram.items.find((item) => item.id === id)?.text).replace(/\/--.*/, "") || "·";
  const line = ({ from, to, text: said, dashed, startHead, endHead = "arrow", strokeWidth }: ItemPatch) =>
    `${from ? name(from) : "·"} ${startHead === "none" ? "" : plain(startHead)}${dashed ? "- -" : strokeWidth === 4 ? "===" : "---"}${endHead === "none" ? "" : plain(endHead)} ${to ? name(to) : "·"}${said ? `: ${plain(said)}` : ""}`;
  return diagram.items.map((item) => (item.kind === "connector" ? line(item) : `${item.kind === "text" ? "text" : plain(item.shape)} ${plain(item.text)}`.trim())).join("\n");
}
const problem = (text: string) => (diagramFromText(text) as { problem?: string }).problem;

describe("req-003-diagram-languages: diagrams from text", () => {
  it("AC-1: Mermaid sequences with notes, blocks, and messages to oneself", () => {
    expect(see(`sequenceDiagram
  autonumber
  participant A as Alice
  actor B as Bob
  A->>+B: Hello Bob, how are you?
  B-->>-A: Fine
  A->>A: think
  Note right of B: Bob thinks<br/>a lot
  Note over A,B: both
  alt is sick
    B->>A: Not so good
  else is well
    B--xA: lost
  end
  loop every day
    A-)B: async
  end`)).toMatchInlineSnapshot(`
    "Alice - - ·
    Bob - - ·
    rect
    text loop: every day
    rect
    text alt: is sick
    · - - ·
    text is well
    round Alice
    person Bob
    · ---arrow ·: Hello Bob, how are you?
    · - -arrow ·: Fine
    · ---arrow ·: think
    noteCorner Bob thinks/a lot
    noteCorner both
    · ---arrow ·: Not so good
    · - -bar ·: lost
    · ---arrow ·: async"
  `);
  });

  it("AC-1: Mermaid classes with members, kinds, and relations", () => {
    expect(see(`---
title: Animals
---
classDiagram
  note "From Duck till Zebra"
  Animal <|-- Duck
  Animal <|-- Fish
  Animal : +int age
  Animal: +isMammal() bool
  class Duck{
    +String beakColor
    +swim()
  }
  class Shape~T~ {
    <<interface>>
    +draw()*
  }
  Customer "1" --> "*" Ticket : buys
  Duck ..|> Shape
  A o-- B
  C --* D`)).toMatchInlineSnapshot(`
    "classBox Animal/--/+int age/--/+isMammal() bool
    classBox Duck/--/+String beakColor/--/+swim()
    classBox Fish
    classBox «interface»/Shape<T>/--//--/+draw()
    classBox Customer
    classBox Ticket
    classBox A
    classBox B
    classBox C
    classBox D
    Animal hollowTriangle--- Duck
    Animal hollowTriangle--- Fish
    Customer ---arrow Ticket: 1  buys  *
    Duck - -hollowTriangle «interface»/Shape<T>
    A hollowDiamond--- B
    C ---diamond D"
  `);
  });

  it("AC-1: Mermaid states with forks, names, and states inside others", () => {
    expect(see(`stateDiagram-v2
  direction LR
  [*] --> Still
  Still --> [*]
  Still --> Moving : push
  state "Long name" as L
  Moving --> L
  state fork <<fork>>
  L --> fork
  state Comp {
    [*] --> In
    In --> [*]
  }
  Moving --> Comp
  note right of L
    text here
  end note`)).toMatchInlineSnapshot(`
    "ellipse
    round Still
    eventEnd
    round Moving
    round Long name
    rect
    round Comp
    ellipse
    round In
    eventEnd
    · ---arrow Still
    Still ---arrow ·
    Still ---arrow Moving: push
    Moving ---arrow Long name
    Long name ---arrow ·
    · ---arrow In
    In ---arrow ·
    Moving ---arrow Comp"
  `);
  });

  it("AC-1: Mermaid entities with attributes", () => {
    expect(see(`erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
  CUSTOMER }|..|{ DELIVERY-ADDRESS : uses
  CUSTOMER {
    string name PK "the name"
    int id
  }`)).toMatchInlineSnapshot(`
    "classBox CUSTOMER/--/string name PK (the name)/int id
    classBox ORDER
    classBox LINE-ITEM
    classBox DELIVERY-ADDRESS
    CUSTOMER bar---many ORDER: places
    ORDER bar---many LINE-ITEM: contains
    CUSTOMER many- -many DELIVERY-ADDRESS: uses"
  `);
  });

  it("AC-1: Mermaid mind maps by the space before a line", () => {
    expect(see(`mindmap
  root((mindmap))
    Origins
      Long history
      ::icon(fa fa-book)
      Popularisation
        id1[British author]
    Research
      On effectiveness<br/>and features`)).toMatchInlineSnapshot(`
        "ellipse mindmap
        round Origins
        round Long history
        round Popularisation
        rect British author
        round Research
        round On effectiveness/and features
        mindmap === Origins
        Origins --- Long history
        Origins --- Popularisation
        Popularisation --- British author
        mindmap === Research
        Research --- On effectiveness/and features"
      `);
  });

  it("AC-2: PlantUML sequences", () => {
    expect(see(`@startuml
title Login
actor User
participant "Web App" as W
database DB
User -> W : sign in
W -> DB: find
DB --> W: row
W -[#red]> W: check
W --> User: done
== Later ==
group My label
User <- W: ping
end
note left: hm
note right of W
 several
 lines
end note
activate W
return ok
deactivate W
@enduml`)).toMatchInlineSnapshot(`
  "User - - ·
  Web App - - ·
  DB - - ·
  rect
  text My label
  · --- ·: Later
  person User
  round Web App
  cylinder DB
  · ---arrow ·: sign in
  · ---arrow ·: find
  · - -arrow ·: row
  · ---arrow ·: check
  · - -arrow ·: done
  · arrow--- ·: ping
  noteCorner hm
  noteCorner several/lines
  · - -arrow ·: ok"
`);
  });

  it("AC-2: PlantUML classes with parents and packages", () => {
    expect(see(`@startuml
skinparam classAttributeIconSize 0
abstract class Vehicle {
  #speed: int
  {abstract} +move(): void
}
interface Flies
enum Colour { 
 RED
 BLUE
}
class Car extends Vehicle
class Plane extends Vehicle implements Flies
package "Parts" {
  class "Big Wheel" as Wheel
}
Car "1" *-down- "4" Wheel : has >
Car ..> Colour
Flies <|.. Kite
@enduml`)).toMatchInlineSnapshot(`
  "classBox «abstract»/Vehicle/--/#speed: int/--/+move(): void
  classBox «interface»/Flies
  classBox «enum»/Colour/--/RED/BLUE/--/
  classBox Car
  classBox Plane
  classBox Big Wheel
  classBox Kite
  «abstract»/Vehicle hollowTriangle--- Car
  «abstract»/Vehicle hollowTriangle--- Plane
  «interface»/Flies hollowTriangle- - Plane
  Car diamond--- Big Wheel: 1  has  4
  Car - -arrow «enum»/Colour
  «interface»/Flies hollowTriangle- - Kite"
`);
  });

  it("AC-2: PlantUML states with words under their names", () => {
    expect(see(`@startuml
[*] --> State1
State1 --> [*]
State1 : this is a string
State1 : another
State1 -right-> State2 : go
state State3 {
  state "Accum" as long1
  long1 : Just a test
  [*] --> long1
}
State2 --> State3
@enduml`)).toMatchInlineSnapshot(`
  "ellipse
  round State1/this is a string/another
  eventEnd
  round State2
  round State3
  round Accum/Just a test
  ellipse
  · ---arrow State1/this is a string/another
  State1/this is a string/another ---arrow ·
  State1/this is a string/another ---arrow State2: go
  · ---arrow Accum/Just a test
  State2 ---arrow State3"
`);
  });

  it("AC-2: PlantUML components in groups", () => {
    expect(see(`@startuml
package "Some Group" {
  HTTP - [First Component]
  [Another Component]
}
node "Other" {
  FTP - [Second Component]
  [First Component] --> FTP
}
cloud { 
  [Example 1]
}
database "MySql" as db
[Another Component] ..> db : use
@enduml`)).toMatchInlineSnapshot(`
  "rect HTTP
  component First Component
  component Another Component
  rect FTP
  component Second Component
  component Example 1
  cylinder MySql
  HTTP --- First Component
  FTP --- Second Component
  First Component ---arrow FTP
  Another Component - -arrow MySql: use"
`);
  });

  it("AC-2: PlantUML use cases", () => {
    expect(see(`@startuml
left to right direction
actor "Food Critic" as fc
rectangle Restaurant {
  usecase "Eat Food" as UC1
  (Drink) as UC2
}
fc --> UC1
fc --> UC2
:Guest: --> (Pay)
@enduml`)).toMatchInlineSnapshot(`
  "person Food Critic
  ellipse Eat Food
  ellipse Drink
  person Guest
  ellipse Pay
  Food Critic ---arrow Eat Food
  Food Critic ---arrow Drink
  Guest ---arrow Pay"
`);
  });

  it("AC-2: PlantUML mind maps by stars", () => {
    expect(see(`@startmindmap
* Debian
** Ubuntu
*** Linux Mint
**_ LMDE
** SolydXK
@endmindmap`)).toMatchInlineSnapshot(`
  "round Debian
  round Ubuntu
  round Linux Mint
  rect LMDE
  round SolydXK
  Debian === Ubuntu
  Ubuntu --- Linux Mint
  Debian === LMDE
  Debian === SolydXK"
`);
  });

  it("AC-1: Mermaid relations with every sign", () => {
    expect(see(`classDiagram
  direction LR
  A <|-- B
  A *-- C
  A o-- D
  A <-- E
  A -- F
  A <|.. G
  A <.. H
  A .. I
  A "1" --> "many" J : holds
  \`K\` --> A
  class L~T~["Long name"]:::big
  class M { }
  <<enum>> N
  note for M "words"
  L : List~int~ all
  L : +get(id) T$
  namespace Space {
    class P
  }`)).toMatchInlineSnapshot(`
    "classBox A
    classBox B
    classBox C
    classBox D
    classBox E
    classBox F
    classBox G
    classBox H
    classBox I
    classBox J
    classBox K
    classBox Long name/--/List<int> all/--/+get(id) T
    classBox M
    classBox «enum»/N
    classBox P
    A hollowTriangle--- B
    A diamond--- C
    A hollowDiamond--- D
    A arrow--- E
    A --- F
    A hollowTriangle- - G
    A arrow- - H
    A - - I
    A ---arrow J: 1  holds  many
    K ---arrow A"
  `);
  });

  it("AC-1: Mermaid entities with words as signs", () => {
    expect(see(`erDiagram
  A }o--o{ B : x
  C ||..|| D : "one to one"
  E |o--o| F : y
  "Long name" ||--|| G : z
  P["Person"] {
    string name
  }
  LONE`)).toMatchInlineSnapshot(`
    "classBox A
    classBox B
    classBox C
    classBox D
    classBox E
    classBox F
    classBox Long name
    classBox G
    classBox Person/--/string name
    classBox LONE
    A many---many B: x
    C bar- -bar D: one to one
    E bar---bar F: y
    Long name bar---bar G: z"
  `);
  });

  it("AC-1: Mermaid states with descriptions and choices", () => {
    expect(see(`stateDiagram-v2
  s1 : First state
  state "Second one" as s2
  state pick <<choice>>
  s1 --> pick
  pick --> s2 : yes
  pick --> [*] : no
  state Inner {
    direction LR
    x --> y
    --
    z
  }`)).toMatchInlineSnapshot(`
    "round First state
    round Second one
    diamond
    eventEnd
    round x
    round y
    round z
    First state ---arrow ·
    · ---arrow Second one: yes
    · ---arrow ·: no
    x ---arrow y"
  `);
  });

  it("AC-1: Mermaid sequences with every arrow", () => {
    expect(see(`sequenceDiagram
  participant A
  A->B: line
  A-->B: dashes
  A->>B: head
  A-->>B: both
  A-xB: lost
  A--xB: lost too
  A-)B: later
  A<<->>B: two ways
  Note left of A: one
  par first
    A->>B: x
  and second
    B->>A: y
  end
  rect rgb(1,2,3)
    A->>B: inside
  end`)).toMatchInlineSnapshot(`
    "A - - ·
    B - - ·
    rect
    text par: first
    · - - ·
    text second
    round A
    round B
    · --- ·: line
    · - - ·: dashes
    · ---arrow ·: head
    · - -arrow ·: both
    · ---bar ·: lost
    · - -bar ·: lost too
    · ---arrow ·: later
    · arrow---arrow ·: two ways
    noteCorner one
    · ---arrow ·: x
    · ---arrow ·: y
    · ---arrow ·: inside"
  `);
  });

  it("AC-1: Mermaid mind maps with every shape", () => {
    expect(see(`mindmap
  Root
    a[Square]
    b(Round)
    c((Circle))
    d)Cloud(
    e))Bang((
    f{{Six}}
    ::icon(x)
    Plain:::big
      %% not this
      "\`Deep\`"`)).toMatchInlineSnapshot(`
        "round Root
        rect Square
        round Round
        ellipse Circle
        cloud Cloud
        cloud Bang
        hexagon Six
        round Plain
        round Deep
        Root === Square
        Root === Round
        Root === Circle
        Root === Cloud
        Root === Bang
        Root === Six
        Root === Plain
        Plain --- Deep"
      `);
  });

  it("AC-2: PlantUML sequences with every arrow", () => {
    expect(see(`@startuml
participant A
participant "Long" as B #red
collections C
queue Q
[-> A: in
A ->]: out
A <-- B: back
A ->> B: async
A ->x B: lost
A -\\ B: half
A <-> B: two
A -> B ++: up
return down
B -[#red]-> C
...
|||
== Next ==
hnote over A, B: wide
alt ok
 A -> B
else
 B -> A
end
box "Inside"
end box
@enduml`)).toMatchInlineSnapshot(`
  "A - - ·
  Long - - ·
  C - - ·
  Q - - ·
  rect
  text alt: ok
  · --- ·: Next
  · - - ·
  text else
  round A
  round Long
  documents C
  storedData Q
  · ---arrow ·: in
  · ---arrow ·: out
  · arrow- - ·: back
  · ---arrow ·: async
  · ---bar ·: lost
  · ---arrow ·: half
  · arrow---arrow ·: two
  · ---arrow ·: up
  · - -arrow ·: down
  · - -arrow ·
  noteCorner wide
  · ---arrow ·
  · ---arrow ·"
`);
  });

  it("AC-2: PlantUML classes with members of every kind", () => {
    expect(see(`@startuml
hide empty members
class A {
  +a : int
  .. rule ..
  {static} b()
  <<mark>> c
}
class "Long name" as L <<Service>> #pink
class B extends A, C implements D
annotation N
record R
A : +late()
() Round
A +-- B
A #-- B
A x-- B
A -[hidden]-> B
note right of A
  words
end note
legend
 more
end legend
/' a
 comment '/
@enduml`)).toMatchInlineSnapshot(`
  "classBox A/--/+a : int/<<mark>> c/--/b()/+late()
  classBox «Service»/Long name
  classBox B
  classBox C
  classBox D
  classBox «annotation»/N
  classBox «record»/R
  classBox Round
  A hollowTriangle--- B
  C hollowTriangle--- B
  D hollowTriangle- - B
  A circle--- B
  A circle--- B
  A bar--- B"
`);
  });

  it("AC-2: PlantUML parts of every kind", () => {
    expect(see(`@startuml
skinparam component {
  Style uml2
}
node N
cloud C
database D
queue Q
folder F
artifact Z
hexagon H
[Comp one] as one <<big>>
() "Port" as P
:Person: as who
(Use) as use
interface I
one -> P
who --> use : does
one ..> C
N -- D
@enduml`)).toMatchInlineSnapshot(`
  "cube N
  cloud C
  cylinder D
  storedData Q
  package F
  document Z
  hexagon H
  component Comp one
  junction Port
  person Person
  ellipse Use
  junction I
  Comp one ---arrow Port
  Person ---arrow Use: does
  Comp one - -arrow C
  N --- D"
`);
  });

  it("AC-2: PlantUML mind maps with both sides", () => {
    expect(see(`@startmindmap
title x
+ Root
++ Right
+++_ Bare
-- Left
@endmindmap`)).toMatchInlineSnapshot(`
  "round Root
  round Right
  rect Bare
  round Left
  Root === Right
  Right --- Bare
  Root === Left"
`);
  });

  it("AC-2: PlantUML mind maps with a hash and a colour", () => {
    expect(see(`@startmindmap
* Root
**[#Orange] One
** Two\\nlines
***_ Under
@endmindmap`)).toMatchInlineSnapshot(`
  "round Root
  round One
  round Two/lines
  rect Under
  Root === One
  Root === Two/lines
  Two/lines --- Under"
`);
  });

  it("AC-4: text with an error says which line, and gives nothing", () => {
    expect([
      problem("sequenceDiagram\nA->>B: x\nwhat is this"), problem("sequenceDiagram\nend"), problem("sequenceDiagram\nloop x\nA->>B: y"), problem("sequenceDiagram"), problem("sequenceDiagram\nNote over"), problem("@startuml\nactor A\nnote left of A\nwords\n@enduml"),
      problem("sequenceDiagram\nNote left"), problem(`sequenceDiagram\nA->>B: ${"x".repeat(2000)}`),
      problem("classDiagram\n}"), problem("classDiagram\nclass A {\n+a"), problem("classDiagram\n!!"), problem("erDiagram\nA ?? B"), problem("stateDiagram-v2\na -> -> b"),
      problem("mindmap\n  a\n  b"), problem("mindmap"), problem("@startmindmap\n* a\nwords\n@endmindmap"), problem("@startuml\n[a] --> [b]\n???\n@enduml"), problem(`mindmap\n${"x".repeat(MAX_DIAGRAM_TEXT)}`),
    ]).toEqual([
      "line 3 is not a message", "line 2 closes nothing", "a block has no end", "the text holds no participant", "line 2 is a note without a participant", "a note has no end",
      "line 2 is a note without a participant", "line 2 is too long",
      "line 2 closes nothing", "a { has no }", "line 2 is not a box or a link", "line 2 is not a box or a link", "line 2 is not a box or a link",
      "a mind map has one middle", "the text holds no box", "line 3 is not a branch", "line 3 is not a box or a link", `a diagram holds at most ${MAX_DIAGRAM_TEXT} characters`,
    ]);
  });

  it("AC-4: a diagram past the limits says so", () => {
    const lines = (count: number, line: (i: number) => string) => Array.from({ length: count }, (_, i) => line(i)).join("\n");
    expect(problem(`classDiagram\n${lines(201, (i) => `class C${i}`)}`)).toBe("a diagram holds at most 200 boxes and 500 links");
    expect(problem(`mindmap\n r\n${lines(200, (i) => `  n${i}`)}`)).toBe("a diagram holds at most 200 boxes and 500 links");
    expect(problem(`sequenceDiagram\n${lines(301, () => "A->>B: x")}`)).toBe("a sequence holds at most 30 participants and 300 steps");
    expect(problem(`sequenceDiagram\nA->>B: x\n${lines(31, (i) => `participant P${i}`)}\nA->>B: x`)).toBe("a sequence holds at most 30 participants and 300 steps");
  });

  it("AC-1: the first line says whether a text is a diagram", () => {
    for (const first of ["sequenceDiagram", "classDiagram", "classDiagram-v2", "stateDiagram", "stateDiagram-v2", "erDiagram", "mindmap", "@startuml", "@startuml name", "@startmindmap", "%% a word\nmindmap", "---\ntitle: x\n---\nerDiagram", '%%{init: {"theme": "dark"}}%%\nmindmap', "\ufeffmindmap"]) {
      expect([first, isDiagramText(first)]).toEqual([first, true]);
    }
    for (const first of ["mindmaps", "a mindmap", "startuml", "gantt", "", "classDiagram of ours"]) expect([first, isDiagramText(first)]).toEqual([first, false]);
  });

  interface Box { text: string; x: number; y: number; w: number; h: number; id?: string; kind: string; shape?: string }
  const itemsOf = (text: string) => {
    const diagram = diagramFromText(text);
    if ("problem" in diagram) throw new Error(diagram.problem);
    return diagram.items as unknown as (Box & Record<string, never>)[];
  };

  it("AC-1: a mind map keeps its branches in the order of the text", () => {
    const boxes = itemsOf("mindmap\n  root\n    One\n      a\n      b\n    Two\n    Three\n      c").filter((item) => item.kind === "shape");
    const order = (names: string[]) => names.map((name) => boxes.find((box) => box.text === name)!.y);
    for (const names of [["One", "Two", "Three"], ["a", "b", "c"]]) expect(order(names)).toEqual(order(names).slice().sort((a, b) => a - b));
    expect(boxes.find((box) => box.text === "root")!.x).toBeLessThan(boxes.find((box) => box.text === "a")!.x);
  });

  it("AC-1: messages run down the page between the lines of their participants", () => {
    const items = itemsOf("sequenceDiagram\nparticipant A\nactor B\nA->>B: one\nB->>A: two\nB->>B: self\nNote over A,B: both\nNote left of A: l\nNote right of B: r");
    const [a, b] = ["A", "B"].map((name) => items.find((item) => item.text === name)!) as unknown as [Box, Box];
    const [lineA, lineB] = [a.x + a.w / 2, b.x + b.w / 2];
    const said = (name: string) => items.find((item) => item.text === name) as unknown as { fromX: number; toX: number; fromY: number; toY: number; bends?: string };
    expect([said("one").fromX, said("one").toX, said("two").fromX, said("two").toX]).toEqual([lineA, lineB, lineB, lineA]);
    expect([said("one").fromY === said("one").toY, said("two").fromY > said("one").fromY, said("one").fromY > a.y + a.h]).toEqual([true, true, true]);
    expect([said("self").bends?.split(" ").length, said("self").toY > said("self").fromY]).toEqual([2, true]);
    const [both, left, right] = ["both", "l", "r"].map((name) => items.find((item) => item.text === name)!) as unknown as [Box, Box, Box];
    expect([both.x < lineA && both.x + both.w > lineB, left.x + left.w < lineA, right.x > lineB, left.y > both.y]).toEqual([true, true, true, true]);
    expect(Math.min(...items.filter((item) => item.kind === "shape" && !["l"].includes(item.text)).map((item) => item.x))).toBeGreaterThanOrEqual(0);
  });

  it("AC-2: a direction lays a class diagram on its side", () => {
    const places = (text: string) => itemsOf(text).filter((item) => item.kind === "shape").map(({ x, y }) => ({ x, y }));
    const [a, b] = places("@startuml\nleft to right direction\nclass A\nclass B\nA <|-- B\n@enduml") as [Box, Box];
    expect([b.x > a.x, b.y === a.y]).toEqual([true, true]);
    const [c, d] = places("classDiagram\nA <|-- B") as [Box, Box];
    expect([d.y > c.y, d.x === c.x]).toEqual([true, true]);
    const [e, f] = places("stateDiagram-v2\ndirection RL\nA --> B") as [Box, Box];
    expect(f.x).toBeLessThan(e.x);
  });
});
