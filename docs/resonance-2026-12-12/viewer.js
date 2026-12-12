// Run with playwright-cli on an open /resonance/ page. See RESULTS.md.
async page => {
  const check = (ok, name) => { if (!ok) throw Error(name); };
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const read = id => page.locator("#" + id).textContent();
  const count = async id => Number((await read(id)).replaceAll(",", ""));
  const tick = () => count("tick");
  const world = page.getByRole("application");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  check(await tick() === 0, "reduced motion starts paused");
  await click("Play");
  await page.waitForFunction(() => document.querySelector("#tick").textContent !== "0");
  await click("Pause");
  const paused = await tick();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  check(await tick() === paused && paused > 0, "pause");
  await click("Step");
  check(await tick() === paused + 1, "step");
  await click("+100");
  check(await tick() === paused + 101 && await read("play") === "Play", "skip");
  check(await count("all-fires") > 0, "running total");
  await click("Restart world");
  await click("Spark");
  await world.press("Enter");
  check((await read("sparks")).includes("queued 29"), "manual spark");
  await click("Step");
  check(/fired [1-9]\d* · queued 0/.test(await read("sparks")), "spark outcome");
  await click("Insulate");
  await world.click();
  check((await read("tissue")).includes("Insulated"), "block");
  await click("Unblock");
  await world.click();
  check(!(await read("tissue")).includes("Insulated"), "unblock");
  await click("Inspect");
  const [x, y] = (await read("position")).match(/\d+/g).map(Number);
  await world.press("ArrowRight");
  check(await read("position") === "(" + (x + 1) + ", " + y + ")", "probe");
  for (const z of ["4×", "2×", "1×"]) await click(z);
  for (const label of ["Signed signal", "Available food", "Polymer", "Inherited traits", "Recent pulses", "Living tissue"])
    await page.getByRole("combobox", { name: "View" }).selectOption({ label });
  await click("Insulate");
  await world.click();
  const initial = await read("current");
  await page.getByLabel("Seed", { exact: true }).fill("11");
  await page.getByLabel("Field reception").selectOption({ label: "Contact only" });
  await page.getByLabel("Allow mutations").uncheck();
  check(await read("current") === initial, "settings are pending");
  await click("Apply and restart");
  for (const id of ["tick", "all-fires", "field-fires", "window", "cuts"])
    check(await count(id) === 0, "reset " + id);
  check(!(await read("tissue")).includes("Insulated") && await read("sparks") === "", "reset interventions");
  check(/^Seed 11 .*Contact only · fixed traits$/.test(await read("current")), "apply settings");
  const living = await count("living");
  await click("Cut tissue");
  await world.press("Enter");
  check(await count("cuts") === 29 && await count("living") === living - 29, "cut");
  await click("Spark");
  await world.press("Enter");
  check((await read("action")).includes("No new living targets"), "spark on water");
  await click("+100");
  check(await count("balance") === 0 && await page.locator("#failure").isHidden(), "matter");
  check(await count("field-fires") === 0 && await count("changes") === 0, "controls");
  check(await page.locator("#remote").isHidden(), "contact has no remote sensor");
  await page.getByLabel("Field reception").selectOption("shifted");
  await click("Apply and restart");
  check(await page.locator("#remote").isVisible(), "shifted sensor");
  await click("Inspect");
  await click("+100");
  for (const width of [320, 375, 414, 768, 1024, 1051, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1024 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow " + width);
  }
  return "Resonance viewer passed";
}
