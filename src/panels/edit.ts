import type { Map as MLMap } from 'maplibre-gl';
import type { Panel, Shell } from '../app/shell';
import { keepData } from '../store/autoload';
import { bindForm, editHome, editTrip, formHtml, formTitle } from '../trips/form';
import { forgetFound } from '../trips/found';
import { toast } from '../ui/dom';

/** Apuntar o corregir un viaje o una casa. `saved`: qué hacer cuando se ha guardado algo */
export const editPanel = (map: MLMap, shell: Shell, saved: () => Promise<void>): Panel => ({
  title: formTitle, dock: 'trips',
  render: formHtml,
  shown() {
    bindForm(map, toast, (done, kind) => {
      if (done) { keepData(); void saved(); if (kind === 'home') forgetFound(); }
      void shell.show('trips', kind === 'home' ? 'homes' : 'trips');
    });
  },
  actions: { new: what => { if (what === 'home') editHome(); else editTrip(); return shell.show('edit'); } },
});
