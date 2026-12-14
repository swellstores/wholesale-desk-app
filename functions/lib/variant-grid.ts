// The bulk order grid on a product page: the product's variant options as a grid (rows of the first options' values,
// a column for each of the last option's), each variant with whether it can be added now, and the product's minimum
// and case size, which Swell's cart applies to each variant's line. Product data only: what any shopper may see.
import { companyOfAccount, isApprovedBuyer, readAccount } from './companies';
import { unbuyable } from './quick-order';
import type { StoreApi } from './store-api';
import { isNum, isObj, isRecordId, oneLine, resultsOf, type Obj } from './util';

const MAX_OPTIONS = 3;
const MAX_VALUES = 30;
export const MAX_VARIANTS = 300;

export interface GridOption { id: string; name: string; values: { id: string; name: string }[] }
export interface GridVariant { id: string; sku: string; values: string[]; available: boolean }
interface Shopper { signed_in: boolean; approved: boolean }
export type VariantGrid = Shopper & (
  | { available: true; product: { id: string; name: string }; options: GridOption[]; variants: GridVariant[]; min: number; inc: number }
  | { available: false }
);

const positiveInt = (v: unknown): number => (isNum(v) && Number.isInteger(v) && v > 0 ? v : 0);

export async function variantGrid(api: Pick<StoreApi, 'get'>, accountId: string | null, productId: unknown): Promise<VariantGrid> {
  const account = accountId ? await readAccount(api, accountId) : null;
  const shopper: Shopper = { signed_in: Boolean(account), approved: isApprovedBuyer(account, account ? await companyOfAccount(api, account) : null) };
  const none = { ...shopper, available: false as const };
  if (!isRecordId(productId)) return none;
  const product = await api.get(`/products/${productId}`, { fields: 'id,name,active,options,quantity_min,quantity_inc,stock_status,stock_tracking,stock_purchasable,stock_backorder,stock_preorder,purchase_options' });
  if (!isObj(product) || product.active !== true) return none;
  // limited to other groups, discontinued or sold by subscription only: no grid (stock is each variant's)
  const why = unbuyable(product, account?.group);
  if (why && why !== 'qo_out_of_stock') return none;

  const variantOptions = (Array.isArray(product.options) ? product.options : [])
    .filter((o: unknown): o is Obj => isObj(o) && o.variant === true && Array.isArray(o.values) && o.values.length > 0);
  // more options than a grid can show would put several variants in one cell: no grid
  if (variantOptions.length > MAX_OPTIONS) return none;
  const options: GridOption[] = variantOptions
    .map((o: Obj) => ({
      id: String(o.id ?? ''),
      name: oneLine(o.name, 60),
      values: o.values.filter(isObj).slice(0, MAX_VALUES).map((v: Obj) => ({ id: String(v.id ?? ''), name: oneLine(v.name, 60) })).filter((v: { id: string }) => v.id),
    }));
  if (!options.length || options.some((o) => !o.values.length)) return none;

  // stock as Swell's checkout sees it: tracked and not purchasable regardless, nor on backorder or preorder
  const tracked = product.stock_tracking === true && product.stock_purchasable !== true && product.stock_backorder !== true && product.stock_preorder !== true;
  const page = await api.get('/products:variants', { where: { parent_id: String(product.id) }, fields: 'id,sku,active,archived,option_value_ids,stock_level', limit: MAX_VARIANTS });
  const valueSets = options.map((o) => new Set(o.values.map((v) => v.id)));
  const variants: GridVariant[] = [];
  for (const v of resultsOf(page)) {
    const ids = (Array.isArray(v.option_value_ids) ? v.option_value_ids : []).map(String);
    // one value of each option, in the options' order
    const values = valueSets.map((set) => ids.find((id) => set.has(id)));
    // turned off or archived: not offered (a dash); out of stock: sold out
    if (values.some((id) => !id) || v.active !== true || v.archived === true) continue;
    const available = !tracked || (isNum(v.stock_level) && v.stock_level > 0);
    variants.push({ id: String(v.id), sku: oneLine(v.sku, 64), values: values as string[], available });
  }
  if (!variants.length) return none;
  return {
    ...shopper,
    available: true,
    product: { id: String(product.id), name: oneLine(product.name, 200) },
    options,
    variants,
    min: positiveInt(product.quantity_min),
    inc: positiveInt(product.quantity_inc),
  };
}
