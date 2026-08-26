import type { InvoiceProductOption } from './types';

export function InvoiceDatalists({ allProducts }: { allProducts: InvoiceProductOption[] }) {
  return (
    <>
      {/* Datalist para autocomplete de productos genéricos */}
      <datalist id="invoice-product-names">
        {allProducts.map(p => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>

      {/* Datalist: unidad del tamaño del envase (claves normalize de convert-units) */}
      <datalist id="pack-size-unit-options">
        {/* Conteo */}
        <option value="unidad" /> {/* para items contables (4 rollos, 2 cajas) */}
        {/* Masa */}
        <option value="g" />    {/* gramos */}
        <option value="kg" />   {/* kilogramos */}
        <option value="oz" />   {/* onzas */}
        <option value="lb" />   {/* libras */}
        <option value="mg" />   {/* miligramos */}
        {/* Volumen */}
        <option value="ml" />   {/* mililitros */}
        <option value="l" />    {/* litros */}
        <option value="cl" />   {/* centilitros */}
        <option value="dl" />   {/* decilitros */}
        <option value="fl-oz" />{/* fluid ounces */}
        <option value="cup" />  {/* taza */}
        <option value="gal" />  {/* galón */}
        <option value="qt" />   {/* quart */}
      </datalist>
    </>
  );
}
