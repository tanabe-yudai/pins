/**
 * Member Invite Page
 * Allows tenant admin to invite new members and share TMK
 */
import { auth } from '../lib/auth';
import { keyManager } from '../lib/keyManager';
import { requireAuth } from '../lib/authGuard';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle } from '../lib/config';

async function init(): Promise<void> {
  initTheme();
  initSiteTitle('メンバー招待');

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  const user = await requireAuth();
  const userDisplay = document.getElementById('userDisplay');
  if (userDisplay && user) {
    userDisplay.textContent = user.name || user.email;
  }

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await auth.logout();
      window.location.href = '/login.html';
    });
  }

  const inviteForm = document.getElementById('inviteForm') as HTMLFormElement;
  inviteForm?.addEventListener('submit', handleInvite);
}

function showMessage(message: string, type: 'error' | 'success'): void {
  const el = document.getElementById('messageArea') as HTMLDivElement;
  el.textContent = message;
  el.className = `message show ${type}`;
}

function hideMessage(): void {
  const el = document.getElementById('messageArea') as HTMLDivElement;
  el.classList.remove('show');
}

async function handleInvite(e: Event): Promise<void> {
  e.preventDefault();
  hideMessage();

  const memberUsername = (
    document.getElementById('memberUsername') as HTMLInputElement
  ).value.trim();
  const memberEmail = (document.getElementById('memberEmail') as HTMLInputElement).value.trim();
  const memberPassword = (document.getElementById('memberPassword') as HTMLInputElement).value;
  const adminPassword = (document.getElementById('adminPassword') as HTMLInputElement).value;
  const inviteBtn = document.getElementById('inviteBtn') as HTMLButtonElement;

  if (!keyManager.isUnlocked()) {
    showMessage('暗号鍵がアンロックされていません。再ログインしてください。', 'error');
    return;
  }

  const wrappedKey = auth.getWrappedKey();
  if (!wrappedKey) {
    showMessage('暗号鍵情報が見つかりません。再ログインしてください。', 'error');
    return;
  }

  inviteBtn.disabled = true;
  inviteBtn.textContent = '招待中...';

  try {
    // 1. Wrap TMK for new member using admin's password and member's password
    const memberWrappedKey = await keyManager.wrapTMKForMember(
      memberPassword,
      adminPassword,
      wrappedKey
    );

    // 2. Create user in Keycloak (via server) - this is handled by the existing register/invite flow
    // For now, we'll use a simplified approach: save wrapped key for the member sub
    // The member sub will be determined after Keycloak user creation

    // 3. Register user via API (this creates user in Keycloak and returns their sub)
    const csrfToken = auth.getCsrfToken();
    const registerResponse = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      },
      body: JSON.stringify({
        username: memberUsername,
        email: memberEmail,
        password: memberPassword,
      }),
    });

    if (!registerResponse.ok) {
      const data = await registerResponse.json().catch(() => ({}));
      throw new Error(data.error || 'メンバーの作成に失敗しました');
    }

    const registerData = await registerResponse.json();
    const memberSub = registerData.user?.sub;

    if (memberSub) {
      // 4. Save wrapped TMK for the new member
      await keyManager.saveMemberKeyToServer(memberSub, memberWrappedKey);
    }

    showMessage(
      `メンバー「${memberUsername}」を招待しました。初回ログイン時にパスワード変更が求められます。`,
      'success'
    );

    // Reset form
    (document.getElementById('inviteForm') as HTMLFormElement).reset();
  } catch (error) {
    showMessage((error as Error).message, 'error');
  } finally {
    inviteBtn.disabled = false;
    inviteBtn.textContent = '招待する';
  }
}

init().catch(console.error);
