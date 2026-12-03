import { API_URL } from '../../config/api';
import { toAbsoluteUrl } from './absolute-url';

describe('toAbsoluteUrl', () => {
    it('prefixes the backend address to a relative path', () => {
        expect(toAbsoluteUrl('/uploads/campaigns/x.jpg')).toBe(`${API_URL}/uploads/campaigns/x.jpg`);
    });

    it('keeps an absolute url as it is', () => {
        expect(toAbsoluteUrl('https://cdn.example.com/x.jpg')).toBe('https://cdn.example.com/x.jpg');
        expect(toAbsoluteUrl('http://localhost:8080/uploads/x.jpg')).toBe('http://localhost:8080/uploads/x.jpg');
    });

    it.each([null, undefined, ''])('gives null for %s', value => {
        expect(toAbsoluteUrl(value)).toBeNull();
    });
});
