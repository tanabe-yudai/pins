/**
 * SaaS Admin Page
 * Tenant CRUD management with Bearer token auth
 */
import { API_BASE_URL } from '../lib/config';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle } from '../lib/config';

interface Tenant {
  id: string;
  slug: string;
  display_name: string;
  schema_name: string;
  keycloak_realm: string;
  status: string;
  created_at: string;
}

let adminToken = '';

async function init(): Promise<void> {
  initTheme();
  initSiteTitle('SaaS管理');

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  // Load saved token from sessionStorage
  const savedToken = sessionStorage.getItem('adminToken');
  if (savedToken) {
    adminToken = savedToken;
    (document.getElementById('adminToken') as HTMLInputElement).value = savedToken;
    loadTenants();
  }

  document.getElementById('loadTenantsBtn')?.addEventListener('click', () => {
    adminToken = (document.getElementById('adminToken') as HTMLInputElement).value;
    sessionStorage.setItem('adminToken', adminToken);
    loadTenants();
  });

  document.getElementById('showCreateBtn')?.addEventListener('click', () => {
    document.getElementById('createForm')?.classList.toggle('show');
  });

  document.getElementById('cancelCreateBtn')?.addEventListener('click', () => {
    document.getElementById('createForm')?.classList.remove('show');
  });

  document.getElementById('tenantForm')?.addEventListener('submit', handleCreateTenant);
}

function showMessage(message: string, type: 'error' | 'success'): void {
  const el = document.getElementById('messageArea') as HTMLDivElement;
  el.textContent = message;
  el.className = `message show ${type}`;
  setTimeout(() => el.classList.remove('show'), 5000);
}

async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `HTTP ${response.status}`);
  }

  return response.json();
}

async function loadTenants(): Promise<void> {
  if (!adminToken) {
    showMessage('管理トークンを入力してください', 'error');
    return;
  }

  try {
    const tenants = await apiRequest<Tenant[]>('/admin/tenants');
    renderTenants(tenants);
  } catch (error) {
    showMessage((error as Error).message, 'error');
  }
}

function renderTenants(tenants: Tenant[]): void {
  const container = document.getElementById('tenantList') as HTMLDivElement;

  if (tenants.length === 0) {
    container.textContent = '';
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'テナントがありません';
    container.appendChild(empty);
    return;
  }

  const table = document.createElement('table');
  table.className = 'tenant-table';

  // Header
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  ['スラッグ', '表示名', 'スキーマ', 'レルム', 'ステータス', '作成日', '操作'].forEach(text => {
    const th = document.createElement('th');
    th.textContent = text;
    headerRow.appendChild(th);
  });
  thead.appendChild(headerRow);
  table.appendChild(thead);

  // Body
  const tbody = document.createElement('tbody');
  tenants.forEach(tenant => {
    const row = document.createElement('tr');

    const slugCell = document.createElement('td');
    slugCell.textContent = tenant.slug;
    slugCell.style.fontWeight = '600';
    row.appendChild(slugCell);

    const nameCell = document.createElement('td');
    nameCell.textContent = tenant.display_name;
    row.appendChild(nameCell);

    const schemaCell = document.createElement('td');
    schemaCell.textContent = tenant.schema_name;
    schemaCell.style.fontFamily = 'monospace';
    schemaCell.style.fontSize = '0.85rem';
    row.appendChild(schemaCell);

    const realmCell = document.createElement('td');
    realmCell.textContent = tenant.keycloak_realm;
    realmCell.style.fontFamily = 'monospace';
    realmCell.style.fontSize = '0.85rem';
    row.appendChild(realmCell);

    const statusCell = document.createElement('td');
    statusCell.textContent = tenant.status;
    statusCell.className = `status-${tenant.status}`;
    row.appendChild(statusCell);

    const dateCell = document.createElement('td');
    dateCell.textContent = new Date(tenant.created_at).toLocaleDateString('ja-JP');
    dateCell.style.fontSize = '0.85rem';
    row.appendChild(dateCell);

    const actionsCell = document.createElement('td');
    if (tenant.status !== 'deleted') {
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'btn-small btn-danger';
      deleteBtn.textContent = '削除';
      deleteBtn.addEventListener('click', () => handleDeleteTenant(tenant.id, tenant.slug));
      actionsCell.appendChild(deleteBtn);
    }
    row.appendChild(actionsCell);

    tbody.appendChild(row);
  });
  table.appendChild(tbody);

  container.textContent = '';
  container.appendChild(table);
}

async function handleCreateTenant(e: Event): Promise<void> {
  e.preventDefault();

  const slug = (document.getElementById('slug') as HTMLInputElement).value.trim();
  const displayName = (document.getElementById('displayName') as HTMLInputElement).value.trim();
  const adminEmail = (document.getElementById('adminEmail') as HTMLInputElement).value.trim();
  const adminUsername = (document.getElementById('adminUsername') as HTMLInputElement).value.trim();
  const createBtn = document.getElementById('createTenantBtn') as HTMLButtonElement;

  createBtn.disabled = true;
  createBtn.textContent = '作成中...';

  try {
    await apiRequest('/admin/tenants', {
      method: 'POST',
      body: JSON.stringify({
        slug,
        display_name: displayName,
        admin_email: adminEmail || undefined,
        admin_username: adminUsername || undefined,
      }),
    });

    showMessage(`テナント「${displayName}」を作成しました`, 'success');
    document.getElementById('createForm')?.classList.remove('show');
    (document.getElementById('tenantForm') as HTMLFormElement).reset();
    loadTenants();
  } catch (error) {
    showMessage((error as Error).message, 'error');
  } finally {
    createBtn.disabled = false;
    createBtn.textContent = '作成';
  }
}

async function handleDeleteTenant(id: string, slug: string): Promise<void> {
  if (!confirm(`テナント「${slug}」を削除しますか？この操作は取り消せません。`)) {
    return;
  }

  try {
    await apiRequest(`/admin/tenants/${id}`, { method: 'DELETE' });
    showMessage(`テナント「${slug}」を削除しました`, 'success');
    loadTenants();
  } catch (error) {
    showMessage((error as Error).message, 'error');
  }
}

init().catch(console.error);
