/**
 * Stores page (tenants.html): operators create and suspend stores
 */
import * as api from '../lib/api';
import { initPage } from '../lib/page';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import type { Tenant } from '../types';

/**
 * Run a change, report the result and reload the list
 */
async function run(change: () => Promise<void>, message: string): Promise<boolean> {
  let succeeded = false;
  try {
    await change();
    toast.success(message);
    succeeded = true;
  } catch (error) {
    toast.error((error as Error).message);
  }
  await loadTenants();
  return succeeded;
}

function addAdmin(tenant: Tenant): void {
  const email = prompt(`${tenant.name} に追加する管理者のメールアドレス`);
  if (email) run(() => api.addTenantAdmin(tenant.id, email), '管理者を追加しました');
}

function toggleStatus(tenant: Tenant): void {
  if (tenant.status === 'suspended') {
    run(() => api.setTenantStatus(tenant.id, 'active'), '利用を再開しました');
  } else if (confirm(`${tenant.name} の利用を停止しますか？メンバーは注文を見られなくなります。`)) {
    run(() => api.setTenantStatus(tenant.id, 'suspended'), '利用を停止しました');
  }
}

function createButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'btn-remove';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function createTenantRow(tenant: Tenant): HTMLLIElement {
  const name = document.createElement('strong');
  name.textContent = tenant.status === 'suspended' ? `${tenant.name}（停止中）` : tenant.name;
  const admins = document.createElement('div');
  admins.className = 'member-role';
  admins.textContent = [...(tenant.is_default ? ['運営者'] : []), ...tenant.admins].join('、');
  const label = document.createElement('div');
  label.className = 'member-email';
  label.append(name, admins);

  const actions = document.createElement('div');
  actions.className = 'member-actions';
  actions.append(
    createButton('管理者を追加', () => addAdmin(tenant)),
    createButton(tenant.status === 'suspended' ? '再開' : '停止', () => toggleStatus(tenant))
  );

  const row = document.createElement('li');
  row.append(label, actions);
  return row;
}

async function loadTenants(): Promise<void> {
  try {
    const tenants = await api.getTenants();
    getElementById('tenantList').replaceChildren(...tenants.map(createTenantRow));
  } catch (error) {
    console.error('Error loading tenants:', error);
    toast.error((error as Error).message);
  }
}

async function handleCreate(e: Event): Promise<void> {
  e.preventDefault();
  const form = getElementById<HTMLFormElement>('tenantForm');
  const button = getElementById<HTMLButtonElement>('createBtn');
  const name = getElementById<HTMLInputElement>('name').value;
  const email = getElementById<HTMLInputElement>('email').value;

  button.disabled = true;
  if (await run(() => api.createTenant(name, email), '店舗を追加しました')) form.reset();
  button.disabled = false;
}

async function init(): Promise<void> {
  await initPage('店舗管理', { needsStoreKey: false });
  getElementById('tenantForm').addEventListener('submit', handleCreate);
  await loadTenants();
}

init().catch(console.error);
