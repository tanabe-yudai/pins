/**
 * Members page (members.html): administrators invite and remove members
 */
import * as api from '../lib/api';
import { initPage } from '../lib/page';
import { toast } from '../lib/toast';
import { createUseCaseOptions, getUseCase, listUseCases } from '../lib/useCase';
import { getElementById } from '../lib/utils';
import type { Member } from '../types';

function createRow(email: string, action: HTMLElement): HTMLLIElement {
  const label = document.createElement('span');
  label.className = 'member-email';
  label.textContent = email;

  const row = document.createElement('li');
  row.append(label, action);
  return row;
}

function createAdminRow(email: string): HTMLLIElement {
  const role = document.createElement('span');
  role.className = 'member-role';
  role.textContent = '管理者';
  return createRow(email, role);
}

function createMemberRow(member: Member): HTMLLIElement {
  const button = document.createElement('button');
  button.className = 'btn-remove';
  button.textContent = '削除';
  button.addEventListener('click', () => removeMember(member));
  return createRow(member.role === 'admin' ? `${member.email}（管理者）` : member.email, button);
}

async function loadMembers(): Promise<void> {
  try {
    const { admins, members } = await api.getMembers();
    getElementById('memberList').replaceChildren(
      ...admins.map(createAdminRow),
      ...members.map(createMemberRow)
    );
  } catch (error) {
    console.error('Error loading members:', error);
    toast.error((error as Error).message);
  }
}

async function removeMember(member: Member): Promise<void> {
  if (!confirm(`${member.email} を削除しますか？ログイン中の場合はすぐに使えなくなります。`)) {
    return;
  }

  try {
    await api.deleteMember(member.id);
    toast.success('メンバーを削除しました');
  } catch (error) {
    toast.error((error as Error).message);
  }
  await loadMembers();
}

async function handleInvite(e: Event): Promise<void> {
  e.preventDefault();
  const input = getElementById<HTMLInputElement>('email');
  const asAdmin = getElementById<HTMLInputElement>('asAdmin');
  const button = getElementById<HTMLButtonElement>('inviteBtn');

  button.disabled = true;
  try {
    const member = await api.inviteMember(input.value, asAdmin.checked ? 'admin' : 'member');
    input.value = '';
    asAdmin.checked = false;
    toast.success(`${member.email} を招待しました`);
    await loadMembers();
  } catch (error) {
    toast.error((error as Error).message);
  } finally {
    button.disabled = false;
  }
}

async function handleChangeUseCase(e: Event): Promise<void> {
  e.preventDefault();
  const select = getElementById<HTMLSelectElement>('useCaseSelect');
  const name = select.selectedOptions[0].text;
  if (select.value === getUseCase().id || !confirm(`店舗の用途を「${name}」に変更しますか？`))
    return;

  try {
    await api.setUseCase(select.value);
    window.location.href = 'orders.html';
  } catch (error) {
    toast.error((error as Error).message);
  }
}

async function init(): Promise<void> {
  await initPage('メンバー', { needsStoreKey: false });
  getElementById('inviteForm').addEventListener('submit', handleInvite);

  getElementById('useCaseSelect').append(...createUseCaseOptions());
  getElementById('useCaseForm').hidden = listUseCases().length < 2;
  getElementById('useCaseForm').addEventListener('submit', handleChangeUseCase);

  await loadMembers();
}

init().catch(console.error);
