import { defineAction, defineActionErrors } from "@agent-native/core/action";

import {
  customerTableDtoSchema,
  getCustomerTableSchema,
} from "../server/lib/customer-api.dto.js";
import {
  CustomerApiError,
  getCustomerTableByCode,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "Get a table by its public code after the backend validates a QR or table-code join.",
  schema: getCustomerTableSchema,
  outputSchema: customerTableDtoSchema,
  errors,
  http: { method: "GET" },
  run: async ({ tableCode }) => {
    try {
      return await getCustomerTableByCode(tableCode);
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
