// End-to-end tests: drive the real app in a real browser, the way a tester would.
// Run after `npm run build`:  npm run test:e2e
// Uses Playwright's bundled Chromium, or set CHROME_PATH to use an installed Chrome.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium } from 'playwright';

const APP = new URL('../../dist/standalone.html', import.meta.url).href;
let browser;

before(async () => {
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
});
after(async () => browser?.close());

async function open(query = '') {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(APP + query);
  await page.getByTestId('airspeed').waitFor();
  return { page, errors };
}

const text = (page, id) => page.getByTestId(id).innerText();

describe('remote pilot display (end to end)', () => {
  it('shows live, fresh flight data with no alerts at start', async () => {
    const { page, errors } = await open();
    assert.match(await text(page, 'phase'), /CRUISE/);
    assert.match(await text(page, 'link'), /OK/);
    assert.equal(await page.getByTestId('flight-data').getAttribute('data-stale'), 'false');
    assert.match(await text(page, 'alerts'), /No active alerts/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  it('REQ-01, REQ-02, REQ-10: link loss marks data stale, raises LINK LOST, and blocks commands', async () => {
    const { page } = await open();
    await page.getByTestId('fault-linkLoss').check();
    await page.getByTestId('stale-badge').waitFor({ timeout: 2000 });
    assert.equal(await page.getByTestId('flight-data').getAttribute('data-stale'), 'true');
    await page.getByTestId('alert-LINK_LOST').waitFor({ timeout: 3000 });
    assert.match(await text(page, 'link'), /LOST/);
    assert.equal(await page.getByTestId('cmd-HOLD').isDisabled(), true);
    assert.match(await text(page, 'cmd-disabled'), /No data link/);
    await page.close();
  });

  it('REQ-06: after recovery LINK LOST stays as CLEARED until the pilot acknowledges it', async () => {
    const { page } = await open();
    await page.getByTestId('fault-linkLoss').check();
    await page.getByTestId('alert-LINK_LOST').waitFor({ timeout: 3000 });
    await page.getByTestId('fault-linkLoss').uncheck();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid=alert-LINK_LOST]')?.textContent?.includes('CLEARED'),
    );
    assert.equal(await page.getByTestId('master-warning').getAttribute('aria-pressed'), 'true');
    await page.getByTestId('master-warning').click();
    await page.getByTestId('alert-LINK_LOST').waitFor({ state: 'detached' });
    assert.equal(await page.getByTestId('master-warning').getAttribute('aria-pressed'), 'false');
    await page.close();
  });

  it('REQ-08, REQ-09: HOLD needs confirmation, then shows the aircraft acknowledgement', async () => {
    const { page } = await open();
    await page.getByTestId('cmd-HOLD').click();
    await page.getByTestId('confirm').waitFor();
    assert.match(await text(page, 'confirm'), /ENTER HOLD/);
    await page.getByTestId('confirm-yes').click();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid=cmd-status]')?.textContent?.includes('ACKNOWLEDGED'),
    );
    await page.waitForFunction(() => document.querySelector('[data-testid=autopilot]')?.textContent?.includes('HOLD'));
    assert.match(await text(page, 'event-log'), /ENTER HOLD ACKNOWLEDGED/);
    await page.close();
  });

  it('REQ-08: cancelling an armed command sends nothing', async () => {
    const { page } = await open();
    await page.getByTestId('cmd-GO_AROUND').click();
    await page.getByTestId('confirm-cancel').click();
    await page.getByTestId('confirm').waitFor({ state: 'detached' });
    assert.doesNotMatch(await text(page, 'event-log'), /sent/);
    await page.close();
  });

  it('REQ-09: the aircraft rejects GO AROUND in cruise and the reason is shown', async () => {
    const { page } = await open();
    await page.getByTestId('cmd-GO_AROUND').click();
    await page.getByTestId('confirm-yes').click();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid=cmd-status]')?.textContent?.includes('REJECTED'),
    );
    assert.match(await text(page, 'cmd-status'), /approach/);
    await page.close();
  });

  it('REQ-03, REQ-07, REQ-11: warnings list above cautions, each labelled in words', async () => {
    const { page } = await open();
    await page.getByRole('button', { name: '10×' }).click(); // run the simulation 10x faster
    await page.getByTestId('fault-fuelLeak').check();
    await page.getByTestId('alert-LOW_FUEL').waitFor({ timeout: 30000 });
    await page.getByTestId('fault-autopilotDisconnect').check();
    await page.getByTestId('alert-AP_DISCONNECT').waitFor();
    const rows = await page.locator('.alert-list > li').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    assert.deepEqual(rows.slice(0, 2), ['alert-AP_DISCONNECT', 'alert-LOW_FUEL']);
    assert.match(await text(page, 'alert-AP_DISCONNECT'), /WARNING/);
    assert.match(await text(page, 'alert-LOW_FUEL'), /CAUTION/);
    assert.equal(await page.getByTestId('fuel').getAttribute('data-state'), 'caution');
    await page.close();
  });

  it('REQ-12: new warnings are announced to screen readers', async () => {
    const { page } = await open();
    await page.getByTestId('fault-autopilotDisconnect').check();
    await page.getByTestId('alert-AP_DISCONNECT').waitFor();
    const live = await page.locator('[aria-live=assertive]').innerText();
    assert.match(live, /WARNING: AUTOPILOT DISCONNECT/);
    await page.close();
  });
});
