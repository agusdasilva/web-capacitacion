import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { of } from 'rxjs';
import { GuiasService } from '../../services/guias.service';

import { ListadoGuiasComponent } from './listado-guias.component';

describe('ListadoGuiasComponent', () => {
  let component: ListadoGuiasComponent;
  let fixture: ComponentFixture<ListadoGuiasComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ListadoGuiasComponent],
      imports: [CommonModule],
      providers: [{provide: GuiasService, useValue: {listar: () => of([])}}]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ListadoGuiasComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
