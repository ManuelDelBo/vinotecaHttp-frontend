import { environment as docker } from '../../environments/environment.docker';
import { environment as sandbox } from '../../environments/environment.docker-sandbox';
import { environment as production } from '../../environments/environment.production';
import { isOwnApiUrl } from './api';

describe('isOwnApiUrl', () => {
  const page = 'https://tienda.example.com/orders/abc';

  describe('con la API en el mismo origen (apiUrl vacía)', () => {
    const own = (url: string) => isOwnApiUrl(url, '', page);

    it('accepts relative and absolute URLs of our API', () => {
      expect(own('/api/orders')).toBe(true);
      expect(own('/api/products/search?q=malbec')).toBe(true);
      expect(own('https://tienda.example.com/api/orders')).toBe(true);
    });

    it('rejects other hosts, however they are written', () => {
      expect(own('https://otro.example.com/api/orders')).toBe(false);
      expect(own('//otro.example.com/api/orders')).toBe(false);
      expect(own('\\\\otro.example.com/api/orders')).toBe(false);
      expect(own('https://tienda.example.com.otro.com/api/orders')).toBe(false);
      expect(own('https://tienda.example.com@otro.com/api/orders')).toBe(false);
      expect(own('http://tienda.example.com/api/orders')).toBe(false);
      expect(own('https://tienda.example.com:444/api/orders')).toBe(false);
      expect(own('data:text/plain,/api/')).toBe(false);
    });

    it('rejects paths outside the API', () => {
      expect(own('/')).toBe(false);
      expect(own('/apis/orders')).toBe(false);
      expect(own('/api/../otra')).toBe(false);
      expect(own('/api/%2e%2e/otra')).toBe(false);
      expect(own('/images/foto.jpg')).toBe(false);
      expect(own('api/orders')).toBe(false);
    });
  });

  describe('con la API en otro origen (desarrollo)', () => {
    const own = (url: string) => isOwnApiUrl(url, 'http://localhost:8081', 'http://localhost:4200/orders');

    it('accepts only that origin', () => {
      expect(own('http://localhost:8081/api/orders')).toBe(true);
      expect(own('/api/orders')).toBe(false);
      expect(own('http://localhost:8081.otro.com/api/orders')).toBe(false);
      expect(own('http://localhost:8081@otro.com/api/orders')).toBe(false);
    });
  });
});

describe('entornos que van detrás del proxy', () => {
  it('use relative API URLs', () => {
    expect([production.apiUrl, docker.apiUrl, sandbox.apiUrl]).toEqual(['', '', '']);
  });

  it('never use real Mercado Pago in Docker', () => {
    expect([docker.mercadoPagoMode, sandbox.mercadoPagoMode]).toEqual(['sandbox', 'sandbox']);
    expect(docker.mercadoPagoEnabled).toBe(false);
    expect(sandbox.mercadoPagoEnabled).toBe(true);
  });
});
