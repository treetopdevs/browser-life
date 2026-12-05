// The site's chrome in one place: the header every public page wears, the footer, and where each world page sits in
// the story. Pages hold markers (`<!--site:header-->`, `<!--site:footer-->`, `<!--site:trail-->`,
// `<!--site:onward-->`) and the Vite plugin in vite.config.ts fills them, in dev and in the build, so the navigation
// cannot drift from page to page again (the 29 Nov audit found five different headers). Pure strings: no DOM, so the
// plugin, the unit test and the Worlds page read the same lists.
import { REACHES, RUNGS, type Reach } from "./story/ladder.ts";

/**
 * The four places a visitor goes. Story leads: it says where the work is going and links every world. Lab opens the
 * world picker at /worlds/, not the jar: the jar is one world of seven (docs/lab-world-selector-2026-12-03.md).
 */
export const NAV = [
  { href: "/story/", label: "Story" },
  { href: "/worlds/", label: "Lab" },
  { href: "/research/", label: "Journal" },
  { href: "/participate/", label: "Join in" },
] as const;

/** Everything else a visitor may want, kept in the footer. */
export const FOOTER = [
  { href: "/how-it-works/", label: "How it works" },
  { href: "/experiments/", label: "Every result" },
  { href: "/garden/", label: "Shared garden" },
  { href: "/status/", label: "Status" },
  { href: "/about/", label: "About" },
  { href: "/privacy/", label: "Privacy" },
  { href: "https://github.com/treetopdevs/browser-life", label: "Source code" },
] as const;

/** A chapter of the story, by its anchor on /story/ and the words its eyebrow uses. */
export interface Chapter { id: string; label: string }

export const CHAPTERS: Chapter[] = [
  { id: "chapter-1", label: "1 · The jar" },
  { id: "chapter-2", label: "2 · The long run" },
  { id: "chapter-3", label: "3 · The instruments" },
  { id: "chapter-4", label: "4 · A hand on the dial" },
  { id: "chapter-5", label: "5 · A second pair of eyes" },
  { id: "chapter-6", label: "6 · Other worlds" },
  { id: "chapter-7", label: "7 · Sharper questions" },
  { id: "chapter-8", label: "8 · A body of its own" },
  { id: "chapter-9", label: "9 · Going to the food" },
  { id: "chapter-10", label: "10 · Back to the first jar" },
];

/**
 * A world with a page of its own. `chapter` is the story chapter that cites it; a world the story does not cite is a
 * sketch, kept on the Worlds page under its own heading. Listed in story order, which is also the order the
 * onward link walks. `line` says in plain words what you would watch there.
 */
export interface WorldPage {
  path: string; name: string; chapter?: string; line: string;
  /** A word this page must never show (its onward link skips a next world whose name holds it). */
  never?: string;
}

export const WORLD_PAGES: WorldPage[] = [
  { path: "/assembly/", name: "Assembly observer", chapter: "chapter-3",
    line: "Does copying a random motif look like building something? An observer checked on matched objects." },
  { path: "/predictability/", name: "Predictability atlas", chapter: "chapter-3",
    line: "One simple observer reads nine movies and one ecology, to show what makes a movie hard to predict." },
  { path: "/soup/", name: "Program soup", chapter: "chapter-6",
    line: "Random 64-byte programs, where programs that copy themselves appear on their own and spread." },
  { path: "/mycelium/", name: "Mycelium world", chapter: "chapter-6",
    line: "Particles with small neural controllers eat, lay trail and split, with matter counted exactly." },
  { path: "/mycelium3d/", name: "Mycelium in a jar", chapter: "chapter-6",
    line: "The mycelium world in a closed three-dimensional jar, lit from the top." },
  { path: "/slab/", name: "Slab viewer", chapter: "chapter-6",
    line: "Two thin three-dimensional worlds: a three-way contest and the main ecology on a slab." },
  { path: "/food-bands/", name: "Food bands", chapter: "chapter-6",
    line: "Where food is offered, and how it moves, drawn live as the screens ran it." },
  { path: "/hungry-shapes/", name: "Hungry shapes", chapter: "chapter-6",
    line: "Three matched worlds offer renewing food in different patterns: where can growing shapes survive?" },
  { path: "/controller-locality/", name: "Controller locality", chapter: "chapter-7",
    line: "What does one small edit to a creature’s controller change, and does helping one thing cost another?" },
  { path: "/moving-light/", name: "A moving sun", chapter: "chapter-7",
    line: "Does a packed group follow a sliding sun better than the same bodies spread apart?" },
  { path: "/niche/", name: "A builder’s niche", chapter: "chapter-7",
    line: "A builder reshapes a small world and is removed: does what it left help a receiver?" },
  { path: "/opponents/", name: "Historical opponents", chapter: "chapter-7",
    line: "Can a head-to-head contest tell a few known organisms apart?" },
  { path: "/bodies/", name: "Set-loose bodies", chapter: "chapter-8",
    line: "A body is only a pile of cells a local rule keeps together. Wound it, then let it mutate." },
  { path: "/vesicle/", name: "Walls made of matter", chapter: "chapter-8",
    line: "Cell walls of conserved material that grow, pinch in two and burst. Nobody tells a cell to divide." },
  { path: "/oligomer/", name: "Walls made of oligomers", chapter: "chapter-8", never: "droplet",
    line: "Compartments build walls from one of six patterns, and predators can evolve to cut the one that spreads." },
  { path: "/dropgenes/", name: "Droplet genes", chapter: "chapter-8",
    line: "Patches of wall must keep a copy of every gene to go on making wall, with and without a parasite." },
  { path: "/softroam/", name: "Soft Roam", chapter: "chapter-9",
    line: "Bodies of joined cells that glide, bend, heal and turn as one toward their food. The world we are in now." },
  { path: "/softroam3d/", name: "Soft Roam 3D", chapter: "chapter-9",
    line: "Soft Roam in a water column: springs between cells, sinking food, and a buoyancy gene each body inherits." },
  { path: "/fern/", name: "Pinned patterns", chapter: "chapter-10",
    line: "One colony in the first jar, with polymer that holds cells in place: spots, rings, fingers and stripes." },
  { path: "/particles/", name: "Particle playground",
    line: "Attraction, renewable food, inherited movement and mutation: little lives moving together." },
  { path: "/spatial/", name: "Spatial particle worlds",
    line: "Three founding families move through a wraparound cube on patches of food. You can orbit it." },
  { path: "/development/", name: "Growing families",
    line: "Connected bodies grown from inherited developmental programs, with and without small mutations." },
  { path: "/matter/", name: "A counted aquarium",
    line: "Four tanks start from the same counted matter; rain and burial change where it sits." },
  { path: "/currents/", name: "Nutrient currents",
    line: "Rain and a nutrient conveyor: can a designed pump keep a growth zone supplied?" },
  { path: "/boundaries/", name: "Boundary fields",
    line: "Four small rule sets act on one field; the outlines are an engineered gate, not a living membrane." },
  { path: "/ecosystem/", name: "Evolving ecosystem",
    line: "Plant an advantage, give it a rival, and watch what their descendants become." },
  { path: "/vision-screen/", name: "Vision screen",
    line: "Saved stills scored by an image and text model, with the control fixtures it failed." },
];

/** A world set up a particular way: a link that opens it so, and one line on what to watch for. */
export interface Setup { name: string; href: string; why: string }

/**
 * A world on the lab's main shelf: one of the story ladder's seven (`REACHES`, matched by `path`), which supplies its
 * full name, what it had and the rung it stopped on. This adds only what choosing needs. `setups` are links: every
 * one of these pages reads its settings from its address (setup-link.ts; the jar and Soft Roam in their own way).
 * `tries` name something to do there that a link cannot set up.
 * `also` are world pages that are views of this world. The site-chrome test holds all of it to the ladder, to
 * WORLD_PAGES, to the jar's Start here list and to Soft Roam's starts.
 */
export interface LabWorld {
  path: string;
  /** The name on the world bar. */
  short: string;
  /** The words on the card's button. */
  open: string;
  setups: Setup[];
  tries: string[];
  also: string[];
}

export const LAB_WORLDS: LabWorld[] = [
  { path: "/lab/", short: "The jar", open: "Open the jar", tries: [], also: ["/fern/"],
    setups: [
      { name: "Even light", href: "/lab/?world=spots", why: "The simplest jar. Watch biomass condense into spots that grow, split and drift." },
      { name: "Patchwork seasons", href: "/lab/?world=seasons", why: "A checkerboard of light with a season every 4,000 steps. Press 8 for the Light view and watch the season turn." },
      { name: "Sun-followers vs sleepers", href: "/lab/?world=planet-followers", why: "A race you can watch: sun-followers against sleepers under a moving sun. The Lineages view shows who holds the field after a few days." },
      { name: "Wandering sun (three-way race)", href: "/lab/?world=planet-wander", why: "Sleepers, blind drifters and sensing followers under a sun that turns back. The sensors are the ones that survived in our one look." },
      { name: "The breeder", href: "/lab/?world=breeder", why: "Breed by hand: sixteen ponds, a cycle every 5,000 steps, and you choose the donors." },
    ] },
  { path: "/soup/", short: "Program soup", open: "Open the soup", also: [],
    setups: [
      { name: "The paper’s soup", href: "/soup/#grid=240x135&mutation=0.000244140625", why: "The page’s own start: 32,400 programs at the paper’s mutation rate. The wait for copiers is long and depends on luck. Without WebGPU the page runs the quicker grid instead." },
      { name: "A quicker grid", href: "/soup/#grid=120x68", why: "8,160 programs: quicker steps, longer odds." },
      { name: "No mutation", href: "/soup/#mutation=0", why: "Only what the programs write changes the soup." },
    ],
    tries: ["Plant copiers on a square to skip the wait."] },
  { path: "/mycelium/", short: "Mycelium", open: "Open the mycelium world", also: ["/mycelium3d/"], tries: [],
    setups: [
      { name: "Inherited controllers", href: "/mycelium/#heredity=inherit&trailrule=none", why: "The page’s own start: a daughter gets her parent’s controller, sometimes mutated, and laying trail is only a cost." },
      { name: "Heredity blocked", href: "/mycelium/#heredity=blocked", why: "The control: every daughter gets a brand-new random controller." },
      { name: "A toll road", href: "/mycelium/#trailrule=toll", why: "Moving on trail is cheaper for the particles that lay it." },
      { name: "A conduit", href: "/mycelium/#trailrule=conduit8", why: "Nutrient flows faster along connected trail." },
    ] },
  { path: "/bodies/", short: "Bodies", open: "Open the bodies", also: [],
    setups: [
      { name: "Forage and transport", href: "/bodies/#rules=2", why: "The page’s own start, v2: a body forages and moves food through itself, under scarcity." },
      { name: "Own tile only", href: "/bodies/#rules=1", why: "The original rules, v1: each cell feeds from its own tile." },
    ],
    tries: ["Click a body to wound it and watch it regrow."] },
  { path: "/vesicle/", short: "Vesicles", open: "Open the vesicles", also: [], tries: [],
    setups: [
      { name: "Garden", href: "/vesicle/#start=garden", why: "The page’s own start: cells grow, divide and die, with no heredity." },
      { name: "Heredity in the wall", href: "/vesicle/#start=wall", why: "The beads of the wall carry what is inherited." },
      { name: "Jobs", href: "/vesicle/#start=jobs", why: "The wall carries two enzymes, one that harvests and one that digests." },
      { name: "Wild dish", href: "/vesicle/#start=wild", why: "Four times the area, light in drifting pale patches, and a ring burst now and then." },
    ] },
  { path: "/dropgenes/", short: "Droplet genes", open: "Open the droplets", also: [], tries: [],
    setups: [
      { name: "Two genes, gated", href: "/dropgenes/#genes=2&gate=on&parasite=on", why: "The page’s own start: walls hold the copies in, and a faster, useless parasite can arise." },
      { name: "Gate off", href: "/dropgenes/#gate=off", why: "Templates leak across the gaps between compartments, the parasite’s included." },
      { name: "No parasite", href: "/dropgenes/#parasite=off", why: "No parasite ever arises. A compartment can still lose a gene by chance." },
      { name: "Eight genes", href: "/dropgenes/#genes=8", why: "Wall is made only where all eight kinds have copies nearby, so a kind is easier to lose by chance." },
    ] },
  { path: "/softroam/", short: "Soft Roam", open: "Open Soft Roam", tries: [], also: ["/softroam3d/"],
    setups: [
      { name: "Big bodies", href: "/softroam/#start=bodies", why: "The page’s own start: armoured herds, groves with leaves held out to the light, and pack hunters, under a sun and a year." },
      { name: "Big bodies, three levels deep", href: "/softroam/#start=deep", why: "Floor, mid-water and surface. Food lies on the floor and light comes from above, so a hungry body dives." },
      { name: "The seasons", href: "/softroam/#start=seasons", why: "A sun that sweeps round every day and a year that swings from lean to rich." },
      { name: "The garden", href: "/softroam/#start=garden", why: "Lines, plates, crosses, blocks, specks and bushes under even light: no sun, senses or manners." },
    ] },
];

/** Sub-pages that belong to a world page and take its place in the story (their trail names the parent). */
const SUBPAGES: Record<string, string> = {
  "/particles/picker/": "/particles/", "/particles/oases/": "/particles/", "/particles/seasons/": "/particles/",
  "/particles/bonds/": "/particles/", "/particles/motifs/": "/particles/",
  "/opponents/archive/": "/opponents/", "/ecosystem/archive/": "/ecosystem/", "/playground/": "/ecosystem/",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `/story/index.html`, `/story/` and `/story` all name `/story/`; the home page is `/`. */
export function pagePath(path: string): string {
  let p = path.split(/[?#]/)[0].replace(/index\.html$/, "");
  if (!p.startsWith("/")) p = `/${p}`;
  if (!p.endsWith("/")) p += "/";
  return p;
}

export function worldPageFor(path: string): WorldPage | undefined {
  const p = pagePath(path);
  const own = SUBPAGES[p] ?? p;
  return WORLD_PAGES.find((w) => w.path === own);
}

/** Which nav item a page belongs under: its own, Story for a world the story cites, Worlds for a sketch. */
export function currentSection(path: string): string | undefined {
  const p = pagePath(path);
  if (p === "/") return undefined;
  const direct = NAV.find((n) => p.startsWith(n.href));
  if (direct) return direct.href;
  if (p.startsWith("/lab/")) return "/worlds/";
  if (p.startsWith("/experiments/")) return "/research/";
  const world = worldPageFor(p);
  if (world) return world.chapter ? "/story/" : "/worlds/";
  return undefined;
}

const MARK = `<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path class="bm-sun" d="M8 9a8 8 0 0 1 16 0z"/><rect class="bm-lid" x="9" y="10.5" width="14" height="2.6" rx="1.3"/><path class="bm-jar" d="M8 14.5h16a3 3 0 0 1 3 3V26a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-8.5a3 3 0 0 1 3-3z"/><circle class="bm-life" cx="10.5" cy="25.6" r="1.5"/><circle class="bm-life" cx="15.6" cy="23.2" r="2.1"/><circle class="bm-life" cx="21.3" cy="20.4" r="2.7"/></svg>`;

/** The navigation links alone, for a page with its own header layout (the lab). */
export function navLinks(path: string): string {
  const p = pagePath(path);
  const section = currentSection(p);
  return NAV.map((n) => {
    const here = n.href === p ? ` aria-current="page"` : n.href === section ? ` aria-current="true"` : "";
    return `<a href="${n.href}"${here}>${n.label}</a>`;
  }).join("");
}

export function siteHeader(path: string): string {
  const p = pagePath(path);
  const home = p === "/" ? ` aria-current="page"` : "";
  return `<header class="site-header">
      <div class="shell header-inner">
        <a class="site-brand" href="/"${home} aria-label="Cadence Garden home">${MARK}<span>Cadence<span class="brand-light"> Garden</span></span></a>
        <nav class="site-nav" aria-label="Primary">${navLinks(p)}</nav>
      </div>
    </header>`;
}

export function siteFooter(): string {
  const links = FOOTER.map((f) => `<a href="${f.href}">${f.label}</a>`).join("");
  return `<footer class="site-footer">
      <div class="shell footer-inner">
        <p><strong>Cadence Garden</strong><br />A garden of tiny sealed worlds.</p>
        <nav aria-label="Footer">${links}</nav>
      </div>
    </footer>`;
}

/** The shelf world a page is, or is a view of. */
export function labWorldFor(path: string): LabWorld | undefined {
  const p = pagePath(path);
  const own = SUBPAGES[p] ?? p;
  return LAB_WORLDS.find((w) => w.path === own || w.also.includes(own));
}

/**
 * The world bar: the lab's seven worlds side by side, under the header of each of them, so a visitor moves between
 * worlds without going back to the picker. Empty on a page that is not one of the seven or a view of one.
 */
export function worldBar(path: string): string {
  const at = labWorldFor(path);
  if (!at) return "";
  const p = pagePath(path);
  const links = LAB_WORLDS.map((w) => {
    const here = w !== at ? "" : w.path === p ? ` aria-current="page"` : ` aria-current="true"`;
    return `<a href="${w.path}"${here}>${esc(w.short)}</a>`;
  }).join("");
  const shell = p.startsWith("/lab/") ? "" : " shell";
  return `<nav class="worldbar${shell}" aria-label="Worlds in the lab"><span class="worldbar-k">Worlds</span><span class="worldbar-links">${links}</span><a class="worldbar-all" href="/worlds/">All worlds</a></nav>`;
}

const reachFor = (w: LabWorld): Reach => {
  const r = REACHES.find((x) => x.href === w.path);
  if (!r) throw new Error(`no ladder entry for ${w.path}`);
  return r;
};

/** The picker's main shelf: the seven worlds as cards, each with what it had, where it stopped and how to set it up. */
export function labShelf(): string {
  const page = (path: string) => WORLD_PAGES.find((x) => x.path === path);
  const card = (w: LabWorld) => {
    const r = reachFor(w);
    const pips = RUNGS.map((g) => `<i${g.n < r.rung ? ` class="on"` : g.n === r.rung ? ` class="at"` : ""}></i>`).join("");
    const rung = `${r.now ? "on" : "stopped on"} rung ${r.rung} of ${RUNGS.length}`;
    const setups = `<div class="shelf-setups"><h4>Setups</h4><ul>${w.setups.map((x) => `<li><a href="${x.href}">${esc(x.name)}</a><span>${esc(x.why)}</span></li>`).join("")}</ul></div>`
      + (w.tries.length ? `<p class="shelf-also"><b>Once you are there:</b> ${w.tries.map(esc).join(" ")}</p>` : "");
    const also = w.also.map(page).filter((x) => x !== undefined)
      .map((x) => `<p class="shelf-also"><b>Another view:</b> <a href="${x.path}">${esc(x.name)}</a>. ${esc(x.line)}</p>`).join("");
    return `<li class="shelf-card${r.now ? " now" : ""}">
            <div class="shelf-head"><h3><a href="${w.path}">${esc(r.world)}</a></h3><span class="shelf-when">${esc(r.when)}</span></div>
            <p class="shelf-rung"><span class="pips" aria-hidden="true">${pips}</span>${rung}${r.now ? ` <b>· where we are now</b>` : ""}</p>
            <p class="shelf-had">${esc(r.had)}</p>
            <p class="shelf-stopped"><b>${r.now ? "Now:" : "Stopped:"}</b> ${esc(r.stopped)}</p>
            ${setups}${also}
            <p class="shelf-foot"><a class="button primary" href="${w.path}">${esc(w.open)} →</a></p>
          </li>`;
  };
  const sketches = WORLD_PAGES.filter((w) => !w.chapter);
  const row = (w: WorldPage) => `<li><a href="${w.path}">${esc(w.name)}</a><span>${esc(w.line)}</span></li>`;
  return `<section class="shell lab-shelf" id="shelf" aria-labelledby="shelf-title">
        <div class="section-heading"><h2 id="shelf-title">In the order we built them.</h2><p>The pips say how far up the <a href="/story/#reach">story’s ladder</a> each one got: our reading of the results, not a result.</p></div>
        <ol class="shelf-grid" role="list">${LAB_WORLDS.map(card).join("")}</ol>
      </section>
      <section class="shell story-worlds lab-sketches" id="sketches" aria-labelledby="sketches-title">
        <div class="section-heading"><p class="eyebrow">The second shelf</p><h2 id="sketches-title">Sketches.</h2><p>Smaller prototypes the story does not lean on: toys, pilots and one gallery. Fun to poke; none of them is evidence.</p></div>
        <div class="sw-group sw-sketches"><ul>${sketches.map(row).join("")}</ul></div>
      </section>`;
}

/** Where a world page sits: "Story › 8 · A body of its own › Set-loose bodies", or "Lab › Sketches › …". */
export function trail(path: string): string {
  const world = worldPageFor(path);
  if (!world) return "";
  const chapter = CHAPTERS.find((c) => c.id === world.chapter);
  const crumbs = chapter
    ? `<a href="/story/">Story</a><a href="/story/#${chapter.id}">${esc(chapter.label)}</a>`
    : `<a href="/worlds/">Lab</a><a href="/worlds/#sketches">Sketches</a>`;
  const sub = pagePath(path) !== world.path ? `<a href="${world.path}">${esc(world.name)}</a>` : "";
  return `${worldBar(path)}<nav class="trail shell" aria-label="Where this page sits">${crumbs}${sub}<span aria-current="page">${esc(sub ? "This view" : world.name)}</span></nav>`;
}

/** The end of a world page: back to the chapter that cites it, and on to the next world in story order. */
export function onward(path: string): string {
  const world = worldPageFor(path);
  if (!world) return "";
  const i = WORLD_PAGES.indexOf(world);
  // The oligomer page must never say "droplet" (oligomer-droplet-viewer.test.ts), so its next world skips Droplet genes.
  const next = WORLD_PAGES.slice(i + 1).find((w) => !world.never || !w.name.toLowerCase().includes(world.never));
  const chapter = CHAPTERS.find((c) => c.id === world.chapter);
  const back = chapter
    ? `<a class="onward-back" href="/story/#${chapter.id}"><span class="onward-k">Back to the story</span><span class="onward-v">${esc(chapter.label)}</span></a>`
    : `<a class="onward-back" href="/worlds/#sketches"><span class="onward-k">Back to</span><span class="onward-v">All the worlds</span></a>`;
  const fwd = next
    ? `<a class="onward-next" href="${next.path}"><span class="onward-k">Next world</span><span class="onward-v">${esc(next.name)}</span></a>`
    : "";
  return `<nav class="onward shell" aria-label="Keep going">${back}${fwd}</nav>`;
}

/** The picker's third list: the pages the story cites that are neither one of the seven nor a view of one, chapter by chapter. */
export function storyWorlds(): string {
  const row = (w: WorldPage) => `<li><a href="${w.path}">${esc(w.name)}</a><span>${esc(w.line)}</span></li>`;
  const chapters = CHAPTERS.map((c) => ({ c, worlds: WORLD_PAGES.filter((w) => w.chapter === c.id && !labWorldFor(w.path)) })).filter((x) => x.worlds.length > 0);
  const groups = chapters.map(({ c, worlds }) => `<div class="sw-group"><h3><a href="/story/#${c.id}">${esc(c.label)}</a></h3><ul>${worlds.map(row).join("")}</ul></div>`).join("");
  return `<section class="shell story-worlds" id="from-the-story" aria-labelledby="sw-title">
        <div class="section-heading"><p class="eyebrow">Also from the story</p><h2 id="sw-title">Measurements and side studies.</h2><p>Pages the story cites that are not one of the seven: an instrument checked on known cases, or one question asked of a small world. They are listed under the chapter that tells what came of each.</p></div>
        <div class="sw-groups">${groups}</div>
      </section>`;
}

/** Fill a page's chrome markers. A page without markers is returned unchanged. */
export function withChrome(html: string, path: string): string {
  return html
    .replace("<!--site:header-->", () => siteHeader(path))
    .replace("<!--site:footer-->", () => siteFooter())
    .replace("<!--site:trail-->", () => trail(path))
    .replace("<!--site:onward-->", () => onward(path))
    .replace("<!--site:nav-->", () => navLinks(path))
    .replace("<!--site:worldbar-->", () => worldBar(path))
    .replace("<!--site:lab-shelf-->", () => labShelf())
    .replace("<!--site:story-worlds-->", () => storyWorlds());
}
