/**
 * Visits: records of calls on people, for example to say hello
 */
import type { PluginFactory } from '../plugin';

const visits: PluginFactory = () => ({
  useCases: [{ id: 'visits', statuses: ['planned', 'visited'], editableStatuses: ['visited'] }],
});

export default visits;
