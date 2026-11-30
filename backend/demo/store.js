const { randomUUID } = require('node:crypto');

const STATUSES = ['nueva', 'asignada', 'esperando', 'presupuesto', 'ganada', 'cerrada'];
const TYPES = ['Particular', 'Profesional', 'Empresa', 'Instalador'];
const ROLE_PERMISSIONS = {
  admin: {attend: true, assign: true, reset: true},
  gerente: {attend: true, assign: true, reset: false},
  vendedor: {attend: true, assign: false, reset: false},
  expedicion: {attend: false, assign: false, reset: false}
};
const PROFILES = [
  {id: 'ana', nombre: 'Ana', rol: 'vendedor'},
  {id: 'martin', nombre: 'Martín', rol: 'vendedor'},
  {id: 'lucia', nombre: 'Lucía', rol: 'vendedor'},
  {id: 'admin', nombre: 'Sofía', rol: 'admin'},
  {id: 'gerente', nombre: 'Gabriel', rol: 'gerente'},
  {id: 'expedicion', nombre: 'Valeria', rol: 'expedicion'}
].map(profile => ({...profile, permissions: ROLE_PERMISSIONS[profile.rol]}));

class DemoError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function text(value, label, max = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new DemoError(400, `${label}: completá entre 1 y ${max} caracteres.`);
  }
  return value.trim();
}

function demoProfile(id) {
  const found = PROFILES.find(item => item.id === id);
  if (!found) throw new DemoError(401, 'Elegí un perfil de prueba válido.');
  return found;
}

function requirePermission(id, permission) {
  const profile = demoProfile(id);
  if (!profile.permissions[permission]) throw new DemoError(403, 'Tu rol no tiene permiso para esta acción.');
  return profile;
}

function canSeeConversation(profile, conversation) {
  return profile.permissions.attend || conversation.status === 'ganada';
}

// Reglas de la demo, usadas tanto en memoria como dentro de una transacción.
function createDemoStore(initialState) {
  const instanceId = initialState?.instanceId ?? randomUUID();
  let revision = initialState?.revision ?? 0;
  let conversations = structuredClone(initialState?.conversations ?? []);
  const now = () => new Date().toISOString();
  const event = (kind, body, actorId = null, at = now()) => ({id: randomUUID(), kind, text: body, actorId, at});
  const touch = conversation => { conversation.updatedAt = now(); revision++; };
  const find = id => {
    const found = conversations.find(item => item.id === id);
    if (!found) throw new DemoError(404, 'No se encontró la conversación de prueba.');
    return found;
  };
  function reset() {
    const base = Date.now();
    const seed = (name, phone, type, interest, message, minutes, assigneeId = null, status = 'nueva') => {
      const at = new Date(base - minutes * 60000).toISOString();
      return {
        id: randomUUID(), clientVersion: 1,
        client: {nombre: name, telefono: phone, tipo: type, localidad: 'Mar del Plata', empresa: '', intereses: interest},
        assigneeId, status, unread: assigneeId ? 0 : 1, updatedAt: at,
        messages: [event('incoming', message, null, at)], notes: []
      };
    };
    conversations = [
      seed('Carolina · cliente de prueba', 'DEMO-001', 'Particular', 'Grifería para baño', '¡Hola! Estoy renovando el baño. ¿Me pueden orientar con una grifería para lavatorio?', 3),
      seed('Obras del Sur · empresa de prueba', 'DEMO-002', 'Empresa', 'Sanitarios para una obra', 'Buen día, necesito presupuesto por 6 juegos de sanitarios para una obra.', 18, 'martin', 'presupuesto'),
      seed('Diego · instalador de prueba', 'DEMO-003', 'Instalador', 'Repuestos y conexiones', 'Buenas, ¿tienen repuestos para una mochila de inodoro? Les puedo pasar las medidas.', 42)
    ];
    conversations[1].messages.push(event('outgoing', 'Hola, soy Martín. Te preparo el presupuesto. ¿Tenés una línea o marca en mente?', 'martin', new Date(base - 12 * 60000).toISOString()));
    conversations[1].notes.push(event('note', 'Consultar disponibilidad antes de confirmar la entrega. Nota ficticia para probar el seguimiento.', 'martin'));
    revision++;
  }
  if (!initialState) reset();

  return {
    snapshot() { return structuredClone({instanceId, revision, sellers: PROFILES, conversations, businessPhone: 'DEMO-000', channel: 'simulated'}); },
    mutate(operation) {
      const previousRevision = revision;
      const result = operation(this);
      return {snapshot: this.snapshot(), result, changed: revision !== previousRevision};
    },
    claim(id, actorId) {
      const actor = requirePermission(actorId, 'attend');
      const conversation = find(id);
      // Sin await entre lectura y escritura: dos solicitudes no pueden tomar el mismo caso.
      if (conversation.assigneeId && conversation.assigneeId !== actorId) {
        throw new DemoError(409, `La conversación ya está asignada a ${demoProfile(conversation.assigneeId).nombre}.`);
      }
      if (conversation.assigneeId === actorId) return;
      conversation.assigneeId = actorId;
      if (conversation.status === 'nueva') conversation.status = 'asignada';
      conversation.messages.push(event('system', `${actor.nombre} tomó la conversación.`, actorId));
      touch(conversation);
    },
    update(id, actorId, input) {
      const actor = requirePermission(actorId, 'attend');
      const conversation = find(id);
      if (input.status !== undefined && !STATUSES.includes(input.status)) throw new DemoError(400, 'Estado inválido.');
      if (input.status === undefined && input.assigneeId === undefined) throw new DemoError(400, 'Indicá un cambio.');
      let assignee = null;
      if (input.assigneeId !== undefined) {
        requirePermission(actorId, 'assign');
        if (input.assigneeId !== null) {
          assignee = demoProfile(input.assigneeId);
          if (!assignee.permissions.attend) throw new DemoError(400, 'Elegí un responsable de atención comercial.');
        }
      }
      if (input.status !== undefined && !actor.permissions.assign && conversation.assigneeId !== actorId) {
        throw new DemoError(403, 'Solo el responsable o un supervisor puede cambiar el estado.');
      }
      if (input.assigneeId !== undefined && conversation.assigneeId !== input.assigneeId) {
        conversation.assigneeId = input.assigneeId;
        const name = assignee?.nombre || 'Sin asignar';
        conversation.messages.push(event('system', `${actor.nombre} cambió el responsable: ${name}.`, actorId));
        if (!input.assigneeId && conversation.status === 'asignada') conversation.status = 'nueva';
        if (input.assigneeId && conversation.status === 'nueva') conversation.status = 'asignada';
      }
      if (input.status !== undefined && conversation.status !== input.status) {
        conversation.status = input.status;
        conversation.messages.push(event('system', `${actor.nombre} cambió el estado a ${input.status}.`, actorId));
      }
      touch(conversation);
    },
    send(id, actorId, body) {
      requirePermission(actorId, 'attend');
      const conversation = find(id);
      const message = text(body.text, 'Mensaje');
      if (conversation.assigneeId !== actorId) throw new DemoError(409, 'Solo el responsable puede responder. Tomá o reasigná la conversación.');
      if (conversation.status === 'cerrada') throw new DemoError(409, 'Reabrí la conversación antes de responder.');
      conversation.messages.push(event('outgoing', message, actorId));
      conversation.status = 'esperando';
      conversation.unread = 0;
      touch(conversation);
    },
    note(id, actorId, body) {
      const actor = demoProfile(actorId);
      const conversation = find(id);
      if (!canSeeConversation(actor, conversation)) throw new DemoError(404, 'No se encontró la conversación de prueba.');
      conversation.notes.push(event('note', text(body.text, 'Nota'), actorId));
      touch(conversation);
    },
    client(id, actorId, input) {
      requirePermission(actorId, 'attend');
      const conversation = find(id);
      if (input.expectedVersion !== conversation.clientVersion) throw new DemoError(409, 'Otro vendedor modificó la ficha. Descartá los cambios y recargá la ficha actual antes de volver a editar.');
      // Se valida todo antes de modificar para evitar actualizaciones parciales.
      const next = {...conversation.client};
      if (input.nombre !== undefined) next.nombre = text(input.nombre, 'Nombre', 120);
      for (const field of ['empresa', 'localidad', 'intereses']) {
        if (input[field] !== undefined) {
          if (typeof input[field] !== 'string' || input[field].length > 400) throw new DemoError(400, `Campo ${field} inválido.`);
          next[field] = input[field].trim();
        }
      }
      if (input.tipo !== undefined) {
        if (!TYPES.includes(input.tipo)) throw new DemoError(400, 'Tipo de cliente inválido.');
        next.tipo = input.tipo;
      }
      conversation.client = next;
      conversation.clientVersion++;
      touch(conversation);
    },
    read(id, actorId) {
      requirePermission(actorId, 'attend');
      const conversation = find(id);
      if (conversation.unread) { conversation.unread = 0; revision++; }
    },
    incoming(actorId, input) {
      requirePermission(actorId, 'attend');
      const message = text(input.text, 'Mensaje del cliente');
      let conversation;
      if (input.conversationId) conversation = find(input.conversationId);
      else {
        const phone = text(input.telefono, 'Identificador ficticio', 20);
        if (!/^DEMO-\d{3,8}$/.test(phone)) throw new DemoError(400, 'Usá un identificador ficticio como DEMO-004.');
        conversation = conversations.find(item => item.client.telefono === phone);
        if (!conversation) {
          conversation = {
            id: randomUUID(), clientVersion: 1, client: {nombre: text(input.nombre, 'Nombre', 120), telefono: phone, tipo: 'Particular', localidad: '', empresa: '', intereses: ''},
            assigneeId: null, status: 'nueva', unread: 0, updatedAt: now(), messages: [], notes: []
          };
          conversations.push(conversation);
        }
      }
      conversation.messages.push(event('incoming', message));
      conversation.unread++;
      if (conversation.status === 'cerrada' || conversation.status === 'esperando') conversation.status = conversation.assigneeId ? 'asignada' : 'nueva';
      touch(conversation);
      return conversation.id;
    },
    reset(actorId) { requirePermission(actorId, 'reset'); reset(); }
  };
}

module.exports = {createDemoStore, demoProfile, canSeeConversation, DemoError};
