import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NgSelectComponent } from '@ng-select/ng-select';
import { firstValueFrom } from 'rxjs';
import { OrdenService } from '../../../servicios/orden.service';
import { MantenimientoService } from '../../../servicios/mantenimiento.service';
import { VehiculoService } from '../../../servicios/vehiculo.service';
import { sucursales } from '../../../datos/sucursales';
import { SpinnerService } from '../../../sistema/spinner/spinner.service';

@Component({
  selector: 'app-reporte9',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, MatButtonModule, MatIconModule, NgSelectComponent],
  templateUrl: './reporte9.component.html',
  styleUrl: './reporte9.component.scss'
})
export class Reporte9Component implements OnInit {
  private fb = inject(FormBuilder);
  private ordenes = inject(OrdenService);
  private mantenimientos = inject(MantenimientoService);
  private vehiculos = inject(VehiculoService);
  private spinner = inject(SpinnerService);
  private snackbar = inject(MatSnackBar);
  private title = inject(Title);
  private destroyRef = inject(DestroyRef);
  private consulta = 0;
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private hoy = new Date();
  private fechaLocal(fecha: Date): string {
    return [fecha.getFullYear(), String(fecha.getMonth() + 1).padStart(2, '0'), String(fecha.getDate()).padStart(2, '0')].join('-');
  }
  private inicioMes = this.fechaLocal(new Date(this.hoy.getFullYear(), this.hoy.getMonth(), 1));
  private finMes = this.fechaLocal(new Date(this.hoy.getFullYear(), this.hoy.getMonth() + 1, 0));

  buscadorFormGroup = this.fb.nonNullable.group({
    mantenimientoId: ['TODOS', Validators.required],
    vehiculoId: ['TODOS'], fechaInicio: [this.inicioMes], fechaFinal: [this.finMes], sucursal: ['TODOS']
  });
  listaSucursales = sucursales;
  listaMantenimientos: any[] = [{ id: 'TODOS', dato: 'TODOS' }];
  listaVehiculos: any[] = [{ id: 'TODOS', dato: 'TODOS' }];
  lista: any[] = [];
  cargando = false;
  error = '';
  consultado = false;

  async ngOnInit(): Promise<void> {
    this.title.setTitle('Reporte 9 - Órdenes por mantenimiento');
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const filtros = {
        mantenimientoId: params.get('mantenimientoId') || 'TODOS',
        vehiculoId: params.get('vehiculoId') || 'TODOS',
        fechaInicio: params.get('fechaInicio') ?? this.inicioMes,
        fechaFinal: params.get('fechaFinal') ?? this.finMes,
        sucursal: params.get('sucursal') || 'TODOS'
      };
      const cambio = JSON.stringify(filtros) !== JSON.stringify(this.buscadorFormGroup.getRawValue());
      if (cambio) this.buscadorFormGroup.patchValue(filtros, { emitEvent: false });
      if (cambio || this.consulta === 0) void this.obtenerReporte();
    });
    this.buscadorFormGroup.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => { void this.obtenerReporte(); });
    this.spinner.show();
    try {
      const [mantenimientos, vehiculos] = await Promise.all([
        this.mantenimientos.obtenerTodos(), firstValueFrom(this.vehiculos.obtenerTodosTR())
      ]);
      this.listaMantenimientos = [{ id: 'TODOS', dato: 'TODOS' }, ...mantenimientos.map(m => ({ ...m, dato: m.id + ' - ' + m.descripcion + ' (' + m.tipo + ')' }))];
      this.listaVehiculos = [{ id: 'TODOS', dato: 'TODOS' },
        ...vehiculos.map((v: any) => ({ ...v, dato: (v.interno ?? '') + ' - ' + v.placa }))];
    } catch {
      this.error = 'No se pudieron cargar los filtros. Recarga la página para intentar nuevamente.';
      this.snackbar.open(this.error, 'OK', { duration: 6000 });
    } finally {
      this.spinner.hide();
    }
  }

  async obtenerReporte(): Promise<void> {
    const consulta = ++this.consulta;
    const filtros = this.buscadorFormGroup.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: filtros, queryParamsHandling: 'merge', replaceUrl: true
    });
    this.lista = [];
    this.error = '';
    this.consultado = false;
    this.cargando = false;
    if (!filtros.mantenimientoId) return;
    if (filtros.fechaInicio && filtros.fechaFinal && filtros.fechaInicio > filtros.fechaFinal) {
      this.error = 'La fecha inicial no puede ser posterior a la fecha final.';
      return;
    }
    this.cargando = true;
    try {
      const lista = await this.ordenes.obtenerReportePorMantenimiento(filtros);
      if (consulta !== this.consulta || this.destroyRef.destroyed) return;
      this.lista = lista;
      this.consultado = true;
    } catch {
      if (consulta !== this.consulta || this.destroyRef.destroyed) return;
      this.error = 'No se pudieron consultar las órdenes. Vuelve a intentar con Actualizar.';
    } finally {
      if (consulta === this.consulta) this.cargando = false;
    }
  }

  private datosExportacion(): (string | number)[][] {
    return this.lista.map(item => [
      item.numero ?? '', item.codigo ?? '', item.sucursal ?? '', item.taller ?? '',
      item.vehiculoInterno ?? '', item.vehiculoPlaca ?? '', item.mantenimientoDescripcion ?? '',
      item.mantenimientoTipo ?? '', item.fechaEntrada ?? '', item.fechaSalida ?? '',
      item.kilometrajeActual ?? '', item.kilometrajeProximo ?? '',
      item.finalizado ? 'Finalizada' : 'Pendiente', item.activo === false ? 'No' : 'Sí'
    ]);
  }

  private columnasExportacion = ['N.º', 'Código', 'Sucursal', 'Taller', 'Interno', 'Placa',
    'Mantenimiento', 'Tipo', 'Entrada', 'Salida', 'Km actual', 'Km próximo', 'Estado', 'Activa'];

  private resumenFiltros(): string {
    const f = this.buscadorFormGroup.getRawValue();
    const mantenimiento = this.listaMantenimientos.find(m => m.id === f.mantenimientoId)?.dato || f.mantenimientoId;
    const vehiculo = this.listaVehiculos.find(v => v.id === f.vehiculoId)?.dato || f.vehiculoId;
    return 'Sucursal: ' + f.sucursal + ' | Mantenimiento: ' + mantenimiento + ' | Vehículo: ' + vehiculo
      + ' | Entrada: ' + (f.fechaInicio || 'Sin límite') + ' a ' + (f.fechaFinal || 'Sin límite');
  }

  async descargarExcel(): Promise<void> {
    if (!this.consultado || this.cargando || !this.lista.length) return;
    const filas = this.datosExportacion();
    const resumen = this.resumenFiltros();
    try {
      const XLSX = await import('xlsx');
      const hoja = XLSX.utils.aoa_to_sheet([this.columnasExportacion, ...filas]);
      hoja['!cols'] = [10, 12, 20, 22, 12, 16, 65, 20, 14, 14, 16, 16, 16, 10].map(wch => ({ wch }));
      hoja['!autofilter'] = { ref: hoja['!ref']! };
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hoja, 'Órdenes');
      XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([
        ['Órdenes por mantenimiento'], [resumen], ['Total de órdenes', filas.length]
      ]), 'Filtros');
      XLSX.writeFile(libro, 'ordenes-mantenimiento-' + this.fechaLocal(new Date()) + '.xlsx');
    } catch {
      this.snackbar.open('No se pudo generar el Excel. Intenta nuevamente.', 'OK', { duration: 5000 });
    }
  }

  imprimir(): void {
    if (!this.consultado || this.cargando || !this.lista.length) return;
    const ventana = window.open('', '_blank', 'width=1200,height=800');
    if (!ventana) {
      this.snackbar.open('Permite las ventanas emergentes para imprimir el reporte.', 'OK', { duration: 6000 });
      return;
    }
    const documento = ventana.document;
    documento.title = 'Órdenes por mantenimiento';
    const estilo = documento.createElement('style');
    estilo.textContent = '@page { size: A4 landscape; margin: 10mm; } body { font: 10px Arial,sans-serif; color: #172b23; } h1 { font-size: 20px; } table { width: 100%; border-collapse: collapse; } th,td { border: 1px solid #ccd5d0; padding: 6px; text-align: left; overflow-wrap: anywhere; } th { background: #edf5ef; } thead { display: table-header-group; } tr { break-inside: avoid; }';
    documento.head.appendChild(estilo);
    const titulo = documento.createElement('h1');
    titulo.textContent = 'Órdenes por mantenimiento';
    const resumen = documento.createElement('p');
    resumen.textContent = this.resumenFiltros();
    const total = documento.createElement('p');
    total.textContent = 'Total: ' + this.lista.length + ' órdenes';
    const tabla = documento.createElement('table');
    const cabecera = tabla.createTHead().insertRow();
    this.columnasExportacion.forEach(texto => {
      const celda = documento.createElement('th');
      celda.textContent = texto;
      cabecera.appendChild(celda);
    });
    const cuerpo = tabla.createTBody();
    this.datosExportacion().forEach(fila => {
      const tr = cuerpo.insertRow();
      fila.forEach(valor => { tr.insertCell().textContent = String(valor); });
    });
    documento.body.append(titulo, resumen, total, tabla);
    ventana.focus();
    ventana.setTimeout(() => ventana.print(), 150);
  }
}
