import { describe, expect, it } from "vitest";
import { readRelation, words } from "../src/diagram-lines.ts";
import { diagramFromText, type ItemPatch } from "../src/index.ts";

const flat = (value: unknown): string => (typeof value === "string" ? value.replaceAll("\n", "/") : "");
/** Each box with its shape, then each link. Ids never show, and a wrong text shows its problem. */
function see(text: string): string {
  const diagram = diagramFromText(text);
  if ("problem" in diagram) return diagram.problem;
  const name = (id: unknown) => flat(diagram.items.find((item) => item.id === id)?.text);
  const line = (item: ItemPatch) => `${item.from ? name(item.from) : "·"}>${item.to ? name(item.to) : "·"}${item.dashed ? " dashed" : ""} ${flat(item.startHead)},${flat(item.endHead)}${item.text ? ` "${flat(item.text)}"` : ""}`;
  return diagram.items.map((item) => (item.kind === "connector" ? line(item) : `${flat(item.shape) || "text"}[${flat(item.text)}]`)).join(" | ");
}
/** Every line in a diagram of its own, beside what comes out of it. */
const each = (head: string, lines: readonly string[], foot = "") => lines.map((line) => `${line.replaceAll("\n", "/")}  =>  ${see(`${head}\n${line}${foot}`)}`);

describe("req-003-diagram-statements: each way to write a line", () => {
  it("AC-1, AC-2: relations read names, signs, counts, and words", () => {
    const tell = (text: string, entity = false) => {
      const found = readRelation(text, entity);
      return `${text}  =>  ${found ? `${found.from} ${found.heads[0]}${found.dashed ? "- -" : "---"}${found.heads[1]} ${found.to}${found.text ? ` "${found.text}"` : ""}` : "none"}`;
    };
    expect([
      ...[
        "A -- B", "A--B", "A-->B", "A --> B", "A ..> B", "A ==> B", "A <|-- B", "A <|| -- B", "A <||-- B", "A --|> B", "A ^-- B", "A --^ B", "A << -- B", "A <<-- B", "A -->> B", "A *-- B", "A --* B", "A o-- B", "A --o B", "A +-- B", "A --+ B", "A #-- B", "A --# B",
        "A 0-- B", "A x-- B", "A --x B", "A }-- B", "A --{ B", "A }o--o{ B", "A }|--|{ B", "A |o--o| B", "A ||--|| B", "A (-- B", "A -left-> B", "A -[#red]-> B", "A -[#red]right-> B", "A -up-|> B", "A -r-> B", "A -l- B", "A -do-> B", "A .ri.> B", "A -x B", "A - B", "A.B --> C::D", "$A --> B~T~",
        "[*] --> A", "A --> [*]", '"Long name" --> [Part one]', "(Use it) --> :Who:", '() "Port" - B', "() Port - B", "`K` --> B", 'A "1" --> "0..*" B', 'A "1" --> B', 'A --> "2" B : has', "A --> B : has", "A --> B: has", "A --> B :has", "A --> B : < has", "A --> B : has >", "A --> B : a\\nb",
        "A --> B:::big", "A --> B:::big : has", "A --> B ::x", "A --> B extra", "A --> ", "--> B", "A B", "A : B", "", "A --> B -->", "A oB", "Ao--oB", "A --o", "éa --> ñ_1",
      ].map((text) => tell(text)),
      ...["A-B ||--o{ C-D : x", '"A B" ||--|| C', "A.B --> C", "A-B-C }|..|{ D", "-A -- B"].map((text) => tell(text, true)),
    ]).toMatchInlineSnapshot(`
      [
        "A -- B  =>  A none---none B",
        "A--B  =>  A none---none B",
        "A-->B  =>  A none---arrow B",
        "A --> B  =>  A none---arrow B",
        "A ..> B  =>  A none- -arrow B",
        "A ==> B  =>  A none---arrow B",
        "A <|-- B  =>  A hollowTriangle---none B",
        "A <|| -- B  =>  A hollowTriangle---none B",
        "A <||-- B  =>  A hollowTriangle---none B",
        "A --|> B  =>  A none---hollowTriangle B",
        "A ^-- B  =>  A hollowTriangle---none B",
        "A --^ B  =>  A none---hollowTriangle B",
        "A << -- B  =>  A arrow---none B",
        "A <<-- B  =>  A arrow---none B",
        "A -->> B  =>  A none---arrow B",
        "A *-- B  =>  A diamond---none B",
        "A --* B  =>  A none---diamond B",
        "A o-- B  =>  A hollowDiamond---none B",
        "A --o B  =>  A none---hollowDiamond B",
        "A +-- B  =>  A circle---none B",
        "A --+ B  =>  A none---circle B",
        "A #-- B  =>  A circle---none B",
        "A --# B  =>  A none---circle B",
        "A 0-- B  =>  A circle---none B",
        "A x-- B  =>  A bar---none B",
        "A --x B  =>  A none---bar B",
        "A }-- B  =>  A many---none B",
        "A --{ B  =>  A none---many B",
        "A }o--o{ B  =>  A many---many B",
        "A }|--|{ B  =>  A many---many B",
        "A |o--o| B  =>  A bar---bar B",
        "A ||--|| B  =>  A bar---bar B",
        "A (-- B  =>  none",
        "A -left-> B  =>  A none---arrow B",
        "A -[#red]-> B  =>  A none---arrow B",
        "A -[#red]right-> B  =>  A none---arrow B",
        "A -up-|> B  =>  A none---hollowTriangle B",
        "A -r-> B  =>  A none---arrow B",
        "A -l- B  =>  A none---none B",
        "A -do-> B  =>  A none---arrow B",
        "A .ri.> B  =>  A none- -arrow B",
        "A -x B  =>  A none---bar B",
        "A - B  =>  A none---none B",
        "A.B --> C::D  =>  A.B none---arrow C::D",
        "$A --> B~T~  =>  $A none---arrow B~T~",
        "[*] --> A  =>  [*] none---arrow A",
        "A --> [*]  =>  A none---arrow [*]",
        ""Long name" --> [Part one]  =>  "Long name" none---arrow [Part one]",
        "(Use it) --> :Who:  =>  (Use it) none---arrow :Who:",
        "() "Port" - B  =>  () "Port" none---none B",
        "() Port - B  =>  () Port none---none B",
        "\`K\` --> B  =>  \`K\` none---arrow B",
        "A "1" --> "0..*" B  =>  A none---arrow B "1  0..*"",
        "A "1" --> B  =>  A none---arrow B "1"",
        "A --> "2" B : has  =>  A none---arrow B "has  2"",
        "A --> B : has  =>  A none---arrow B "has"",
        "A --> B: has  =>  A none---arrow B "has"",
        "A --> B :has  =>  A none---arrow B "has"",
        "A --> B : < has  =>  A none---arrow B "has"",
        "A --> B : has >  =>  A none---arrow B "has"",
        "A --> B : a\\nb  =>  A none---arrow B "a
      b"",
        "A --> B:::big  =>  A none---arrow B",
        "A --> B:::big : has  =>  A none---arrow B "has"",
        "A --> B ::x  =>  A none---arrow B",
        "A --> B extra  =>  none",
        "A -->   =>  none",
        "--> B  =>  none",
        "A B  =>  none",
        "A : B  =>  none",
        "  =>  none",
        "A --> B -->  =>  none",
        "A oB  =>  none",
        "Ao--oB  =>  Ao none---none oB",
        "A --o  =>  none",
        "éa --> ñ_1  =>  éa none---arrow ñ_1",
        "A-B ||--o{ C-D : x  =>  A-B bar---many C-D "x"",
        ""A B" ||--|| C  =>  "A B" bar---bar C",
        "A.B --> C  =>  none",
        "A-B-C }|..|{ D  =>  A-B-C many- -many D",
        "-A -- B  =>  none",
      ]
    `);
    expect([' "a" ', '"a" b', "`a`", "a<br>b<br/>c<BR />d\\ne", '"a`'].map(words)).toEqual(["a", '"a" b', "a", "a\nb\nc\nd\ne", '"a`']);
  });

  it("AC-1, AC-2: classes start in many ways", () => {
    expect(each("classDiagram", [
      "class A", "abstract A", "abstract class A", "static class A", "interface A", "enum A", "annotation A", "entity A", "struct A", "object A", "record A", "exception A", "protocol A", 'class "A b" as C', 'class C as "A b"', 'class C["A b"]', "class A:::x", "class A <<mark>>", "class A << mark >> #red", "class A #red/blue",
      "class A extends B", "class A extends B, C", "class A extends B implements C, D", "interface A extends B", "class A implements B", "class A~T~", "class A<T>", "class A.B", "class", "classy", "class A B", "A", "<<enum>> A", "<< enum >> A", "<<enum>>", "A : x", 'A : +go() int', '"A b" : x', "A:x", "A :", "() A", '() "A b"', "()",
      "class A {\n}", "class A{\nx\n}", "class A {\n<<enum>>\nX\n}", "class A {\n<< enum >>\n}", "class A {\n--\n..\n==\n__\nx\n.. t ..\n}", "class A {\n{field} f()\n{method} m\n{static} s\n{abstract} a()\n}", "class A {\ng() T*\nh$\nList~int~ l\n}", "package P {\nclass A\n}", 'namespace "N" {\nclass A\n}', "rectangle R {\n}", "together {\nclass A\nclass B\n}", "what {\n}", "class A {}", "class A { }",
    ])).toMatchInlineSnapshot(`
      [
        "class A  =>  classBox[A]",
        "abstract A  =>  classBox[«abstract»/A]",
        "abstract class A  =>  classBox[«abstract»/A]",
        "static class A  =>  classBox[A]",
        "interface A  =>  classBox[«interface»/A]",
        "enum A  =>  classBox[«enum»/A]",
        "annotation A  =>  classBox[«annotation»/A]",
        "entity A  =>  classBox[A]",
        "struct A  =>  classBox[«struct»/A]",
        "object A  =>  classBox[A]",
        "record A  =>  classBox[«record»/A]",
        "exception A  =>  classBox[«exception»/A]",
        "protocol A  =>  classBox[«protocol»/A]",
        "class "A b" as C  =>  classBox[A b]",
        "class C as "A b"  =>  classBox[A b]",
        "class C["A b"]  =>  classBox[A b]",
        "class A:::x  =>  classBox[A]",
        "class A <<mark>>  =>  classBox[«mark»/A]",
        "class A << mark >> #red  =>  classBox[«mark»/A]",
        "class A #red/blue  =>  classBox[A]",
        "class A extends B  =>  classBox[A] | classBox[B] | B>A hollowTriangle,none",
        "class A extends B, C  =>  classBox[A] | classBox[B] | classBox[C] | B>A hollowTriangle,none | C>A hollowTriangle,none",
        "class A extends B implements C, D  =>  classBox[A] | classBox[B] | classBox[C] | classBox[D] | B>A hollowTriangle,none | C>A dashed hollowTriangle,none | D>A dashed hollowTriangle,none",
        "interface A extends B  =>  classBox[«interface»/A] | classBox[B] | B>«interface»/A hollowTriangle,none",
        "class A implements B  =>  classBox[A] | classBox[B] | B>A dashed hollowTriangle,none",
        "class A~T~  =>  classBox[A<T>]",
        "class A<T>  =>  line 2 is not a box or a link",
        "class A.B  =>  classBox[A.B]",
        "class  =>  line 2 is not a box or a link",
        "classy  =>  line 2 is not a box or a link",
        "class A B  =>  line 2 is not a box or a link",
        "A  =>  line 2 is not a box or a link",
        "<<enum>> A  =>  classBox[«enum»/A]",
        "<< enum >> A  =>  classBox[«enum»/A]",
        "<<enum>>  =>  line 2 is not a box or a link",
        "A : x  =>  classBox[A/--/x/--/]",
        "A : +go() int  =>  classBox[A/--//--/+go() int]",
        ""A b" : x  =>  classBox[A b/--/x/--/]",
        "A:x  =>  classBox[A/--/x/--/]",
        "A :  =>  line 2 is not a box or a link",
        "() A  =>  classBox[A]",
        "() "A b"  =>  classBox[A b]",
        "()  =>  line 2 is not a box or a link",
        "class A {/}  =>  classBox[A]",
        "class A{/x/}  =>  classBox[A/--/x/--/]",
        "class A {/<<enum>>/X/}  =>  classBox[«enum»/A/--/X/--/]",
        "class A {/<< enum >>/}  =>  classBox[«enum»/A]",
        "class A {/--/../==/__/x/.. t ../}  =>  classBox[A/--/x/--/]",
        "class A {/{field} f()/{method} m/{static} s/{abstract} a()/}  =>  classBox[A/--/m/s/--/f()/a()]",
        "class A {/g() T*/h$/List~int~ l/}  =>  classBox[A/--/h/List<int> l/--/g() T]",
        "package P {/class A/}  =>  classBox[A]",
        "namespace "N" {/class A/}  =>  classBox[A]",
        "rectangle R {/}  =>  the text holds no box",
        "together {/class A/class B/}  =>  classBox[A] | classBox[B]",
        "what {/}  =>  line 2 is not a box or a link",
        "class A {}  =>  classBox[A]",
        "class A { }  =>  classBox[A]",
      ]
    `);
  });

  it("AC-2: looks, titles, and notes mean nothing, and a line that isn't one of them does", () => {
    const inside = (lines: readonly string[]) => lines.filter((line) => see(`classDiagram\nclass A\n${line}`) !== "classBox[A]");
    expect(inside([
      "skinparam x 1", "hide members", "show members", "scale 2", "title T", "caption c", "header h", "footer f", "autonumber", "!theme x", "' note", "%% note", "allow_mixing", "set separator none", "newpage", "page 1", "left header x", "right header x", "center footer x", "classDef a b", "cssClass a b", "style A x", "click A x", "link A x", "callback A x",
      "accTitle: x", "accDescr: x", "direction LR", "direction TB", "remove B", "sprite x", "top to bottom direction", "left to right direction", "url x", "--", "||", "note x : y", 'note "x"', "hnote x : y", 'rnote "x"', "note left of A\nwords -> ?\nend note", "note\nx\nendnote", "hnote right\nx\nendhnote", "rnote right\nx\nendrnote", "note right\nx\nend note", "legend\nx?\nend legend", "legend left\nx?\nendlegend", "skinparam class {\nx? y\n}", "<style>\nx? {\n}\n</style>", "SkinParam x 1", "TITLE T",
    ])).toEqual([]);
    const wrong = ["hidden", "exclude x y", "titles ?", "! x", "a note x", "legends x ?", "my skinparam x", "note left\nx", "} x", "-- x", "legend", "title", "page", "note :"];
    expect(inside(wrong)).toEqual(wrong);
  });

  it("AC-1, AC-2: a box may have a word of the language as its name", () => {
    expect(each("classDiagram", ["Page --> Link", "Header <|-- Title : has", "Note -- Legend", "Style : +colour", "class Page {\n}"])).toMatchInlineSnapshot(`
      [
        "Page --> Link  =>  classBox[Page] | classBox[Link] | Page>Link none,arrow",
        "Header <|-- Title : has  =>  classBox[Header] | classBox[Title] | Header>Title hollowTriangle,none "has"",
        "Note -- Legend  =>  classBox[Note] | classBox[Legend] | Note>Legend none,none",
        "Style : +colour  =>  classBox[Style/--/+colour/--/]",
        "class Page {/}  =>  classBox[Page]",
      ]
    `);
    expect(each("erDiagram", ["NOTE ||--o{ PAGE : has", "NOTE {\nint x\n}", "PAGE {\nint x\n}", "LINK[Web link]"])).toMatchInlineSnapshot(`
      [
        "NOTE ||--o{ PAGE : has  =>  classBox[NOTE] | classBox[PAGE] | NOTE>PAGE bar,many "has"",
        "NOTE {/int x/}  =>  classBox[NOTE/--/int x]",
        "PAGE {/int x/}  =>  classBox[PAGE/--/int x]",
        "LINK[Web link]  =>  classBox[Web link]",
      ]
    `);
    expect(each("stateDiagram-v2", ["pageLoaded --> shown", "shown : all of it", "Show --> Hide"])).toMatchInlineSnapshot(`
      [
        "pageLoaded --> shown  =>  round[pageLoaded] | round[shown] | pageLoaded>shown none,arrow",
        "shown : all of it  =>  round[all of it]",
        "Show --> Hide  =>  round[Show] | round[Hide] | Show>Hide none,arrow",
      ]
    `);
    expect(each("sequenceDiagram", ["Header->>Title: x", "Return ->> Link: y", "Loop->>Box: z", "Activate-->>End: w"])).toMatchInlineSnapshot(`
      [
        "Header->>Title: x  =>  Header>· dashed ,none | Title>· dashed ,none | round[Header] | round[Title] | ·>· none,arrow "x"",
        "Return ->> Link: y  =>  Return>· dashed ,none | Link>· dashed ,none | round[Return] | round[Link] | ·>· none,arrow "y"",
        "Loop->>Box: z  =>  Loop>· dashed ,none | Box>· dashed ,none | round[Loop] | round[Box] | ·>· none,arrow "z"",
        "Activate-->>End: w  =>  Activate>· dashed ,none | End>· dashed ,none | round[Activate] | round[End] | ·>· dashed none,arrow "w"",
      ]
    `);
  });

  it("AC-1, AC-2: states, entities, and parts start in many ways", () => {
    expect(each("stateDiagram-v2", [
      "state A", 'state "A b" as C', 'state C as "A b"', "state A <<choice>>", "state A <<fork>>", "state A <<join>>", "state A <<end>>", "state A #red", "state A : words", "state A.b", "A", "A : words", "A: words", "A : a\nA : b", "A --> B : go", "[H] --> A", "state A {\n[*] --> B\n}", "state A {\nB\n}\nA --> C", "A ?", "state", "state A B", "A --> B\n--\nC",
    ])).toMatchInlineSnapshot(`
      [
        "state A  =>  round[A]",
        "state "A b" as C  =>  round[A b]",
        "state C as "A b"  =>  round[A b]",
        "state A <<choice>>  =>  diamond[]",
        "state A <<fork>>  =>  rect[]",
        "state A <<join>>  =>  rect[]",
        "state A <<end>>  =>  round[A]",
        "state A #red  =>  round[A]",
        "state A : words  =>  round[A/words]",
        "state A.b  =>  round[A.b]",
        "A  =>  round[A]",
        "A : words  =>  round[words]",
        "A: words  =>  round[words]",
        "A : a/A : b  =>  round[a/b]",
        "A --> B : go  =>  round[A] | round[B] | A>B none,arrow "go"",
        "[H] --> A  =>  ellipse[] | round[A] | >A none,arrow",
        "state A {/[*] --> B/}  =>  ellipse[] | round[B] | >B none,arrow",
        "state A {/B/}/A --> C  =>  round[A] | round[B] | round[C] | A>C none,arrow",
        "A ?  =>  line 2 is not a box or a link",
        "state  =>  round[state]",
        "state A B  =>  line 2 is not a box or a link",
        "A --> B/--/C  =>  round[A] | round[B] | round[C] | A>B none,arrow",
      ]
    `);
    expect(each("@startuml\n[*] --> Z", ["state A : x\nA : y", "state A\nA : y", "state A #red : y"], "\n@enduml")).toMatchInlineSnapshot(`
      [
        "state A : x/A : y  =>  ellipse[] | round[Z] | round[A/x/y] | >Z none,arrow",
        "state A/A : y  =>  ellipse[] | round[Z] | round[A/y] | >Z none,arrow",
        "state A #red : y  =>  ellipse[] | round[Z] | round[A/y] | >Z none,arrow",
      ]
    `);
    expect(each("erDiagram", ["A", "A-B", '"A b"', "A[Long]", 'A["Long b"]', "A [Long]", "A {\nint x\n}", 'A {\nint x "why"\nstring y PK, FK "a b"\n}', "A {\n}", "A {}", "A[B] {\nint x\n}", "A B", "A ||--o{ B : has", "A ||--o{ B", "A ||--o{ B : has\nA {\nint x\n}"])).toMatchInlineSnapshot(`
      [
        "A  =>  classBox[A]",
        "A-B  =>  classBox[A-B]",
        ""A b"  =>  classBox[A b]",
        "A[Long]  =>  classBox[Long]",
        "A["Long b"]  =>  classBox[Long b]",
        "A [Long]  =>  classBox[Long]",
        "A {/int x/}  =>  classBox[A/--/int x]",
        "A {/int x "why"/string y PK, FK "a b"/}  =>  classBox[A/--/int x (why)/string y PK, FK (a b)]",
        "A {/}  =>  classBox[A]",
        "A {}  =>  classBox[A]",
        "A[B] {/int x/}  =>  classBox[B/--/int x]",
        "A B  =>  line 2 is not a box or a link",
        "A ||--o{ B : has  =>  classBox[A] | classBox[B] | A>B bar,many "has"",
        "A ||--o{ B  =>  classBox[A] | classBox[B] | A>B bar,many",
        "A ||--o{ B : has/A {/int x/}  =>  classBox[A/--/int x] | classBox[B] | A/--/int x>B bar,many "has"",
      ]
    `);
    expect(each("@startuml\n(Z)", [
      "actor A", "component A", "usecase A", "interface A", "database A", "storage A", "cloud A", "node A", "package A", "folder A", "rectangle A", "frame A", "card A", "agent A", "artifact A", "file A", "queue A", "person A", "boundary A", "control A", "entity A", "collections A", "stack A", "hexagon A", "label A",
      'component "A b" as C', "component [A b] as C", 'component C as "A b"', "usecase (A b) as C", "usecase C as (A b)", "actor :A b: as C", "actor/ A", "component A <<big>> #red", "[A b]", "[A b] as C", '[A b] as "C d"', "(A b) as C", ":A b: as C", "() A", '() "A b" as C', "[A] <<big>> #red", "ACTOR A",
      "[A] --> [B]", "[A] --> (B)", ":A: --> [B]", "() A --> [B]", "A --> [B] : x", "[A] as C\nC --> D", "[A] as C\n[C] --> D", "package P {\n[A]\n}", 'package "P q" as R {\n[A]\n}\nR --> A', "package {\n[A]\n}", 'node "x" {\n}', "what is {\n}", "component", "actor A B C",
    ], "\n@enduml")).toMatchInlineSnapshot(`
      [
        "actor A  =>  ellipse[Z] | person[A]",
        "component A  =>  ellipse[Z] | component[A]",
        "usecase A  =>  ellipse[Z] | ellipse[A]",
        "interface A  =>  ellipse[Z] | junction[A]",
        "database A  =>  ellipse[Z] | cylinder[A]",
        "storage A  =>  ellipse[Z] | cylinder[A]",
        "cloud A  =>  ellipse[Z] | cloud[A]",
        "node A  =>  ellipse[Z] | cube[A]",
        "package A  =>  ellipse[Z] | package[A]",
        "folder A  =>  ellipse[Z] | package[A]",
        "rectangle A  =>  ellipse[Z] | rect[A]",
        "frame A  =>  ellipse[Z] | rect[A]",
        "card A  =>  ellipse[Z] | rect[A]",
        "agent A  =>  ellipse[Z] | rect[A]",
        "artifact A  =>  ellipse[Z] | document[A]",
        "file A  =>  ellipse[Z] | document[A]",
        "queue A  =>  ellipse[Z] | storedData[A]",
        "person A  =>  ellipse[Z] | person[A]",
        "boundary A  =>  line 2 is not a message",
        "control A  =>  line 2 is not a message",
        "entity A  =>  ellipse[Z] | rect[A]",
        "collections A  =>  line 2 is not a message",
        "stack A  =>  ellipse[Z] | documents[A]",
        "hexagon A  =>  ellipse[Z] | hexagon[A]",
        "label A  =>  ellipse[Z] | rect[A]",
        "component "A b" as C  =>  ellipse[Z] | component[A b]",
        "component [A b] as C  =>  ellipse[Z] | component[A b]",
        "component C as "A b"  =>  ellipse[Z] | component[A b]",
        "usecase (A b) as C  =>  ellipse[Z] | ellipse[A b]",
        "usecase C as (A b)  =>  ellipse[Z] | ellipse[A b]",
        "actor :A b: as C  =>  ellipse[Z] | person[A b]",
        "actor/ A  =>  ellipse[Z] | person[A]",
        "component A <<big>> #red  =>  ellipse[Z] | component[A]",
        "[A b]  =>  ellipse[Z] | component[A b]",
        "[A b] as C  =>  ellipse[Z] | component[A b]",
        "[A b] as "C d"  =>  ellipse[Z] | component[C d]",
        "(A b) as C  =>  ellipse[Z] | ellipse[A b]",
        ":A b: as C  =>  ellipse[Z] | person[A b]",
        "() A  =>  ellipse[Z] | junction[A]",
        "() "A b" as C  =>  ellipse[Z] | junction[A b]",
        "[A] <<big>> #red  =>  ellipse[Z] | component[A]",
        "ACTOR A  =>  ellipse[Z] | person[A]",
        "[A] --> [B]  =>  ellipse[Z] | component[A] | component[B] | A>B none,arrow",
        "[A] --> (B)  =>  ellipse[Z] | component[A] | ellipse[B] | A>B none,arrow",
        ":A: --> [B]  =>  ellipse[Z] | person[A] | component[B] | A>B none,arrow",
        "() A --> [B]  =>  ellipse[Z] | junction[A] | component[B] | A>B none,arrow",
        "A --> [B] : x  =>  ellipse[Z] | rect[A] | component[B] | A>B none,arrow "x"",
        "[A] as C/C --> D  =>  ellipse[Z] | component[A] | rect[D] | A>D none,arrow",
        "[A] as C/[C] --> D  =>  ellipse[Z] | component[A] | rect[D] | A>D none,arrow",
        "package P {/[A]/}  =>  ellipse[Z] | component[A]",
        "package "P q" as R {/[A]/}/R --> A  =>  ellipse[Z] | package[P q] | component[A] | P q>A none,arrow",
        "package {/[A]/}  =>  ellipse[Z] | component[A]",
        "node "x" {/}  =>  ellipse[Z]",
        "what is {/}  =>  line 3 is not a box or a link",
        "component  =>  line 3 is not a box or a link",
        "actor A B C  =>  line 3 is not a box or a link",
      ]
    `);
  });

  it("AC-1: messages of Mermaid, and AC-2: messages of PlantUML", () => {
    expect(each("sequenceDiagram", [
      "A->B: x", "A-->B: x", "A->>B: x", "A-->>B: x", "A-xB: x", "A--xB: x", "A-)B: x", "A--)B: x", "A<<->>B: x", "A<<-->>B: x", "A->>+B: x", "A-->>-B: x", "A ->> B", "A->>B:", "A->>A: x", "A b->>C d: x", "A-b->>C: x", '"A b"->>C: x', "A->>B: a<br>b", "A->>B: a: b", "é->>ñ: x",
      "participant A", "participant A as B c", "actor A", "actor A as B", "create participant A", "destroy A", "database A", "queue A", "collections A", "boundary A", "control A", "entity A", "participant A b",
      "Note left of A: x", "Note right of A: x", "Note over A: x", "Note over A,B: x", "Note over A, B : x", "note left of A : x", "Note: x",
      "loop x\nend", "alt x\nA->>B: y\nelse z\nend", "opt x\nend", "par x\nand y\nend", "critical x\noption y\nend", "break x\nend", "rect rgb(0,0,0)\nend", "box Blue A\nend", "loop\nend", "else x", "loops x", "end x", "link A: b", "links A: b", "properties A: b", "details A: b", "activate A", "deactivate A", "autonumber 1", "title x", "%% x", "accTitle: x",
    ])).toMatchInlineSnapshot(`
      [
        "A->B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,none "x"",
        "A-->B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,none "x"",
        "A->>B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A-->>B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,arrow "x"",
        "A-xB: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,bar "x"",
        "A--xB: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,bar "x"",
        "A-)B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A--)B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,arrow "x"",
        "A<<->>B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· arrow,arrow "x"",
        "A<<-->>B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed arrow,arrow "x"",
        "A->>+B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A-->>-B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,arrow "x"",
        "A ->> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A->>B:  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A->>A: x  =>  A>· dashed ,none | round[A] | ·>· none,arrow "x"",
        "A b->>C d: x  =>  A b>· dashed ,none | C d>· dashed ,none | round[A b] | round[C d] | ·>· none,arrow "x"",
        "A-b->>C: x  =>  A-b>· dashed ,none | C>· dashed ,none | round[A-b] | round[C] | ·>· none,arrow "x"",
        ""A b"->>C: x  =>  A b>· dashed ,none | C>· dashed ,none | round[A b] | round[C] | ·>· none,arrow "x"",
        "A->>B: a<br>b  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "a/b"",
        "A->>B: a: b  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "a: b"",
        "é->>ñ: x  =>  é>· dashed ,none | ñ>· dashed ,none | round[é] | round[ñ] | ·>· none,arrow "x"",
        "participant A  =>  A>· dashed ,none | round[A]",
        "participant A as B c  =>  B c>· dashed ,none | round[B c]",
        "actor A  =>  A>· dashed ,none | person[A]",
        "actor A as B  =>  B>· dashed ,none | person[B]",
        "create participant A  =>  A>· dashed ,none | round[A]",
        "destroy A  =>  the text holds no participant",
        "database A  =>  A>· dashed ,none | cylinder[A]",
        "queue A  =>  A>· dashed ,none | storedData[A]",
        "collections A  =>  A>· dashed ,none | documents[A]",
        "boundary A  =>  A>· dashed ,none | round[A]",
        "control A  =>  A>· dashed ,none | round[A]",
        "entity A  =>  A>· dashed ,none | round[A]",
        "participant A b  =>  A b>· dashed ,none | round[A b]",
        "Note left of A: x  =>  A>· dashed ,none | round[A] | noteCorner[x]",
        "Note right of A: x  =>  A>· dashed ,none | round[A] | noteCorner[x]",
        "Note over A: x  =>  A>· dashed ,none | round[A] | noteCorner[x]",
        "Note over A,B: x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | noteCorner[x]",
        "Note over A, B : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | noteCorner[x]",
        "note left of A : x  =>  A>· dashed ,none | round[A] | noteCorner[x]",
        "Note: x  =>  line 2 is not a message",
        "loop x/end  =>  the text holds no participant",
        "alt x/A->>B: y/else z/end  =>  A>· dashed ,none | B>· dashed ,none | rect[] | text[alt: x] | ·>· dashed ,none | text[z] | round[A] | round[B] | ·>· none,arrow "y"",
        "opt x/end  =>  the text holds no participant",
        "par x/and y/end  =>  the text holds no participant",
        "critical x/option y/end  =>  the text holds no participant",
        "break x/end  =>  the text holds no participant",
        "rect rgb(0,0,0)/end  =>  the text holds no participant",
        "box Blue A/end  =>  the text holds no participant",
        "loop/end  =>  the text holds no participant",
        "else x  =>  line 2 is not a message",
        "loops x  =>  line 2 is not a message",
        "end x  =>  line 2 is not a message",
        "link A: b  =>  the text holds no participant",
        "links A: b  =>  the text holds no participant",
        "properties A: b  =>  the text holds no participant",
        "details A: b  =>  the text holds no participant",
        "activate A  =>  the text holds no participant",
        "deactivate A  =>  the text holds no participant",
        "autonumber 1  =>  the text holds no participant",
        "title x  =>  the text holds no participant",
        "%% x  =>  the text holds no participant",
        "accTitle: x  =>  the text holds no participant",
      ]
    `);
    expect(each("@startuml\nautonumber", [
      "A -> B : x", "A->B:x", "A --> B", "A ->> B", "A -\\ B", "A -\\\\ B", "A -/ B", "A -// B", "A ->x B", "A ->o B", "A <- B", "A <-- B", "A <<- B", "A <-> B", "A x<- B", "A o-> B", "A -[#red]> B", "A -[#red]-> B", "A -> B ++ : x", "A -> B -- : x", "A -> B ** : x", "A -> B !! : x", "A -> B ++ #red : x", "A -> A : x", "[-> A : x", "A ->] : x", "?-> A", "A ->?", "-> A", "A ->",
      'participant "A b" as C', 'participant C as "A b"', "participant A order 10", "participant A #red", "participant A <<big>>", "participant A <<big>> order 2 #red", "database A", "queue A", "collections A",
      "A -> B : x\nreturn y", "A -> B : x\nreturn", "return y", "A -> B : x\nnote left : y", "A -> B : x\nnote right : y", "A -> B : x\nnote right\ny\nz\nend note", "participant A\nnote over A\ny\nendnote", "participant A\nhnote over A : y", "participant A\nrnote across : y", "participant A\nnote left of A #red : y",
      "participant A\n== x ==", "participant A\n==  ==", "participant A\n=== x ===", "participant A\n...", "participant A\n... later ...", "participant A\n|||", "participant A\n||45||", "participant A\n' x", "participant A\n!x", "participant A\nskinparam x", "participant A\nhide footbox", "participant A\nshow x", "participant A\nscale 2", "participant A\nheader x", "participant A\nfooter x", "participant A\ncaption x", "participant A\nnewpage x", "participant A\ndestroy A", "participant A\n= x =",
      'participant A\nbox "x" #red\nend box', "participant A\ngroup x\nend", "participant A\ngroup\nend", "participant A\nref over A : x\nend", "participant A\nalso x", "participant A\nalt x\nelse\nend", "participant A\npar_over x\nend",
    ], "\n@enduml")).toMatchInlineSnapshot(`
      [
        "A -> B : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A->B:x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A --> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,arrow",
        "A ->> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A -\\ B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A -\\\\ B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A -/ B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A -// B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A ->x B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,bar",
        "A ->o B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,circle",
        "A <- B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· arrow,none",
        "A <-- B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed arrow,none",
        "A <<- B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· arrow,none",
        "A <-> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· arrow,arrow",
        "A x<- B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· bar,none",
        "A o-> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· circle,arrow",
        "A -[#red]> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "A -[#red]-> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· dashed none,arrow",
        "A -> B ++ : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A -> B -- : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A -> B ** : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A -> B !! : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A -> B ++ #red : x  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x"",
        "A -> A : x  =>  A>· dashed ,none | round[A] | ·>· none,arrow "x"",
        "[-> A : x  =>  A>· dashed ,none | round[A] | ·>· none,arrow "x"",
        "A ->] : x  =>  A>· dashed ,none | round[A] | ·>· none,arrow "x"",
        "?-> A  =>  A>· dashed ,none | round[A] | ·>· none,arrow",
        "A ->?  =>  A>· dashed ,none | round[A] | ·>· none,arrow",
        "-> A  =>  A>· dashed ,none | round[A] | ·>· none,arrow",
        "A ->  =>  A>· dashed ,none | round[A] | ·>· none,arrow",
        "participant "A b" as C  =>  A b>· dashed ,none | round[A b]",
        "participant C as "A b"  =>  A b>· dashed ,none | round[A b]",
        "participant A order 10  =>  A>· dashed ,none | round[A]",
        "participant A #red  =>  A>· dashed ,none | round[A]",
        "participant A <<big>>  =>  A>· dashed ,none | round[A]",
        "participant A <<big>> order 2 #red  =>  A>· dashed ,none | round[A]",
        "database A  =>  A>· dashed ,none | cylinder[A]",
        "queue A  =>  A>· dashed ,none | storedData[A]",
        "collections A  =>  A>· dashed ,none | documents[A]",
        "A -> B : x/return y  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x" | ·>· dashed none,arrow "y"",
        "A -> B : x/return  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x" | ·>· dashed none,arrow",
        "return y  =>  line 3 is not a message",
        "A -> B : x/note left : y  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x" | noteCorner[y]",
        "A -> B : x/note right : y  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x" | noteCorner[y]",
        "A -> B : x/note right/y/z/end note  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow "x" | noteCorner[y/z]",
        "participant A/note over A/y/endnote  =>  A>· dashed ,none | round[A] | noteCorner[y]",
        "participant A/hnote over A : y  =>  A>· dashed ,none | round[A] | noteCorner[y]",
        "participant A/rnote across : y  =>  A>· dashed ,none | round[A] | noteCorner[y]",
        "participant A/note left of A #red : y  =>  A>· dashed ,none | round[A] | noteCorner[y]",
        "participant A/== x ==  =>  A>· dashed ,none | ·>· ,none "x" | round[A]",
        "participant A/==  ==  =>  A>· dashed ,none | ·>· ,none | round[A]",
        "participant A/=== x ===  =>  A>· dashed ,none | ·>· ,none "x" | round[A]",
        "participant A/...  =>  A>· dashed ,none | round[A]",
        "participant A/... later ...  =>  A>· dashed ,none | round[A]",
        "participant A/|||  =>  A>· dashed ,none | round[A]",
        "participant A/||45||  =>  A>· dashed ,none | round[A]",
        "participant A/' x  =>  A>· dashed ,none | round[A]",
        "participant A/!x  =>  A>· dashed ,none | round[A]",
        "participant A/skinparam x  =>  A>· dashed ,none | round[A]",
        "participant A/hide footbox  =>  A>· dashed ,none | round[A]",
        "participant A/show x  =>  A>· dashed ,none | round[A]",
        "participant A/scale 2  =>  A>· dashed ,none | round[A]",
        "participant A/header x  =>  A>· dashed ,none | round[A]",
        "participant A/footer x  =>  A>· dashed ,none | round[A]",
        "participant A/caption x  =>  A>· dashed ,none | round[A]",
        "participant A/newpage x  =>  A>· dashed ,none | round[A]",
        "participant A/destroy A  =>  A>· dashed ,none | round[A]",
        "participant A/= x =  =>  line 4 is not a message",
        "participant A/box "x" #red/end box  =>  A>· dashed ,none | round[A]",
        "participant A/group x/end  =>  A>· dashed ,none | rect[] | text[x] | round[A]",
        "participant A/group/end  =>  A>· dashed ,none | rect[] | text[] | round[A]",
        "participant A/ref over A : x/end  =>  A>· dashed ,none | rect[] | text[ref over: A : x] | round[A]",
        "participant A/also x  =>  line 4 is not a message",
        "participant A/alt x/else/end  =>  A>· dashed ,none | rect[] | text[alt: x] | ·>· dashed ,none | text[else] | round[A]",
        "participant A/par_over x/end  =>  A>· dashed ,none | rect[] | text[par_over: x] | round[A]",
      ]
    `);
  });

  it("AC-1, AC-2: branches of a mind map start in many ways", () => {
    expect(each("mindmap\n  r", ["    a[b c]", "    a(b c)", "    a((b c))", "    a)b c(", "    a))b c((", "    a{{b c}}", "    [b]", "    b c", "    b:::x", "    :::x", "    ::icon(x)", "    %% x", "    b %% x", '    a["`b`"]', '    "b"', "\tb", "    a\n      b\n    c", "", "  s", "    é[b]", "    a-b_1[c]"])).toMatchInlineSnapshot(`
      [
        "    a[b c]  =>  round[r] | rect[b c] | r>b c none,none",
        "    a(b c)  =>  round[r] | round[b c] | r>b c none,none",
        "    a((b c))  =>  round[r] | ellipse[b c] | r>b c none,none",
        "    a)b c(  =>  round[r] | cloud[b c] | r>b c none,none",
        "    a))b c((  =>  round[r] | cloud[b c] | r>b c none,none",
        "    a{{b c}}  =>  round[r] | hexagon[b c] | r>b c none,none",
        "    [b]  =>  round[r] | rect[b] | r>b none,none",
        "    b c  =>  round[r] | round[b c] | r>b c none,none",
        "    b:::x  =>  round[r] | round[b] | r>b none,none",
        "    :::x  =>  round[r]",
        "    ::icon(x)  =>  round[r]",
        "    %% x  =>  round[r]",
        "    b %% x  =>  round[r] | round[b] | r>b none,none",
        "    a["\`b\`"]  =>  round[r] | rect[b] | r>b none,none",
        "    "b"  =>  round[r] | round[b] | r>b none,none",
        "	b  =>  round[r] | round[b] | r>b none,none",
        "    a/      b/    c  =>  round[r] | round[a] | round[b] | round[c] | r>a none,none | a>b none,none | r>c none,none",
        "  =>  round[r]",
        "  s  =>  a mind map has one middle",
        "    é[b]  =>  round[r] | rect[b] | r>b none,none",
        "    a-b_1[c]  =>  round[r] | rect[c] | r>c none,none",
      ]
    `);
    expect(each("@startmindmap\n* r", ["** a", "**_ a", "**[#red] a", "**[#red]_ a", "**a", "++ a", "-- a", "*** a", "** a\n*** b\n** c", "left side\n** a", "right side\n** a", "title x", "caption x", "header x", "footer x", "skinparam x", "scale 2", "!x", "' x", "", " * a", " ** a", "a", "* s"], "\n@endmindmap")).toMatchInlineSnapshot(`
      [
        "** a  =>  round[r] | round[a] | r>a none,none",
        "**_ a  =>  round[r] | rect[a] | r>a none,none",
        "**[#red] a  =>  round[r] | round[a] | r>a none,none",
        "**[#red]_ a  =>  round[r] | rect[a] | r>a none,none",
        "**a  =>  line 3 is not a branch",
        "++ a  =>  round[r] | round[a] | r>a none,none",
        "-- a  =>  round[r] | round[a] | r>a none,none",
        "*** a  =>  round[r] | round[a] | r>a none,none",
        "** a/*** b/** c  =>  round[r] | round[a] | round[b] | round[c] | r>a none,none | a>b none,none | r>c none,none",
        "left side/** a  =>  round[r] | round[a] | r>a none,none",
        "right side/** a  =>  round[r] | round[a] | r>a none,none",
        "title x  =>  round[r]",
        "caption x  =>  round[r]",
        "header x  =>  round[r]",
        "footer x  =>  round[r]",
        "skinparam x  =>  round[r]",
        "scale 2  =>  round[r]",
        "!x  =>  round[r]",
        "' x  =>  round[r]",
        "  =>  round[r]",
        " * a  =>  round[r] | round[a] | r>a none,none",
        " ** a  =>  round[r] | round[a] | r>a none,none",
        "a  =>  line 3 is not a branch",
        "* s  =>  a mind map has one middle",
      ]
    `);
    expect(see("@startmindmap\n# r\n## a\n@endmindmap")).toBe("round[r] | round[a] | r>a none,none");
  });

  it("AC-2: the lines decide which kind of PlantUML diagram it is", () => {
    expect(["class A", "abstract A", "interface A {\n}", "enum A", "A <|-- B", "A <|.. B", "A --|> B", "A ..|> B", "state A", "[*] --> A", "participant A", "== x ==\nA -> B", "activate A\nA -> B", "actor A", "actor A\nA -> B", "actor A\n(B)", "database A", "component A", "[A] - B", "B - [A]", "(A) --> B", "B --> (A)", "A -> B", "interface A"].map((text) => `${text.replaceAll("\n", "/")}  =>  ${see(`@startuml\n${text}\n@enduml`)}`)).toMatchInlineSnapshot(`
      [
        "class A  =>  classBox[A]",
        "abstract A  =>  classBox[«abstract»/A]",
        "interface A {/}  =>  classBox[«interface»/A]",
        "enum A  =>  classBox[«enum»/A]",
        "A <|-- B  =>  classBox[A] | classBox[B] | A>B hollowTriangle,none",
        "A <|.. B  =>  classBox[A] | classBox[B] | A>B dashed hollowTriangle,none",
        "A --|> B  =>  classBox[A] | classBox[B] | A>B none,hollowTriangle",
        "A ..|> B  =>  classBox[A] | classBox[B] | A>B dashed none,hollowTriangle",
        "state A  =>  round[A]",
        "[*] --> A  =>  ellipse[] | round[A] | >A none,arrow",
        "participant A  =>  A>· dashed ,none | round[A]",
        "== x ==/A -> B  =>  A>· dashed ,none | B>· dashed ,none | ·>· ,none "x" | round[A] | round[B] | ·>· none,arrow",
        "activate A/A -> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "actor A  =>  A>· dashed ,none | person[A]",
        "actor A/A -> B  =>  A>· dashed ,none | B>· dashed ,none | person[A] | round[B] | ·>· none,arrow",
        "actor A/(B)  =>  person[A] | ellipse[B]",
        "database A  =>  A>· dashed ,none | cylinder[A]",
        "component A  =>  component[A]",
        "[A] - B  =>  component[A] | rect[B] | A>B none,none",
        "B - [A]  =>  rect[B] | component[A] | B>A none,none",
        "(A) --> B  =>  ellipse[A] | rect[B] | A>B none,arrow",
        "B --> (A)  =>  rect[B] | ellipse[A] | B>A none,arrow",
        "A -> B  =>  A>· dashed ,none | B>· dashed ,none | round[A] | round[B] | ·>· none,arrow",
        "interface A  =>  junction[A]",
      ]
    `);
    expect(see("@startuml\n/' what? '/\nclass A /' x '/\n/' y?\nz? '/\n?\n@enduml")).toBe("line 6 is not a box or a link");
    expect([see("words before\n@startuml\nA -> B\n@enduml\nwords after ?"), see("@startuml\nclass A"), see("@startuml x\nclass A\n@enduml"), see("@STARTUML\nclass A\n@ENDUML")]).toEqual(["line 1 is not a box or a link", "classBox[A]", "classBox[A]", "classBox[A]"]);
  });
});
