import { useEffect, useMemo, useRef, useState } from "react";
import type { SpaceEntry } from "./home-client.ts";
import { Icon } from "./Icon.tsx";
import { OwnTemplates } from "./OwnTemplates.tsx";
import type { TemplateClient } from "./own-templates.ts";
import { Preview } from "./Preview.tsx";
import { TEMPLATE_GROUPS, findTemplates, templateItems, type Template } from "./templates.ts";

/** The templates of the person, and what happens with the file of one that they choose. */
export interface OwnGallery {
  client: TemplateClient;
  onPick: (name: string, file: string) => void;
}

interface GalleryProps {
  onPick: (template: Template) => void;
  onClose: () => void;
  onDiagram?: () => void;
  own?: OwnGallery | undefined;
}

/** Every template, by group, with a search. The browser gives a modal dialog its focus trap and its Escape key. */
export function TemplateGallery({ onPick, onClose, onDiagram, own }: GalleryProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [spaces, setSpaces] = useState<readonly SpaceEntry[]>([]);
  useEffect(() => dialog.current?.showModal(), []);
  const client = own?.client;
  useEffect(() => {
    let active = true;
    // Without this list, the gallery still has the other templates.
    client?.spaces().then((found) => active && setSpaces(found), () => undefined);
    return () => void (active = false);
  }, [client]);
  // Each client stays the same while the gallery is open, so a list loads once.
  const shelves = useMemo(() => (client ? spaces.map(({ id, name, role }) => ({ id, name, client: client.ofSpace(id), mayRemove: role === "owner" || role === "member" })) : []), [client, spaces]);
  const pickFile = (name: string, file: string) => {
    onClose();
    own?.onPick(name, file);
  };
  const found = findTemplates(search);
  const pick = (template: Template) => {
    onClose();
    onPick(template);
  };
  return (
    <dialog ref={dialog} className="gallery" aria-label="Templates" data-testid="template-gallery" onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <div className="gallery-body">
        <header>
          <h2>Templates</h2>
          <input type="search" autoFocus placeholder="Search templates" aria-label="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} />
          {onDiagram && <button type="button" className="text-button strong" data-testid="diagram-open" onClick={onDiagram}>Diagram from text</button>}
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {own && <OwnTemplates client={own.client} search={search} onPick={pickFile} />}
        {shelves.map((shelf) => <OwnTemplates key={shelf.id} client={shelf.client} title={`From ${shelf.name}`} mayRemove={shelf.mayRemove} search={search} onPick={pickFile} />)}
        {found.length === 0 && <p role="status">No template matches. Try another word.</p>}
        {TEMPLATE_GROUPS.map((group) => {
          const list = found.filter((template) => template.group === group);
          return list.length === 0 ? null : (
            <section key={group} aria-label={group}>
              <h3>{group}</h3>
              <div className="gallery-grid">
                {list.map((template) => (
                  <button key={template.id} type="button" className="template-card" data-testid={`template-${template.id}`} onClick={() => pick(template)}>
                    <Preview items={templateItems(template)} />
                    <strong>{template.name}</strong>
                    <span>{template.use}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </dialog>
  );
}
