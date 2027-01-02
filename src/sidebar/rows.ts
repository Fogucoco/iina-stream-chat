import type { Badge, BadgeStore } from "../core/badges";
import type { Emote, ImageSet } from "../core/emotes";
import { formatTime, type Translate } from "../core/i18n";
import type { Message } from "../core/messages";
import type { PaintStore } from "../core/paints";
import { motionOf, type Settings } from "../core/settings";
import { chatColor, colorImage, nameColor, type ThemeColors } from "../core/themes";
import type { Word } from "../core/words";

const EMOJI_URL = "https://pajbot.com/static/emoji-v2/img/twitter/64/";
const EMOTE_PLACEHOLDER_PX = 28;

/** The CSS size of a loaded image whose size was not known before. */
function loadedSize(img: HTMLImageElement, fit: number | undefined): [number, number] {
  const scale = fit ? fit / Math.max(1, Math.min(img.naturalWidth, img.naturalHeight)) : 1;
  return [Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale)];
}

export interface RowContext {
  settings: Settings;
  colors: ThemeColors;
  t: Translate;
  badges: BadgeStore;
  paints: PaintStore;
  /** The logged-in user has blocked this user. */
  isBlocked?(userId: string): boolean;
  canReply?: boolean;
}

function span(className: string, text = ""): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function image(images: ImageSet, animate: boolean, alt: string): HTMLElement {
  const still = !animate && images.animated;
  const srcset = still ? (images.still ?? images.srcset) : images.srcset;
  const img = document.createElement("img");
  img.alt = alt;
  img.decoding = "async";
  img.draggable = false;
  if (images.width) {
    img.width = images.width;
    img.height = images.height;
  } else {
    // Only the file knows its size; hold a usual one until then so that the text does not jump.
    img.width = img.height = EMOTE_PLACEHOLDER_PX;
    img.onload = () => ([img.width, img.height] = loadedSize(img, images.fit));
  }
  img.srcset = srcset.map(({ url, density }) => `${url} ${density}x`).join(", ");
  if (!still || images.still) return img;

  // BetterTTV and Kick have no still versions: draw the first frame once.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = EMOTE_PLACEHOLDER_PX;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", alt);
  img.onload = () => {
    const [width, height] = images.width ? [images.width, images.height] : loadedSize(img, images.fit);
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  };
  return canvas;
}

function emoteTitle(emote: Emote): string {
  return [
    emote.name,
    ...(emote.baseName ? [`Alias of ${emote.baseName}`] : []),
    [emote.scope, emote.provider, "Emote"].filter(Boolean).join(" "),
    ...(emote.author ? [`By: ${emote.author}`] : []),
  ].join("\n");
}

function badgeElement(badge: Badge, animate: boolean): HTMLElement {
  const element = image(badge.images, animate, badge.title);
  element.className = "badge";
  element.title = badge.title;
  if (badge.color) element.style.backgroundColor = badge.color;
  return element;
}

function emojiElement(text: string): HTMLElement {
  const img = document.createElement("img");
  const code = [...text].map((char) => char.codePointAt(0)!.toString(16).padStart(4, "0")).join("-");
  img.className = "emoji";
  img.alt = img.title = text;
  img.draggable = false;
  img.onerror = () => img.replaceWith(text);
  img.src = `${EMOJI_URL}${code}.png`;
  return img;
}

/** Gives a name or a mention its color, or the gradient that the theme has for all names. */
function colorName(element: HTMLElement, color: string | undefined, colors: ThemeColors): void {
  if (color) element.style.color = nameColor(color, colors);
  if (!color || !colors.gradients?.names) return;
  element.classList.add("paint");
  element.style.backgroundImage = colorImage(colors, "names");
}

function wordElement(word: Word, context: RowContext): Node {
  const { settings, colors } = context;
  switch (word.type) {
    case "text":
      return document.createTextNode(word.text);
    case "mention": {
      const element = span("mention", word.text);
      element.dataset.user = word.login;
      colorName(element, word.color, colors);
      return element;
    }
    case "link": {
      // No href: the page itself must never navigate. Clicks open the system browser.
      const element = span("link", word.text);
      element.dataset.url = element.title = word.url;
      return element;
    }
    case "bits": {
      const element = span("bits", word.text);
      if (word.color) element.style.color = chatColor(word.color, colors);
      return element;
    }
    case "emoji":
      return settings.emotes ? emojiElement(word.text) : document.createTextNode(word.text);
    case "gif": {
      if (!settings.emotes) return document.createTextNode(word.text);
      const url = `https://media4.giphy.com/media/${word.id}`;
      const img = document.createElement("img");
      img.className = "gif";
      img.alt = img.title = word.text;
      img.height = 100;
      const file = motionOf(settings).emotes ? ".webp" : "_s.gif";
      img.srcset = `${url}/100${file} 1x, ${url}/200${file} 2x`;
      img.onerror = () => img.replaceWith(word.text);
      return img;
    }
    case "emote": {
      if (!settings.emotes) return document.createTextNode(word.emotes.map((emote) => emote.name).join(" "));
      const element = span(word.big ? "emote big" : "emote");
      element.title = word.emotes.map(emoteTitle).join("\n\n");
      element.append(...word.emotes.map((emote) => image(emote, motionOf(settings).emotes, emote.name)));
      return element;
    }
  }
}

function appendWords(parent: HTMLElement, words: Word[], context: RowContext): void {
  words.forEach((word, i) => {
    if (i > 0 && !word.glued) parent.append(" ");
    parent.append(wordElement(word, context));
  });
}

function nameElement(message: Message, context: RowContext): HTMLElement {
  const { colors, paints } = context;
  const text = message.localizedName ? `${message.displayName}(${message.localizedName})` : message.displayName;
  const name = span("name", text);
  name.dataset.user = message.displayName;
  colorName(name, message.color ?? colors.names, colors);
  const { color } = name.style;
  // One color for all names leaves no place for paints.
  const paint = colors.names ? undefined : paints.find(message.login);
  if (paint) {
    name.classList.add("paint");
    if (color) name.style.backgroundColor = color;
    name.style.backgroundImage = paint.image;
    name.style.filter = paint.shadow;
  }
  return name;
}

/** Builds one chat line. All text goes in as text nodes, never as HTML. */
export function buildRow(message: Message, context: RowContext): HTMLElement {
  const { settings, colors, t } = context;
  const row = document.createElement("div");
  row.className = `row ${message.kind}`;
  if (message.highlight) {
    row.classList.add("highlighted");
    row.style.setProperty("--highlight", message.highlight);
  }
  if (message.disabled) row.classList.add("disabled");
  if (message.recent) row.classList.add("recent");
  if (message.key % 2) row.classList.add("odd");

  if (message.reply) {
    const { userId, name, color, text, action } = message.reply;
    const line = document.createElement("div");
    line.className = "reply";
    line.append(`↱ ${t("replyingTo")} `);
    if (userId && context.isBlocked?.(userId)) {
      line.append(t("blockedUser"));
    } else {
      const author = span("mention", `@${name}${action ? "" : ":"}`);
      colorName(author, color, colors);
      line.append(author, " ", span("quote", text));
      line.title = text;
    }
    row.append(line);
  }
  if (message.header.length) {
    const line = document.createElement("div");
    line.className = "header";
    appendWords(line, message.header, context);
    row.append(line);
  }

  if (settings.timestampFormat) row.append(span("time", formatTime(message.time, settings.timestampFormat)), " ");

  const body = span("body");
  if (message.kind === "chat") {
    for (const badge of [...message.badges, ...context.badges.thirdParty(message.userId)]) {
      row.append(badgeElement(badge, motionOf(settings).emotes), " ");
    }
    row.append(nameElement(message, context), message.action ? " " : span("colon", ":"), message.action ? "" : " ");
    if (message.action && message.color) body.style.color = nameColor(message.color, colors);
  }
  appendWords(body, message.words, context);
  row.append(body);
  if (context.canReply && message.kind === "chat" && message.id && !message.disabled) {
    const reply = document.createElement("button");
    reply.type = "button";
    reply.className = "replyButton";
    reply.title = t("reply");
    reply.textContent = "↰";
    row.append(reply);
  }
  return row;
}
