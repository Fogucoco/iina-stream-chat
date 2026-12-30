export interface IrcMessage {
  tags: Map<string, string>;
  prefix: string;
  command: string;
  params: string[];
}

const TAG_ESCAPES: Record<string, string> = { ":": ";", s: " ", r: "\r", n: "\n", "\\": "\\" };

function unescapeTag(value: string): string {
  return value.replace(/\\(.?)/g, (_, char: string) => TAG_ESCAPES[char] ?? char);
}

/** Parses one IRCv3 line without its trailing CRLF. */
export function parseIrc(line: string): IrcMessage | null {
  const match = /^(?:@([^ ]*) +)?(?::([^ ]*) +)?([^ ]+)(?: +(.*))?$/.exec(line);
  if (!match) return null;

  const tags = new Map<string, string>();
  for (const tag of match[1]?.split(";") ?? []) {
    const eq = tag.indexOf("=");
    const key = eq < 0 ? tag : tag.slice(0, eq);
    if (key) tags.set(key, eq < 0 ? "" : unescapeTag(tag.slice(eq + 1)));
  }

  const params: string[] = [];
  let rest = match[4] ?? "";
  while (rest) {
    if (rest.startsWith(":")) {
      params.push(rest.slice(1));
      break;
    }
    const space = rest.indexOf(" ");
    params.push(space < 0 ? rest : rest.slice(0, space));
    rest = space < 0 ? "" : rest.slice(space).trimStart();
  }

  return { tags, prefix: match[2] ?? "", command: match[3]!, params };
}
