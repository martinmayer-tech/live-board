import { describe, expect, it } from "vitest";
import { crossingOf, withHops } from "../src/hops.ts";
import { isSequenceLine } from "../src/diagram-sequence.ts";
import { diagramFromText, MAX_DIAGRAM_TEXT, type ConnectorItem, type ItemPatch } from "../src/index.ts";

/** Each object with everything that it holds, in one line. */
const all = (text: string): string[] | string => {
  const diagram = diagramFromText(text);
  if ("problem" in diagram) return diagram.problem;
  const line = ({ kind, id = "", ...more }: ItemPatch) => `${String(kind)} ${String(id)} ${Object.entries(more).map(([field, value]) => `${field}=${String(value).replaceAll("\n", "/")}`).join(" ")}`;
  return [`${diagram.w} x ${diagram.h}`, ...diagram.items.map(line)];
};

/** The size, the boxes, and the number of links, for a check of what a line adds. */
const brief = (text: string): string => {
  const diagram = diagramFromText(text);
  if ("problem" in diagram) return diagram.problem;
  const flat = (value: unknown) => (typeof value === "string" ? value : "").replaceAll("\n", "/");
  const boxes = diagram.items.filter(({ kind, text: own }) => kind !== "connector" || own).map(({ shape, text: own }) => `${flat(shape) || "-"}[${flat(own)}]`);
  return `${diagram.w}x${diagram.h} ${boxes.join(" ")} +${diagram.items.filter(({ kind }) => kind === "connector").length}`;
};
const each = (head: string, lines: readonly string[], foot = "") => lines.map((line) => `${line.replaceAll("\n", " / ")} => ${brief(`${head}\n${line}${foot}`)}`);

describe("req-003-diagram-places: where each object stands, and how it looks", () => {
  it("AC-1: a sequence", () => {
    expect(all(`sequenceDiagram
      actor Ada as Ada the very first person of the whole company
      participant S as Shop
      database D
      Ada->>S: A question that is much longer than the boxes are wide
      S->>S: think
      loop every day
        S->>+D: read
        alt found
          D-->>-S: rows
        else nothing
          D--xAda: no
        end
      end
      Note left of Ada: calm
      Note right of D: fast
      Note over S: one
      Note over Ada,D: two words`)).toMatchInlineSnapshot(`
        [
          "718 x 904",
          "connector  route=straight fromX=0 fromY=0 toX=164 toY=904 endHead=none from=box0 fromSide=bottom dashed=true stroke=#5b616b strokeWidth=1",
          "connector  route=straight fromX=0 fromY=0 toX=414 toY=904 endHead=none from=box1 fromSide=bottom dashed=true stroke=#5b616b strokeWidth=1",
          "connector  route=straight fromX=0 fromY=0 toX=594 toY=904 endHead=none from=box2 fromSide=bottom dashed=true stroke=#5b616b strokeWidth=1",
          "shape  shape=rect fill=none stroke=#5b616b strokeWidth=1 x=8 y=244 w=702 h=292",
          "text  text=loop: every day x=16 y=248 w=136.5 h=24 fontSize=13 textColour=#5b616b",
          "shape  shape=rect fill=none stroke=#5b616b strokeWidth=1 x=16 y=332 w=686 h=188",
          "text  text=alt: found x=24 y=336 w=99 h=24 fontSize=13 textColour=#5b616b",
          "connector  route=straight fromX=16 fromY=424 toX=702 toY=424 endHead=none dashed=true stroke=#5b616b strokeWidth=1",
          "text  text=nothing x=24 y=428 w=76.5 h=24 fontSize=13 textColour=#5b616b",
          "shape box0 shape=person text=Ada the very first person of the whole company fill=#d9c2ff x=24 y=0 w=280 h=80",
          "shape box1 shape=round text=Shop fill=#ffffff x=344 y=20 w=140 h=60",
          "shape box2 shape=cylinder text=D fill=#ffffff x=524 y=20 w=140 h=60",
          "connector  route=straight fromX=164 fromY=128 toX=414 toY=128 endHead=arrow text=A question that is much longer than the boxes are wide dashed=false startHead=none fontSize=13",
          "connector  route=straight fromX=414 fromY=184 toX=414 toY=212 endHead=arrow text=think dashed=false startHead=none fontSize=13 bends=462,184 462,212",
          "connector  route=straight fromX=414 fromY=300 toX=594 toY=300 endHead=arrow text=read dashed=false startHead=none fontSize=13",
          "connector  route=straight fromX=594 fromY=388 toX=414 toY=388 endHead=arrow text=rows dashed=true startHead=none fontSize=13",
          "connector  route=straight fromX=594 fromY=480 toX=164 toY=480 endHead=bar text=no dashed=true startHead=none fontSize=13",
          "shape  shape=noteCorner fill=#fff3b0 text=calm fontSize=13 x=8 y=548 w=140 h=60",
          "shape  shape=noteCorner fill=#fff3b0 text=fast fontSize=13 x=610 y=632 w=140 h=60",
          "shape  shape=noteCorner fill=#fff3b0 text=one fontSize=13 x=344 y=716 w=140 h=60",
          "shape  shape=noteCorner fill=#fff3b0 text=two words fontSize=13 x=124 y=800 w=510 h=60",
        ]
      `);
    expect(all("@startuml\nparticipant A\nactor Bo\nA -> A : x\n== Later ==\nBo -> A : a much longer line of words than that\nnote left\nsaid\nmore\nend note\nA -> Bo\nnote right: there\ngroup Own name\nA -> Bo\nelse\nA -> Bo\nend\n@enduml")).toMatchInlineSnapshot(`
      [
        "426 x 740",
        "connector  route=straight fromX=0 fromY=0 toX=94 toY=740 endHead=none from=box0 fromSide=bottom dashed=true stroke=#5b616b strokeWidth=1",
        "connector  route=straight fromX=0 fromY=0 toX=302 toY=740 endHead=none from=box1 fromSide=bottom dashed=true stroke=#5b616b strokeWidth=1",
        "shape  shape=rect fill=none stroke=#5b616b strokeWidth=1 x=8 y=520 w=410 h=188",
        "text  text=Own name x=16 y=524 w=84 h=24 fontSize=13 textColour=#5b616b",
        "connector  route=straight fromX=0 fromY=200 toX=426 toY=200 endHead=none stroke=#5b616b strokeWidth=2 text=Later fontSize=13",
        "connector  route=straight fromX=8 fromY=612 toX=418 toY=612 endHead=none dashed=true stroke=#5b616b strokeWidth=1",
        "text  text=else x=16 y=616 w=54 h=24 fontSize=13 textColour=#5b616b",
        "shape box0 shape=round text=A fill=#ffffff x=24 y=20 w=140 h=60",
        "shape box1 shape=person text=Bo fill=#d9c2ff x=232 y=0 w=140 h=80",
        "connector  route=straight fromX=94 fromY=128 toX=94 toY=156 endHead=arrow text=x dashed=false startHead=none fontSize=13 bends=142,128 142,156",
        "connector  route=straight fromX=302 fromY=244 toX=94 toY=244 endHead=arrow text=a much longer line of words than that dashed=false startHead=none fontSize=13",
        "shape  shape=noteCorner fill=#fff3b0 text=said/more fontSize=13 x=146 y=280 w=140 h=80",
        "connector  route=straight fromX=94 fromY=404 toX=302 toY=404 endHead=arrow text= dashed=false startHead=none fontSize=13",
        "shape  shape=noteCorner fill=#fff3b0 text=there fontSize=13 x=318 y=440 w=140 h=60",
        "connector  route=straight fromX=94 fromY=576 toX=302 toY=576 endHead=arrow text= dashed=false startHead=none fontSize=13",
        "connector  route=straight fromX=94 fromY=668 toX=302 toY=668 endHead=arrow text= dashed=false startHead=none fontSize=13",
      ]
    `);
  });

  it("AC-1: classes, states, entities, and parts of a system", () => {
    expect(all(`classDiagram
      direction LR
      abstract class Animal {
        +name: string
        +eat()
      }
      Animal <|-- Duck
      Duck "1" *-- "many" Egg : lays
      class Egg
      <<interface>> Egg
      note for Duck "can fly"`)).toMatchInlineSnapshot(`
        [
          "608 x 180",
          "shape box0 text=«abstract»/Animal/--/+name: string/--/+eat() fill=#ffffff shape=classBox x=0 y=0 w=160 h=180",
          "shape box1 text=Duck fill=#ffffff shape=classBox x=244 y=60 w=140 h=60",
          "shape box2 text=«interface»/Egg fill=#ffffff shape=classBox x=468 y=50 w=140 h=80",
          "connector  from=box0 to=box1 fromSide=right toSide=left text= dashed=false strokeWidth=2 startHead=hollowTriangle endHead=none",
          "connector  from=box1 to=box2 fromSide=right toSide=left text=1  lays  many dashed=false strokeWidth=2 startHead=diamond endHead=none",
        ]
      `);
    expect(all("stateDiagram-v2\n[*] --> Idle\nIdle --> Busy : start\nstate pick <<choice>>\nBusy --> pick\npick --> [*]\nBusy : works\nnote right of Idle : calm")).toMatchInlineSnapshot(`
      [
        "140 x 564",
        "shape box0 text= fill=#1f2328 shape=ellipse x=58 y=0 w=24 h=24",
        "shape box1 text=Idle fill=#ffffff shape=round x=0 y=108 w=140 h=60",
        "shape box2 text=works fill=#ffffff shape=round x=0 y=252 w=140 h=60",
        "shape box3 text= fill=#ffe58a shape=diamond x=40 y=396 w=60 h=60",
        "shape box4 text= fill=#ffffff shape=eventEnd x=58 y=540 w=24 h=24",
        "connector  from=box0 to=box1 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box1 to=box2 fromSide=bottom toSide=top text=start dashed=false strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box2 to=box3 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box3 to=box4 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=none endHead=arrow",
      ]
    `);
    expect(all("erDiagram\nA ||--o{ B : has\nA {\nint id PK \"the key\"\nstring name\n}")).toMatchInlineSnapshot(`
      [
        "200 x 264",
        "shape box0 text=A/--/int id PK (the key)/string name fill=#ffffff shape=classBox x=0 y=0 w=200 h=120",
        "shape box1 text=B fill=#ffffff shape=classBox x=30 y=204 w=140 h=60",
        "connector  from=box0 to=box1 fromSide=bottom toSide=top text=has dashed=false strokeWidth=2 startHead=bar endHead=many",
      ]
    `);
    expect(all("@startuml\nactor Ada\n(Use it) as U\n[Part] as P\n() \"Port\" as O\ndatabase Store\nqueue Jobs\nAda --> U\nU ..> P : uses\nP -- O\nnote top of P : big\n@enduml")).toMatchInlineSnapshot(`
      [
        "511 x 572",
        "shape box0 text=Ada fill=#d9c2ff shape=person x=35 y=0 w=100 h=120",
        "shape box1 text=Use it fill=#ffffff shape=ellipse x=0 y=204 w=180 h=80",
        "shape box2 text=Part fill=#ffffff shape=component x=28 y=368 w=140 h=60",
        "shape box3 text=Port fill=#ffffff shape=junction x=72 y=512 w=60 h=60",
        "shape box4 text=Store fill=#b5d6ff shape=cylinder x=183 y=30 w=140 h=60",
        "shape box5 text=Jobs fill=#ffffff shape=storedData x=371 y=30 w=140 h=60",
        "connector  from=box0 to=box1 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box1 to=box2 fromSide=bottom toSide=top text=uses dashed=true strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box2 to=box3 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=none endHead=none",
      ]
    `);
  });

  it("AC-2: a mind map and a flowchart", () => {
    expect(all("mindmap\n  root((Goal))\n    One\n      Deep\n    [Two]\n    {{Three}}\n    ))Bang((\n    )Cloud(")).toMatchInlineSnapshot(`
      [
        "668 x 577",
        "shape box0 text=Goal fill=#d9c2ff shape=ellipse x=0 y=244 w=180 h=80",
        "shape box1 text=One fill=#e6e6e1 shape=round x=284 y=0 w=140 h=60",
        "shape box2 text=Deep fill=#ffffff shape=round x=528 y=15 w=140 h=60",
        "shape box3 text=Two fill=#e6e6e1 shape=rect x=284 y=133 w=140 h=60",
        "shape box4 text=Three fill=#e6e6e1 shape=hexagon x=264 y=241 w=180 h=80",
        "shape box5 text=Bang fill=#e6e6e1 shape=cloud x=264 y=369 w=180 h=80",
        "shape box6 text=Cloud fill=#e6e6e1 shape=cloud x=264 y=497 w=180 h=80",
        "connector  from=box0 to=box1 fromSide=right toSide=left text= dashed=false strokeWidth=4 startHead=none endHead=none route=curved",
        "connector  from=box1 to=box2 fromSide=right toSide=left text= dashed=false strokeWidth=2 startHead=none endHead=none route=curved",
        "connector  from=box0 to=box3 fromSide=right toSide=left text= dashed=false strokeWidth=4 startHead=none endHead=none route=curved",
        "connector  from=box0 to=box4 fromSide=right toSide=left text= dashed=false strokeWidth=4 startHead=none endHead=none route=curved",
        "connector  from=box0 to=box5 fromSide=right toSide=left text= dashed=false strokeWidth=4 startHead=none endHead=none route=curved",
        "connector  from=box0 to=box6 fromSide=right toSide=left text= dashed=false strokeWidth=4 startHead=none endHead=none route=curved",
      ]
    `);
    expect(all("flowchart LR\nA[One] -->|yes| B(Two)\nB -.-> C{Three}\nC ==> A\nsubgraph G\nD((Four)) --- E[(Five)]\nend\nA <--> D")).toMatchInlineSnapshot(`
      [
        "708 x 244",
        "shape box0 text=One fill=#ffffff shape=rect x=0 y=85 w=140 h=60",
        "shape box1 text=Two fill=#ffffff shape=round x=244 y=0 w=140 h=60",
        "shape box2 text=Three fill=#ffe58a shape=diamond x=488 y=21 w=220 h=100",
        "shape box3 text=Four fill=#ffffff shape=ellipse x=224 y=164 w=180 h=80",
        "shape box4 text=Five fill=#b5d6ff shape=cylinder x=528 y=174 w=140 h=60",
        "connector  from=box0 to=box1 fromSide=right toSide=left text=yes dashed=false strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box1 to=box2 fromSide=right toSide=left text= dashed=true strokeWidth=2 startHead=none endHead=arrow",
        "connector  from=box2 to=box0 fromSide=bottom toSide=bottom text= dashed=false strokeWidth=4 startHead=none endHead=arrow",
        "connector  from=box3 to=box4 fromSide=right toSide=left text= dashed=false strokeWidth=2 startHead=none endHead=none",
        "connector  from=box0 to=box3 fromSide=right toSide=left text= dashed=false strokeWidth=2 startHead=arrow endHead=arrow",
      ]
    `);
  });

  it("AC-1, AC-2: a word counts only where it starts or ends a line of a class diagram", () => {
    expect(each("classDiagram\nclass Base", [
      "xclass A", "abstract   class A", "abstract A", "ABSTRACT A", "class   A", "class A   extends   B", "class A extends B , C", "class A extends B,,C", "class A extends B   implements   D , E", "class A   <<x y>>", "class A  #red", 'class A   ["L m"]', 'class "Long one"   as   B', "class A as B", 'class A as "B c"', "class A junk", "class A:::big", "class A   implements B",
      "<<kind>>A", "<<kind>>   A", "<<  kind  >> A", "x <<kind>> A", "() Ball", "()Ball", "()   Ball", "() Ball x", '()   "Two words"', "() B-c", "A~B~ : x", "x A : y", "A: m", "A   :   m", '"Long one" : m', "-A : m", "A-b : m",
      "class A {\n{field} x\na {static} y\n{abstract}   z()\nf()$\ng()*\nh $ i\na -- b\n-- title --\n..\n}", "class A {\n<<service>>\n<<two>> words\nx <<no>>\n}", "class A~T~ {\nList~int~ all\n}\nA --> Base", "class A<T> {\n}\nA --> Base", "class A { }", "class A{}", "class A   {   }", "class {} A",
      "namespace N {\nclass A\n}", "anamespace N {\nclass A\n}", "package P {\n}", "folder {\nclass A\n}", "A --> B {}",
    ])).toMatchInlineSnapshot(`
      [
        "xclass A => line 3 is not a box or a link",
        "abstract   class A => 328x80 classBox[Base] classBox[«abstract»/A] +0",
        "abstract A => 328x80 classBox[Base] classBox[«abstract»/A] +0",
        "ABSTRACT A => 328x80 classBox[Base] classBox[«abstract»/A] +0",
        "class   A => 328x60 classBox[Base] classBox[A] +0",
        "class A   extends   B => 328x204 classBox[Base] classBox[A] classBox[B] +1",
        "class A extends B , C => 1080x204 classBox[Base] classBox[A] classBox[B] classBox[C] +2",
        "class A extends B,,C => 1080x204 classBox[Base] classBox[A] classBox[B] classBox[C] +2",
        "class A extends B   implements   D , E => 1879x204 classBox[Base] classBox[A] classBox[B] classBox[D] classBox[E] +3",
        "class A   <<x y>> => 328x80 classBox[Base] classBox[«x y»/A] +0",
        "class A  #red => 328x60 classBox[Base] classBox[A] +0",
        "class A   ["L m"] => 328x60 classBox[Base] classBox[L m] +0",
        "class "Long one"   as   B => 328x60 classBox[Base] classBox[Long one] +0",
        "class A as B => 328x60 classBox[Base] classBox[B] +0",
        "class A as "B c" => 328x60 classBox[Base] classBox[B c] +0",
        "class A junk => line 3 is not a box or a link",
        "class A:::big => 328x60 classBox[Base] classBox[A] +0",
        "class A   implements B => 328x204 classBox[Base] classBox[A] classBox[B] +1",
        "<<kind>>A => 328x80 classBox[Base] classBox[«kind»/A] +0",
        "<<kind>>   A => 328x80 classBox[Base] classBox[«kind»/A] +0",
        "<<  kind  >> A => 328x80 classBox[Base] classBox[«kind»/A] +0",
        "x <<kind>> A => line 3 is not a box or a link",
        "() Ball => 328x60 classBox[Base] classBox[Ball] +0",
        "()Ball => 328x60 classBox[Base] classBox[Ball] +0",
        "()   Ball => 328x60 classBox[Base] classBox[Ball] +0",
        "() Ball x => line 3 is not a box or a link",
        "()   "Two words" => 328x60 classBox[Base] classBox[Two words] +0",
        "() B-c => 328x204 classBox[Base] classBox[B] classBox[c] +1",
        "A~B~ : x => 328x160 classBox[Base] classBox[A<B>/--/x/--/] +0",
        "x A : y => line 3 is not a box or a link",
        "A: m => 328x160 classBox[Base] classBox[A/--/m/--/] +0",
        "A   :   m => 328x160 classBox[Base] classBox[A/--/m/--/] +0",
        ""Long one" : m => 328x160 classBox[Base] classBox[Long one/--/m/--/] +0",
        "-A : m => line 3 is not a box or a link",
        "A-b : m => 328x204 classBox[Base] classBox[A] classBox[b] -[m] +1",
        "class A { / {field} x / a {static} y / {abstract}   z() / f()$ / g()* / h $ i / a -- b / -- title -- / .. / } => 328x260 classBox[Base] classBox[A/--/x/a {static} y/h $ i/a -- b/--/z()/f()/g()] +0",
        "class A { / <<service>> / <<two>> words / x <<no>> / } => 348x200 classBox[Base] classBox[«service»/A/--/<<two>> words/x <<no>>/--/] +0",
        "class A~T~ { / List~int~ all / } / A --> Base => 160x304 classBox[Base] classBox[A<T>/--/List<int> all/--/] +1",
        "class A<T> { / } / A --> Base => line 3 is not a box or a link",
        "class A { } => 328x60 classBox[Base] classBox[A] +0",
        "class A{} => 328x60 classBox[Base] classBox[A] +0",
        "class A   {   } => 328x60 classBox[Base] classBox[A] +0",
        "class {} A => line 3 is not a box or a link",
        "namespace N { / class A / } => 328x60 classBox[Base] classBox[A] +0",
        "anamespace N { / class A / } => line 3 is not a box or a link",
        "package P { / } => 140x60 classBox[Base] +0",
        "folder { / class A / } => 328x60 classBox[Base] classBox[A] +0",
        "A --> B {} => 328x204 classBox[Base] classBox[A] classBox[B] +1",
      ]
    `);
  });

  it("AC-2: what means nothing ends where it says so", () => {
    expect(each("@startuml\nclass Base", [
      "legend\nclass no\nthe end legend\nend legends\nclass no\nendlegend\nclass Yes", "my legend\nclass Yes", "legend left\nx\nend legend", "LEGEND\nx\nEND LEGEND",
      "note left of Base\nclass no\nthe end note\nend notes\nclass no\nend note\nclass Yes", "note left of Base\nclass no\nendnote\nclass Yes", "hnote left of Base\nx\nendhnote", "rnote left of Base\nx\nendrnote", 'note "Words" as N1', "note as N2\nx\nend note", "note   left of Base : words", "note left of Base {\nclass no\n}", "anote left of Base",
      "skinparam class {\nclass no\nx }\n} y\nclass no\n}\nclass Yes", "my skinparam class {\nx\n}", "skinparam class {x", "<style>\nclass no\nx </style>\n</style> x\nclass no\n</style>\nclass Yes", "x <style>",
      "left to right direction\nBase --> A", "left to right directions\nBase --> A", "go left to right direction\nBase --> A", "direction   LR\nBase --> A", "direction RL\nBase --> A", "direction LR x\nBase --> A", "top to bottom direction\nBase --> A",
      "hide   empty members", "hideous thing", "I hide it", "title The plan", "title", "autonumber", "autonumber x", "newpage", "allow_mixing", "together {\nclass A\n}", "together{\nclass A\n}", "together\nclass A", "together x", "!theme plain", "'x", "x 'y", "%%x", "accTitle: x", "scale   2", "url of Base", "left header x", "--", "||",
    ], "\n@enduml")).toMatchInlineSnapshot(`
      [
        "legend / class no / the end legend / end legends / class no / endlegend / class Yes => 328x60 classBox[Base] classBox[Yes] +0",
        "my legend / class Yes => line 3 is not a box or a link",
        "legend left / x / end legend => 140x60 classBox[Base] +0",
        "LEGEND / x / END LEGEND => 140x60 classBox[Base] +0",
        "note left of Base / class no / the end note / end notes / class no / end note / class Yes => 328x60 classBox[Base] classBox[Yes] +0",
        "note left of Base / class no / endnote / class Yes => 328x60 classBox[Base] classBox[Yes] +0",
        "hnote left of Base / x / endhnote => 140x60 classBox[Base] +0",
        "rnote left of Base / x / endrnote => 140x60 classBox[Base] +0",
        "note "Words" as N1 => 140x60 classBox[Base] +0",
        "note as N2 / x / end note => 140x60 classBox[Base] +0",
        "note   left of Base : words => 140x60 classBox[Base] +0",
        "note left of Base { / class no / } => 328x60 classBox[Base] classBox[no] +0",
        "anote left of Base => line 3 is not a box or a link",
        "skinparam class { / class no / x } / } y / class no / } / class Yes => 328x60 classBox[Base] classBox[Yes] +0",
        "my skinparam class { / x / } => line 3 is not a box or a link",
        "skinparam class {x => 140x60 classBox[Base] +0",
        "<style> / class no / x </style> / </style> x / class no / </style> / class Yes => 328x60 classBox[Base] classBox[Yes] +0",
        "x <style> => line 3 is not a box or a link",
        "left to right direction / Base --> A => 364x60 classBox[Base] classBox[A] +1",
        "left to right directions / Base --> A => line 3 is not a box or a link",
        "go left to right direction / Base --> A => line 3 is not a box or a link",
        "direction   LR / Base --> A => 364x60 classBox[Base] classBox[A] +1",
        "direction RL / Base --> A => 364x60 classBox[Base] classBox[A] +1",
        "direction LR x / Base --> A => 140x204 classBox[Base] classBox[A] +1",
        "top to bottom direction / Base --> A => 140x204 classBox[Base] classBox[A] +1",
        "hide   empty members => 140x60 classBox[Base] +0",
        "hideous thing => line 3 is not a box or a link",
        "I hide it => line 3 is not a box or a link",
        "title The plan => 140x60 classBox[Base] +0",
        "title => line 3 is not a box or a link",
        "autonumber => 140x60 classBox[Base] +0",
        "autonumber x => line 3 is not a box or a link",
        "newpage => 140x60 classBox[Base] +0",
        "allow_mixing => 140x60 classBox[Base] +0",
        "together { / class A / } => 328x60 classBox[Base] classBox[A] +0",
        "together{ / class A / } => 328x60 classBox[Base] classBox[A] +0",
        "together / class A => 328x60 classBox[Base] classBox[A] +0",
        "together x => line 3 is not a box or a link",
        "!theme plain => 140x60 classBox[Base] +0",
        "'x => 140x60 classBox[Base] +0",
        "x 'y => line 3 is not a box or a link",
        "%%x => 140x60 classBox[Base] +0",
        "accTitle: x => 140x60 classBox[Base] +0",
        "scale   2 => 140x60 classBox[Base] +0",
        "url of Base => 140x60 classBox[Base] +0",
        "left header x => 140x60 classBox[Base] +0",
        "-- => 140x60 classBox[Base] +0",
        "|| => 140x60 classBox[Base] +0",
      ]
    `);
  });

  it("AC-1, AC-2: states, entities, and parts take the same care", () => {
    expect(each("stateDiagram-v2\nBase", [
      "xstate A", "state   A", "state A   as   B", 'state "Long one"   as   B', 'state A as "Long one"', "state A   <<choice>>", "state A   <<fork>>", "state A   <<join>>", "state A <<other>>", "state A   #red", "state A   :   words here", "state A junk", "state A-b", "A", "A :   words here", "A   : words", "A : ", "x A : y", "A b", "state A {\nB --> C\n}", "state A {\n[*] --> C\nC --> [*]\n}", "A --> [H]", "state A {\n}",
    ])).toMatchInlineSnapshot(`
      [
        "xstate A => line 3 is not a box or a link",
        "state   A => 328x60 round[Base] round[A] +0",
        "state A   as   B => 328x60 round[Base] round[B] +0",
        "state "Long one"   as   B => 328x60 round[Base] round[Long one] +0",
        "state A as "Long one" => 328x60 round[Base] round[Long one] +0",
        "state A   <<choice>> => 248x60 round[Base] diamond[] +0",
        "state A   <<fork>> => 308x60 round[Base] rect[] +0",
        "state A   <<join>> => 308x60 round[Base] rect[] +0",
        "state A <<other>> => 328x60 round[Base] round[A] +0",
        "state A   #red => 328x60 round[Base] round[A] +0",
        "state A   :   words here => 328x80 round[Base] round[A/words here] +0",
        "state A junk => line 3 is not a box or a link",
        "state A-b => line 3 is not a box or a link",
        "A => 328x60 round[Base] round[A] +0",
        "A :   words here => 328x60 round[Base] round[words here] +0",
        "A   : words => 328x60 round[Base] round[words] +0",
        "A :  => line 3 is not a box or a link",
        "x A : y => line 3 is not a box or a link",
        "A b => line 3 is not a box or a link",
        "state A { / B --> C / } => 328x204 round[Base] round[B] round[C] +1",
        "state A { / [*] --> C / C --> [*] / } => 270x312 round[Base] ellipse[] round[C] eventEnd[] +2",
        "A --> [H] => 328x168 round[Base] round[A] eventEnd[] +1",
        "state A { / } => 140x60 round[Base] +0",
      ]
    `);
    expect(each("@startuml\n[*] --> Base", ["A : one\nA : two", "state A : one", "state A {\nB : x\n}\nA --> Base"], "\n@enduml")).toMatchInlineSnapshot(`
      [
        "A : one / A : two => 270x244 ellipse[] round[Base] round[A/one/two] +1",
        "state A : one => 270x224 ellipse[] round[Base] round[A/one] +1",
        "state A { / B : x / } / A --> Base => 400x224 ellipse[] round[Base] round[A] round[B/x] +2",
      ]
    `);
    expect(each("erDiagram\nBASE", [
      'A   [Long one]', 'A ["Long one"]', '"Long one"', "A-B", "x A [b] c", "A [b] c", 'A {\nint id   "the key"\nint other "x" more\n}', "A {\n}", "A one to many B : has", "A }o..o{ B : x",
    ])).toMatchInlineSnapshot(`
      [
        "A   [Long one] => 328x60 classBox[BASE] classBox[Long one] +0",
        "A ["Long one"] => 328x60 classBox[BASE] classBox[Long one] +0",
        ""Long one" => 328x60 classBox[BASE] classBox[Long one] +0",
        "A-B => 328x60 classBox[BASE] classBox[A-B] +0",
        "x A [b] c => line 3 is not a box or a link",
        "A [b] c => line 3 is not a box or a link",
        "A { / int id   "the key" / int other "x" more / } => 388x120 classBox[BASE] classBox[A/--/int id (the key)/int other "x" more] +0",
        "A { / } => 328x60 classBox[BASE] classBox[A] +0",
        "A one to many B : has => line 3 is not a box or a link",
        "A }o..o{ B : x => 328x204 classBox[BASE] classBox[A] classBox[B] -[x] +1",
      ]
    `);
    expect(each("@startuml\n[Base]", [
      "actor Ada", "xactor Ada", "actor   Ada   as   A", 'actor "Ada B" as A', 'actor A as "Ada B"', "actor A   <<x>>", "actor A   #red", "actor A junk", "actor/ Ada", "usecase (Use it)", "usecase U as (Use it)", "component [Part one] as P", "actor :Ada B:", "stack S", "collections S", "hexagon H", "label L", "storage S", "cloud C", "node N", "file F", "person P", "control C", "queue Q", "agent A",
      "[Part]   as   P", "x [Part]", "[Part] x", "[Part]   <<x>>", "[Part]   #red", "(Use it)   as   U", "(Use it) as (Other)", ":Ada B:   as   A", ":Ada B: --> [Base]", '()   "Port one"   as   P', "() Port", "()Port", "x() Port --> [Base]", "a (b) --> [Base]", "( ) --> [Base]",
      "node N {\n[In]\n}", "node N{\n[In]\n}\nN --> [Base]", "node N   {\n[In]\n}\nN --> [Base]", 'other "Name" {\n[In]\n}', 'other   "Name"   {\n[In]\n}', 'other "" {\n[In]\n}', "other {\n[In]\n}", "other two {\n[In]\n}", "other {\n[In]", "}",
    ], "\n@enduml")).toMatchInlineSnapshot(`
      [
        "actor Ada => 288x120 component[Base] person[Ada] +0",
        "xactor Ada => line 3 is not a box or a link",
        "actor   Ada   as   A => 288x120 component[Base] person[Ada] +0",
        "actor "Ada B" as A => 288x120 component[Base] person[Ada B] +0",
        "actor A as "Ada B" => 288x120 component[Base] person[Ada B] +0",
        "actor A   <<x>> => 288x120 component[Base] person[A] +0",
        "actor A   #red => 288x120 component[Base] person[A] +0",
        "actor A junk => line 3 is not a box or a link",
        "actor/ Ada => 288x120 component[Base] person[Ada] +0",
        "usecase (Use it) => 368x80 component[Base] ellipse[Use it] +0",
        "usecase U as (Use it) => 368x80 component[Base] ellipse[Use it] +0",
        "component [Part one] as P => 328x60 component[Base] component[Part one] +0",
        "actor :Ada B: => 288x120 component[Base] person[Ada B] +0",
        "stack S => 328x60 component[Base] documents[S] +0",
        "collections S => line 2 is not a message",
        "hexagon H => 368x80 component[Base] hexagon[H] +0",
        "label L => 328x60 component[Base] rect[L] +0",
        "storage S => 328x60 component[Base] cylinder[S] +0",
        "cloud C => 368x80 component[Base] cloud[C] +0",
        "node N => 328x60 component[Base] cube[N] +0",
        "file F => 328x60 component[Base] document[F] +0",
        "person P => 288x120 component[Base] person[P] +0",
        "control C => line 2 is not a message",
        "queue Q => 328x60 component[Base] storedData[Q] +0",
        "agent A => 328x60 component[Base] rect[A] +0",
        "[Part]   as   P => 328x60 component[Base] component[Part] +0",
        "x [Part] => line 3 is not a box or a link",
        "[Part] x => line 3 is not a box or a link",
        "[Part]   <<x>> => 328x60 component[Base] component[Part] +0",
        "[Part]   #red => 328x60 component[Base] component[Part] +0",
        "(Use it)   as   U => 368x80 component[Base] ellipse[Use it] +0",
        "(Use it) as (Other) => line 3 is not a box or a link",
        ":Ada B:   as   A => 288x120 component[Base] person[Ada B] +0",
        ":Ada B: --> [Base] => 140x264 component[Base] person[Ada B] +1",
        "()   "Port one"   as   P => 248x60 component[Base] junction[Port one] +0",
        "() Port => 248x60 component[Base] junction[Port] +0",
        "()Port => 248x60 component[Base] junction[Port] +0",
        "x() Port --> [Base] => line 3 is not a box or a link",
        "a (b) --> [Base] => line 3 is not a box or a link",
        "( ) --> [Base] => 180x224 component[Base] ellipse[] +1",
        "node N { / [In] / } => 328x60 component[Base] component[In] +0",
        "node N{ / [In] / } / N --> [Base] => 328x204 component[Base] cube[N] component[In] +1",
        "node N   { / [In] / } / N --> [Base] => 328x204 component[Base] cube[N] component[In] +1",
        "other "Name" { / [In] / } => 328x60 component[Base] component[In] +0",
        "other   "Name"   { / [In] / } => 328x60 component[Base] component[In] +0",
        "other "" { / [In] / } => 328x60 component[Base] component[In] +0",
        "other { / [In] / } => 328x60 component[Base] component[In] +0",
        "other two { / [In] / } => line 3 is not a box or a link",
        "other { / [In] => a { has no }",
        "} => line 3 closes nothing",
      ]
    `);
  });

  it("AC-1, AC-2: a sequence takes the same care, and ends at its limits", () => {
    expect(each("sequenceDiagram\nA->>B: hi", [
      "say loop x", "loop   x   y\nend", "loop\nend", "LOOP x\nA->>B: y\nEND", "loopy x", "my else", "alt x\nmy else\nend", "alt x\nelse   y   z\nend", "alt x\nelse\nend", "par x\nand y\nend", "critical x\noption y\nend", "opt x\nelsewhere\nend", "box Blue\nparticipant C\nend box", "box\nparticipant C\nend", "rect rgb(1,2,3)\nA->>B: y\nend", "the end", "end", "loop x", "group\nend", "group Own\nend",
      "do return x", "return   x  y", "return", "return -> B: x", "return-> B: x", "returned x", "Note left of A\nthe end note\nend notes\nx\nend note", "Note left of A\nx\nendnote", "Note left of A\nx\nendhnote", "Note left of A\nx\nendrnote", "Note left of A\nx\nendxnote", "Note left: x", "Note right: x", "Note over A , B: x", "Note over C: x", "Note across: x", "Note under A: x", "Note left of A",
      "== Later ==", "==Later==", "x == Later ==", "== Later == x", "==   Later   ===", "title x", "title", "the title x", "title->>B: x", "%% x", "x %% y", "accTitle: x", "activate A", "destroy A", "links A: {}", "link->>B: x", "...", "|||",
      'participant "A b" as C', 'participant C as "A b"', "participant C as A b", 'participant C"', "->> : x", "->>B: x", "A->>: x", "[->>B: x", "B->>]: x", "?->>B: x", "B-x A", "B-)A: x", "B<<->>A: x", "o->>A: x", "Ax->>B: x", "A->B: x", "A-->B: x", "A--xB: x",
    ])).toMatchInlineSnapshot(`
      [
        "say loop x => line 3 is not a message",
        "loop   x   y / end => 398x232 rect[] -[loop: x   y] round[A] round[B] -[hi] +3",
        "loop / end => 398x232 rect[] -[loop] round[A] round[B] -[hi] +3",
        "LOOP x / A->>B: y / END => 398x288 rect[] -[loop: x] round[A] round[B] -[hi] -[y] +4",
        "loopy x => line 3 is not a message",
        "my else => line 3 is not a message",
        "alt x / my else / end => line 4 is not a message",
        "alt x / else   y   z / end => 398x268 rect[] -[alt: x] -[y   z] round[A] round[B] -[hi] +4",
        "alt x / else / end => 398x268 rect[] -[alt: x] -[else] round[A] round[B] -[hi] +4",
        "par x / and y / end => 398x268 rect[] -[par: x] -[y] round[A] round[B] -[hi] +4",
        "critical x / option y / end => 398x268 rect[] -[critical: x] -[y] round[A] round[B] -[hi] +4",
        "opt x / elsewhere / end => line 4 is not a message",
        "box Blue / participant C / end box => 578x184 round[A] round[B] round[C] -[hi] +4",
        "box / participant C / end => 578x184 round[A] round[B] round[C] -[hi] +4",
        "rect rgb(1,2,3) / A->>B: y / end => 398x240 round[A] round[B] -[hi] -[y] +4",
        "the end => line 3 is not a message",
        "end => line 3 closes nothing",
        "loop x => a block has no end",
        "group / end => 398x232 rect[] -[] round[A] round[B] -[hi] +3",
        "group Own / end => 398x232 rect[] -[Own] round[A] round[B] -[hi] +3",
        "do return x => line 3 is not a message",
        "return   x  y => 398x240 round[A] round[B] -[hi] -[x  y] +4",
        "return => 398x240 round[A] round[B] -[hi] +4",
        "return -> B: x => 578x240 round[A] round[B] round[return] -[hi] -[x] +5",
        "return-> B: x => 578x240 round[A] round[B] round[return] -[hi] -[x] +5",
        "returned x => line 3 is not a message",
        "Note left of A / the end note / end notes / x / end note => 398x308 round[A] round[B] -[hi] noteCorner[the end note/end notes/x] +3",
        "Note left of A / x / endnote => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note left of A / x / endhnote => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note left of A / x / endrnote => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note left of A / x / endxnote => a note has no end",
        "Note left: x => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note right: x => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note over A , B: x => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note over C: x => 578x268 round[A] round[B] round[C] -[hi] noteCorner[x] +4",
        "Note across: x => 398x268 round[A] round[B] -[hi] noteCorner[x] +3",
        "Note under A: x => line 3 is not a message",
        "Note left of A => a note has no end",
        "== Later == => 398x216 -[Later] round[A] round[B] -[hi] +4",
        "==Later== => 398x216 -[Later] round[A] round[B] -[hi] +4",
        "x == Later == => line 3 is not a message",
        "== Later == x => line 3 is not a message",
        "==   Later   === => 398x216 -[Later] round[A] round[B] -[hi] +4",
        "title x => 398x184 round[A] round[B] -[hi] +3",
        "title => 398x184 round[A] round[B] -[hi] +3",
        "the title x => line 3 is not a message",
        "title->>B: x => 578x240 round[A] round[B] round[title] -[hi] -[x] +5",
        "%% x => 398x184 round[A] round[B] -[hi] +3",
        "x %% y => line 3 is not a message",
        "accTitle: x => 398x184 round[A] round[B] -[hi] +3",
        "activate A => 398x184 round[A] round[B] -[hi] +3",
        "destroy A => 398x184 round[A] round[B] -[hi] +3",
        "links A: {} => 398x184 round[A] round[B] -[hi] +3",
        "link->>B: x => 578x240 round[A] round[B] round[link] -[hi] -[x] +5",
        "... => 398x184 round[A] round[B] -[hi] +3",
        "||| => 398x184 round[A] round[B] -[hi] +3",
        "participant "A b" as C => 578x184 round[A] round[B] round[A b] -[hi] +4",
        "participant C as "A b" => 578x184 round[A] round[B] round[A b] -[hi] +4",
        "participant C as A b => 578x184 round[A] round[B] round[A b] -[hi] +4",
        "participant C" => line 3 is not a message",
        "->> : x => line 3 is not a message",
        "->>B: x => 398x268 round[A] round[B] -[hi] -[x] +4",
        "A->>: x => 398x268 round[A] round[B] -[hi] -[x] +4",
        "[->>B: x => 398x268 round[A] round[B] -[hi] -[x] +4",
        "B->>]: x => 398x268 round[A] round[B] -[hi] -[x] +4",
        "?->>B: x => 398x268 round[A] round[B] -[hi] -[x] +4",
        "B-x A => 398x240 round[A] round[B] -[hi] +4",
        "B-)A: x => 398x240 round[A] round[B] -[hi] -[x] +4",
        "B<<->>A: x => 398x240 round[A] round[B] -[hi] -[x] +4",
        "o->>A: x => 578x240 round[A] round[B] round[o] -[hi] -[x] +5",
        "Ax->>B: x => 578x240 round[A] round[B] round[Ax] -[hi] -[x] +5",
        "A->B: x => 398x240 round[A] round[B] -[hi] -[x] +4",
        "A-->B: x => 398x240 round[A] round[B] -[hi] -[x] +4",
        "A--xB: x => 398x240 round[A] round[B] -[hi] -[x] +4",
      ]
    `);
    const steps = (count: number) => brief(`sequenceDiagram\n${"A->>B: x\n".repeat(count)}`);
    expect([steps(300).slice(-4), steps(301)]).toEqual(["+302", "a sequence holds at most 30 participants and 300 steps"]);
    const actors = (count: number) => brief(`sequenceDiagram\n${Array.from({ length: count }, (_, i) => `participant P${i}\n`).join("")}`);
    expect([actors(30).slice(-3), actors(31)]).toEqual(["+30", "a sequence holds at most 30 participants and 300 steps"]);
    const long = (count: number) => brief(`sequenceDiagram\nA->>B:${"x".repeat(count - 6)}`);
    expect([long(2000).slice(-2), long(2001)]).toEqual(["+3", "line 2 is too long"]);
    expect(["participant A", "the participant", "autonumber", "== x ==", "x == y ==", "A -> B"].map(isSequenceLine)).toEqual([true, false, true, true, false, false]);
    const whole = (count: number) => brief("sequenceDiagram\nA->>B: x".padEnd(count));
    expect([whole(MAX_DIAGRAM_TEXT), whole(MAX_DIAGRAM_TEXT + 1)]).toEqual(["398x184 round[A] round[B] -[x] +3", "a diagram holds at most 20000 characters"]);
  });

  it("AC-1, AC-2: trees and flowcharts take the same care", () => {
    expect(each("mindmap", [
      "  root\n    a((b)) c", "  root\n    c a((b))", "  root\n    ((b))", "  root\n    id))b((", "  root\n    id)b(", "  root\n    x )b(", "  root\n    id{{b}}", "  root\n    {{b}} x", "  root\n    id{{b}} x", "  root\n    id[b] x", "  root\n    id(b)", "  root %% x\n    a %% y", "  root\n    a:::big one", "  root\n    a:::big!", "  root\n    :::big\n    a", "  root\n\ta\n\t\tb\n\tc\n\t  d\n\t    e", "  one\n  two",
    ])).toMatchInlineSnapshot(`
      [
        "  root /     a((b)) c => 364x60 round[root] round[a((b)) c] +1",
        "  root /     c a((b)) => 364x60 round[root] round[c a((b))] +1",
        "  root /     ((b)) => 404x80 round[root] ellipse[b] +1",
        "  root /     id))b(( => 404x80 round[root] cloud[b] +1",
        "  root /     id)b( => 404x80 round[root] cloud[b] +1",
        "  root /     x )b( => 364x60 round[root] round[x )b(] +1",
        "  root /     id{{b}} => 404x80 round[root] hexagon[b] +1",
        "  root /     {{b}} x => 364x60 round[root] round[{{b}} x] +1",
        "  root /     id{{b}} x => 364x60 round[root] round[id{{b}} x] +1",
        "  root /     id[b] x => 364x60 round[root] round[id[b] x] +1",
        "  root /     id(b) => 364x60 round[root] round[b] +1",
        "  root %% x /     a %% y => 364x60 round[root] round[a] +1",
        "  root /     a:::big one => 364x60 round[root] round[a] +1",
        "  root /     a:::big! => 364x60 round[root] round[a:::big!] +1",
        "  root /     :::big /     a => 364x60 round[root] round[a] +1",
        "  root / 	a / 		b / 	c / 	  d / 	    e => 812x168 round[root] round[a] round[b] round[c] round[d] round[e] +5",
        "  one /   two => a mind map has one middle",
      ]
    `);
    expect(each("@startmindmap", ["* root\n** a\n*** b\n**_ c", "* root\n * a\n  * b", "* root\n  * a\n  x * b", "*[#red] root\n**[#blue] a", "+ root\n++ a\n-- b", "# root\n## a", "* root\nleft side\n** a\ntitle x\n@x", "* root\nword"], "\n@endmindmap")).toMatchInlineSnapshot(`
      [
        "* root / ** a / *** b / **_ c => 588x168 round[root] round[a] round[b] rect[c] +3",
        "* root /  * a /   * b => 588x60 round[root] round[a] round[b] +2",
        "* root /   * a /   x * b => line 4 is not a branch",
        "*[#red] root / **[#blue] a => 364x60 round[root] round[a] +1",
        "+ root / ++ a / -- b => 364x168 round[root] round[a] round[b] +2",
        "# root / ## a => 364x60 round[root] round[a] +1",
        "* root / left side / ** a / title x / @x => 364x60 round[root] round[a] +1",
        "* root / word => line 3 is not a branch",
      ]
    `);
    expect(each("flowchart TD", [
      "A-->B", "A -.-> B", "A -...-> B", "A ==> B", "A ====> B", "A --o B", "A --x B", "A --x|t| B", "A --- B", "A ---- B", "A --  two words  --> B", "A --two--> B", "A == two ==> B", "A -. two .-> B", "A -. two ...-> B", "A <-- two --> B", "A <-.-> B", "A <==> B", "A → B", "A:::big --> B", 'A["quoted -- text"] --> B', 'A["x] --> B', "A[x --> B", "classDef x fill:red", "my classDef x", "subgraph", "subgraph x\nA\nend", "the end", "end", "A --> B %% x", "A & B --> C", "style A fill:red", "classes", "click A x", "A{{x}}", "A>x]", "A((x))", "A(((x)))", "A[/x/]", "A[(x)]", "A([x])", "A[[x]]",
    ])).toMatchInlineSnapshot(`
      [
        "A-->B => 140x204 rect[A] rect[B] +1",
        "A -.-> B => 140x204 rect[A] rect[B] +1",
        "A -...-> B => 140x204 rect[A] rect[B] +1",
        "A ==> B => 140x204 rect[A] rect[B] +1",
        "A ====> B => 140x204 rect[A] rect[B] +1",
        "A --o B => 140x204 rect[A] rect[B] +1",
        "A --x B => 140x204 rect[A] rect[B] +1",
        "A --x|t| B => 140x204 rect[A] rect[B] -[t] +1",
        "A --- B => 140x204 rect[A] rect[B] +1",
        "A ---- B => 140x204 rect[A] rect[B] +1",
        "A --  two words  --> B => 140x204 rect[A] rect[B] -[two words] +1",
        "A --two--> B => 140x204 rect[A] rect[B] -[two] +1",
        "A == two ==> B => 140x204 rect[A] rect[B] -[two] +1",
        "A -. two .-> B => 140x204 rect[A] rect[B] -[two] +1",
        "A -. two ...-> B => 140x204 rect[A] rect[B] -[two] +1",
        "A <-- two --> B => 140x204 rect[A] rect[B] -[two] +1",
        "A <-.-> B => 140x204 rect[A] rect[B] +1",
        "A <==> B => 140x204 rect[A] rect[B] +1",
        "A → B => 140x204 rect[A] rect[B] +1",
        "A:::big --> B => 140x204 rect[A] rect[B] +1",
        "A["quoted -- text"] --> B => 160x204 rect[quoted -- text] rect[B] +1",
        "A["x] --> B => line 2 is not a box or a link",
        "A[x --> B => line 2 is not a box or a link",
        "classDef x fill:red => the text holds no box",
        "my classDef x => line 2 is not a box or a link",
        "subgraph => the text holds no box",
        "subgraph x / A / end => 140x60 rect[A] +0",
        "the end => line 2 is not a box or a link",
        "end => the text holds no box",
        "A --> B %% x => 140x204 rect[A] rect[B] +1",
        "A & B --> C => 328x204 rect[A] rect[B] rect[C] +2",
        "style A fill:red => the text holds no box",
        "classes => 140x60 rect[classes] +0",
        "click A x => the text holds no box",
        "A{{x}} => 180x80 hexagon[x] +0",
        "A>x] => line 2 is not a box or a link",
        "A((x)) => 180x80 ellipse[x] +0",
        "A(((x))) => line 2 is not a box or a link",
        "A[/x/] => 180x80 parallelogram[x] +0",
        "A[(x)] => 140x60 cylinder[x] +0",
        "A([x]) => 140x60 round[x] +0",
        "A[[x]] => 140x60 rect[x] +0",
      ]
    `);
    expect(["flowchart   LR\nA-->B", "flowchart\nA-->B", "graph RL\nA-->B", "flowchart LRx\nA-->B", "graph BT\nA-->B"].map(brief)).toMatchInlineSnapshot(`
      [
        "364x60 rect[A] rect[B] +1",
        "140x204 rect[A] rect[B] +1",
        "364x60 rect[A] rect[B] +1",
        "line 1 is not a box or a link",
        "140x204 rect[A] rect[B] +1",
      ]
    `);
  });

  it("AC-1, AC-2: the start of the text and the kind of its lines decide", () => {
    expect([
      "\ufeffsequenceDiagram\nA->>B: x", "---\ntitle: x\n---\nsequenceDiagram\nA->>B", "---\ntitle: x\n---\nsequenceDiagram\nA->>B\nwrong", "x\n---\na\n---\nsequenceDiagram\nA->>B", "%%{init: {\n'a': 1}}%%\nsequenceDiagram\nA->>B\nwrong", "%%{init}%%\nmindmap\n  a", "%% x\nsequenceDiagram\nA->>B", "sequenceDiagram;\nA->>B", "sequenceDiagram\nA->>B: x   %% more", "sequenceDiagram\nA->>B: x%y", "erDiagram\nA%%x", "stateDiagram\nA --> B", "classDiagram-v2\nA --> B",
      "@startuml\nA -> B\n@enduml\nwrong", "@startuml\nA -> B\nx @end\n@enduml", "@startuml\nA -> B", "@ENDUML\n@startuml\nA -> B", "words\n@startuml\nA -> B\n@enduml", "  @startmindmap\n* a\n  @endmindmap", "@startuml\n/' one\ntwo '/\nA -> B\nwrong",
      ...["abstract A", "my class x -> B", "class A", "interface A {\n}", "interface A", "enum A", "the enum -> B", "A <|- B", "A -|> B", "A <|. B", "state A", "a state -> B", "A --> [*]", "participant A", "actor A", "my actor -> B", "actor A\nusecase B", "database A", "database A\n[B]", "entity A", "queue A", "[A] - B", "[A]- B", "[A]   .> B", "B -> [A]", "B ->   (A)", "B   -(A)", "A -> B : [x]", "A -> B : (x)", "x[y] -> B", "A -> B : x -[y]", "(A) --> B", "()A -> B"].map((line) => `@startuml\n${line}\n@enduml`),
    ].map((text) => `${text.replaceAll("\n", " / ").replace("\ufeff", "BOM ")} => ${brief(text)}`)).toMatchInlineSnapshot(`
      [
        "BOM sequenceDiagram / A->>B: x => 398x184 round[A] round[B] -[x] +3",
        "--- / title: x / --- / sequenceDiagram / A->>B => 398x184 round[A] round[B] +3",
        "--- / title: x / --- / sequenceDiagram / A->>B / wrong => line 6 is not a message",
        "x / --- / a / --- / sequenceDiagram / A->>B => line 2 is not a box or a link",
        "%%{init: { / 'a': 1}}%% / sequenceDiagram / A->>B / wrong => line 5 is not a message",
        "%%{init}%% / mindmap /   a => 140x60 round[a] +0",
        "%% x / sequenceDiagram / A->>B => 398x184 round[A] round[B] +3",
        "sequenceDiagram; / A->>B => line 1 is not a message",
        "sequenceDiagram / A->>B: x   %% more => 398x184 round[A] round[B] -[x] +3",
        "sequenceDiagram / A->>B: x%y => 398x184 round[A] round[B] -[x%y] +3",
        "erDiagram / A%%x => 140x60 classBox[A] +0",
        "stateDiagram / A --> B => 140x204 round[A] round[B] +1",
        "classDiagram-v2 / A --> B => 140x204 classBox[A] classBox[B] +1",
        "@startuml / A -> B / @enduml / wrong => 398x184 round[A] round[B] +3",
        "@startuml / A -> B / x @end / @enduml => line 3 is not a message",
        "@startuml / A -> B => 398x184 round[A] round[B] +3",
        "@ENDUML / @startuml / A -> B => line 1 is not a box or a link",
        "words / @startuml / A -> B / @enduml => line 2 is not a box or a link",
        "  @startmindmap / * a /   @endmindmap => 140x60 round[a] +0",
        "@startuml / /' one / two '/ / A -> B / wrong => line 5 is not a message",
        "@startuml / abstract A / @enduml => 140x80 classBox[«abstract»/A] +0",
        "@startuml / my class x -> B / @enduml => 398x184 round[my class x] round[B] +3",
        "@startuml / class A / @enduml => 140x60 classBox[A] +0",
        "@startuml / interface A { / } / @enduml => 140x80 classBox[«interface»/A] +0",
        "@startuml / interface A / @enduml => 60x60 junction[A] +0",
        "@startuml / enum A / @enduml => 140x80 classBox[«enum»/A] +0",
        "@startuml / the enum -> B / @enduml => 398x184 round[the enum] round[B] +3",
        "@startuml / A <|- B / @enduml => 140x204 classBox[A] classBox[B] +1",
        "@startuml / A -|> B / @enduml => 140x204 classBox[A] classBox[B] +1",
        "@startuml / A <|. B / @enduml => 140x204 classBox[A] classBox[B] +1",
        "@startuml / state A / @enduml => 140x60 round[A] +0",
        "@startuml / a state -> B / @enduml => 398x184 round[a state] round[B] +3",
        "@startuml / A --> [*] / @enduml => 140x168 round[A] eventEnd[] +1",
        "@startuml / participant A / @enduml => 218x128 round[A] +1",
        "@startuml / actor A / @enduml => 218x128 person[A] +1",
        "@startuml / my actor -> B / @enduml => 398x184 round[my actor] round[B] +3",
        "@startuml / actor A / usecase B / @enduml => 328x120 person[A] ellipse[B] +0",
        "@startuml / database A / @enduml => 218x128 cylinder[A] +1",
        "@startuml / database A / [B] / @enduml => 328x60 cylinder[A] component[B] +0",
        "@startuml / entity A / @enduml => 218x128 round[A] +1",
        "@startuml / queue A / @enduml => 218x128 storedData[A] +1",
        "@startuml / [A] - B / @enduml => 140x204 component[A] rect[B] +1",
        "@startuml / [A]- B / @enduml => 140x204 component[A] rect[B] +1",
        "@startuml / [A]   .> B / @enduml => 140x204 component[A] rect[B] +1",
        "@startuml / B -> [A] / @enduml => 140x204 rect[B] component[A] +1",
        "@startuml / B ->   (A) / @enduml => 180x224 rect[B] ellipse[A] +1",
        "@startuml / B   -(A) / @enduml => 180x224 rect[B] ellipse[A] +1",
        "@startuml / A -> B : [x] / @enduml => 398x184 round[A] round[B] -[[x]] +3",
        "@startuml / A -> B : (x) / @enduml => 398x184 round[A] round[B] -[(x)] +3",
        "@startuml / x[y] -> B / @enduml => line 2 is not a message",
        "@startuml / A -> B : x -[y] / @enduml => 140x204 rect[A] rect[B] -[x -[y]] +1",
        "@startuml / (A) --> B / @enduml => 180x224 ellipse[A] rect[B] +1",
        "@startuml / ()A -> B / @enduml => line 2 is not a message",
      ]
    `);
  });

  it("AC-1: signs at both ends of a line look right only when they stand alone", () => {
    expect(each("classDiagram", ["A <|..|> B", "A <--> B", "A *..* B", "A o--o B", "A +--+ B", "A #--# B", "A 0--0 B", "A x--x B", "A }|--|{ B", "A ||--o| B", "A ^--^ B", "A --> B : <  x", "A --> B : x  >", "A --> B : a < b", 'A "" --> "" B : x', 'A "1" --> B : x', 'A --> "2" B', "A -[#red]-> B", "A -[bold]down-> B", "A -do-> B", "A ..le..> B", "A .> B", "A ~~ B", "`A b` --> `c`", "$A --> B", "A.b --> B::c", '"A" b --> C', "A `b` --> C"])).toMatchInlineSnapshot(`
      [
        "A <|..|> B => 140x204 classBox[A] classBox[B] +1",
        "A <--> B => 140x204 classBox[A] classBox[B] +1",
        "A *..* B => 140x204 classBox[A] classBox[B] +1",
        "A o--o B => 140x204 classBox[A] classBox[B] +1",
        "A +--+ B => 140x204 classBox[A] classBox[B] +1",
        "A #--# B => 140x204 classBox[A] classBox[B] +1",
        "A 0--0 B => 140x204 classBox[A] classBox[B] +1",
        "A x--x B => 140x204 classBox[A] classBox[B] +1",
        "A }|--|{ B => 140x204 classBox[A] classBox[B] +1",
        "A ||--o| B => 140x204 classBox[A] classBox[B] +1",
        "A ^--^ B => 140x204 classBox[A] classBox[B] +1",
        "A --> B : <  x => 140x204 classBox[A] classBox[B] -[x] +1",
        "A --> B : x  > => 140x204 classBox[A] classBox[B] -[x] +1",
        "A --> B : a < b => 140x204 classBox[A] classBox[B] -[a < b] +1",
        "A "" --> "" B : x => 140x204 classBox[A] classBox[B] -[x] +1",
        "A "1" --> B : x => 140x204 classBox[A] classBox[B] -[1  x] +1",
        "A --> "2" B => 140x204 classBox[A] classBox[B] -[2] +1",
        "A -[#red]-> B => 140x204 classBox[A] classBox[B] +1",
        "A -[bold]down-> B => 140x204 classBox[A] classBox[B] +1",
        "A -do-> B => 140x204 classBox[A] classBox[B] +1",
        "A ..le..> B => 140x204 classBox[A] classBox[B] +1",
        "A .> B => 140x204 classBox[A] classBox[B] +1",
        "A ~~ B => line 2 is not a box or a link",
        "\`A b\` --> \`c\` => 140x204 classBox[A b] classBox[c] +1",
        "$A --> B => 140x204 classBox[$A] classBox[B] +1",
        "A.b --> B::c => 140x204 classBox[A.b] classBox[B::c] +1",
        ""A" b --> C => line 2 is not a box or a link",
        "A \`b\` --> C => line 2 is not a box or a link",
      ]
    `);
    expect(all("classDiagram\nA <|..|> B\nC }|--|{ D\nE ||--o| F\nI \"1\" --> J : x")).toMatchInlineSnapshot(`
      [
        "704 x 204",
        "shape box0 text=A fill=#ffffff shape=classBox x=0 y=0 w=140 h=60",
        "shape box1 text=B fill=#ffffff shape=classBox x=0 y=144 w=140 h=60",
        "shape box2 text=C fill=#ffffff shape=classBox x=188 y=0 w=140 h=60",
        "shape box3 text=D fill=#ffffff shape=classBox x=188 y=144 w=140 h=60",
        "shape box4 text=E fill=#ffffff shape=classBox x=376 y=0 w=140 h=60",
        "shape box5 text=F fill=#ffffff shape=classBox x=376 y=144 w=140 h=60",
        "shape box6 text=I fill=#ffffff shape=classBox x=564 y=0 w=140 h=60",
        "shape box7 text=J fill=#ffffff shape=classBox x=564 y=144 w=140 h=60",
        "connector  from=box0 to=box1 fromSide=bottom toSide=top text= dashed=true strokeWidth=2 startHead=hollowTriangle endHead=hollowTriangle",
        "connector  from=box2 to=box3 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=many endHead=many",
        "connector  from=box4 to=box5 fromSide=bottom toSide=top text= dashed=false strokeWidth=2 startHead=bar endHead=bar",
        "connector  from=box6 to=box7 fromSide=bottom toSide=top text=1  x dashed=false strokeWidth=2 startHead=none endHead=arrow",
      ]
    `);
  });
});

describe("req-001-shaped-lines: where lines cross", () => {
  const at = (x: number, y: number) => ({ x, y });
  it("AC-2: pieces cross from their first point up to, but not with, their last", () => {
    const flat = [at(0, 0), at(10, 0)] as const;
    expect([
      crossingOf(...flat, at(5, -5), at(5, 5)), crossingOf(...flat, at(0, -5), at(0, 5)), crossingOf(...flat, at(10, -5), at(10, 5)), crossingOf(...flat, at(5, 0), at(5, 5)), crossingOf(...flat, at(5, -5), at(5, 0)), crossingOf(...flat, at(5, 1), at(5, 5)), crossingOf(...flat, at(5, -5), at(5, -1)), crossingOf(...flat, at(-1, -5), at(-1, 5)), crossingOf(...flat, at(0, 5), at(10, 5)), crossingOf(...flat, at(2, 0), at(8, 0)),
      crossingOf(at(1, 2), at(9, 10), at(1, 9), at(8, 2)),
    ]).toEqual([at(5, 0), at(0, 0), undefined, at(5, 0), undefined, undefined, undefined, undefined, undefined, undefined, at(4.5, 5.5)]);
  });

  const line = (id: string, fromX: number, fromY: number, toX: number, toY: number, jumps = false, bends = ""): ConnectorItem =>
    ({ id, kind: "connector", route: "straight", fromX, fromY, toX, toY, from: "", to: "", fromSide: "auto", toSide: "auto", bends, jumps, hops: "", x: Math.min(fromX, toX), y: Math.min(fromY, toY), w: Math.abs(toX - fromX), h: Math.abs(toY - fromY), startX: fromX, startY: fromY, startSide: "right", endX: toX, endY: toY, endSide: "left" }) as ConnectorItem;
  const hops = (...lines: ConnectorItem[]) => withHops(lines).map((item) => item.hops);

  it("AC-2: a crossing within ten pixels of an end is where lines meet, and ten is far enough", () => {
    for (const [x, expected] of [[9, ""], [10, "10,0"], [90, "90,0"], [91, ""]] as const) expect(hops(line("a", 0, 0, 100, 0, true), line("b", x, -50, x, 50))).toEqual([expected, ""]);
    for (const [top, expected] of [[-9, ""], [-10, "50,0"]] as const) expect(hops(line("a", 0, 0, 100, 0, true), line("b", 50, top, 50, 50))).toEqual([expected, ""]);
    for (const [low, expected] of [[9, ""], [10, "50,0"]] as const) expect(hops(line("a", 0, 0, 100, 0, true), line("b", 50, -50, 50, low))).toEqual([expected, ""]);
  });

  it("AC-2: a line jumps twenty times at most, over several pieces of its own", () => {
    const posts = Array.from({ length: 25 }, (_, i) => line(`p${i}`, 20 + 20 * i, -50, 20 + 20 * i, 50));
    expect(hops(line("a", 0, 0, 600, 0, true), ...posts)[0]?.split(" ")).toHaveLength(20);
    expect(hops(line("a", 0, 0, 600, 0, true), ...posts.slice(0, 20))[0]?.split(" ")).toHaveLength(20);
    const lines = [line("a", 0, 0, 200, 0, true, "0,100 200,100"), line("b", 100, 50, 100, 150), line("c", 300, 300, 400, 400)];
    expect(hops(...lines.map((item) => (item.id === "a" ? { ...item, h: 100 } : item)))).toEqual(["100,100", "", ""]);
  });
});
