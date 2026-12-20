import { defineAction } from "@agent-native/core/action";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { getDb, schema } from "../server/db.js";

export default defineAction({
  description: "List recent customer orders and their item snapshots.",
  schema: z.object({}),
  http: { method: "GET" },
  run: async () => {
    const db = getDb();
    const rows = await db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(20);
    return Promise.all(rows.map(async (order) => ({
      ...order,
      items: await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
    })));
  },
});
