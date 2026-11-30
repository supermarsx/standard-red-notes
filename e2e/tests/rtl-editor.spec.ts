import { expect, test } from "@playwright/test";
import { createSuperNote, openNote } from "../helpers/mermaid";

const text = (value: string) => ({
  text: value,
  type: "text",
  detail: 0,
  format: 0,
  mode: "normal",
  style: "",
  version: 1,
});
const block = (
  type: string,
  children: unknown[],
  fields: Record<string, unknown> = {},
) => ({
  type,
  children,
  direction: null,
  format: "",
  indent: 0,
  version: 1,
  ...fields,
});

test("renders mixed-direction quotes and toggles the RTL checklist from its inline start", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("sn-language", "ar"));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const title = "تجربة Q4";
  const source = JSON.stringify({
    root: block("root", [
      block("quote", [text("اقتباس عربي Q4")]),
      block("quote", [text("English quote بالعربية")]),
      block(
        "list",
        [
          block("listitem", [text("مهمة تجريبية")], {
            checked: true,
            value: 1,
          }),
        ],
        {
          listType: "check",
          tag: "ul",
          start: 1,
        },
      ),
    ]),
  });
  const uuid = await createSuperNote(page, title, source);
  await openNote(page, uuid, title);
  const root = page.locator("#super-editor-content:visible");
  const quotes = root.locator("blockquote");
  await expect(quotes).toHaveCount(2);
  const quoteEdges = () =>
    quotes.evaluateAll((elements) =>
      elements.map((quote) => {
        const style = getComputedStyle(quote);
        return [style.direction, style.borderRightWidth, style.borderLeftWidth];
      }),
    );
  // The injected default typography profile can override the theme. Read both
  // physical edges after the application has applied the saved profile.
  await expect.poll(quoteEdges).toEqual([
    ["rtl", "4px", "0px"],
    ["ltr", "0px", "4px"],
  ]);

  const row = root.locator("li").first();
  await expect(row).toHaveAttribute("aria-checked", "true");
  await expect(row).toHaveCSS("direction", "rtl");
  const bounds = await row.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.click(bounds!.x + bounds!.width - 6, bounds!.y + 9);
  await expect(row).toHaveAttribute("aria-checked", "false");
});
