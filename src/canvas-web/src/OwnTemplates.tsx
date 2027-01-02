import { itemsFromJson, type BoardItem } from "board-model";
import { useEffect, useState } from "react";
import { Icon } from "./Icon.tsx";
import type { OwnTemplate, TemplateClient } from "./own-templates.ts";
import { Preview } from "./Preview.tsx";

/** A small drawing shows no more than this, and stays quick. */
const DRAWN_ITEMS = 400;

interface CardProps {
  template: OwnTemplate;
  client: TemplateClient;
  onPick: (name: string, file: string) => void;
  onRemoved: () => void;
  mayRemove: boolean;
}

function OwnCard({ template: { id, name }, client, onPick, onRemoved, mayRemove }: CardProps) {
  const [file, setFile] = useState<{ text: string; items: BoardItem[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    client.file(id).then(
      (text) => active && setFile({ text, items: itemsFromJson(text) ?? [] }),
      () => active && setFailed(true),
    );
    return () => void (active = false);
  }, [client, id]);
  const remove = () => client.remove(id).then(onRemoved, () => setFailed(true));
  return (
    <div className="own-template">
      <button type="button" className="template-card" data-testid="own-template" disabled={!file} onClick={() => file && onPick(name, file.text)}>
        <Preview items={file?.items.slice(0, DRAWN_ITEMS) ?? []} />
        <strong>{name}</strong>
        {failed && <span role="alert">That didn&apos;t work. Try again soon.</span>}
      </button>
      {asking ? (
        <div className="board-ask" role="group" aria-label={`Delete ${name}?`}>
          <p>Delete this template? Boards that started from it stay.</p>
          <button type="button" className="text-button danger" data-testid="template-remove-yes" onClick={() => void remove()}>Delete</button>
          <button type="button" className="text-button" autoFocus onClick={() => setAsking(false)}>Keep</button>
        </div>
      ) : mayRemove && (
        <button type="button" className="icon-button board-remove" data-testid="template-remove" aria-label={`Delete ${name}`} title="Delete" onClick={() => setAsking(true)}>
          <Icon name="trash" />
        </button>
      )}
    </div>
  );
}

interface OwnProps {
  client: TemplateClient;
  search: string;
  onPick: CardProps["onPick"];
  title?: string;
  mayRemove?: boolean;
}

/** The templates that the person kept (ADR-0139), or those of a space (ADR-0147). */
export function OwnTemplates({ client, search, onPick, title = "Yours", mayRemove = true }: OwnProps) {
  const [own, setOwn] = useState<readonly OwnTemplate[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    client.list().then(
      (found) => active && setOwn(found),
      () => active && setFailed(true),
    );
    return () => void (active = false);
  }, [client]);
  const words = search.trim().toLowerCase();
  const shown = own.filter(({ name }) => name.toLowerCase().includes(words));
  if (failed) return <p role="alert">Your own templates didn&apos;t load. The others are below.</p>;
  if (shown.length === 0) return null;
  return (
    <section aria-label={title} data-testid="own-templates">
      <h3>{title}</h3>
      <div className="gallery-grid">
        {shown.map((template) => (
          <OwnCard key={template.id} template={template} client={client} mayRemove={mayRemove} onPick={onPick} onRemoved={() => setOwn((list) => list.filter(({ id }) => id !== template.id))} />
        ))}
      </div>
    </section>
  );
}
