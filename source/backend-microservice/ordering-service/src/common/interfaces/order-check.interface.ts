export interface IOrderCheckService {
  hasActiveOrders(tableId: number): Promise<boolean>
}