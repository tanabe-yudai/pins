/**
 * Page whose content comes from a plugin (plugin.html)
 */
import { initSiteTitle } from '../lib/config';
import { initPage } from '../lib/page';
import { plugins } from '../lib/plugin';
import { getElementById } from '../lib/utils';

async function init(): Promise<void> {
  const core = await initPage('', { needsStore: false });
  const page = plugins.find(plugin => plugin.page)?.page;
  if (!page) {
    window.location.href = 'orders.html';
    return;
  }
  initSiteTitle(page.title);
  await page.render(getElementById('pluginPage'), core);
}

init().catch(console.error);
