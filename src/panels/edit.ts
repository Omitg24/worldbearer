import type { Map as MLMap } from 'maplibre-gl';
import type { Panel, Shell } from '../app/shell';
import { keepData } from '../store/autoload';
import { bindForm, editHome, editTrip, formHtml, formTitle } from '../trips/form';
import { forgetFound } from '../trips/found';
import { toast } from '../ui/dom';

/** Apuntar o corregir un viaje o una casa. `saved`: qué hacer cuando se ha guardado algo */
export function editPanel(map: MLMap, shell: Shell, saved: () => Promise<void>): Panel {
  let stopPick = () => {};
  return {
    title: formTitle, dock: 'trips',
    render: formHtml,
    shown() {
      stopPick = bindForm(map, toast, (done, kind) => {
        if (done) { keepData(); void saved(); if (kind === 'home') forgetFound(); }
        void shell.show('trips', kind === 'home' ? 'homes' : 'trips');
      });
    },
    left: () => stopPick(), // si no, el siguiente clic en el mapa apuntaría un sitio en un formulario que ya no se ve
    actions: { new: what => { if (what === 'home') editHome(); else editTrip(); return shell.show('edit'); } },
  };
}
