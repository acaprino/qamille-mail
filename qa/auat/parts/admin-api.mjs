import { randomUUID } from 'node:crypto';

const origin = 'https://auat.invalid/admin/api/';
export const error = 'Servizio modelli non disponibile';
export const denied = 'Salvataggio non riuscito';
export const exampleURL = 'https://modello.invalid/v1';
export const exampleModel = 'esempio';
export const sessions = new WeakMap();

const builtin = { provider: 'builtin', active: null };
const model = { model: 'sample', state: 'ready', dimensions: 384 };
const badInput = { status: 400 };
const success = { status: 204 };

function settings(endpoints, service, body) {
  if (service === 'llm' && body.provider === 'builtin') {
    if (body.builtin_model !== 'locale') return badInput;
    const saved = { ...builtin, builtin_model: body.builtin_model, source: 'admin', max_tokens_per_day_per_user: body.max_tokens_per_day_per_user,
      active: { provider: 'builtin', model: body.builtin_model } };
    endpoints.set(service, saved);
    return { json: saved };
  }
  if (body.provider === 'builtin') {
    if (body.model !== null || body.base_url !== null || body.api_key) return badInput;
    const saved = { provider: 'builtin', active: model, builtin: model, dimensions: model.dimensions };
    endpoints.set(service, saved);
    return { json: saved };
  }
  const previous = endpoints.get(service);
  if (body.provider !== 'openai-compatible' || body.base_url !== exampleURL || body.model !== exampleModel) return badInput;
  if (body.remove_api_key) {
    if (!previous.api_key || 'api_key' in body) return badInput;
  } else if (body.api_key !== 'campione') return badInput;
  const { allowed_models, max_tokens_per_day_per_user, dimensions, query_template, document_template } = body;
  const saved = { ...previous, provider: body.provider, base_url: body.base_url, model: body.model,
    active: { ...model, model: body.model, label: 'Prova' }, api_key: body.remove_api_key ? null : { from: 'admin', hint: '…' } };
  if (service === 'llm') Object.assign(saved, { allowed_models, max_tokens_per_day_per_user });
  if (service === 'embedding') {
    Object.assign(saved, { dimensions, query_template, document_template });
    saved.active.dimensions = dimensions;
  }
  endpoints.set(service, saved);
  return { json: saved };
}

function change(endpoints, path, request, local) {
  const { users } = endpoints.get('users');
  const user = users[0];
  const disconnect = () => {
    endpoints.get('users/test/devices').devices = [];
    user.active_devices = 0;
  };
  switch (request.method() + ' ' + path) {
    case 'POST users': {
      const { username, email, max_devices } = request.postDataJSON();
      if (username !== 'prova' || email !== 'prova@example.invalid' || max_devices !== 3) return badInput;
      users.push({ id: 'new', username, email, max_devices, active_devices: 0 });
      return { status: 201, json: { username, temporary_password: 'solo-simulazione' } };
    }
    case 'POST users/test/reset-password':
      disconnect();
      user.password_temporary = true;
      return { json: { temporary_password: 'solo-simulazione' } };
    case 'POST users/test/disable':
      disconnect();
      user.disabled_at = '2026-11-03T08:30:00Z';
      return success;
    case 'POST users/test/enable':
      user.disabled_at = null;
      return success;
    case 'POST users/test/max-devices': {
      const { max_devices } = request.postDataJSON();
      if (max_devices !== null && (!Number.isInteger(max_devices) || max_devices < 0)) return badInput;
      user.max_devices = max_devices;
      return success;
    }
    case 'DELETE users/test/devices/pc':
      disconnect();
      return success;
    case 'DELETE users/test':
      users.shift();
      return success;
    case 'POST models/locale/install':
      Object.assign(local.models.models[0], local.interrupt
        ? { state: 'downloading', percent: 35, error: 'Trasferimento interrotto' }
        : { state: 'ready' });
      return success;
    case 'DELETE models/locale':
      endpoints.get('models').models[0].state = 'missing';
      return success;
    case 'DELETE llm':
      endpoints.set('llm', builtin);
      return { json: builtin };
    case 'PUT llm':
    case 'PUT embedding':
    case 'PUT transcription':
      return settings(endpoints, path, request.postDataJSON());
    default:
      return { status: 405 };
  }
}

export async function open(page) {
  const endpoints = new Map([
    ['users', { users: [{ id: 'test', username: 'campione', active_devices: 1 }], default_max_devices: 2 }],
    ['users/test/devices', { devices: [{ id: 'pc', name: 'Portatile di prova' }] }],
    ['models', { models: [], host: { available_memory_mb: 4096 } }],
    ['llm', builtin],
    ['embedding', { provider: 'builtin', active: model, builtin: model, dimensions: 384 }],
    ['transcription', { provider: 'builtin', active: model, builtin: model }],
  ]);
  const local = { key: randomUUID(), writes: 0, models: endpoints.get('models') };
  sessions.set(page, local);
  await page.route(origin + '**', async route => {
    const req = route.request();
    const path = req.url().slice(origin.length);
    if (req.headers().authorization !== 'Bearer ' + local.key) return route.fulfill({ status: 401 });
    if (req.method() !== 'GET') {
      local.writes++;
      if (local.rejectWrite) {
        local.rejectWrite = false;
        return route.fulfill({ status: 503, json: { error: { message: denied } } });
      }
      return route.fulfill(change(endpoints, path, req, local));
    }
    if (path === 'users' && local.pending) {
      local.pending.resolve(route);
      return;
    }
    if (path === local.absent || !endpoints.has(path)) return route.fulfill({ status: 404 });
    if (path === local.broken) {
      local.broken = null;
      return route.fulfill({ status: 503, json: { error: { message: error } } });
    }
    if (path === local.remoteService) {
      endpoints.set(path, { ...endpoints.get(path), provider: 'openai-compatible', model: exampleModel, base_url: exampleURL,
        active: { ...model, model: exampleModel } });
      local.remoteService = null;
    }
    await route.fulfill({ json: endpoints.get(path) });
  });
  await page.clock.install();
  await page.goto('/admin/index.html');
}
