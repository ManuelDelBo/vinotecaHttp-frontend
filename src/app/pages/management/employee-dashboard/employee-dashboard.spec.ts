import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CHART_ENGINE } from '../../../shared/chart/chart-engine';
import { EmployeeDashboard } from './employee-dashboard';

const quality = (approximateSales = 0, sales = 3) => ({
  sales, approximateSales, containsApproximateDates: approximateSales > 0, note: null
});
const period = {
  type: 'CURRENT_MONTH', from: '2026-12-01', to: '2026-12-03', days: 3,
  comparisonFrom: '2026-11-01', comparisonTo: '2026-11-03'
};
const totals = (sales: number, units: number, buyers: number, total: number) => ({
  sales, units, buyers, orders: { total, paid: sales, pendingPayment: 0, cancelled: total - sales }
});

/** Respuestas con datos, una por endpoint. Cada prueba cambia solo lo que necesita. */
function responses(): Record<string, unknown> {
  return {
    summary: {
      period,
      current: totals(3, 7, 1, 4),
      previous: totals(2, 14, 0, 2),
      changePercent: { sales: 50, units: -50, buyers: null, orders: 100 },
      dateQuality: quality(3),
      comparisonDateQuality: quality(0, 2)
    },
    'sales-history': {
      period,
      granularity: 'DAY',
      points: [
        { from: '2026-12-01', to: '2026-12-01', sales: 0, units: 0, approximateSales: 0 },
        { from: '2026-12-02', to: '2026-12-02', sales: 3, units: 7, approximateSales: 3 }
      ],
      dateQuality: quality(3)
    },
    top: { totalUnits: 7, unclassifiedUnits: 0, rows: [{ id: 'p1', name: 'Malbec Alta', units: 7, sales: 3 }], dateQuality: quality() },
    promotions: {
      totalUnits: 7, promotionUnits: 4, unknownPromotionUnits: 3,
      rows: [{ name: '2x1 Chardonnay', campaignName: null, sales: 2, units: 4 }], dateQuality: quality()
    },
    customers: {
      buyers: 8, repeatBuyers: 4,
      // El email no existe en la respuesta real; se agrega para comprobar que la pantalla no lo mostraría.
      rows: [{ customerId: 'c1', name: 'Ana', lastName: 'López', purchases: 5, email: 'ana@example.com' }],
      dateQuality: quality()
    },
    'low-stock': {
      lowStockThreshold: 10, count: 1,
      content: [{ variantId: 'v1', productName: 'Torrontés', attribute: '750ml', stock: 10 }],
      page: { size: 8, number: 0, totalElements: 1, totalPages: 1 }
    },
    'idle-stock': {
      idleDays: 90, count: 2,
      content: [
        { variantId: 'v2', productName: 'Bonarda', attribute: '1l', stock: 30, lastSaleDate: null, lastSaleDateApproximate: false, ageKnown: false },
        { variantId: 'v3', productName: 'Syrah', attribute: '1l', stock: 12, lastSaleDate: '2026-06-12', lastSaleDateApproximate: true, ageKnown: true }
      ],
      page: { size: 100, number: 0, totalElements: 2, totalPages: 1 }
    },
    'stock-history': {
      period,
      coverage: { requestedDays: 3, capturedDays: 1, missingDays: 2, complete: false, message: 'Hay capturas para 1 de 3 días.' },
      points: [{ date: '2026-12-02', activeUnits: 7839, timing: 'LATE' }]
    }
  };
}

describe('EmployeeDashboard', () => {
  let fixture: ComponentFixture<EmployeeDashboard>;
  let http: HttpTestingController;
  let options: any[];
  let seen: TestRequest[];

  const endpoint = (request: TestRequest) => request.request.url.split('/').pop()!;
  const tick = async () => {
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };

  /** Responde todo lo pendiente (y lo que eso dispare). `failing` son los endpoints que contestan 500. */
  const answer = async (data = responses(), failing: string[] = []) => {
    await tick();
    let pending = http.match(() => true);

    while (pending.length) {
      for (const request of pending) {
        seen.push(request);
        if (request.cancelled) {
          continue;
        }
        if (failing.includes(endpoint(request))) {
          request.flush('boom', { status: 500, statusText: 'Server Error' });
        } else {
          request.flush(data[endpoint(request)] as object);
        }
      }
      await tick();
      pending = http.match(() => true);
    }
  };

  const text = () => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
  const button = (label: string) =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
      .find(item => item.textContent!.trim() === label)!;

  beforeEach(async () => {
    options = [];
    seen = [];
    await TestBed.configureTestingModule({
      imports: [EmployeeDashboard],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CHART_ENGINE, useValue: () => ({ setOption: (o: object) => options.push(o), resize() {}, dispose() {} }) }
      ]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EmployeeDashboard);
  });

  it('loads every block for the current month and only calls operational endpoints', async () => {
    await answer();

    expect(seen.every(r => r.request.method === 'GET' && r.request.url.includes('/api/stats/operations/'))).toBe(true);
    expect(seen.some(r => r.request.url.includes('finance'))).toBe(false);
    for (const request of seen.filter(r => !['low-stock', 'idle-stock'].includes(endpoint(r)))) {
      expect(request.request.params.get('period')).toBe('CURRENT_MONTH');
    }
    expect(seen.filter(r => endpoint(r) === 'top').map(r => r.request.params.get('by')).sort())
      .toEqual(['BRAND', 'CATEGORY', 'PRODUCT']);
    expect(text()).toContain('Del 01/12/2026 al 03/12/2026');
    expect(text()).toMatch(/Unidades vendidas ?7/);
    expect(text()).toMatch(/Pagados ?3/);
    expect(text()).toMatch(/Pendientes de pago ?0/);
    expect(text()).toMatch(/Cancelados ?1/);
    expect(text()).toContain('Malbec Alta');
    expect(text()).toContain('2x1 Chardonnay');
  });

  it('shows the comparison, and says so when there is nothing to compare with', async () => {
    await answer();
    const cards = Array.from(fixture.nativeElement.querySelectorAll('.kpi'), (c: any) => c.textContent.replace(/\s+/g, ' '));

    expect(cards[0]).toContain('▲ 50 % (antes 2)');
    expect(cards[1]).toContain('▼ 50 % (antes 14)');
    expect(cards[2]).toContain('Sin datos del período anterior para comparar');
    expect(cards[2]).not.toContain('%');
  });

  it('warns that sale dates are approximate', async () => {
    await answer();

    expect(text()).toContain('Fechas aproximadas en 3 de 3 ventas: no son aprobaciones verificadas');
  });

  it('reloads everything that depends on the period when it changes', async () => {
    await answer();
    seen = [];
    button('Año actual').click();
    await answer();

    expect(seen.map(endpoint).sort())
      .toEqual(['customers', 'promotions', 'sales-history', 'stock-history', 'summary', 'top', 'top', 'top']);
    expect(seen.every(r => r.request.params.get('period') === 'CURRENT_YEAR')).toBe(true);
    expect(button('Año actual').getAttribute('aria-pressed')).toBe('true');
  });

  it('offers the seven periods and applies a custom range only when it is valid', async () => {
    await answer();
    for (const label of ['Últimos 7 días', 'Últimos 30 días', 'Últimos 90 días', 'Mes actual', 'Año actual', 'Año anterior']) {
      expect(button(label)).toBeTruthy();
    }
    seen = [];
    button('Personalizado').click();
    await answer();
    expect(seen).toHaveLength(0);

    const filter = fixture.debugElement.query(node => node.name === 'app-period-filter').componentInstance;
    button('Aplicar').click();
    await answer();
    expect(text()).toContain('Elegí las dos fechas');
    for (const [from, to, message] of [
      ['2026-02-02', '2026-02-01', 'no puede ser posterior'],
      ['2026-01-01', '2099-01-01', 'fechas futuras'],
      ['2020-01-01', '2022-01-01', 'superar los 2 años']
    ]) {
      filter.from.setValue(from);
      filter.to.setValue(to);
      button('Aplicar').click();
      await answer();
      expect(text()).toContain(message);
    }
    expect(seen).toHaveLength(0);

    filter.from.setValue('2026-06-01');
    filter.to.setValue('2026-06-30');
    button('Aplicar').click();
    await answer();

    const summary = seen.find(r => endpoint(r) === 'summary')!.request.params;
    expect([summary.get('period'), summary.get('from'), summary.get('to')]).toEqual(['CUSTOM', '2026-06-01', '2026-06-30']);
  });

  it('shows an explanation, not invented values, when there is no history', async () => {
    const data = responses();
    data['top'] = { totalUnits: 77, unclassifiedUnits: 77, rows: [], dateQuality: quality() };
    await answer(data);

    expect(text()).toContain('se registraron sin guardar la categoría');
    expect(text()).toContain('se registraron sin guardar la marca');
    expect(text()).toContain('No se completa con la información actual');
  });

  it('shows empty states when nothing happened', async () => {
    const data = responses();
    data['sales-history'] = { period, granularity: 'DAY', points: [{ from: '2026-12-01', to: '2026-12-01', sales: 0, units: 0 }], dateQuality: quality(0, 0) };
    data['top'] = { totalUnits: 0, unclassifiedUnits: 0, rows: [], dateQuality: quality(0, 0) };
    data['promotions'] = { totalUnits: 0, promotionUnits: 0, unknownPromotionUnits: 0, rows: [], dateQuality: quality(0, 0) };
    data['customers'] = { buyers: 0, repeatBuyers: 0, rows: [], dateQuality: quality(0, 0) };
    data['low-stock'] = { lowStockThreshold: 10, count: 0, content: [], page: { totalPages: 0 } };
    data['idle-stock'] = { idleDays: 90, count: 0, content: [], page: { totalPages: 0 } };
    data['stock-history'] = {
      period, coverage: { requestedDays: 3, capturedDays: 0, complete: false, message: 'Todavía no hay capturas de inventario.' }, points: []
    };
    await answer(data);

    for (const message of [
      'No hubo ventas aprobadas', 'No se registraron promociones', 'No hubo compras aprobadas',
      'No hay variantes con stock bajo', 'No hay stock inmovilizado', 'No hay capturas de inventario para mostrar',
      'Todavía no hay capturas'
    ]) {
      expect(text()).toContain(message);
    }
    expect(fixture.nativeElement.querySelectorAll('app-chart')).toHaveLength(0);
  });

  it('keeps the other blocks when one fails, and can retry', async () => {
    await answer(responses(), ['summary', 'idle-stock']);

    expect(fixture.nativeElement.querySelectorAll('[role="alert"]')).toHaveLength(2);
    expect(text()).toContain('Malbec Alta');
    expect(fixture.nativeElement.querySelector('.kpi')).toBeNull();

    seen = [];
    button('Reintentar').click();
    await answer();

    expect(seen.map(endpoint)).toEqual(['summary']);
    expect(fixture.nativeElement.querySelectorAll('.kpi')).toHaveLength(4);
  });

  it('shows customers with name, last name and purchases, never the email', async () => {
    await answer();
    const section = fixture.nativeElement.querySelector('app-customers-section') as HTMLElement;

    expect(Array.from(section.querySelectorAll('th'), th => th.textContent)).toEqual(['Nombre', 'Apellido', 'Compras']);
    expect(Array.from(section.querySelectorAll('td'), td => td.textContent)).toEqual(['Ana', 'López', '5']);
    expect(fixture.nativeElement.innerHTML).not.toContain('@example.com');
  });

  it('never shows financial information', async () => {
    await answer();

    expect(text()).not.toMatch(/\$|facturaci|importe|ticket|costo|ganancia|margen|rentabil|valoriza/i);
    expect(JSON.stringify(options)).not.toMatch(/\$|costo|ganancia/i);
  });

  it('shows low and idle stock as of today, summing the idle units of every page', async () => {
    const data = responses();
    const first = data['idle-stock'] as any;
    await tick();
    const pages = http.match(r => r.url.endsWith('idle-stock'));
    expect(pages).toHaveLength(1);
    pages[0].flush({ ...first, count: 3, page: { totalPages: 2 } });
    await tick();
    const second = http.match(r => r.url.endsWith('idle-stock'));
    expect(second[0].request.params.get('page')).toBe('1');
    second[0].flush({ ...first, content: [{ ...first.content[0], variantId: 'v9', stock: 8 }] });
    await answer(data);

    expect(text()).toContain('50 unidades inmovilizadas');
    expect(text()).toContain('variantes con 10 unidades o menos');
    expect(text()).toContain('Antigüedad desconocida: 2 de 3 variantes');
    expect(text()).toContain('12/06/2026 fecha aproximada');
    expect(fixture.nativeElement.querySelectorAll('.badge')).toHaveLength(2);
  });

  it('draws the inventory history with gaps and warns about the missing days', async () => {
    await answer();
    const history = options.filter(o => o.series[0].type === 'line').at(-1);

    expect(history.xAxis.data).toEqual(['01/12', '02/12', '03/12']);
    expect(history.series[0].data).toEqual([null, 7839, null]);
    expect(history.series[0].connectNulls).toBe(false);
    expect(text()).toContain('Capturas: 1 de 3 días');
    expect(text()).toContain('Hay capturas para 1 de 3 días');
  });

  it('switches the sales chart between sales and units', async () => {
    await answer();
    const last = () => options.filter(o => o.series[0].type === 'bar' && o.xAxis.type === 'category').at(-1);
    expect(last().series[0].data).toEqual([0, 3]);

    button('Unidades').click();
    await answer();

    expect(last().series[0].data).toEqual([0, 7]);
  });

  it('has the main components, labelled charts and a data table for each', async () => {
    await answer();

    for (const selector of ['app-period-filter', 'app-summary-section', 'app-activity-section', 'app-customers-section', 'app-inventory-section']) {
      expect(fixture.nativeElement.querySelector(selector)).toBeTruthy();
    }
    const charts = Array.from(fixture.nativeElement.querySelectorAll('app-chart [role="img"]')) as HTMLElement[];
    expect(charts).toHaveLength(5);
    expect(charts.every(chart => !!chart.getAttribute('aria-label'))).toBe(true);
    // Las tablas anchas se desplazan dentro de su caja: la página no se ensancha en celulares.
    const visible = Array.from(fixture.nativeElement.querySelectorAll('table:not(.visually-hidden)')) as HTMLElement[];
    expect(visible.every(table => table.parentElement!.classList.contains('table-wrap'))).toBe(true);
  });
});
