// Ported from Chatterino7 (common/LinkParser.cpp). See THIRD_PARTY.md.
import tldList from "../data/tlds.json";

const TLDS = new Set<string>(tldList);
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/;
const LINK = /^(https?:\/\/)?((?:[0-9a-z_\-]|[^\x00-\x7f])+(?:\.(?:[0-9a-z_\-]|[^\x00-\x7f])+)+)(:\d{1,5}(?=[/?#]|$))?([/?#].*)?$/iu;

export interface ParsedLink {
  /** Text around the link that is not part of it, such as brackets. */
  before: string;
  text: string;
  after: string;
  url: string;
}

export function parseLink(word: string): ParsedLink | null {
  if (!word.includes(".")) return null;
  const before = /^[<*_~(]*/.exec(word)![0];
  let text = word.slice(before.length).replace(/[>?!.,:*~)]+$/, "");
  const match = LINK.exec(text);
  if (!match) return null;
  const host = match[2]!;
  if (!IPV4.test(host) && !TLDS.has(host.slice(host.lastIndexOf(".") + 1).toLowerCase())) return null;

  // Give back closing brackets that belong to the link, as in "a.com/x_(y)".
  let end = before.length + text.length;
  let open = (text.match(/\(/g)?.length ?? 0) - (text.match(/\)/g)?.length ?? 0);
  while (open > 0 && word[end] === ")") {
    end++;
    open--;
  }
  text = word.slice(before.length, end);

  return { before, text, after: word.slice(end), url: match[1] ? text : `https://${text}` };
}
