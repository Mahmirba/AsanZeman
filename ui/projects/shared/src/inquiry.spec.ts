import { inquiryTitles, resultTexts, resultVariants, skippedNotes } from './inquiry';

describe('inquiry names', () => {
  it('names all nine inquiries, in the SRS order, in Persian', () => {
    expect(Object.keys(inquiryTitles)).toEqual([
      'SABT_AHVAL', 'SHAHKAR', 'SEPAD', 'BLACKLIST', 'SAMA_CHEQUE', 'SAMAT', 'BOARD_RELATION', 'IMPORT_COMMITMENT', 'EXPORT_COMMITMENT',
    ]);
    expect(Object.values(inquiryTitles).every((t) => !/[A-Za-z]/u.test(t))).toBe(true);
  });

  it('gives every result a text and a badge', () => {
    expect(Object.keys(resultTexts)).toEqual(Object.keys(resultVariants));
    expect(resultVariants.NEGATIVE).toBe('danger');
  });

  it('shows a skipped inquiry as not required, not as a failure, and says why Sepad is skipped', () => {
    expect(resultTexts.SKIPPED).toBe('لازم نیست');
    expect(resultVariants.SKIPPED).toBe('neutral');
    expect(skippedNotes.SEPAD).toContain('۱۸ تا ۵۰');
  });
});
