import app from './locales/en/app.json' with { type: 'json' };
import campaigns from './locales/en/campaigns.json' with { type: 'json' };
import common from './locales/en/common.json' with { type: 'json' };
import dates from './locales/en/dates.json' with { type: 'json' };
import editor from './locales/en/editor.json' with { type: 'json' };
import events from './locales/en/events.json' with { type: 'json' };
import main from './locales/en/main.json' with { type: 'json' };
import notes from './locales/en/notes.json' with { type: 'json' };
import relationships from './locales/en/relationships.json' with { type: 'json' };
import settings from './locales/en/settings.json' with { type: 'json' };
import timeline from './locales/en/timeline.json' with { type: 'json' };
import ui from './locales/en/ui.json' with { type: 'json' };

const en = {
  common,
  campaigns,
  app,
  settings,
  timeline,
  dates,
  events,
  notes,
  relationships,
  editor,
  ui,
  main,
};

export const resources = { en };

export const NAMESPACES = Object.keys(en) as (keyof typeof en)[];

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: typeof en;
    strictKeyChecks: true;
  }
}
