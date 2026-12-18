import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const baseURL = (process.env.REBUNAR_BASE_URL || 'https://rebunar.pythonanywhere.com/new').replace(/\/$/, '');
const outputDir = 'artifacts/visual';
await fs.mkdir(outputDir, { recursive: true });

const report = {
  baseURL,
  startedAt: new Date().toISOString(),
  screenshots: [],
  avatarGeometry: [],
  pageErrors: [],
  consoleErrors: [],
  httpErrors: [],
  presenceResponses: [],
  presenceHeartbeat: null,
  authenticated: false,
  notes: [],
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();

page.on('response', response => {
  if (response.url().includes('/api/presence/heartbeat')) {
    report.presenceResponses.push({ status: response.status(), method: response.request().method() });
  }
});

page.on('pageerror', error => report.pageErrors.push({ message: error.message, stack: error.stack || null }));
page.on('response', async response => {
  if (response.status() >= 400) {
    let body = '';
    try { body = await response.text(); } catch { body = '[не удалось прочитать тело ответа]'; }
    // Keep diagnostics useful without recording request headers, cookies, or CSRF tokens.
    report.httpErrors.push({
      status: response.status(),
      url: response.url(),
      method: response.request().method(),
      contentType: response.headers()['content-type'] || null,
      body: body.slice(0, 1200),
    });
  }
});
page.on('requestfailed', request => {
  report.failedRequests ||= [];
  report.failedRequests.push({
    method: request.method(),
    url: request.url(),
    error: request.failure()?.errorText || 'unknown',
  });
});
page.on('console', message => {
  if (message.type() === 'error') report.consoleErrors.push(message.text());
});

async function screenshot(name) {
  const file = path.join(outputDir, name + '.png');
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
  report.screenshots.push(file);
}

async function openRoute(route, name, selector) {
  const button = page.locator(selector || '[data-route="' + route + '"]').filter({ visible: true }).first();
  if (await button.count()) {
    await button.click();
    await page.waitForTimeout(900);
    if (route === 'profile') {
      report.avatarGeometry = await page.locator('.rb-avatar').evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return { width: Math.round(rect.width), height: Math.round(rect.height), borderRadius: style.borderRadius };
      }));
    }
    await screenshot(name);
    return true;
  }
  report.notes.push('Не найдена кнопка перехода: ' + route);
  return false;
}


try {
  const response = await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 60000 });
  if (!response || !response.ok()) throw new Error('Сайт вернул HTTP ' + (response?.status() ?? 'нет ответа'));
  await page.waitForTimeout(1200);
  await screenshot('01-auth-mobile');


  const username = process.env.REBUNAR_TEST_USERNAME;
  const password = process.env.REBUNAR_TEST_PASSWORD;

  if (username && password) {
    await page.locator('#auth-username').fill(username);
    await page.locator('#auth-password').fill(password);
    await page.locator('.auth-submit').click();
    await page.waitForSelector('.app-shell', { timeout: 30000 });
    report.authenticated = true;
    await page.waitForTimeout(1800);
    report.presenceHeartbeat = {
      statuses: report.presenceResponses.map(item => item.status),
      succeeded: report.presenceResponses.some(item => item.status >= 200 && item.status < 300),
    };
    if (!report.presenceHeartbeat.succeeded) {
      throw new Error('Presence heartbeat did not succeed after CSRF token refresh: ' + JSON.stringify(report.presenceHeartbeat));
    }

    // Install a synthetic wallpaper in this isolated test browser so the
    // production test verifies the real persisted-image rendering path.
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 390;
      canvas.height = 844;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 390, 844);
      gradient.addColorStop(0, '#ff3b72');
      gradient.addColorStop(1, '#2b55ff');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 390, 844);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const request = indexedDB.open('rebunar-home-workspace', 1);
      const db = await new Promise((resolve, reject) => {
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('wallpapers')) request.result.createObjectStore('wallpapers');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('wallpapers', 'readwrite');
        transaction.objectStore('wallpapers').put(blob, 'home');
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
      });
      db.close();
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.home-workspace .home-wallpaper-image:not([hidden])', { timeout: 15000 });
    const wallpaperGeometry = await page.locator('.home-wallpaper-image').evaluate(image => {
      const rect = image.getBoundingClientRect();
      return {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        objectFit: getComputedStyle(image).objectFit,
      };
    });
    report.wallpaperGeometry = wallpaperGeometry;
    const wallpaperHitTarget = await page.evaluate(() => {
      const target = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      return target?.closest('.home-workspace') ? 'home-workspace' : (target?.className || target?.tagName || 'none');
    });
    report.wallpaperHitTarget = wallpaperHitTarget;
    if (wallpaperHitTarget !== 'home-workspace') throw new Error('Home workspace cannot receive long-press input: ' + wallpaperHitTarget);
    if (wallpaperGeometry.width !== wallpaperGeometry.viewportWidth ||
        wallpaperGeometry.height !== wallpaperGeometry.viewportHeight ||
        wallpaperGeometry.objectFit !== 'fill') {
      throw new Error('Wallpaper does not fill the viewport: ' + JSON.stringify(wallpaperGeometry));
    }
    await screenshot('02-home-mobile');
    await openRoute('profile', '03-profile-mobile', '.header-profile-button');
    await openRoute('users', '04-users-mobile', '.profile-users-button');
    await openRoute('communities', '05-communities-mobile');
    await openRoute('messages', '06-messages-mobile');

    // Дополнительные десктопные снимки ключевых экранов.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openRoute('home', '07-home-desktop');
    await page.waitForSelector('.home-workspace .home-wallpaper-image:not([hidden])', { timeout: 15000 });
    const desktopWallpaper = await page.locator('.home-wallpaper-image').evaluate(image => {
      const rect = image.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height), viewportWidth: window.innerWidth, viewportHeight: window.innerHeight };
    });
    report.desktopWallpaperGeometry = desktopWallpaper;
    if (desktopWallpaper.width !== desktopWallpaper.viewportWidth || desktopWallpaper.height !== desktopWallpaper.viewportHeight) {
      throw new Error('Desktop wallpaper does not fill the viewport: ' + JSON.stringify(desktopWallpaper));
    }
    await openRoute('profile', '08-profile-desktop', '.header-profile-button');
  } else {
    report.notes.push('Не заданы GitHub Secrets REBUNAR_TEST_USERNAME и REBUNAR_TEST_PASSWORD. Сделан снимок экрана входа; приватные разделы пропущены без создания или изменения аккаунтов.');
  }
} catch (error) {
  report.fatalError = error.stack || error.message;
  try { await screenshot('99-error-state'); } catch {}
} finally {
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}

console.log(JSON.stringify(report, null, 2));
if (report.fatalError) process.exitCode = 1;
if (report.avatarGeometry.some(item => Math.abs(item.width - item.height) > 1 || item.borderRadius === '0px')) process.exitCode = 1;
if (report.pageErrors.length || report.httpErrors.some(item => item.status >= 500)) process.exitCode = 1;
