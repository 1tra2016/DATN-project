import { defineAction, defineActionErrors } from "@agent-native/core/action";
import { z } from "zod";

import { customerVnpayReturnDtoSchema } from "../server/lib/customer-api.dto.js";
import {
  CustomerApiError,
  verifyCustomerVnpayReturn,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "Verify the signed VNPay browser return with the backend and return its payment result.",
  schema: z.object({ query: z.string().min(1).max(4096) }),
  outputSchema: customerVnpayReturnDtoSchema,
  errors,
  run: async ({ query }) => {
    try {
      return await verifyCustomerVnpayReturn(query);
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
