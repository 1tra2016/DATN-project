import { defineAction, fail } from "@agent-native/core/action";
import { z } from "zod";

import {
  createOrderRequestSchema,
  createOrderResultSchema,
} from "../server/lib/customer-api.dto.js";
import {
  CustomerApiError,
  placeCustomerOrder,
} from "../server/lib/customer-api.js";

export default defineAction({
  description:
    "Place an anonymous customer order using a public table UUID and menu item IDs; returns the tracking code and server-calculated total.",
  schema: createOrderRequestSchema,
  outputSchema: createOrderResultSchema,
  run: async (input) => {
    try {
      return await placeCustomerOrder(input);
    } catch (error) {
      if (error instanceof CustomerApiError) {
        fail(error.message, {
          errorCode: error.errorCode,
          statusCode: error.statusCode,
        });
      }
      throw error;
    }
  },
});
