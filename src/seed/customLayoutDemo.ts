// Пример своей вёрстки для демо-данных: так её пишет агент из чата.
// Тексты - в блоках материала, вёрстка ставит их метками <pd-block>.
// Проверяется тестом tests/unit/customLayout.test.ts.

type Ids = { cover: number; side: number; strip: [number, number, number, number] }

export function demoLayout(ids: Ids): { html: string; css: string } {
  return {
    html: `<div class="progress" aria-hidden="true"></div>
<header class="cover" data-scroll>
  <div class="cover-media"><pd-media id="${ids.cover}" size="landscape" priority="true" sizes="100vw" class="cover-img"></pd-media></div>
  <div class="cover-text">
    <p class="kicker"><pd-rubric></pd-rubric><span class="dot">·</span><pd-type></pd-type></p>
    <pd-title class="title"></pd-title>
    <pd-lead class="lead"></pd-lead>
  </div>
  <span class="hint" aria-hidden="true">Листайте</span>
</header>
<section class="intro" data-reveal="">
  <pd-block n="1" variant="bare" class="dropcap"></pd-block>
</section>
<section class="split">
  <div class="split-media" data-reveal="image"><pd-media id="${ids.side}" size="portrait" sizes="(min-width: 1024px) 45vw, 100vw"></pd-media></div>
  <div class="split-text"><pd-block n="2" variant="bare"></pd-block></div>
</section>
<section class="quote" data-reveal=""><pd-block n="3" variant="bare"></pd-block></section>
<section class="strip" aria-label="Образы" data-cursor="Листать">
  <figure data-reveal="" style="--d: 0ms"><pd-media id="${ids.strip[0]}" size="portrait" sizes="(min-width: 1024px) 30vw, 75vw"></pd-media></figure>
  <figure data-reveal="" style="--d: 120ms"><pd-media id="${ids.strip[1]}" size="portrait" sizes="(min-width: 1024px) 30vw, 75vw"></pd-media></figure>
  <figure data-reveal="" style="--d: 240ms"><pd-media id="${ids.strip[2]}" size="portrait" sizes="(min-width: 1024px) 30vw, 75vw"></pd-media></figure>
  <figure data-reveal="" style="--d: 360ms"><pd-media id="${ids.strip[3]}" size="portrait" sizes="(min-width: 1024px) 30vw, 75vw"></pd-media></figure>
</section>
<section class="outro" data-reveal="">
  <pd-block n="4" variant="bare"></pd-block>
  <pd-credits class="credits"></pd-credits>
</section>`,
    css: `:root { --wine: #5e1a24; --gap: clamp(1.25rem, 4vw, 3rem); }
.progress { position: sticky; top: 0; z-index: 5; height: 2px; background: var(--color-accent); transform-origin: 0 50%; transform: scaleX(var(--page-progress, 0)); }
.cover { position: relative; height: calc(100svh - var(--header-h)); min-height: 34rem; overflow: hidden; background: var(--wine); color: var(--color-paper); }
.cover-media { position: absolute; inset: -6% 0; }
.cover-img { width: 100%; height: 100%; object-fit: cover; transform: translateY(calc((var(--progress, 0.45) - 0.45) * 25%)) scale(1.08); }
.cover::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, rgb(40 10 16 / 0.92), rgb(40 10 16 / 0.15) 60%); }
.cover-text { position: absolute; inset: auto 0 0; z-index: 1; padding: var(--gap); padding-bottom: 4.5rem; text-align: center; animation: rise 1.4s var(--ease-expo) both 0.2s; }
.kicker { font: 500 0.7rem/1 var(--font-sans); letter-spacing: 0.3em; text-transform: uppercase; }
.kicker a { color: inherit; }
.dot { margin: 0 0.8em; opacity: 0.6; }
.title { margin: 1.25rem auto 0; max-width: 14ch; font: 400 clamp(3rem, 11vw, 8.5rem)/0.92 var(--font-serif); letter-spacing: -0.02em; }
.lead { margin: 1.5rem auto 0; max-width: 34rem; font: italic 400 clamp(1.2rem, 2.4vw, 1.6rem)/1.35 var(--font-serif); color: var(--color-blush); }
.hint { position: absolute; left: 50%; bottom: 1.25rem; z-index: 1; translate: -50% 0; font: 500 0.6rem/1 var(--font-sans); letter-spacing: 0.3em; text-transform: uppercase; opacity: 0.7; animation: nudge 2.4s ease-in-out infinite; }
.intro { max-width: 40rem; margin: 0 auto; padding: 5rem var(--gap) 3rem; font: 400 1.35rem/1.6 var(--font-serif); color: var(--color-ink-soft); }
.intro p + p { margin-top: 1.2rem; }
.dropcap > p:first-child::first-letter { float: left; margin: 0.08em 0.12em 0 0; font-size: 4.8em; line-height: 0.8; color: var(--color-accent); }
.split { display: grid; gap: var(--gap); padding: 2rem var(--gap) 4rem; }
.split-media img { width: 100%; height: auto; }
.split-text { align-self: center; font: 400 1.3rem/1.6 var(--font-serif); color: var(--color-ink-soft); }
.split-text p + p { margin-top: 1.2rem; }
.quote { padding: 5rem var(--gap); background: var(--wine); color: var(--color-paper); text-align: center; }
.quote blockquote p { max-width: 18ch; margin: 0 auto; font: italic 400 clamp(2.4rem, 7vw, 5.5rem)/1 var(--font-serif); }
.quote blockquote p::before { content: "«"; display: block; margin-bottom: 1rem; color: var(--color-blush); }
.quote .pd-quote-author { margin-top: 2rem; font: 500 0.7rem/1 var(--font-sans); letter-spacing: 0.3em; text-transform: uppercase; color: var(--color-blush); }
.strip { display: grid; grid-auto-flow: column; grid-auto-columns: 75%; gap: 1rem; padding: 4rem var(--gap); overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.strip figure { scroll-snap-align: center; }
.strip img { width: 100%; height: auto; transition: scale 0.8s var(--ease-lux); }
.strip figure:hover img { scale: 1.03; }
.outro { max-width: 40rem; margin: 0 auto; padding: 1rem var(--gap) 2rem; font: 400 1.3rem/1.6 var(--font-serif); color: var(--color-ink-soft); }
.credits { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem 1.5rem; margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--color-line); font: 400 0.85rem/1.4 var(--font-sans); }
.credits dt { color: var(--color-muted); }
@media (min-width: 1024px) {
  .split { grid-template-columns: 5fr 4fr; align-items: start; padding-inline: 6vw; }
  .split-media { position: sticky; top: calc(var(--header-h) + 2rem); }
  .split-text { padding-block: 30vh; }
  .strip { grid-auto-columns: 30%; }
}
@keyframes rise { from { opacity: 0; translate: 0 2rem; } to { opacity: 1; translate: 0 0; } }
@keyframes nudge { 0%, 100% { translate: -50% 0; } 50% { translate: -50% 0.4rem; } }`,
  }
}
