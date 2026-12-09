import { defineAction, defineActionErrors } from "@agent-native/core/action";
import { z } from "zod";

import {
  customerActiveOrderSchema,
  listActiveTableOrdersSchema,
} from "../server/lib/customer-api.dto.js";
import {
  CustomerApiError,
  listActiveTableOrders,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "List unpaid active orders and item details for an occupied customer table by table UUID.",
  schema: listActiveTableOrdersSchema,
  outputSchema: z.array(customerActiveOrderSchema),
  errors,
  http: { method: "GET" },
  run: async ({ tableId }) => {
    try {
      return await listActiveTableOrders(tableId);
    } catch (error) {
      if (error instanceof CustomerApiError) {
        errors.noWrite(error.message, error.errorCode, {
          statusCode: error.statusCode,
        });
      }
      throw error;
    }
  },
});
