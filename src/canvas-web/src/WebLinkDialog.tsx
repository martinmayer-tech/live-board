import { useEffect, useRef, useState } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { Icon } from "./Icon.tsx";

/** Takes the address of a web page, for a person who doesn't paste it on the board. */
export function WebLinkDialog({ editor }: { editor: BoardEditor }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  const close = () => {
    editor.showDialog(null);
    editor.focus();
  };
  return (
    <dialog ref={dialog} className="gallery small-dialog" aria-label="Add a web page" data-testid="web-dialog" onClose={close}>
      <form
        className="gallery-body" onSubmit={(e) => {
          e.preventDefault();
          const typed = (address.current?.value ?? "").trim();
          const url = /^[a-z]+:/i.test(typed) ? typed : `https://${typed}`;
          if (typed.includes(".") && editor.insertWebLink(url)) close();
          else setWrong(true);
        }}
      >
        <header>
          <h2>Add a web page</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </header>
        <div className="panel-row"><input ref={address} autoFocus autoComplete="off" spellCheck={false} aria-label="Address" placeholder="https://" data-testid="web-address" onChange={() => setWrong(false)} /></div>
        <footer>
          <p role={wrong ? "alert" : undefined}>{wrong ? "This is no web address. Write one such as https://example.com/page." : "The card shows the title and the picture of the page. A video plays beside the board."}</p>
          <button type="submit" className="text-button strong" data-testid="web-add">Add to the board</button>
        </footer>
      </form>
    </dialog>
  );
}
