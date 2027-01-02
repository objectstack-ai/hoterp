import { definePage } from '@objectstack/spec/ui';

/** In letters that are read from the aisle. */
const large = (id: string, content: string, times: number) => ({
  id,
  type: 'element:text' as const,
  responsiveStyles: { large: { fontSize: `calc(${times} * var(--font-size-3xl))`, lineHeight: '1.15' } },
  properties: { content: { en: content, 'zh-Hans': content }, variant: 'h1' as const },
});

/** One shelf on a sheet: its code as text and as a barcode, and where it is. A page cannot put the labels of several records on one sheet. Opened by *Print Label*. */
export const ShelfLabel = definePage({
  name: 'erp_shelf_label',
  label: 'Label of a Shelf',
  type: 'record',
  object: 'erp_shelf',
  print: { paperSize: 'A5', orientation: 'landscape', margins: { top: 10, right: 10, bottom: 10, left: 10 }, pageNumbers: false },
  regions: [
    {
      name: 'main',
      components: [
        large('erp_code', '${record.code}', 3),
        // Code 128 has no letters such as Ü or 库: a code with one is printed as text only.
        { type: 'element:image', visibleWhen: '!isBlank(record.barcode)', properties: { src: '${record.barcode}', alt: '${record.code}', fit: 'contain', height: 160 } },
        large('erp_path', '${record.path}', 1),
      ],
    },
  ],
});
