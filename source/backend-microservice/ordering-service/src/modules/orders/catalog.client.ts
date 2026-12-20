import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { sendInternal } from '../../internal.js';
export interface ItemSnapshot {
  id: number;
  name: string;
  price: number;
  deletedAt: string | null;
  isRemain: boolean;
}
@Injectable()
export class CatalogClient {
  async findByIds(ids: number[]): Promise<ItemSnapshot[]> {
    try {
      const r = await sendInternal(process.env.CATALOG_URL + '/api/internal/items', ids);
      if (!r.ok) throw new Error();
      const items = await r.json();
      if (
        !Array.isArray(items) ||
        items.some(
          (i) => !ids.includes(i.id) || typeof i.name !== 'string' || typeof i.isRemain !== 'boolean' || !/^\d+(\.\d{1,2})?$/.test(String(i.price)),
        )
      )
        throw new Error();
      return items;
    } catch {
      throw new ServiceUnavailableException('Catalog unavailable');
    }
  }
}
