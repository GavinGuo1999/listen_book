import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
  test,
} from "@playwright/test";

const SESSION_COOKIE_NAME = "listen_book_session";
const APP_URL = "http://127.0.0.1:5174";
const E2E_ADMIN = {
  username: "admin",
  password: "e2e-admin-password",
};

function e2eBookName() {
  const title = `e2e-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return {
    fileName: `${title}.txt`,
    title,
  };
}

function e2eUser() {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return {
    username: `e2e-user-${suffix}`,
    password: "secret123",
  };
}

function bookRow(page: Page, title: string): Locator {
  return page.locator("[data-testid='book-row']").filter({ hasText: title });
}

async function registerUserViaApi(request: APIRequestContext, user: ReturnType<typeof e2eUser>) {
  const response = await request.post("/api/auth/register", {
    data: {
      username: user.username,
      password: user.password,
    },
  });
  expect(response.status()).toBe(201);
  return response.json() as Promise<{
    access_token: string;
    user: { is_admin: boolean; username: string };
  }>;
}

async function loginUserViaApi(
  request: APIRequestContext,
  user: Pick<ReturnType<typeof e2eUser>, "username" | "password">
) {
  const response = await request.post("/api/auth/login", {
    data: {
      username: user.username,
      password: user.password,
    },
  });
  expect(response.status()).toBe(200);
  return response.json() as Promise<{
    access_token: string;
    user: { is_admin: boolean; username: string };
  }>;
}

async function registerRegularUserViaApi(request: APIRequestContext) {
  const user = e2eUser();
  const auth = await registerUserViaApi(request, user);
  expect(auth.user.is_admin).toBe(false);
  return user;
}

async function useAuthCookie(page: Page, token: string | null) {
  await page.context().clearCookies();
  if (token) {
    await page.context().addCookies([
      {
        name: SESSION_COOKIE_NAME,
        value: token,
        url: APP_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
  }
  await page.goto(token ? "/app" : "/login");
  if (token) {
    await expect(page.locator("[data-testid='app-shell']")).toBeVisible();
  } else {
    await expect(page.locator("[data-testid='login-page']")).toBeVisible();
  }
}

async function loginViaUi(page: Page, user: ReturnType<typeof e2eUser>) {
  await useAuthCookie(page, null);
  await page.locator("[data-testid='auth-username']").fill(user.username);
  await page.locator("[data-testid='auth-password']").fill(user.password);
  await page.locator("[data-testid='auth-submit']").click();
  await expect(page.locator("[data-testid='account-card']")).toContainText(`@${user.username}`, {
    timeout: 10_000,
  });
}

async function uploadBook(page: Page, fileName: string, title: string) {
  await page.goto("/app");

  await page.locator("[data-testid='upload-book'] input[type='file']").setInputFiles({
    name: fileName,
    mimeType: "text/plain",
    buffer: Buffer.from("第一句端到端测试。第二句用于测试进度。第三句用于测试删除。", "utf8"),
  });

  const row = bookRow(page, title);
  await expect(row).toBeVisible({ timeout: 10_000 });
  await expect(row.locator(".status")).toHaveText("ready", { timeout: 60_000 });

  return row;
}

async function deleteBookIfPresent(page: Page, title: string) {
  await page.goto("/app");

  const row = bookRow(page, title);
  if ((await row.count()) === 0) {
    return;
  }

  await row.locator(".book-delete-button").click();
  const dialog = page.locator(".confirm-dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator(".danger-button").click();
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await expect(row).toHaveCount(0);
}

test.describe("Listen Book browser flow", () => {
  test("home page loads the main app shell", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator("[data-testid='login-page']")).toBeVisible();
  });

  test("registers, logs out, and logs back in", async ({ page }) => {
    const user = e2eUser();

    await useAuthCookie(page, null);

    await page.locator("[data-testid='auth-register-tab']").click();
    await page.locator("[data-testid='auth-username']").fill(user.username);
    await page.locator("[data-testid='auth-password']").fill(user.password);
    await page.locator("[data-testid='auth-submit']").click();

    const accountCard = page.locator("[data-testid='account-card']");
    await expect(accountCard).toContainText(user.username, { timeout: 10_000 });
    await expect(accountCard).toContainText(`@${user.username}`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("[data-testid='open-tts-settings']").click();
    await page.locator("[data-testid='tts-chinese-voice']").selectOption("zh-CN-YunxiNeural");
    await page.locator("[data-testid='tts-english-voice']").selectOption("en-GB-RyanNeural");
    await page.locator("[data-testid='tts-speed']").fill("115");
    await expect(page.locator("[data-testid='tts-speed-label']")).toHaveText("1.15x");
    await page.locator("[data-testid='tts-settings-save']").click();
    await expect(page.locator("[data-testid='tts-settings-dialog']")).toBeHidden();

    await page.locator("[data-testid='auth-logout']").click();
    const logoutDialog = page.locator("[data-testid='logout-dialog']");
    await expect(logoutDialog).toBeVisible();
    await page.locator("[data-testid='logout-cancel']").click();
    await expect(logoutDialog).toBeHidden();
    await expect(accountCard).toContainText(user.username);

    await page.locator("[data-testid='auth-logout']").click();
    await page.locator("[data-testid='logout-confirm']").click();
    await expect(page.locator("[data-testid='login-page']")).toBeVisible({ timeout: 10_000 });

    await page.locator("[data-testid='auth-username']").fill(user.username);
    await page.locator("[data-testid='auth-password']").fill(user.password);
    await page.locator("[data-testid='auth-submit']").click();

    await expect(accountCard).toContainText(user.username, { timeout: 10_000 });
    await expect(accountCard).toContainText(`@${user.username}`);

    await page.locator("[data-testid='open-tts-settings']").click();
    await expect(page.locator("[data-testid='tts-chinese-voice']")).toHaveValue(
      "zh-CN-YunxiNeural",
    );
    await expect(page.locator("[data-testid='tts-english-voice']")).toHaveValue(
      "en-GB-RyanNeural",
    );
    await expect(page.locator("[data-testid='tts-speed']")).toHaveValue("115");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.getByRole("button", { name: "取消" }).click();
  });

  test("shows clear auth validation and credential errors", async ({ page }) => {
    const user = e2eUser();

    await useAuthCookie(page, null);

    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator(".auth-error")).toHaveText("请输入用户名");

    await page.locator("[data-testid='auth-username']").fill("missing-user");
    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator(".auth-error")).toHaveText("请输入密码");

    await page.locator("[data-testid='auth-password']").fill("secret123");
    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator(".auth-error")).toHaveText("用户名不存在");

    await page.locator("[data-testid='auth-register-tab']").click();
    await page.locator("[data-testid='auth-username']").fill("ab");
    await page.locator("[data-testid='auth-password']").fill("12345");
    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator(".auth-error")).toHaveText("用户名至少需要 3 个字符");

    await page.locator("[data-testid='auth-username']").fill(user.username);
    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator(".auth-error")).toHaveText("密码至少需要 6 个字符");

    await page.locator("[data-testid='auth-password']").fill(user.password);
    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator("[data-testid='app-shell']")).toBeVisible({ timeout: 10_000 });

    await page.locator("[data-testid='auth-logout']").click();
    await page.locator("[data-testid='logout-confirm']").click();
    await page.locator("[data-testid='auth-username']").fill(user.username);
    await page.locator("[data-testid='auth-password']").fill("wrong-password");
    await page.locator("[data-testid='auth-submit']").click();
    await expect(page.locator(".auth-error")).toHaveText("密码不正确");
  });

  test("uploads a TXT book, restores reading progress, and deletes only that book", async ({
    page,
    request,
  }) => {
    const user = e2eUser();
    await registerUserViaApi(request, user);
    const { fileName, title } = e2eBookName();

    try {
      await loginViaUi(page, user);
      const row = await uploadBook(page, fileName, title);

      await row.locator(".book-select-button").click();
      const sentences = page.locator("[data-testid='sentence-button']");
      await expect(sentences).toHaveCount(3, { timeout: 10_000 });

      await page.locator("[data-testid='next-sentence']").first().click();
      await expect(sentences.nth(0)).toHaveClass(/active/);

      await page.locator("[data-testid='next-sentence']").first().click();
      await expect(sentences.nth(1)).toHaveClass(/active/);

      await page.reload();
      await expect(bookRow(page, title)).toBeVisible();
      await bookRow(page, title).locator(".book-select-button").click();
      await expect(page.locator("[data-testid='sentence-button']").nth(1)).toHaveClass(/active/, {
        timeout: 10_000,
      });

      await deleteBookIfPresent(page, title);
    } finally {
      await deleteBookIfPresent(page, title);
    }
  });

  test("continues across chapters and restores the sleep timer", async ({ page, request }) => {
    const user = e2eUser();
    await registerUserViaApi(request, user);
    const { fileName, title } = e2eBookName();

    await page.addInitScript(() => {
      Object.defineProperty(HTMLMediaElement.prototype, "play", {
        configurable: true,
        value() {
          this.dispatchEvent(new Event("play"));
          return Promise.resolve();
        },
      });
      Object.defineProperty(HTMLMediaElement.prototype, "pause", {
        configurable: true,
        value() {
          this.dispatchEvent(new Event("pause"));
        },
      });
    });

    try {
      await loginViaUi(page, user);
      const row = await uploadBook(page, fileName, title);
      await page.route("**/api/books/*/chapters", async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue();
          return;
        }
        await route.fulfill({
          contentType: "application/json",
          json: [
            {
              id: "chapter-1",
              title: "第一章",
              chapter_index: 0,
              paragraphs: [
                {
                  id: "paragraph-1",
                  paragraph_index: 0,
                  text: "第一章正文。",
                  sentences: [
                    { id: "sentence-1", sentence_index: 0, text: "第一章第一句。" },
                    { id: "sentence-2", sentence_index: 1, text: "第一章第二句。" },
                  ],
                },
              ],
            },
            {
              id: "chapter-2",
              title: "第二章",
              chapter_index: 1,
              paragraphs: [
                {
                  id: "paragraph-2",
                  paragraph_index: 0,
                  text: "第二章正文。",
                  sentences: [
                    { id: "sentence-3", sentence_index: 0, text: "第二章第一句。" },
                    { id: "sentence-4", sentence_index: 1, text: "第二章第二句。" },
                  ],
                },
              ],
            },
          ],
        });
      });
      await page.route("**/api/audio/sentences/*", async (route) => {
        const sentenceId = route.request().url().split("/").pop() ?? "";
        if (!sentenceId.startsWith("sentence-")) {
          await route.continue();
          return;
        }
        await route.fulfill({
          contentType: "application/json",
          json: {
            id: `audio-${sentenceId}`,
            sentence_id: sentenceId,
            status: "ready",
            audio_url: "data:audio/mpeg;base64,SUQz",
            duration_ms: 1000,
          },
        });
      });

      await row.locator(".book-select-button").click();
      const sentences = page.locator("[data-testid='sentence-button']");
      await expect(sentences).toHaveCount(4);

      const timer = page.locator("[data-testid='sleep-timer-select']");
      await timer.selectOption("chapter-end");
      await sentences.nth(0).click();
      await page.locator("[data-testid='sentence-audio']").dispatchEvent("ended");
      await expect(sentences.nth(1)).toHaveClass(/active/);

      await page.locator("[data-testid='sentence-audio']").dispatchEvent("ended");
      await expect(page.locator("[data-testid='playback-notice']")).toHaveText(
        "已在本章结束处停止",
      );
      await expect(sentences.nth(1)).toHaveClass(/active/);

      await timer.selectOption("off");
      await page.locator("[data-testid='sentence-audio']").dispatchEvent("ended");
      await expect(sentences.nth(2)).toHaveClass(/active/);
      await expect(page.locator(".now-playing")).toContainText("第二章 · 第 1/2 句");

      await page.locator("[data-testid='previous-chapter']").click();
      await expect(sentences.nth(0)).toHaveClass(/active/);
      await page.locator("[data-testid='next-chapter']").click();
      await expect(sentences.nth(2)).toHaveClass(/active/);

      await timer.selectOption("15");
      await expect(page.locator("[data-testid='sleep-timer-status']")).toHaveText(/^1[45]:\d{2}$/);
      const storedTimer = await page.evaluate(() =>
        window.localStorage.getItem("listen-book:sleep-timer:v1"),
      );
      expect(storedTimer).toContain('"option":"15"');

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator(".player-controls")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);

      await page.reload();
      await expect(page.locator("[data-testid='sleep-timer-select']")).toHaveValue("15");
      await expect(page.locator("[data-testid='sleep-timer-status']")).toHaveText(/^1[45]:\d{2}$/);
      await page.locator("[data-testid='sleep-timer-select']").selectOption("off");
      await expect(page.locator("[data-testid='sleep-timer-status']")).toHaveCount(0);
    } finally {
      await deleteBookIfPresent(page, title);
    }
  });

  test("queues normal user uploads for admin approval", async ({ page, request }) => {
    const { fileName, title } = e2eBookName();

    const adminAuth = await loginUserViaApi(request, E2E_ADMIN);
    expect(adminAuth.user.is_admin).toBe(true);
    const uploader = await registerRegularUserViaApi(request);
    const otherReader = await registerRegularUserViaApi(request);

    try {
      await loginViaUi(page, uploader);
      const uploaderRow = await uploadBook(page, fileName, title);
      await expect(uploaderRow.locator(".review-status")).toHaveText("待审批");

      await loginViaUi(page, otherReader);
      await expect(bookRow(page, title)).toHaveCount(0);

      await useAuthCookie(page, adminAuth.access_token);
      await page.goto("/admin");
      await expect(page.locator("[data-testid='admin-system-status']")).toBeVisible();
      await page.locator("[data-testid='admin-tab-jobs']").click();
      await expect(page.locator("[data-testid='admin-job-queue']")).toBeVisible();
      await page.locator("[data-testid='admin-tab-books']").click();
      const reviewQueue = page.locator("[data-testid='admin-review-queue']");
      await expect(reviewQueue).toBeVisible();
      const reviewItem = reviewQueue.locator("[data-testid='review-queue-item']").filter({
        hasText: title,
      });
      await expect(reviewItem).toBeVisible();
      await expect(reviewItem).toContainText(`@${uploader.username}`);
      await reviewItem.locator("input[type='checkbox']").check();
      await page.locator("[data-testid='bulk-approve']").click();
      await expect(reviewItem).toHaveCount(0, { timeout: 10_000 });
      await reviewQueue.locator("[data-testid='review-filter-all']").click();
      const reviewedItem = reviewQueue.locator("[data-testid='review-queue-item']").filter({
        hasText: title,
      });
      await expect(reviewedItem).toBeVisible();
      await reviewedItem.locator("[data-testid='review-history']").click();
      await expect(reviewedItem.locator("[data-testid='review-history']")).toContainText(
        "待审批 → 已发布"
      );

      await loginViaUi(page, otherReader);
      await expect(bookRow(page, title)).toBeVisible({ timeout: 10_000 });
    } finally {
      await useAuthCookie(page, adminAuth.access_token);
      await deleteBookIfPresent(page, title);
    }
  });

  test("diagnoses the system and manages a user with an audit trail", async ({ page, request }) => {
    const adminAuth = await loginUserViaApi(request, E2E_ADMIN);
    const managedUser = await registerRegularUserViaApi(request);

    try {
      await useAuthCookie(page, adminAuth.access_token);
      await page.goto("/admin");
      const systemStatus = page.locator("[data-testid='admin-system-status']");
      await expect(systemStatus).toBeVisible();
      await expect(systemStatus).toContainText("数据库连接");
      await expect(systemStatus).toContainText("后台 Worker");

      await page.locator("[data-testid='admin-tab-cache']").click();
      const cachePanel = page.locator("[data-testid='admin-cache-panel']");
      await expect(cachePanel).toBeVisible();
      await expect(cachePanel).toContainText("缓存容量");
      await page.locator("[data-testid='cleanup-expired-audio']").click();
      await expect(page.locator("[data-testid='cache-cleanup-dialog']")).toBeVisible();
      await page.locator("[data-testid='confirm-cache-cleanup']").click();
      await expect(page.locator("[data-testid='cache-cleanup-dialog']")).toBeHidden();

      await page.locator("[data-testid='admin-tab-users']").click();
      const userManagement = page.locator("[data-testid='admin-user-management']");
      await expect(userManagement).toBeVisible();
      await userManagement.locator("[data-testid='user-search']").fill(managedUser.username);
      const userRow = userManagement.locator("[data-testid='admin-user-row']").filter({
        hasText: managedUser.username,
      });
      await expect(userRow).toBeVisible();
      await userRow.locator("button[aria-label='停用账号']").click();
      await expect(userRow).toContainText("已停用");

      const disabledLogin = await request.post("/api/auth/login", {
        data: { username: managedUser.username, password: managedUser.password },
      });
      expect(disabledLogin.status()).toBe(403);

      await page.locator("[data-testid='admin-tab-audit']").click();
      const auditEvents = page.locator("[data-testid='admin-audit-events']");
      await expect(auditEvents).toContainText("停用账号");
      await expect(auditEvents).toContainText(managedUser.username);
    } finally {
      const usersResponse = await request.get(`/api/admin/users?q=${managedUser.username}`, {
        headers: { Authorization: `Bearer ${adminAuth.access_token}` },
      });
      if (usersResponse.ok()) {
        const users = await usersResponse.json() as { items: { id: string }[] };
        if (users.items[0]) {
          await request.patch(`/api/admin/users/${users.items[0].id}`, {
            headers: { Authorization: `Bearer ${adminAuth.access_token}` },
            data: { is_active: true },
          });
        }
      }
    }
  });
});
