// MFE: Admin — owned by the Safety Operations team. Live alerts, user moderation, Grafana link.
import Admin from './Admin';

export const screens = {
  admin: { component: Admin, title: 'Admin', guard: 'admin' },
};
