import { expect, test, type Page, type Route } from "@playwright/test";

const sessionHeader = "x-bot-session-token";
const image = {
  name: "drawing.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==", "base64"),
};

const result = { percentage: 42, label: "baja", message: "Resultado simulado" };

async function openTool(page: Page, detect: (route: Route) => Promise<void>) {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("Missing localhost URL");
  const origin = new URL(baseURL).origin;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "challenges.cloudflare.com" && url.pathname === "/turnstile/v0/api.js") {
      await route.fulfill({
        contentType: "text/javascript",
        body: `window.turnstile = {
          render(container, options) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Completar verificación simulada";
            button.onclick = () => options.callback("browser-test-challenge");
            container.replaceChildren(button);
            return "browser-test-widget";
          },
          reset() {},
          remove() {}
        };`,
      });
    } else if (url.origin !== origin) {
      await route.abort();
    } else if (url.pathname === "/detect/ai") {
      await detect(route);
    } else if (url.pathname.startsWith("/affiliate/")) {
      await route.fulfill({ status: 404 });
    } else {
      await route.continue();
    }
  });
  await page.goto("/alejo-tools");
  await page.getByRole("button", { name: "Cerrar y usar solo lo necesario" }).click();
}

function uploadAlert(page: Page) {
  return page.getByRole("region", { name: "Subir imagen para analizar" }).getByRole("alert");
}

async function upload(page: Page) {
  await page.locator('input[type="file"]').setInputFiles(image);
}

async function verify(page: Page) {
  await page.getByRole("button", { name: "Completar verificación simulada" }).click();
}

test("rejects an invalid file before contacting the detector", async ({ page }) => {
  const requests: Route[] = [];
  await openTool(page, async (route) => {
    requests.push(route);
    await route.abort();
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("invalid image"),
  });
  await expect(uploadAlert(page)).toHaveText("Solo se permiten imágenes JPG, PNG o WebP.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test("analyzes an image, recovers an expired session and resends the selected file", async ({ page }) => {
  const submissions: Array<{ session?: string; body: string | null }> = [];
  await openTool(page, async (route) => {
    const request = route.request();
    submissions.push({ session: request.headers()[sessionHeader], body: request.postData() });

    if (submissions.length === 2) {
      await route.fulfill({ status: 403, json: { code: "TOKEN_INVALID" } });
      return;
    }
    await route.fulfill({ status: 201, headers: { [sessionHeader]: "browser-test-session" }, json: { result } });
  });

  await upload(page);
  await verify(page);
  await expect(page.getByText("42%", { exact: true })).toBeVisible();
  await upload(page);
  await verify(page);
  await expect(page.getByText("42%", { exact: true })).toBeVisible();

  expect(submissions.map(({ session }) => session)).toEqual([undefined, "browser-test-session", undefined]);
  for (const { body } of submissions) expect(body).toContain('filename="drawing.png"');
  expect(submissions[2].body).toContain("browser-test-challenge");
});

test("shows a rejected verification without automatically resending", async ({ page }) => {
  let requests = 0;
  await openTool(page, async (route) => {
    requests += 1;
    await route.fulfill({ status: 403, json: { code: "TOKEN_INVALID" } });
  });
  await upload(page);
  await verify(page);
  await expect(uploadAlert(page)).toContainText("No se pudo validar");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(requests).toBe(1);
});

test("retries a provider failure and keeps the successful result when rate limited", async ({ page }) => {
  let requests = 0;
  await openTool(page, async (route) => {
    requests += 1;
    if (requests === 1) {
      await route.fulfill({ status: 503, json: {} });
    } else if (requests === 2) {
      await route.fulfill({ status: 201, headers: { [sessionHeader]: "browser-test-session" }, json: { result } });
    } else {
      await route.fulfill({ status: 429, json: { code: "RATE_LIMIT_SHORT", retryAfterMs: 60_000 } });
    }
  });
  await upload(page);
  await verify(page);
  await expect(uploadAlert(page)).toContainText("El servicio no está disponible");
  expect(requests).toBe(1);
  await page.getByRole("button", { name: "Reintentar análisis" }).click();
  await verify(page);
  await expect(page.getByText("42%", { exact: true })).toBeVisible();

  await upload(page);
  await expect(page.getByText("Espera un momento para continuar")).toBeVisible();
  await expect(page.getByText("42%", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar imagen seleccionada" })).toBeDisabled();
  expect(requests).toBe(3);
});
