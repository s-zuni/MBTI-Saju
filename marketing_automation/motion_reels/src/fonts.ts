import { continueRender, delayRender, staticFile } from "remotion";
const WEIGHTS: [number, string][] = [
  [700, "Pretendard-Bold.otf"],
  [800, "Pretendard-ExtraBold.otf"],
  [900, "Pretendard-Black.otf"],
];
let started = false;
export const ensureFonts = () => {
  if (started || typeof document === "undefined") return;
  started = true;
  const handle = delayRender("fonts", { timeoutInMilliseconds: 120000, retries: 2 });
  Promise.all(
    WEIGHTS.map(([w, file]) =>
      new FontFace("Pretendard", `url(${staticFile(`fonts/${file}`)})`, { weight: String(w) })
        .load()
        .then((ff) => document.fonts.add(ff)),
    ),
  )
    .then(() => continueRender(handle))
    .catch((e) => {
      console.error(e);
      continueRender(handle);
    });
};
