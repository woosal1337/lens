import assert from "node:assert/strict";
import { chromium, devices } from "playwright";

const base = "http://127.0.0.1:4174";
const widths = [320, 390, 768, 1024, 1440];
const sections = 17;

function inspectPage() {
  const issues = [];
  if (document.documentElement.scrollWidth > innerWidth) issues.push("The page scrolls sideways.");
  const root = document.querySelector("main");
  if (!document.querySelector("nav [role=presentation]")) return issues;
  const label = (element) => element.innerText.trim().slice(0, 40);
  const checkStack = (elements) => {
    let bottom = -Infinity;
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.top < bottom - 1) issues.push(`Rows overlap near ${label(element)}`);
      bottom = rect.bottom;
    }
  };
  const layout = root.querySelector(":scope > div > div > div");
  if (!layout) issues.push("The section layout is missing.");
  else checkStack(layout.children);
  checkStack(root.querySelectorAll("[data-index]"));
  for (const node of root.querySelectorAll("div,section,button")) {
    if (!node.clientWidth) continue;
    const style = getComputedStyle(node);
    if (style.overflowY === "hidden" && node.scrollHeight > node.clientHeight + 2)
      issues.push(`The bottom is hidden near ${label(node)}`);
    if (style.overflowX === "hidden" && node.scrollWidth > node.clientWidth + 2)
      issues.push(`The edge is hidden near ${label(node)}`);
  }
  for (const text of root.querySelectorAll("svg text")) {
    const bounds = text.ownerSVGElement.getBoundingClientRect();
    const rect = text.getBoundingClientRect();
    if (
      rect.left < bounds.left - 1 ||
      rect.right > bounds.right + 1 ||
      rect.top < bounds.top - 2 ||
      rect.bottom > bounds.bottom + 2
    )
      issues.push(`The chart cuts off ${text.textContent}`);
  }
  return issues;
}

async function checkPage(page, name) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined))
    );
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.deepEqual(await page.evaluate(inspectPage), [], name);
}

async function openSection(page, press, index) {
  const menus = page.locator("nav [role=presentation] > button:visible");
  const compact = (await menus.count()) === 1;
  if (index === 0) return;
  if (!compact && index === 1) {
    await press(page.locator("nav button[aria-current=page] + button"));
    return;
  }
  const group = index < 8 ? 0 : index < 11 ? 1 : 2;
  await press(menus.nth(compact ? 0 : group));
  const items = page.locator("nav [role=menu]:visible [role=menuitem]");
  if (compact) assert.equal(await items.count(), sections);
  await press(items.nth(compact ? index : index - [2, 8, 11][group]));
}

async function checkViews(page, press) {
  let count = 0;
  const headings = new Set();
  await page.goto(base + "/preview/");
  await page.waitForSelector("nav");
  for (let index = 0; index < sections; index++) {
    await openSection(page, press, index);
    const title = await page.locator("main h1").innerText();
    assert(!headings.has(title), `The menu opened ${title} twice.`);
    headings.add(title);
    const filters = page.getByRole("tab");
    const total = Math.max(1, await filters.count());
    for (let i = 0; i < total; i++) {
      if (i > 0) await press(filters.nth(i));
      await checkPage(page, `${title}, view ${i + 1}`);
      count++;
    }
  }
  return count;
}

async function checkSize(browser, width, language) {
  const phone = width <= 430;
  const page = await browser.newPage({
    ...(phone ? devices["iPhone 13"] : {}),
    viewport: { width, height: phone ? 844 : 960 },
    deviceScaleFactor: 1,
    colorScheme: language === "tr" ? "dark" : "light",
    reducedMotion: "reduce"
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const press = (locator) => (phone ? locator.tap() : locator.click());
  try {
    await page.addInitScript((lang) => localStorage.setItem("lens-language", lang), language);
    for (const path of ["/", "/missing/"]) {
      await page.goto(base + path);
      await page.waitForSelector(`html[lang="${language}"] main`);
      await checkPage(page, path);
    }
    const count = await checkViews(page, press);
    assert.deepEqual(errors, []);
    console.log(`${width}px ${language} · ${headingsLabel(count)}`);
  } finally {
    await page.close();
  }
}
function headingsLabel(count) {
  return `${sections} sections and ${count} views passed.`;
}

const browser = await chromium.launch();
try {
  for (const width of widths) {
    await Promise.all(["en", "tr"].map((language) => checkSize(browser, width, language)));
  }
} finally {
  await browser.close();
}
