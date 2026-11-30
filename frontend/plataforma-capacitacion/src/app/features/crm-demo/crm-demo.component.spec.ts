import { fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { CrmDemoComponent } from './crm-demo.component';
import { DemoCrmService, DemoSnapshot } from './demo-crm.service';
import { AuthService } from '../../core/services/auth.service';

function sample(): DemoSnapshot {
  return {
    instanceId: 'server-a', revision: 10, businessPhone: 'DEMO-000', channel: 'simulated',
    sellers: [
      {id: 'ana', nombre: 'Ana', rol: 'vendedor', permissions: {attend: true, assign: false, reset: false}},
      {id: 'martin', nombre: 'Martín', rol: 'vendedor', permissions: {attend: true, assign: false, reset: false}},
      {id: 'expedicion', nombre: 'Valeria', rol: 'expedicion', permissions: {attend: false, assign: false, reset: false}}
    ],
    conversations: ['a', 'b'].map(id => ({
      id, clientVersion: 1, client: {nombre: `Cliente ${id}`, telefono: `DEMO-00${id === 'a' ? 1 : 2}`, tipo: 'Particular', localidad: '', empresa: '', intereses: ''},
      assigneeId: 'ana', status: 'asignada', unread: 0, updatedAt: '2026-11-05T12:00:00Z', messages: [], notes: []
    }))
  };
}

describe('CRM de prueba: trabajo compartido', () => {
  function setup() {
    let state = sample();
    const stream = new BehaviorSubject<DemoSnapshot | undefined>(state);
    const api = jasmine.createSpyObj<DemoCrmService>('DemoCrmService', ['state', 'change', 'watch']);
    api.state.and.callFake(() => of(state));
    api.change.and.callFake(() => of(state));
    api.watch.and.returnValue(stream);
    const auth = jasmine.createSpyObj<AuthService>('AuthService', ['isLoggedIn', 'logout']);
    const component = new CrmDemoComponent(api, auth);
    component.actorId = 'ana';
    component.ngOnInit(); tick(0);
    return {component, api, state, stream, replace: (next: DemoSnapshot) => { state = next; stream.next(next); }};
  }

  it('conserva respuesta, nota y ficha sin guardar al cambiar de hilo y de vendedor', fakeAsync(() => {
    const {component} = setup();
    try {
      component.composer = 'Borrador de Ana'; component.note = 'Nota sin guardar';
      component.draft!.empresa = 'Empresa pendiente';
      component.select('b'); component.select('a');
      expect(component.composer).toBe('Borrador de Ana');
      expect(component.note).toBe('Nota sin guardar');
      expect(component.draft!.empresa).toBe('Empresa pendiente');
      component.select('a');
      expect(component.composer).toBe('Borrador de Ana');
      component.switchProfile('martin');
      expect(component.composer).toBe('');
      component.switchProfile('ana');
      expect(component.composer).toBe('Borrador de Ana');
    } finally { component.ngOnDestroy(); tick(0); }
  }));

  it('descarta la vista comercial y vuelve a suscribirse con el perfil de Expedición', fakeAsync(() => {
    const {component, api, state} = setup();
    const dispatch = new Subject<DemoSnapshot>();
    api.watch.withArgs('expedicion').and.returnValue(dispatch);
    try {
      component.switchView('clientes');
      component.switchProfile('expedicion');
      expect(component.snapshot).toBeUndefined();
      expect(component.view).toBe('bandeja');
      const won = {...state.conversations[0], status: 'ganada' as const, unread: 1};
      dispatch.next({...state, conversations: [won]});
      component.select(won.id);
      expect(component.canReply).toBeFalse();
      expect(api.change).not.toHaveBeenCalled();
      dispatch.next({...state, revision: state.revision + 1, conversations: []});
      expect(component.selected).toBeUndefined();
      expect(component.pane).toBe('list');
      component.switchProfile('ana');
    } finally { component.ngOnDestroy(); tick(0); }
  }));

  it('conserva una edición local y envía su versión original para detectar conflictos', fakeAsync(() => {
    const {component, api, state, replace} = setup();
    try {
      component.draft!.nombre = 'Edición local';
      const remote = structuredClone(state);
      remote.revision++; remote.conversations[0].clientVersion = 2;
      remote.conversations[0].client.nombre = 'Edición remota';
      replace(remote);
      expect(component.draft!.nombre).toBe('Edición local');
      api.change.and.returnValue(throwError(() => ({status: 409, error: {mensaje: 'La ficha cambió'}})));
      component.saveClient();
      expect(api.change.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({expectedVersion: 1}));
      expect(component.error).toBe('La ficha cambió');
      expect(component.draft!.nombre).toBe('Edición local');
      component.reloadClient();
      expect(component.draft!.nombre).toBe('Edición remota');
      expect(component.dirty).toBeFalse();
    } finally { component.ngOnDestroy(); tick(0); }
  }));

  it('marca leído el hilo abierto después de simular un mensaje y no borra el borrador', fakeAsync(() => {
    const {component, api, state} = setup();
    try {
      component.composer = 'Respuesta todavía sin enviar';
      api.change.and.callFake((seller, method, path) => {
        const next = structuredClone(state); next.revision++;
        if (path === 'simulator/incoming') { next.conversations[0].unread = 1; next.selectedId = 'a'; }
        else if (path.endsWith('/read')) next.revision++;
        return of(next);
      });
      component.openSimulator(); component.incomingText = 'Otra consulta'; component.simulate();
      expect(api.change.calls.allArgs().some(args => args[2] === 'conversations/a/read')).toBeTrue();
      expect(component.selected!.unread).toBe(0);
      expect(component.composer).toBe('Respuesta todavía sin enviar');
      expect(component.busy).toBeFalse();
    } finally { component.ngOnDestroy(); tick(0); }
  }));

  it('reconecta a una instancia nueva aunque su revisión sea menor que la anterior', fakeAsync(() => {
    const {component, state, stream, replace} = setup();
    try {
      const restarted = structuredClone(state);
      restarted.instanceId = 'server-b'; restarted.revision = 1;
      restarted.conversations[0].client.nombre = 'Datos de otra instancia';
      stream.next(undefined);
      expect(component.offline).toBeTrue();
      replace(restarted);
      expect(component.offline).toBeFalse();
      expect(component.snapshot!.instanceId).toBe('server-b');
      expect(component.draft!.nombre).toBe('Datos de otra instancia');
    } finally { component.ngOnDestroy(); tick(0); }
  }));
});
