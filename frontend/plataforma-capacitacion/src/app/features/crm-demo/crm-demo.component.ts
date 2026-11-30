import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, finalize } from 'rxjs';
import { DemoClient, DemoConversation, DemoCrmService, DemoProfile, DemoRole, DemoSnapshot, DemoStatus } from './demo-crm.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-crm-demo',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './crm-demo.component.html',
  styleUrls: [
    './crm-demo.component.css',
    './crm-demo.chat.css',
    './crm-demo.dialog.css',
    './crm-demo.responsive.css'
  ]
})
export class CrmDemoComponent implements OnInit, OnDestroy {
  @ViewChild('messageList') messageList?: ElementRef<HTMLElement>;
  snapshot?: DemoSnapshot;
  view: 'bandeja' | 'clientes' = 'bandeja';
  pane: 'list' | 'chat' | 'client' = 'list';
  openMenu: 'notifications' | 'profile' | null = null;
  selectedId = '';
  actorId = sessionStorage.getItem('elaguila-demo-seller') || 'ana';
  search = '';
  clientSearch = '';
  filter = 'todas';
  composer = '';
  note = '';
  error = '';
  feedback = '';
  offline = false;
  busy = false;
  showSimulator = false;
  showReset = false;
  incomingTarget = 'new';
  incomingName = '';
  incomingPhone = 'DEMO-004';
  incomingText = '';
  draft?: DemoClient;
  private draftBase?: DemoClient;
  private draftVersion = 0;
  private drafts = new Map<string, {client: DemoClient; base: DemoClient; version: number; reply: string; note: string}>();
  readonly statuses: {value: DemoStatus; label: string}[] = [
    {value: 'nueva', label: 'Nueva'}, {value: 'asignada', label: 'Asignada'},
    {value: 'esperando', label: 'Esperando respuesta'}, {value: 'presupuesto', label: 'Presupuesto enviado'},
    {value: 'ganada', label: 'Ganada'}, {value: 'cerrada', label: 'Cerrada'}
  ];
  readonly types = ['Particular', 'Profesional', 'Empresa', 'Instalador'];
  readonly roles: Record<DemoRole, string> = {
    admin: 'Administrador', gerente: 'Gerente', vendedor: 'Vendedor', expedicion: 'Expedición'
  };
  private subscriptions = new Subscription();
  private stream?: Subscription;
  private pending = 0;
  constructor(private api: DemoCrmService, public auth: AuthService) {}

  ngOnInit(): void {
    if (!['ana', 'martin', 'lucia', 'admin', 'gerente', 'expedicion'].includes(this.actorId)) this.actorId = 'ana';
    this.connect();
  }

  private connect(): void {
    this.stream?.unsubscribe();
    this.stream = this.api.watch(this.actorId).subscribe(snapshot => {
      this.offline = !snapshot;
      if (snapshot) this.apply(snapshot);
    });
  }
  ngOnDestroy(): void { this.stream?.unsubscribe(); this.subscriptions.unsubscribe(); }
  get profile(): DemoProfile | undefined { return this.snapshot?.sellers.find(item => item.id === this.actorId); }
  get canAttend(): boolean { return this.profile?.permissions.attend ?? false; }
  get canAssign(): boolean { return this.profile?.permissions.assign ?? false; }
  get canReset(): boolean { return this.profile?.permissions.reset ?? false; }
  get canChangeStatus(): boolean { return this.canAssign || (this.canAttend && this.selected?.assigneeId === this.actorId); }
  get assignees(): DemoProfile[] { return this.snapshot?.sellers.filter(item => item.permissions.attend) ?? []; }
  get selected(): DemoConversation | undefined { return this.snapshot?.conversations.find(item => item.id === this.selectedId); }
  get conversations(): DemoConversation[] {
    const query = this.normalize(this.search);
    return (this.snapshot?.conversations || []).filter(item =>
      (this.filter === 'todas' || (this.filter === 'mias' ? item.assigneeId === this.actorId : !item.assigneeId)) &&
      this.normalize(`${item.client.nombre} ${item.client.telefono} ${item.client.intereses} ${item.client.empresa}`).includes(query)
    ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  get clients(): DemoConversation[] {
    const query = this.normalize(this.clientSearch.trim());
    return (this.snapshot?.conversations || [])
      .filter(({client}) => this.normalize(`${client.nombre} ${client.telefono} ${client.empresa} ${client.localidad}`).includes(query))
      .sort((a, b) => a.client.nombre.localeCompare(b.client.nombre, 'es'));
  }

  get unreadConversations(): DemoConversation[] {
    return (this.snapshot?.conversations || [])
      .filter(item => item.unread > 0)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get canReply(): boolean { return this.canAttend && !!this.selected && this.selected.assigneeId === this.actorId && this.selected.status !== 'cerrada'; }
  get replyPlaceholder(): string {
    if (this.selected?.status === 'cerrada') return 'Reabrí el chat para responder';
    if (!this.selected?.assigneeId) return 'Tomá el chat para responder';
    return this.canReply ? 'Escribí un mensaje' : 'Solo el responsable puede responder';
  }
  get dirty(): boolean { return !!this.draft && JSON.stringify(this.draft) !== JSON.stringify(this.draftBase); }
  sellerName(id: string | null): string { return this.snapshot?.sellers.find(item => item.id === id)?.nombre || 'Sin asignar'; }
  statusLabel(value: DemoStatus): string { return this.statuses.find(status => status.value === value)?.label || value; }
  initials(name: string): string { return name.split(/[\s·]+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase(); }
  trackId(index: number, item: {id: string}): string { return item.id; }
  preview(conversation: DemoConversation): string { return [...conversation.messages].reverse().find(item => item.kind !== 'system')?.text || 'Sin mensajes'; }
  private normalize(value: string): string { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  switchView(view: 'bandeja' | 'clientes'): void {
    if (view === 'clientes' && !this.canAttend) return;
    this.view = view;
    this.showPane('list');
    if (view === 'bandeja') this.scroll();
    this.closeMenu();
  }

  toggleMenu(menu: 'notifications' | 'profile'): void {
    this.openMenu = this.openMenu === menu ? null : menu;
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.openMenu = null;
  }

  showPane(pane: 'list' | 'chat' | 'client'): void {
    this.pane = pane;
    if (pane === 'chat') this.scroll();
  }

  select(id: string, pane: 'chat' | 'client' = 'chat'): void {
    if (this.busy) return;
    if (id !== this.selectedId) {
      this.rememberDraft(); this.selectedId = id; this.loadDraft();
    }
    if (pane === 'chat') this.view = 'bandeja';
    this.showPane(pane);
    this.closeMenu();
    this.error = ''; this.feedback = '';
    if (pane === 'chat' && this.canAttend && this.selected?.unread) {
      this.mutate(this.api.change(this.actorId, 'POST', `conversations/${id}/read`));
    }
  }
  switchProfile(id: string): void {
    const next = this.snapshot?.sellers.find(item => item.id === id);
    if (this.busy || !next || id === this.actorId) return;
    this.rememberDraft();
    if (this.canAttend !== next.permissions.attend) {
      this.snapshot = undefined;
      this.selectedId = '';
      this.filter = 'todas';
      this.view = 'bandeja';
      this.pane = 'list';
    }
    this.actorId = id;
    this.loadDraft();
    sessionStorage.setItem('elaguila-demo-seller', this.actorId);
    this.closeMenu();
    this.feedback = '';
    this.error = '';
    this.connect();
  }
  take(): void {
    if (this.canAttend && this.selected) this.mutate(this.api.change(this.actorId, 'POST', `conversations/${this.selected.id}/claim`), () => this.scroll());
  }
  assign(assigneeId: string): void { if (this.canAssign) this.update({assigneeId: assigneeId || null}); }
  changeStatus(status: DemoStatus): void { if (this.canChangeStatus) this.update({status}); }
  private update(body: object): void {
    if (this.selected) this.mutate(this.api.change(this.actorId, 'PATCH', `conversations/${this.selected.id}`, body), () => this.scroll());
  }
  send(): void {
    if (!this.selected || !this.composer.trim() || !this.canReply || this.busy) return;
    this.mutate(this.api.change(this.actorId, 'POST', `conversations/${this.selected.id}/messages`, {text: this.composer}), () => {
      this.composer = ''; this.scroll();
    });
  }
  addNote(): void {
    if (!this.selected || !this.note.trim() || this.busy) return;
    this.mutate(this.api.change(this.actorId, 'POST', `conversations/${this.selected.id}/notes`, {text: this.note}), () => {
      this.note = ''; this.feedback = 'Nota interna guardada para el equipo.';
    });
  }
  saveClient(): void {
    if (!this.canAttend || !this.selected || !this.draft?.nombre.trim() || !this.dirty || this.busy) return;
    this.mutate(this.api.change(this.actorId, 'PATCH', `conversations/${this.selected.id}/client`, {...this.draft, expectedVersion: this.draftVersion}), () => {
      this.freshClient();
      this.feedback = 'Ficha de prueba actualizada.';
    });
  }
  reloadClient(): void {
    if (this.busy) return;
    this.mutate(this.api.state(this.actorId), () => { this.freshClient(); this.feedback = 'Se cargó la ficha actual. Los cambios locales de la ficha se descartaron.'; });
  }
  openSimulator(): void {
    if (!this.canAttend) return;
    this.closeMenu();
    this.showSimulator = true;
    this.incomingTarget = this.selectedId || 'new';
    this.incomingText = '';
    let suffix = 4;
    while (this.snapshot?.conversations.some(item => item.client.telefono === `DEMO-${String(suffix).padStart(3, '0')}`)) suffix++;
    this.incomingPhone = `DEMO-${String(suffix).padStart(3, '0')}`;
  }
  simulate(): void {
    if (!this.canAttend || !this.incomingText.trim() || this.busy) return;
    const body = this.incomingTarget === 'new' ? {nombre: this.incomingName, telefono: this.incomingPhone, text: this.incomingText} : {conversationId: this.incomingTarget, text: this.incomingText};
    this.mutate(this.api.change(this.actorId, 'POST', 'simulator/incoming', body), snapshot => {
      this.showSimulator = false;
      if (snapshot.selectedId) this.select(snapshot.selectedId);
      this.feedback = 'Llegó un mensaje de prueba a la bandeja compartida.';
    });
  }
  reset(): void {
    if (!this.canReset) return;
    this.mutate(this.api.change(this.actorId, 'POST', 'simulator/reset'), () => {
      this.showReset = false; this.feedback = 'Se restauraron las tres conversaciones de ejemplo.';
    });
  }
  private mutate(request: Observable<DemoSnapshot>, success?: (snapshot: DemoSnapshot) => void): void {
    if (this.busy) return;
    this.pending++; this.busy = true; this.error = ''; this.feedback = '';
    this.subscriptions.add(request.pipe(finalize(() => { this.pending--; this.busy = this.pending > 0; })).subscribe({
      next: snapshot => { this.apply(snapshot); this.busy = false; success?.(snapshot); },
      error: error => {
        this.error = error.error?.mensaje || 'No se pudo guardar. Comprobá que el simulador local esté iniciado.';
      }
    }));
  }
  private apply(snapshot: DemoSnapshot): void {
    if (this.snapshot?.instanceId === snapshot.instanceId && snapshot.revision <= this.snapshot.revision) return;
    if (this.snapshot && this.snapshot.instanceId !== snapshot.instanceId) {
      this.snapshot = undefined; this.selectedId = ''; this.drafts.clear(); this.draft = undefined; this.draftBase = undefined;
      this.feedback = 'El simulador se reinició. Se cargaron los nuevos datos de prueba.';
    }
    const oldCount = this.selected?.messages.length || 0;
    const element = this.messageList?.nativeElement;
    const atBottom = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 100;
    this.snapshot = snapshot;
    if (!this.selected) {
      const initial = this.conversations[0];
      this.selectedId = initial?.id || '';
      if (!initial) this.pane = 'list';
      this.loadDraft();
      this.scroll();
    } else {
      if (!this.dirty && this.draftVersion !== this.selected.clientVersion) this.freshClient();
      if (atBottom && this.selected.messages.length !== oldCount) this.scroll();
    }
  }
  private freshClient(): void {
    const current = this.selected;
    this.draft = current ? {...current.client} : undefined;
    this.draftBase = current ? {...current.client} : undefined;
    this.draftVersion = current?.clientVersion || 0;
  }
  private rememberDraft(): void {
    if (this.draft && this.draftBase) this.drafts.set(`${this.actorId}:${this.selectedId}`, {client: {...this.draft}, base: {...this.draftBase}, version: this.draftVersion, reply: this.composer, note: this.note});
  }
  private loadDraft(): void {
    const saved = this.drafts.get(`${this.actorId}:${this.selectedId}`);
    if (saved) {
      this.draft = {...saved.client}; this.draftBase = {...saved.base}; this.draftVersion = saved.version;
      this.composer = saved.reply; this.note = saved.note;
      if (!this.dirty && this.draftVersion !== this.selected?.clientVersion) this.freshClient();
    } else { this.freshClient(); this.composer = ''; this.note = ''; }
  }
  private scroll(): void {
    setTimeout(() => { const element = this.messageList?.nativeElement; if (element) element.scrollTop = element.scrollHeight; });
  }
}
