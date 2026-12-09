CREATE TABLE "menu_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text NOT NULL,
	"price" integer NOT NULL,
	"image_url" text NOT NULL,
	"is_remain" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"menu_item_id" integer NOT NULL,
	"name" text NOT NULL,
	"price_at_order_time" integer NOT NULL,
	"quantity" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"table_name" text NOT NULL,
	"status" text DEFAULT 'NEW' NOT NULL,
	"total" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "menu_items" ("name", "description", "category", "price", "image_url", "is_remain") VALUES
  ('Phở Bò Đặc Biệt', 'Nước dùng ninh xương 12 giờ, thịt bò tươi và rau thơm.', 'Món chính', 79000, '', true),
  ('Cơm Tấm Sườn Bì', 'Sườn nướng mật ong, bì thính và nước mắm nhà làm.', 'Món chính', 65000, '', true),
  ('Bún Bò Huế', 'Vị cay nồng đặc trưng với chả cua và bắp bò.', 'Món chính', 69000, '', true),
  ('Cà Phê Sữa Đá', 'Cà phê phin đậm đà cùng sữa đặc.', 'Đồ uống', 35000, '', true),
  ('Trà Đào Cam Sả', 'Trà đào tươi mát, cam vàng và sả thơm.', 'Đồ uống', 42000, '', true),
  ('Bánh Flan', 'Bánh flan mềm mịn, caramel nhà làm.', 'Tráng miệng', 25000, '', true);
