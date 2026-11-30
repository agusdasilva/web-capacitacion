import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { of } from 'rxjs';
import { GuiasService } from '../../services/guias.service';

import { HistorialGuiasComponent } from './historial-guias.component';

describe('HistorialGuiasComponent', () => {
  let component: HistorialGuiasComponent;
  let fixture: ComponentFixture<HistorialGuiasComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HistorialGuiasComponent],
      imports: [CommonModule],
      providers: [{provide: GuiasService, useValue: {historial: () => of([])}}]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HistorialGuiasComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
