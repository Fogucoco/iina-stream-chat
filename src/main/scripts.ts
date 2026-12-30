/**
 * JavaScript for macOS's `osascript`, for what IINA's plugin API lacks. Arguments go in as a list, so
 * nothing from a theme can become code. IINA can lose output that arrives together with the end of
 * the process and output that is not ASCII, so `print` encodes it and waits.
 */
const PRINT = `
function print(text) {
  $.NSFileHandle.fileHandleWithStandardOutput.writeData($(encodeURIComponent(text)).dataUsingEncoding(4));
  delay(0.3);
}`;

/** Prints the names of the installed font families as JSON. */
export const LIST_FONTS = `
ObjC.import("AppKit");
${PRINT}
function run() {
  print(JSON.stringify(ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies)));
}`;

/** Opens the macOS save window and writes a file. Arguments: file name, content. Prints "failed" if it could not. */
export const SAVE_FILE = `
ObjC.import("AppKit");
${PRINT}
function run([name, content]) {
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(1);
  const panel = $.NSSavePanel.savePanel;
  panel.nameFieldStringValue = name;
  panel.canCreateDirectories = true;
  // Above IINA, also in its full screen space.
  panel.level = 8;
  panel.collectionBehavior = (1 << 1) | (1 << 8);
  app.activateIgnoringOtherApps(true);
  if (Number(panel.runModal) !== 1) return;
  if (!$(content).writeToURLAtomicallyEncodingError(panel.URL, false, 4, null)) print("failed");
}`;
