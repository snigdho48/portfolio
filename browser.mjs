import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
const cache = process.env.LOCALAPPDATA + "/ms-playwright";
// Optional second check on the full Chromium binary with its normal compositor.
const full = process.env.FULL_CHROMIUM === "1";
const binary =
  existsSync(cache) &&
  readdirSync(cache)
    .sort()
    .reverse()
    .filter((f) => f.startsWith(full ? "chromium-" : "chromium_headless_shell-"))
    .map(
      (f) =>
        cache +
        "/" +
        f +
        (full ? "/chrome-win64/chrome.exe" : "/chrome-headless-shell-win64/chrome-headless-shell.exe"),
    )
    .find(existsSync);
export const launch = () => {
  if (full && !binary) throw Error("Full Chromium binary missing from " + cache);
  return chromium.launch({
    executablePath: binary || undefined,
    args: full ? [] : [
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--enable-unsafe-swiftshader",
    ],
  });
};
