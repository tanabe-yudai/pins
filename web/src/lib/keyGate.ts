/**
 * Store key screens: first setup for a store, and entering the code on a new device
 */
import * as api from './api';
import { deriveStoreKey, generateCode, normalizeCode } from './crypto';
import { html, type SafeHtml } from './html';
import { acceptsPlaintext, pluginLinkParams } from './plugin';
import { setSanitizedContent } from './sanitize';
import { restoreStoreKey, saveStoreKey } from './storeKey';
import { toast } from './toast';
import { createUseCaseOptions, getUseCase, listUseCases } from './useCase';
import { getElementById } from './utils';
import type { StoreState } from '../types';

/**
 * Show a full-screen form until onSubmit succeeds.
 * onSubmit returns an error message to keep the form open.
 */
function showForm(content: SafeHtml, onSubmit: () => Promise<string | null>): Promise<void> {
  const overlay = document.createElement('div');
  overlay.className = 'key-gate';
  setSanitizedContent(
    overlay,
    html`
    <form class="key-gate-card">
      ${content}
      <p id="keyError" class="key-gate-error" role="alert"></p>
      <button type="submit" class="btn-primary">続ける</button>
    </form>`
  );
  document.body.appendChild(overlay);

  return new Promise((resolve, reject) => {
    overlay.querySelector('form')!.addEventListener('submit', async e => {
      e.preventDefault();
      const button = overlay.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.disabled = true;
      try {
        const error = await onSubmit();
        if (error === null) {
          overlay.remove();
          resolve();
        } else {
          getElementById('keyError').textContent = error;
        }
      } catch (error) {
        overlay.remove();
        reject(error);
      } finally {
        button.disabled = false;
      }
    });
  });
}

/**
 * Use the code if it belongs to the store
 */
async function unlock(input: string, keyId: string): Promise<boolean> {
  const code = normalizeCode(input);
  if (!code) return false;

  const storeKey = await deriveStoreKey(code);
  if (storeKey.id !== keyId) return false;

  await saveStoreKey(storeKey);
  return true;
}

/**
 * Create the key of a store. The code is shown once and cannot be shown again.
 */
async function setUpStoreKey(canChooseUseCase: boolean): Promise<void> {
  const code = generateCode();
  const storeKey = await deriveStoreKey(normalizeCode(code)!);

  const form = showForm(
    html`
      <div id="useCaseChoice" ${canChooseUseCase ? '' : 'hidden'}>
        <h2>店舗の用途</h2>
        <select id="useCaseSelect" aria-label="店舗の用途"></select>
        <p>後から「メンバー」の画面で変更できます。</p>
      </div>
      <h2>店舗キーの保存</h2>
      <p>お客様名や住所などを、この店舗のメンバーだけが読めるように暗号化します。新しい端末では、この店舗キーが必要です。</p>
      <output id="keyCode" class="key-gate-code">${code}</output>
      <button type="button" id="copyLink" class="btn-secondary">メンバー用のリンクをコピー</button>
      <p class="key-gate-warning">この画面は一度しか表示されません。すべての端末と控えを失うと、運営者でもデータを復元できません。</p>
      <label class="key-gate-check"><input type="checkbox" required> 店舗キーを安全な場所に控えました</label>`,
    async () => {
      const useCase = getElementById<HTMLSelectElement>('useCaseSelect').value;
      try {
        if (useCase !== getUseCase().id) await api.setUseCase(useCase);
        await api.registerKeyId(storeKey.id);
      } catch (error) {
        if (error instanceof api.ApiClientError && error.status === 409) {
          return 'ほかの端末で店舗キーが設定されました。このキーは使えません。ページを再読み込みして、設定済みの店舗キーを入力してください。';
        }
        return '店舗キーを設定できませんでした。もう一度お試しください。';
      }
      await saveStoreKey(storeKey);
      if (useCase !== getUseCase().id) {
        window.location.reload();
        await new Promise(() => {}); // the page is about to go away
      }
      return null;
    }
  );
  getElementById('useCaseSelect').append(...createUseCaseOptions());
  getElementById('copyLink').addEventListener('click', async () => {
    const params = new URLSearchParams({ ...pluginLinkParams(), key: code });
    await navigator.clipboard.writeText(`${window.location.origin}/orders.html#${params}`);
    toast.success('リンクをコピーしました');
  });
  await form;
}

function askForCode(keyId: string, initialError: string): Promise<void> {
  const form = showForm(
    html`
      <h2>店舗キーの入力</h2>
      <p>この端末で注文を見るには、店舗キーが必要です。店舗の管理者に確認してください。入力はこの端末で一度だけです。</p>
      <input type="text" id="keyInput" class="key-gate-input" aria-label="店舗キー"
        placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required>`,
    async () => {
      const input = getElementById<HTMLInputElement>('keyInput').value;
      return (await unlock(input, keyId)) ? null : '店舗キーが正しくありません';
    }
  );
  getElementById('keyError').textContent = initialError;
  getElementById('keyInput').focus();
  return form;
}

/** Each order takes two requests, and the API allows 100 per 15 minutes */
const OLD_ORDERS_PER_LOAD = 20;

/**
 * Encrypt the orders from before encryption, some on each page load until all are done
 */
async function encryptOldOrders(ids: number[]): Promise<void> {
  try {
    for (const id of ids.slice(0, OLD_ORDERS_PER_LOAD)) {
      await api.encryptStoredOrder(id);
    }
  } catch (error) {
    console.error('Error encrypting old orders:', error);
    toast.warning('一部の注文を暗号化できませんでした。次に開いたときに再試行します。');
  }
}

/**
 * Take the parameters of a member link (#key=...), and remove them from the address bar and
 * the history. Browsers do not send this part of the URL to the server.
 */
export function takeLinkParams(): URLSearchParams {
  const { hash, pathname, search } = window.location;
  if (hash) window.history.replaceState(null, '', pathname + search);
  return new URLSearchParams(hash.slice(1));
}

/**
 * Make the store key available, asking the user only when this device does not have it
 */
export async function requireStoreKey(
  { role, key_id: keyId, plaintext_order_ids: listed }: StoreState,
  linkCode: string | null
): Promise<void> {
  // Where the plugins accept only encrypted orders, what the server lists is not encrypted
  const oldOrderIds = acceptsPlaintext() ? listed : [];

  if (!window.isSecureContext) {
    toast.error('暗号化にはHTTPSでの接続が必要です', 0);
    throw new Error('Web Crypto needs a secure context');
  }

  if (keyId === null) {
    if (role !== 'admin') {
      toast.info('店舗の管理者が店舗キーを設定すると使えるようになります', 0);
      throw new Error('The store key is not set up');
    }
    // Old plaintext orders are deliveries, and wait to be encrypted
    await setUpStoreKey(listUseCases().length > 1 && oldOrderIds.length === 0);
  } else if (!(await restoreStoreKey(keyId)) && !(linkCode && (await unlock(linkCode, keyId)))) {
    await askForCode(keyId, linkCode ? 'リンクの店舗キーが正しくありません' : '');
  }

  await encryptOldOrders(oldOrderIds);
}
