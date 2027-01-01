import { DESCRIPTION, SITE } from "@/lib/site";

const PROBLEMS = {
  wrong: { title: "wrong password", text: "That password isn’t right. Check it and try again." },
  tooMany: { title: "too many tries", text: "Too many tries from this internet connection. Wait 10 minutes, then try again." },
};

/**
 * The page people see until they enter the password. It is one plain page, so
 * none of the app has to load first, and the form works without JavaScript.
 */
export const lockScreen = (problem?: keyof typeof PROBLEMS) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#eff4f2">
<title>${problem ? `Error: ${PROBLEMS[problem].title}` : "Enter the password"} | Place Compass</title>
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="description" content="${DESCRIPTION}">
<meta property="og:title" content="Place Compass">
<meta property="og:description" content="${DESCRIPTION}">
<meta property="og:site_name" content="Place Compass">
<meta property="og:type" content="website">
<meta property="og:image" content="${SITE}/opengraph-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Place Compass. Know before you go. The logo, a compass needle in an open doorway, with map pins on both sides.">
<meta name="twitter:card" content="summary_large_image">
<style>
${[400, 700, 800].map((weight) => `@font-face { font-family: "Atkinson Hyperlegible Next"; font-weight: ${weight}; font-display: swap; src: url("/lock/letters-${weight}.woff2") format("woff2"); }`).join("\n")}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; min-height: 100vh; min-height: 100dvh; display: flex; background: #eff4f2; color: #1b1f27; font: 400 1.0625rem/1.4 "Atkinson Hyperlegible Next", system-ui, sans-serif; }
main { width: 100%; max-width: 26rem; margin: auto; padding: 1rem 1rem 2rem; }
.film { position: relative; max-width: min(100%, 42vh); margin: 0 auto; }
video { display: block; width: 100%; height: auto; aspect-ratio: 720 / 754; }
.film button { position: absolute; right: 0; top: 0; }
h1 { margin: 1rem 0; font-size: 1.5rem; font-weight: 800; line-height: 1.2; text-align: center; }
form { display: flex; flex-direction: column; gap: .75rem; }
label { font-weight: 700; }
#password { width: 100%; min-height: 52px; padding: 0 .9rem; border: 2px solid #4a5261; border-radius: 14px; background: #fff; color: inherit; font: inherit; font-size: 1.125rem; }
#password[aria-invalid] { border-color: #a31515; }
.error { margin: 0; color: #a31515; font-weight: 700; }
.show { min-height: 44px; display: flex; align-items: center; gap: .75rem; font-weight: 400; cursor: pointer; }
.show input { width: 24px; height: 24px; margin: 0; accent-color: #0e4a43; }
button { min-height: 52px; padding: .75rem 1.25rem; border: 2px solid #0e4a43; border-radius: 14px; background: #0e4a43; color: #fff; font: inherit; font-size: 1.125rem; font-weight: 700; cursor: pointer; }
button:hover { background: #08322d; }
.film button { width: 48px; min-height: 48px; padding: 0; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: #fff; color: #0e4a43; }
.film button:hover { background: #d3e5df; }
:focus-visible { outline: 3px solid #1b1f27; outline-offset: 3px; }
[hidden] { display: none !important; }
@media (max-height: 600px) and (min-width: 600px) {
  main { max-width: 48rem; display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 0 2rem; }
  .film { grid-row: 1 / 3; width: 100%; max-width: 80vh; }
}
</style>
</head>
<body>
<main>
  <div class="film">
    <video id="film" src="/lock/open-door.mp4" poster="/lock/open-door.png" width="720" height="754" muted playsinline preload="${problem ? "none" : "auto"}" role="img" aria-label="Place Compass logo: a compass needle in an open doorway. Know before you go."></video>
    <button type="button" id="play" aria-label="Play animation" hidden><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg></button>
  </div>
  <h1>This test version is locked</h1>
  <form method="post">
    <label for="password">Password</label>
    ${problem ? `<p class="error" id="error">${PROBLEMS[problem].text}</p>` : ""}
    <input id="password" name="password" type="password" required autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false"${problem ? ` aria-invalid="true" aria-describedby="error" autofocus` : ""}>
    <label class="show" id="show" hidden><input type="checkbox">Show password</label>
    <button>Open Place Compass</button>
  </form>
</main>
<script>
(() => {
  const film = document.getElementById("film"), play = document.getElementById("play"), show = document.getElementById("show"), password = document.getElementById("password");
  const shape = play.querySelector("path"), poster = film.poster;
  const label = () => {
    play.setAttribute("aria-label", film.paused ? "Play animation" : "Pause animation");
    shape.setAttribute("d", film.paused ? "M7 4.5v15l12-7.5z" : "M6 5h4v14H6zM14 5h4v14h-4z");
  };
  // It stops on the logo. If a phone refuses to start it, the picture of the logo stays.
  const start = () => { film.removeAttribute("poster"); film.play().catch(() => { film.poster = poster; }); };
  for (const change of ["play", "pause", "ended"]) film.addEventListener(change, label);
  play.addEventListener("click", () => film.paused ? start() : film.pause());
  play.hidden = show.hidden = false;
  if (${!problem} && !matchMedia("(prefers-reduced-motion: reduce)").matches) start();
  show.firstChild.addEventListener("change", (event) => { password.type = event.target.checked ? "text" : "password"; });
  password.form.addEventListener("submit", () => { password.type = "password"; });
})();
</script>
</body>
</html>`;
