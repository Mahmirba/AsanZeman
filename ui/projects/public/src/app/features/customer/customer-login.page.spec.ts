import { countdownText, otpDigits } from './customer-login.page';

describe('customer login helpers', () => {
  it('accepts the code in any digit script', () => {
    expect(otpDigits('۱۲۳۴')).toBe('1234');
    expect(otpDigits(' ١٢٣٤ ')).toBe('1234');
  });

  it('shows the countdown as mm:ss in Persian digits and never below zero', () => {
    expect(countdownText(120)).toBe('۰۲:۰۰');
    expect(countdownText(65)).toBe('۰۱:۰۵');
    expect(countdownText(-3)).toBe('۰۰:۰۰');
  });
});
