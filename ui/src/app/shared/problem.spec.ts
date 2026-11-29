import { HttpErrorResponse } from '@angular/common/http';
import { problemCode, problemDetail } from './problem';

describe('problemDetail / problemCode', () => {
  const problem = new HttpErrorResponse({
    status: 409,
    error: { detail: 'درخواست تکراری است.', code: 'request.duplicate-registration' },
  });

  it('reads the Persian detail and the stable code', () => {
    expect(problemDetail(problem)).toBe('درخواست تکراری است.');
    expect(problemCode(problem)).toBe('request.duplicate-registration');
  });

  it('is null without usable fields', () => {
    const empty = new HttpErrorResponse({ status: 500, error: { detail: '  ', code: '' } });
    expect(problemDetail(empty)).toBeNull();
    expect(problemCode(empty)).toBeNull();
    expect(problemDetail(new HttpErrorResponse({ status: 0 }))).toBeNull();
  });

  it('is null for anything that is not an HTTP error', () => {
    expect(problemDetail(new Error('x'))).toBeNull();
    expect(problemCode('x')).toBeNull();
  });
});
