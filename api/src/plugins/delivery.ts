/**
 * Deliveries: the use case that stores have by default
 */
import type { PluginFactory } from '../plugin';

const delivery: PluginFactory = () => ({
  useCases: [{ id: 'delivery', statuses: ['pending', 'delivering', 'delivered', 'completed'] }],
});

export default delivery;
