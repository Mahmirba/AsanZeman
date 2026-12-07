import type { MyGridLabels } from '@sbui/patterns';

/** Every grid text in Persian: the grid falls back to English for any label it is not given. */
export function gridLabels(rows: string, emptyDescription: string): Partial<MyGridLabels> {
  return {
    filtersTitle: 'فیلترها',
    applyFilters: 'اعمال فیلتر',
    resetFilters: 'پاک کردن فیلترها',
    reload: 'بارگذاری دوباره',
    searchPlaceholder: 'جستجو',
    searchAriaLabel: `جستجو در ${rows}`,
    clearSearchAriaLabel: 'پاک کردن جستجو',
    search: 'جستجو',
    resetSearch: 'پاک کردن جستجو',
    selectedRows: (count: number) => `${count} ردیف انتخاب شده`,
    clearSelection: 'پاک کردن انتخاب',
    selectAllRowsAriaLabel: 'انتخاب همه ردیف‌های این صفحه',
    selectRowAriaLabel: 'انتخاب ردیف',
    export: 'خروجی فایل',
    exportSelected: 'خروجی ردیف‌های انتخاب‌شده',
    emptyTitle: `${rows} پیدا نشد`,
    emptyDescription,
    filteredEmptyDescription: 'فیلترها را تغییر دهید یا پاک کنید.',
    errorTitle: `دریافت ${rows} ممکن نشد`,
    errorDescription: 'بعداً دوباره تلاش کنید.',
    retryLoad: 'بارگذاری دوباره',
    loadingMessage: `در حال دریافت ${rows}`,
    paginationAriaLabel: `صفحه‌بندی ${rows}`,
    previousPageAriaLabel: 'صفحه قبل',
    nextPageAriaLabel: 'صفحه بعد',
    pageAriaLabel: (page: number) => `رفتن به صفحه ${page}`,
    pageSizeLabel: 'تعداد ردیف',
    pageSizeAriaLabel: 'تعداد ردیف در صفحه',
    rowActionsHeader: 'عملیات',
    rowActionsMenuAriaLabel: 'باز کردن منوی عملیات',
  };
}
