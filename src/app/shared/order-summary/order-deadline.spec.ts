import { paymentDeadlineText } from '../../models/order';

describe('paymentDeadlineText', () => {
  it('offers the deadline while it is ahead and says the payment is under review once it passed', () => {
    expect(paymentDeadlineText('2099-01-10T13:00:00', 'Pagala hasta el', '10/01/2099')).toBe('Pagala hasta el 10/01/2099');
    expect(paymentDeadlineText('2020-01-10T13:00:00', 'Pagala hasta el', '10/01/2020')).toBe('Plazo vencido: pago en revisión');
  });
});
