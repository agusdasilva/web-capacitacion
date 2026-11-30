import { Injectable, NgZone } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export type DemoStatus = 'nueva' | 'asignada' | 'esperando' | 'presupuesto' | 'ganada' | 'cerrada';
export type DemoRole = 'admin' | 'gerente' | 'vendedor' | 'expedicion';
export interface DemoProfile {
  id: string; nombre: string; rol: DemoRole;
  permissions: {attend: boolean; assign: boolean; reset: boolean};
}
export interface DemoClient { nombre: string; telefono: string; tipo: string; localidad: string; empresa: string; intereses: string; }
export interface DemoEvent { id: string; kind: 'incoming' | 'outgoing' | 'system' | 'note'; text: string; actorId: string | null; at: string; }
export interface DemoConversation {
  id: string; client: DemoClient; clientVersion: number; assigneeId: string | null; status: DemoStatus;
  unread: number; updatedAt: string; messages: DemoEvent[]; notes: DemoEvent[];
}
export interface DemoSnapshot {
  instanceId: string; revision: number; sellers: DemoProfile[]; conversations: DemoConversation[];
  businessPhone: string; channel: 'simulated'; selectedId?: string;
}

@Injectable({providedIn: 'root'})
export class DemoCrmService {
  private http: HttpClient;
  // El simulador no comparte tokens ni interceptores con la autenticación real.
  constructor(backend: HttpBackend, private zone: NgZone) { this.http = new HttpClient(backend); }
  state(sellerId: string): Observable<DemoSnapshot> { return this.http.get<DemoSnapshot>('/demo-api/state', this.options(sellerId)); }
  watch(sellerId: string): Observable<DemoSnapshot | undefined> {
    return new Observable(subscriber => {
      let source: EventSource;
      let retry: ReturnType<typeof setTimeout> | undefined;
      const connect = () => {
        source = new EventSource(`/demo-api/events?seller=${encodeURIComponent(sellerId)}`);
        source.onmessage = event => this.zone.run(() => subscriber.next(JSON.parse(event.data)));
        source.onerror = () => {
          this.zone.run(() => subscriber.next(undefined));
          // Un error HTTP del proxy puede cerrar EventSource en vez de iniciar su reconexión.
          if (source.readyState === EventSource.CLOSED && !subscriber.closed) retry = setTimeout(connect, 2000);
        };
      };
      connect();
      return () => { clearTimeout(retry); source.close(); };
    });
  }
  change(sellerId: string, method: 'POST' | 'PATCH', path: string, body: unknown = {}): Observable<DemoSnapshot> {
    return this.http.request<DemoSnapshot>(method, `/demo-api/${path}`, {...this.options(sellerId), body});
  }
  private options(sellerId: string) { return {headers: {'X-Demo-Seller': sellerId}}; }
}
