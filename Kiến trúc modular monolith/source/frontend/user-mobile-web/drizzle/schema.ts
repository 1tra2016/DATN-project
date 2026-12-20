import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const menuItems = pgTable("menu_items", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull(),
  price: integer("price").notNull(),
  imageUrl: text("image_url").notNull(),
  isRemain: boolean("is_remain").notNull().default(true),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  tableName: text("table_name").notNull(),
  status: text("status").notNull().default("NEW"),
  total: integer("total").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  menuItemId: integer("menu_item_id").notNull(),
  name: text("name").notNull(),
  priceAtOrderTime: integer("price_at_order_time").notNull(),
  quantity: integer("quantity").notNull(),
  note: text("note").notNull().default(""),
});
