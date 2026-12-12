// Run with playwright-cli run-code --filename=... on an open /recursive/ page.
async page => {
  const check = (ok, name) => { if (!ok) throw Error(name); };
  const click = id => page.locator("#" + id).click();
  const read = id => page.locator("#" + id).textContent();
  const tick = async () => Number((await read("tick")).replaceAll(",", ""));
  const state = () => page.evaluate(() => [document.querySelector(".readings").textContent,
    ...[...document.querySelectorAll("figure canvas")].map(c => c.toDataURL())].join("|"));
  const skip = async () => {
    const start = await tick();
    await click("skip");
    await page.waitForFunction(() => !document.querySelector("#skip").disabled);
    check((await tick()) === start + 1000, "skip target");
  };
  const widthCheck = async label => {
    for (const width of [320, 390, 760, 768, 1024, 1051, 1440]) {
      await page.setViewportSize({ width, height: 1050 });
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth
        && [...document.querySelectorAll("figure canvas")].every(c => c.clientWidth === c.clientHeight));
      check(fits, label + " layout at " + width);
    }
  };
  const observed = [];
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(new URL("/recursive/", page.url()).href);
  await page.waitForSelector("#worlds [aria-current]");
  check((await read("play")) === "Play", "reduced motion");
  for (const [i, name] of ["paths", "imprint", "cascade"].entries()) {
    await page.locator("#worlds a").nth(i).click();
    const initial = await tick();
    check(initial > 0, name + " sample");
    await widthCheck(name);
    await click("play");
    await page.waitForFunction(n => parseInt(document.querySelector("#tick").textContent.replaceAll(",", "")) > n, initial);
    await click("play");
    const paused = await tick();
    await click("step");
    check(await tick() === paused + 1, "step");
    await click("sample");
    await click("fork");
    check(await read("different") === "0 sites differ", "equal split");
    await widthCheck(name + " comparison");
    await click("keep");
    const saved = await state();
    await skip();
    const future = await state();
    const divergence = await read("different");
    check(divergence !== "0 sites differ", name + " control takes effect");
    await click("mutate");
    await click("restore");
    check(await page.locator("#mutate").isChecked() && (await state()) === saved, "restore exact split");
    await skip();
    check(await state() === future, "identical future");
    await page.locator("#seed").fill("23");
    await page.locator("#setup button").first().click();
    check(await tick() === 0 && await read("different") === "0 sites differ", "paired reset");
    await click("fork");
    await click("sample");
    await page.locator("#condition").selectOption("-1");
    await click("fork");
    await skip();
    check(await read("different") === "0 sites differ", "matched run");
    check(!await page.locator("#both").isChecked(), "one-sided default");
    const other = page.locator("#other");
    await other.press("ArrowRight");
    await other.press("+");
    check(await read("position") === "(49, 48)", "keyboard probe");
    const original = () => page.locator("#world").evaluate(c => c.toDataURL());
    const tools = page.locator("#tools button");
    for (let j = 1; j < await tools.count(); j++) {
      await tools.nth(j).click();
      const before = await original();
      await other.press("Enter");
      check(before === await original(), "one-sided edit leaves A unchanged");
      await other.click({ position: { x: 50, y: 53 } });
    }
    check(await read("position") !== "(49, 48)", "probe movement");
    for (const v of ["1","2","0"]) await page.locator("#view").selectOption(v);
    check(!await page.locator("#failure").isVisible(), name + " clean");
    await click("restore");
    observed.push({ name, initial, divergence });
  }
  await page.goBack();
  check(await tick() === observed[1].initial && await page.locator("#other").isVisible(), "back retains fork");
  await click("notes");
  check(await page.locator("#guide").isVisible(), "guide");
  await page.keyboard.press("Escape");
  // Replay the published seed-11 snapshots using the real frame loop and controls.
  for (const [name, end, a, b, seed = 11] of [
    ["paths", 8192, "812", "1,312"],
    ["imprint", 16384, "744", "505"],
    ["cascade", 8192, "6,737", "9,216"],
    ["cascade", 8192, "7,576", "9,216", 41],
  ]) {
    await page.goto(new URL("/recursive/?world=" + name + "&trial=" + seed, page.url()).href);
    await page.waitForFunction(t => document.querySelector("#tick").textContent === t, end.toLocaleString("en-US"), {timeout: 60000});
    const numbers = name === "imprint"
      ? [await read("a"), await read("b")].map(s => s.slice(2))
      : await page.locator("#metrics tbody tr:first-child td").allTextContents();
    check(numbers.join(",") === [a,b].join(","), name + " trial result " + numbers);
    check(await read("play") === "Play" && !await page.locator("#failure").isVisible(), name + " stopped cleanly");
    observed.push({ name, end, seed, numbers });
  }
  return observed;
}
