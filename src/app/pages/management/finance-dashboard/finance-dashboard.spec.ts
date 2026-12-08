import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CHART_ENGINE } from '../../../shared/chart/chart-engine';
import { FinanceDashboard } from './finance-dashboard';
import { pointsChange, profitTone, relativeChange } from './finance-format';

const quality = { sales: 3, approximateSales: 0, containsApproximateDates: false, note: null };
const period = {
  type: 'CURRENT_MONTH', from: '2026-12-01', to: '2026-12-03', days: 3,
  comparisonFrom: '2026-11-01', comparisonTo: '2026-11-03'
};

type Basis = 'INFORMED' | 'ESTIMATED' | 'UNVERIFIABLE' | 'MISSING';
const BASES: Basis[] = ['INFORMED', 'ESTIMATED', 'UNVERIFIABLE', 'MISSING'];

/** Los cuatro orígenes, como los manda el servidor: `[venta, costo]` de los que tienen líneas. */
const groups = (data: Partial<Record<Basis, [number, number]>>) => BASES.map(basis => {
  const found = data[basis];
  const netSales = found?.[0] ?? 0;
  const cost = basis === 'MISSING' ? null : found?.[1] ?? 0;
  const grossProfit = cost === null ? null : netSales - cost;

  return {
    basis, lines: found ? 1 : 0, units: found ? 2 : 0, netSales, cost, grossProfit,
    marginPercent: found && grossProfit !== null ? (grossProfit / netSales) * 100 : null,
    salesSharePercent: found ? 50 : 0
  };
});

const inventory = (informed: number, estimated: number) => [
  { basis: 'INFORMED', variants: 1, units: 5, costValue: informed, saleValue: 0 },
  { basis: 'ESTIMATED', variants: 35, units: 100, costValue: estimated, saleValue: 0 },
  { basis: 'UNVERIFIABLE', variants: 0, units: 0, costValue: 0, saleValue: 0 },
  { basis: 'MISSING', variants: 0, units: 0, costValue: null, saleValue: 0 }
];

function responses(): Record<string, any> {
  return {
    summary: {
      period,
      current: {
        sales: 3, revenue: 3000, averageTicket: 1000, discounts: 150, linesWithoutDiscountData: 2,
        byCostBasis: groups({ INFORMED: [1000, 600], ESTIMATED: [500, 325], MISSING: [1500, 0] })
      },
      previous: {
        sales: 2, revenue: 2000, averageTicket: 1000, discounts: 0, linesWithoutDiscountData: 0,
        byCostBasis: groups({ INFORMED: [1000, 700] })
      },
      revenueChangePercent: 50, averageTicketChangePercent: 0, dateQuality: quality, comparisonDateQuality: quality
    },
    profitability: {
      period, by: 'PRODUCT', criterion: '', totalNetSales: 3000, dateQuality: quality, unclassified: null,
      rows: [{ id: 'p1', name: 'Malbec Alta', units: 4, netSales: 1500, byCostBasis: groups({ INFORMED: [1000, 600], MISSING: [500, 0] }) }]
    },
    promotions: {
      period, promotionNetSales: 900, promotionDiscount: 90, unknownPromotionNetSales: 700, dateQuality: quality,
      rows: [
        { name: 'Promo cerrada', campaignName: 'Verano', units: 3, netSales: 500, discount: 50, byCostBasis: groups({ INFORMED: [300, 100], ESTIMATED: [200, 130] }) },
        { name: 'Promo abierta', campaignName: null, units: 2, netSales: 400, discount: 40, byCostBasis: groups({ UNVERIFIABLE: [200, 100], MISSING: [200, 0] }) }
      ]
    },
    'inventory-value': { asOf: '2026-12-08T15:30:00', activeVariants: inventory(117000, 51652700), inactiveVariants: inventory(0, 10) },
    'inventory-history': {
      period,
      coverage: { requestedDays: 3, capturedDays: 1, missingDays: 2, firstAvailableDate: '2026-12-02', complete: false, message: null },
      points: [{ date: '2026-12-02', capturedAt: '2026-12-02T10:00:00', timing: 'LATE', byCostBasis: inventory(100, 200) }]
    },
    stock: {
      content: [{ variant: { externalId: 'v1', attribute: '750ml', productName: 'Torrontés', price: 1, stock: 1, active: true }, categoryName: 'x' }],
      page: { size: 8, number: 0, totalElements: 1, totalPages: 1 },
      totalVariants: 1, lowStockCount: 0, lowStockThreshold: 10
    },
    'cost-evolution': {
      period, variantId: 'v1', productName: 'Torrontés', attribute: '750ml', initialCost: 650,
      initialCostSource: 'ESTIMATED_INITIAL_COST', currentAverageCost: 700, currentCostBasis: 'UNVERIFIABLE',
      periodPurchases: { purchases: 1, units: 6, amount: 4800, averageUnitCost: 800 }, note: null,
      points: [
        { date: '2026-12-01T10:00:00', type: 'ADJUSTMENT', purchase: false, receivedOn: null, quantity: 1, unitCost: null, averageCostAfter: 650, supplierName: null },
        { date: '2026-12-02T10:00:00', type: 'ENTRY', purchase: true, receivedOn: '2026-12-02', quantity: 6, unitCost: 800, averageCostAfter: 700, supplierName: 'Distribuidora' }
      ]
    }
  };
}

describe('profitTone', () => {
  it('distingue ganancia, pérdida y cero', () => {
    expect([400, -2200, 0, -0.001, null].map(profitTone)).toEqual(['gain', 'loss', '', '', '']);
  });
});

describe('FinanceDashboard', () => {
  let fixture: ComponentFixture<FinanceDashboard>;
  let http: HttpTestingController;
  let options: any[];
  let seen: TestRequest[];

  const endpoint = (request: TestRequest) => request.request.url.split('/').pop()!;
  const tick = async () => {
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };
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
          request.flush(data[endpoint(request)]);
        }
      }
      await tick();
      pending = http.match(() => true);
    }
  };

  const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
  const text = () => clean(fixture.nativeElement.textContent);
  const section = (selector: string) => clean(fixture.nativeElement.querySelector(selector).textContent);
  const button = (label: string) =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
      .find(item => clean(item.textContent!) === label)!;
  const kpi = (title: string) => clean((Array.from(fixture.nativeElement.querySelectorAll('.kpi')) as HTMLElement[])
    .find(card => card.querySelector('h3')!.textContent!.trim() === title)!.textContent!);

  const pickVariant = async (data = responses()) => {
    (fixture.nativeElement.querySelector('form.search') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await answer(data);
    button('Torrontés · 750ml').click();
    await answer(data);
  };

  beforeEach(async () => {
    options = [];
    seen = [];
    await TestBed.configureTestingModule({
      imports: [FinanceDashboard],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CHART_ENGINE, useValue: () => ({ setOption: (o: object) => options.push(o), resize() {}, dispose() {} }) }
      ]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FinanceDashboard);
  });

  it('loads the current month using only GET finance endpoints', async () => {
    await answer();

    expect(seen.every(r => r.request.method === 'GET' && r.request.url.includes('/api/stats/finance/'))).toBe(true);
    expect(seen.map(endpoint).sort()).toEqual(['inventory-history', 'inventory-value', 'profitability', 'promotions', 'summary']);
    for (const request of seen.filter(r => endpoint(r) !== 'inventory-value')) {
      expect(request.request.params.get('period')).toBe('CURRENT_MONTH');
    }
    expect(kpi('Facturación')).toContain('$3.000');
    expect(kpi('Facturación')).toContain('▲ 50 % (antes $2.000)');
    expect(kpi('Ticket promedio')).toContain('= 0 %');
    expect(text()).toContain('Ganancia comercial bruta');
    expect(text()).not.toContain('Ganancia neta');
  });

  it('keeps the cost origins apart and compares margins in points', async () => {
    await answer();

    expect(kpi('Costo de ventas')).toContain('Informado$600▼ 14,3 % (antes $700)');
    expect(kpi('Costo de ventas')).toContain('Estimado$325Sin comparación');
    // Los orígenes sin ventas no se muestran.
    expect(kpi('Costo de ventas')).not.toContain('No verificable');
    expect(kpi('Ganancia comercial bruta')).toContain('Informado$400▲ 33,3 % (antes $300)');
    // Del 30 % al 40 %: son 10 puntos, no un 33 %.
    expect(kpi('Margen comercial')).toContain('▲ 10 puntos (antes 30 %)');
    // Ni el costo ni la ganancia combinan informado y estimado.
    expect(text()).not.toContain('$925');
    expect(text()).not.toContain('$575');
    expect(text()).toContain('Sin costo: $1.500 (50 % de las ventas netas)');
  });

  it('treats fully informed costs as plain figures, without origins or warnings', async () => {
    const data = responses();
    data['summary'].current.byCostBasis = groups({ INFORMED: [3000, 2000] });
    data['profitability'].rows[0].byCostBasis = groups({ INFORMED: [1500, 900] });
    data['promotions'].rows = [{ ...data['promotions'].rows[0], byCostBasis: groups({ INFORMED: [500, 300] }) }];
    data['inventory-value'].activeVariants = inventory(500, 0).map(g => g.basis === 'INFORMED' ? g : { ...g, variants: 0, units: 0 });
    data['inventory-history'].points[0].byCostBasis = data['inventory-value'].activeVariants;
    await answer(data);

    expect(kpi('Costo de ventas')).toContain('$2.000');
    expect(kpi('Ganancia comercial bruta')).toContain('$1.000 ▲ 233,3 % (antes $300)');
    for (const hidden of ['Informado', 'Estimado', 'No verificable', 'Origen del costo', 'Cobertura', 'Cómo leer', 'estimados no son']) {
      expect(text()).not.toContain(hidden);
    }
    expect(text()).toContain('no contemplan gastos operativos');
    const names = options.flatMap(o => o.series.map((s: any) => s.name));
    expect(names).toContain('Ventas netas');
    expect(names).toContain('Valor al costo');
    expect(names).not.toContain('Estimado');
  });

  it('shows «Sin comparación» when the previous value is zero or missing', async () => {
    const data = responses();
    data['summary'].previous = { sales: 0, revenue: 0, averageTicket: null, discounts: 0, linesWithoutDiscountData: 0, byCostBasis: groups({}) };
    data['summary'].revenueChangePercent = null;
    data['summary'].averageTicketChangePercent = null;
    await answer(data);

    for (const title of ['Facturación', 'Ticket promedio', 'Descuentos aplicados', 'Costo de ventas', 'Margen comercial']) {
      expect(kpi(title)).toContain('Sin comparación');
      expect(kpi(title)).not.toContain('▲');
    }
    expect(relativeChange(5, 0)).toBeNull();
    expect(relativeChange(5, null)).toBeNull();
    expect(pointsChange(5, null)).toBeNull();
    expect(pointsChange(25, 20)).toBe(5);
  });

  it('shows profitability by product, category and supplier', async () => {
    await answer();
    expect(section('app-finance-profitability')).toContain('Malbec Alta');
    expect(section('app-finance-profitability')).toContain('Sin costo$500———50 %');

    const data = responses();
    data['profitability'] = {
      ...data['profitability'], rows: [],
      unclassified: { id: null, name: 'Sin datos históricos', units: 4, netSales: 3000, byCostBasis: groups({ MISSING: [3000, 0] }) }
    };
    button('Categoría').click();
    await answer(data);
    expect(seen.at(-1)!.request.params.get('by')).toBe('CATEGORY');
    expect(section('app-finance-profitability')).toContain('no guardaron su categoría');
    expect(section('app-finance-profitability')).toContain('Sin datos históricos de categoría: $3.000');

    button('Proveedor').click();
    await answer(data);
    expect(seen.at(-1)!.request.params.get('by')).toBe('SUPPLIER');
    expect(section('app-finance-profitability')).toContain('No es trazabilidad exacta por lote');
  });

  it('classifies promotions as complete or incomplete and explains why', async () => {
    await answer();
    const promotions = section('app-finance-promotions');

    expect(promotions).toMatch(/Promo cerrada ?Completa/);
    expect(promotions).toContain('Incluye costos estimados.');
    expect(promotions).toMatch(/Promo abierta ?Incompleta/);
    expect(promotions).toContain('1 línea sin costo y 1 línea con costo no verificable');
    expect(promotions).toMatch(/Promociones utilizadas ?2/);
    expect(promotions).toMatch(/Unidades vendidas ?5/);
    expect(promotions).toContain('De $700 en ventas no se sabe si tuvieron promoción');
  });

  it('values the inventory as of today, without joining informed and estimated', async () => {
    await answer();
    const section_ = section('app-finance-inventory');

    expect(section_).toContain('Hoy');
    expect(section_).toContain('$117.000');
    expect(section_).toContain('$51.652.700');
    expect(section_).not.toContain('$51.769.700');
    expect(section_).toContain('1 de 3 días del período (faltan 2)');
    expect(section_).toContain('Hay una sola captura');
    expect(section_).toContain('captura tardía');
    const history = options.find(o => o.series[0].stack && o.xAxis.data?.[0] === '02/12');
    expect(history.xAxis.data).toEqual(['02/12']);
    expect(history.legend).toBeDefined();
    expect(history.series.map((s: any) => s.name)).toEqual(['Informado', 'Estimado']);
  });

  it('shows the cost evolution of the chosen variant without guessing the origin of each point', async () => {
    await answer();
    await pickVariant();

    const request = seen.find(r => endpoint(r) === 'cost-evolution')!;
    expect(request.request.params.get('variantId')).toBe('v1');
    const costs = section('app-finance-costs');
    expect(costs).toContain('Origen: Estimado (65 % del precio de lista)');
    expect(costs).toContain('Origen: No verificable');
    expect(costs).toContain('Compra (informada)');
    expect(costs).toContain('No se guarda el origen del costo en cada punto');
    const trend = options.find(o => o.series[0].name === 'Costo promedio');
    expect(trend.series[0].data).toEqual([650, 700]);
    expect(trend.series[1].data).toEqual([null, 800]);
  });

  it('warns when the variant has no purchases and draws nothing without points', async () => {
    const data = responses();
    data['cost-evolution'] = {
      ...data['cost-evolution'], points: [], note: 'No hay movimientos con costo registrado en este período.',
      periodPurchases: { purchases: 0, units: 0, amount: 0, averageUnitCost: null }
    };
    await answer(data);
    await pickVariant(data);

    expect(section('app-finance-costs')).toContain('no tiene compras registradas');
    expect(section('app-finance-costs')).toContain('No hay movimientos con costo');
    expect(fixture.nativeElement.querySelector('app-finance-costs app-chart')).toBeNull();
  });

  it('reloads what depends on the period, but not today’s inventory', async () => {
    await answer();
    await pickVariant();
    seen = [];

    button('Últimos 90 días').click();
    await answer();

    expect(seen.map(endpoint).sort()).toEqual(['cost-evolution', 'inventory-history', 'profitability', 'promotions', 'summary']);
    expect(seen.every(r => r.request.params.get('period') === 'LAST_90_DAYS')).toBe(true);
  });

  it('explains empty periods', async () => {
    const data = responses();
    const nothing = { sales: 0, revenue: 0, averageTicket: null, discounts: 0, linesWithoutDiscountData: 0, byCostBasis: groups({}) };
    data['summary'] = { ...data['summary'], current: nothing, previous: nothing, revenueChangePercent: null, averageTicketChangePercent: null };
    data['profitability'] = { ...data['profitability'], rows: [] };
    data['promotions'] = { ...data['promotions'], rows: [], unknownPromotionNetSales: 0 };
    data['inventory-history'] = { ...data['inventory-history'], points: [] };
    await answer(data);

    expect(text()).toContain('No hay ventas en este período ni en el anterior.');
    expect(section('app-finance-profitability')).toContain('No hay ventas en este período.');
    expect(section('app-finance-promotions')).toContain('No se registraron promociones');
    expect(section('app-finance-inventory')).toContain('No hay capturas de inventario');
  });

  it('shows loading, then an error with retry, per block', async () => {
    fixture.detectChanges();
    expect(text()).toContain('Cargando…');

    await answer(responses(), ['summary']);
    expect(section('app-finance-summary')).toContain('No se pudieron cargar estos datos.');
    expect(section('app-finance-promotions')).toContain('Promo cerrada');

    button('Reintentar').click();
    await answer();
    expect(kpi('Facturación')).toContain('$3.000');
  });
});
