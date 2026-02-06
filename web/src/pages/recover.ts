/**
 * Recovery Page Handler
 * Allows users to recover TMK using recovery phrase and set new password
 */
import { keyManager } from '../lib/keyManager';
import { API_BASE_URL } from '../lib/config';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle } from '../lib/config';

async function init(): Promise<void> {
  initTheme();
  initSiteTitle('アカウント復旧');

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  const recoverForm = document.getElementById('recoverForm') as HTMLFormElement;
  recoverForm?.addEventListener('submit', handleRecover);
}

function showError(message: string): void {
  const el = document.getElementById('errorMessage') as HTMLDivElement;
  el.textContent = message;
  el.classList.add('show');
  const success = document.getElementById('successMessage') as HTMLDivElement;
  success.classList.remove('show');
}

function showSuccess(message: string): void {
  const el = document.getElementById('successMessage') as HTMLDivElement;
  el.textContent = message;
  el.classList.add('show');
  const error = document.getElementById('errorMessage') as HTMLDivElement;
  error.classList.remove('show');
}

function hideMessages(): void {
  (document.getElementById('errorMessage') as HTMLDivElement).classList.remove('show');
  (document.getElementById('successMessage') as HTMLDivElement).classList.remove('show');
}

async function handleRecover(e: Event): Promise<void> {
  e.preventDefault();
  hideMessages();

  const username = (document.getElementById('username') as HTMLInputElement).value.trim();
  const recoveryPhrase = (
    document.getElementById('recoveryPhrase') as HTMLTextAreaElement
  ).value.trim();
  const newPassword = (document.getElementById('newPassword') as HTMLInputElement).value;
  const confirmPassword = (document.getElementById('confirmPassword') as HTMLInputElement).value;
  const recoverBtn = document.getElementById('recoverBtn') as HTMLButtonElement;

  if (newPassword !== confirmPassword) {
    showError('パスワードが一致しません');
    return;
  }

  if (newPassword.length < 8) {
    showError('パスワードは8文字以上で入力してください');
    return;
  }

  const words = recoveryPhrase.split(/\s+/).filter(w => w.length > 0);
  if (words.length !== 12) {
    showError('リカバリーフレーズは12個の単語で構成されている必要があります');
    return;
  }

  recoverBtn.disabled = true;
  recoverBtn.textContent = '復旧中...';

  try {
    // 1. Fetch recovery wrapped key from server
    const response = await fetch(`${API_BASE_URL}/keys/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'リカバリー情報の取得に失敗しました');
    }

    const recoveryData = await response.json();

    if (!recoveryData.wrapped_tmk) {
      throw new Error('リカバリーキーが登録されていません');
    }

    // 2. Unwrap TMK with recovery phrase, re-wrap with new password
    const newWrappedKeyData = await keyManager.recoverWithPhrase(
      words.join(' '),
      newPassword,
      recoveryData
    );

    // 3. Login with new credentials (password needs to be changed on Keycloak too)
    // Note: The password change on Keycloak side is handled by the server
    // For now, save the new wrapped key - the user will need to login with updated password

    // 4. Save re-wrapped key (this endpoint doesn't require auth since it's recovery)
    const saveResponse = await fetch(`${API_BASE_URL}/keys/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        recovery_phrase_verified: true,
        new_wrapped_key: newWrappedKeyData,
      }),
    });

    if (!saveResponse.ok) {
      // Key was recovered in memory but failed to save
      console.error('Failed to save recovered key');
    }

    showSuccess('アカウントが復旧されました。新しいパスワードでログインしてください。');

    // Redirect to login after delay
    setTimeout(() => {
      window.location.href = '/login.html';
    }, 3000);
  } catch (error) {
    showError((error as Error).message);
    recoverBtn.disabled = false;
    recoverBtn.textContent = '復旧する';
  }
}

init().catch(console.error);
