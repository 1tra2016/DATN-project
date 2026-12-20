import { Injectable, Logger } from '@nestjs/common';
import { sendInternal } from '../../internal.js';

@Injectable()
export class OrderingClient {
  async notifyAvailability(payload: { itemId: number; isRemain: boolean }): Promise<void> {
    try {
      const response = await sendInternal(process.env.ORDERING_URL + '/api/internal/availability', payload);
      await response.body?.cancel();
      if (!response.ok) throw new Error();
    } catch {
      Logger.warn('Availability notification failed', 'Catalog');
    }
  }
}
