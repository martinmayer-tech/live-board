import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";

const NONE = "frame-ancestors 'none'";

/** The sites of `VITE_EMBED_ORIGINS`. Throws for anything but whole https origins, and http ones of this computer. */
export function embedOrigins(setting: string | undefined): string[] {
  return (setting ?? "").split(/\s+/).filter(Boolean).map((site) => {
    const url = URL.canParse(site) ? new URL(site) : undefined;
    const local = url?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    // A host may hold a semicolon by the URL rules, which would start a new directive here.
    if (!url || url.origin !== site || !/^[a-z]+:\/\/[a-z0-9.-]+(:\d+)?$/.test(site) || !(url.protocol === "https:" || local)) throw new Error(`VITE_EMBED_ORIGINS needs origins such as https://wiki.example.com, not ${site}`);
    return site;
  });
}

/** The nginx settings that let those sites alone frame the page (ADR-0143). With none, nobody can. */
export function allowFraming(config: string, setting: string | undefined): string {
  const sites = embedOrigins(setting);
  if (!config.includes(NONE)) throw new Error(`nginx.conf holds no ${NONE}`);
  return sites.length ? config.replace(NONE, `frame-ancestors ${sites.join(" ")}`) : config;
}

// The image build runs this file as a filter over nginx.conf.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(allowFraming(await text(process.stdin), process.env.VITE_EMBED_ORIGINS));
