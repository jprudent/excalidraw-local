import { expect, test } from "@playwright/test";

test("renders the editor and draws offline", async ({ page }) => {
  const externalRequests = [];
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith("http") && hostname !== "127.0.0.1") {
      externalRequests.push(request.url());
    }
  });

  await page.goto("/");

  // The editor shell and its tools come from the local bundle.
  await expect(page.locator(".excalidraw__canvas").first()).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Rectangle/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Text/ })).toBeVisible();

  // The radio's icon intercepts pointer clicks, so set the input directly and
  // let the tool state settle before drawing.
  await page.getByRole("radio", { name: /^Rectangle/ }).check({ force: true });
  await expect(page.getByRole("radio", { name: /^Rectangle/ })).toBeChecked();
  await page.waitForTimeout(150);

  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(500, 500, { steps: 5 });
  await page.mouse.up();

  // The host persists the scene in localStorage 400 ms after a change.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const saved = localStorage.getItem("excalidraw-local-scene");
          return saved ? JSON.parse(saved).elements.length : 0;
        }),
      { timeout: 10_000 },
    )
    .toBeGreaterThan(0);

  const scene = await page.evaluate(() => JSON.parse(localStorage.getItem("excalidraw-local-scene")));
  expect(scene.elements.some((element) => element.type === "rectangle")).toBe(true);

  // Fonts and assets must not be fetched from a CDN.
  expect(externalRequests).toEqual([]);
});

test("number-row shortcuts work on non-QWERTY layouts", async ({ page }) => {
  await page.goto("/");

  const rectangle = page.getByRole("radio", { name: /^Rectangle/ });
  await expect(rectangle).toBeVisible();
  await expect(rectangle).not.toBeChecked();

  // Excalidraw's default host attaches its keydown handler to the editor
  // container, so dispatch where a focused key press would land.
  const container = page.locator(".excalidraw-container");
  await container.focus();

  // AZERTY: the unshifted 2 key reports key "é" with code "Digit2".
  await container.evaluate((element) => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "é",
        code: "Digit2",
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(rectangle).toBeChecked();

  // Shift+digit is Excalidraw's zoom-to-fit shortcut; leave it alone.
  await container.evaluate((element) => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "2",
        code: "Digit2",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(rectangle).toBeChecked();

  // Editable fields keep the layout's character so text can still be typed.
  const typedKey = await page.evaluate(() => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    let seen;
    const capture = (event) => {
      seen = event.key;
    };
    window.addEventListener("keydown", capture, true);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "é",
        code: "Digit2",
        bubbles: true,
        cancelable: true,
      }),
    );
    window.removeEventListener("keydown", capture, true);
    input.remove();
    return seen;
  });
  expect(typedKey).toBe("é");
});
