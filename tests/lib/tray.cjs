// On a phone Heists, Phone, Photo and Pause wait behind Menu: opens it when `selector` is one of them and not out already.
const IN_TRAY = /#(heist-open|phone-open|photo-open|pause-game)\b/;
module.exports = async (page, selector) => {
  if (typeof selector !== 'string' || !IN_TRAY.test(selector)) return;
  await page.locator('#more-open').or(page.locator(selector)).first().waitFor();
  if (await page.locator('#more-open').isVisible() && !await page.locator(selector).isVisible()) await page.locator('#more-open').tap();
};
