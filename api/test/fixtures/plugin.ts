/**
 * Plugin that keeps two stores in schemas of their own, and lets a guest in without an
 * invitation. The X-Store header chooses the store. Also adds a use case, "survey", and
 * replaces the geocoding.
 */
import { Router } from 'express';
import { PluginFactory } from '../../src/plugin';

const createPlugin: PluginFactory = core => {
  const routes = Router();
  routes.get('/whoami', (req, res) => {
    res.json({ email: req.user?.email });
  });

  routes.post('/geocode', (_req, res) => {
    res.json({ lat: 1, lng: 2, displayName: 'plugin' });
  });

  return {
    useCases: [{ id: 'survey', statuses: ['open', 'closed'] }],
    routes,
    storeMiddleware: (req, _res, next) => {
      const schema = req.get('x-store');
      if (!schema) throw new core.AppError('no store', 400);
      core.runInSchema(schema, next);
    },
    admitLogin: async (user, joinStore) => {
      let joined = user.email === 'guest@example.com';
      for (const schema of ['store_a', 'store_b']) {
        joined = (await core.runInSchema(schema, joinStore)) || joined;
      }
      return joined;
    },
  };
};

export default createPlugin;
