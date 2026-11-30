import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { UsuarioService } from './usuario.service';
import { environment } from '../../../environments/environment';

describe('UsuarioService: contrato de perfil con la API', () => {
  let service: UsuarioService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    service = TestBed.inject(UsuarioService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lee el perfil por la ruta expuesta en Express', () => {
    service.getMiPerfil().subscribe();
    const request = http.expectOne(`${environment.apiUrl}/perfil`);
    expect(request.request.method).toBe('GET');
    request.flush({id: 2, nombre: 'Vendedor', email: 'vendedor@test.invalid', rol: 'vendedor'});
  });

  it('actualiza el perfil por la ruta expuesta en Express', () => {
    service.updateMiPerfil({nombre: 'Nuevo nombre'}).subscribe();
    const request = http.expectOne(`${environment.apiUrl}/mi-perfil`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({nombre: 'Nuevo nombre'});
    request.flush({mensaje: 'Perfil actualizado correctamente'});
  });
});
