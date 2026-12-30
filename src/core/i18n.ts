export type Language = "en" | "ru";

const en = {
  // Chat lines, worded as in Chatterino.
  connected: "connected",
  reconnected: "reconnected",
  disconnected: "disconnected",
  joined: "joined channel",
  noAnswer: "{1} did not answer for “{0}”. Check the channel name.",
  historyFailed: "Could not load recent messages.",
  historyGaps: "Message history may have gaps: the history service had not joined this channel.",
  timedOut: "{0} has been timed out for {1}.",
  banned: "{0} has been permanently banned.",
  cleared: "Chat has been cleared by a moderator.",
  times: "({0} times)",
  deleted: "A message from {0} was deleted: {1}",
  replyingTo: "Replying to",
  timedOutBy: "{0} timed out {1} for {2}.",
  bannedBy: "{0} permanently banned {1}.",
  untimedOut: "{0} was untimed out.", untimedOutBy: "{0} untimed out {1}.",
  unbanned: "{0} was unbanned.", unbannedBy: "{0} unbanned {1}.",
  subscribed: "{0} subscribed. Months: {1}.",
  giftedSubs: "{0} gifted subscriptions ({1}) to {2}. Total gifted: {3}.",
  redeemed: "{0} redeemed {1}", redeemedHeader: "Redeemed {0}",
  kicksGifted: "{0} gifted {1}", kicksGiftedHeader: "Gifted {0}",
  hosted: "{0} hosted the stream. Viewers: {1}.",
  pinned: "{0} pinned: {1}",
  unpinned: "The pinned message was unpinned.",
  modeOn: "{0} mode{1} has been enabled.", modeOff: "{0} mode has been disabled.",
  modeSubscribers: "Subscribers", modeEmotes: "Emote-only", modeSlow: "Slow", modeFollowers: "Followers-only",
  announcement: "Announcement",
  sharedMessage: "Shared message",
  emoteAdded: "{0} added {1} emote: {2}.",
  emoteRemoved: "{0} removed {1} emote: {2}.",
  emoteRenamed: "{0} renamed {1} emote {2} to {3}.",
  emoteSetChanged: "{0} switched the active {1} emote set to “{2}”.",
  someone: "Someone",
  durationUnits: "d h m s",

  // Interface.
  toggleChat: "Show/Hide Chat",
  openInBrowser: "Open channel in browser",
  settings: "Settings",
  back: "Back to chat",
  jumpToBottom: "Jump to bottom",
  waiting: "Play a Twitch or Kick stream to see its chat.",
  notDetected: "Could not tell the channel from this stream. Type a Twitch name or paste a Twitch or Kick link.",
  noChannel: "Kick has no channel “{0}”.",
  channelFailed: "Could not load the channel from Kick. Trying again.",
  channelField: "Channel name or link",
  openChat: "Open",
  badChannel: "This is not a channel name or link.",
  edgeHint: "If the chat covers the video, turn off “Edge-to-Edge Video” in the Layout tab of IINA’s settings sidebar.",
  gotIt: "Got it",
  changeChannel: "Change channel",

  // Settings.
  appearance: "Appearance",
  look: "Style",
  theme: "Theme", themeIina: "Same as IINA", themeMacos: "Same as macOS", themeDark: "Dark", themeLight: "Light",
  fontSize: "Font size",
  timestamps: "Timestamps", off: "Off",
  emotes: "Show emotes",
  animateEmotes: "Animate emotes",
  messages: "Messages",
  hideDeleted: "Hide deleted messages",
  hideModerationNotices: "Hide timeouts, bans and deletion notices",
  messageLimit: "Messages to keep",
  loadHistory: "Load recent messages",
  historyLimit: "Recent messages to load",
  delay: "Chat delay, seconds",
  highlights: "Highlights",
  firstMessage: "First message in the channel",
  watchStreak: "Watch streaks",
  subscription: "Subscriptions",
  announcementHighlight: "Announcements",
  channelPoints: "Channel point rewards",
  notification: "Raids and other notices",
  words: "Words", users: "Users", badges: "Badges",
  ignores: "Ignored words",
  ignoreHint: "Without “hide message”, only the matching text is replaced.",
  add: "Add", remove: "Remove",
  pattern: "Word or phrase", userName: "User name",
  regex: "Regular expression", caseSensitive: "Match case",
  badPattern: "This regular expression is not valid.",
  block: "Hide message", replacement: "Replace with",
  behavior: "Behavior",
  autoOpen: "Open the chat when a stream starts",
  hotkey: "Show/hide hotkey", hotkeyNone: "Not set", hotkeyPress: "Press keys…", clear: "Clear",
  reset: "Reset all settings",
  resetConfirm: "Click again to reset",
};

const ru: typeof en = {
  connected: "подключено",
  reconnected: "подключено снова",
  disconnected: "соединение потеряно",
  joined: "чат открыт",
  noAnswer: "{1} не отвечает по каналу «{0}». Проверь название.",
  historyFailed: "Не удалось загрузить последние сообщения.",
  historyGaps: "В истории могут быть пропуски: сервис истории ещё не следил за этим каналом.",
  timedOut: "{0} получает тайм-аут на {1}.",
  banned: "{0} получает бан навсегда.",
  cleared: "Модератор очистил чат.",
  times: "(раз: {0})",
  deleted: "Удалено сообщение от {0}: {1}",
  replyingTo: "Ответ для",
  timedOutBy: "{0}: тайм-аут для {1} на {2}.",
  bannedBy: "{0}: бан навсегда для {1}.",
  untimedOut: "Тайм-аут снят: {0}.", untimedOutBy: "{0}: тайм-аут снят с {1}.",
  unbanned: "Бан снят: {0}.", unbannedBy: "{0}: бан снят с {1}.",
  subscribed: "{0}: подписка, месяцев: {1}.",
  giftedSubs: "{0} дарит подписки ({1}): {2}. Всего подарено: {3}.",
  redeemed: "{0}: награда {1}", redeemedHeader: "Награда: {0}",
  kicksGifted: "{0} дарит {1}", kicksGiftedHeader: "Подарок: {0}",
  hosted: "{0} приводит зрителей: {1}.",
  pinned: "{0} закрепляет: {1}",
  unpinned: "Сообщение откреплено.",
  modeOn: "{0}{1}: включено.", modeOff: "{0}: выключено.",
  modeSubscribers: "Только для подписчиков", modeEmotes: "Только эмоуты", modeSlow: "Медленный режим",
  modeFollowers: "Только для фолловеров",
  announcement: "Объявление",
  sharedMessage: "Сообщение из общего чата",
  emoteAdded: "{0}: новый эмоут {1} — {2}.",
  emoteRemoved: "{0}: эмоут {1} удалён — {2}.",
  emoteRenamed: "{0}: эмоут {1} {2} теперь называется {3}.",
  emoteSetChanged: "{0}: набор эмоутов {1} сменился на «{2}».",
  someone: "Кто-то",
  durationUnits: "д ч м с",

  toggleChat: "Показать/скрыть чат",
  openInBrowser: "Открыть канал в браузере",
  settings: "Настройки",
  back: "Назад к чату",
  jumpToBottom: "Вниз, к новым",
  waiting: "Запусти стрим на Twitch или Kick, и здесь появится чат.",
  notDetected: "Не удалось определить канал. Введи название канала Twitch или вставь ссылку на Twitch или Kick.",
  noChannel: "На Kick нет канала «{0}».",
  channelFailed: "Не удалось загрузить канал с Kick. Пробую ещё раз.",
  channelField: "Название канала или ссылка",
  openChat: "Открыть",
  badChannel: "Это не похоже на название канала или ссылку.",
  edgeHint: "Если чат закрывает видео, выключи «Видео во все окно» на вкладке «Макет» в боковой панели настроек IINA.",
  gotIt: "Понятно",
  changeChannel: "Сменить канал",

  appearance: "Внешний вид",
  look: "Стиль",
  theme: "Тема", themeIina: "Как в IINA", themeMacos: "Как в macOS", themeDark: "Тёмная", themeLight: "Светлая",
  fontSize: "Размер шрифта",
  timestamps: "Время сообщений", off: "Не показывать",
  emotes: "Показывать эмоуты",
  animateEmotes: "Анимировать эмоуты",
  messages: "Сообщения",
  hideDeleted: "Скрывать удалённые сообщения",
  hideModerationNotices: "Скрывать тайм-ауты, баны и удаления",
  messageLimit: "Сколько сообщений хранить",
  loadHistory: "Загружать последние сообщения",
  historyLimit: "Сколько последних загружать",
  delay: "Задержка чата, секунды",
  highlights: "Подсветка",
  firstMessage: "Первое сообщение на канале",
  watchStreak: "Серии просмотров",
  subscription: "Подписки",
  announcementHighlight: "Объявления",
  channelPoints: "Награды за баллы канала",
  notification: "Рейды и другие уведомления",
  words: "Слова", users: "Пользователи", badges: "Значки",
  ignores: "Игнорируемые слова",
  ignoreHint: "Если не включено «Скрыть сообщение», заменяется только найденный текст.",
  add: "Добавить", remove: "Удалить",
  pattern: "Слово или фраза", userName: "Имя пользователя",
  regex: "Регулярное выражение", caseSensitive: "Учитывать регистр",
  badPattern: "Ошибка в регулярном выражении.",
  block: "Скрыть сообщение", replacement: "Заменить на",
  behavior: "Поведение",
  autoOpen: "Открывать чат при запуске стрима",
  hotkey: "Клавиша показа чата", hotkeyNone: "Не задана", hotkeyPress: "Нажми клавиши…", clear: "Сбросить",
  reset: "Сбросить все настройки",
  resetConfirm: "Нажми ещё раз для сброса",
};

export type TextKey = keyof typeof en;
export type Translate = (key: TextKey, ...values: (string | number)[]) => string;

export function languageOf(tag: string | undefined): Language {
  return tag?.toLowerCase().startsWith("ru") ? "ru" : "en";
}

export function translator(language: Language): Translate {
  const texts = language === "ru" ? ru : en;
  return (key, ...values) => texts[key].replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] ?? ""));
}

/** Formats seconds as "1d 2h 3m 4s". */
export function formatDuration(total: number, t: Translate): string {
  const units = t("durationUnits").split(" ");
  const parts = [Math.floor(total / 86400), Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60];
  return parts.flatMap((value, i) => (value > 0 ? [`${value}${units[i]}`] : [])).join(" ") || `0${units[3]}`;
}

export function formatTime(time: number, format: string): string {
  const date = new Date(time);
  const twelve = format.endsWith(" a");
  const hours = twelve ? date.getHours() % 12 || 12 : date.getHours();
  const two = (value: number) => String(value).padStart(2, "0");
  const text = [
    format.startsWith("hh") ? two(hours) : String(hours),
    two(date.getMinutes()),
    ...(format.includes("ss") ? [two(date.getSeconds())] : []),
  ].join(":");
  return twelve ? `${text} ${date.getHours() < 12 ? "am" : "pm"}` : text;
}
